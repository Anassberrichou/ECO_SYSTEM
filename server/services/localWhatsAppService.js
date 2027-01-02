const path = require('path');
const fs = require('fs');
const QRCode = require('qrcode');
const pino = require('pino');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestWaWebVersion
} = require('@whiskeysockets/baileys');
const {
  useSupabaseAuthState,
  hasSupabaseAuthSession,
  clearSupabaseAuthState
} = require('./supabaseAuthState');
const { parseLeadMessage } = require('./leadParser');

class LocalWhatsAppService {
  constructor() {
    this.sock = null;
    this.prisma = null;
    this.storeId = process.env.STORE_ID || 'store_default_primary';
    this.authStorageMode = 'local'; // 'supabase' | 'local'
    this.status = 'DISCONNECTED'; // 'DISCONNECTED' | 'SCAN_QR' | 'CONNECTING' | 'CONNECTED'
    this.qrCode = null; // Data URL string (image/png)
    this.phoneNumber = null;
    this.authFolder = path.join(__dirname, '..', '..', 'data', 'baileys_auth');
    this.processedIdsFile = path.join(__dirname, '..', '..', 'data', 'wa_processed_ids.json');
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 20;
    this.isConnecting = false;
    this.leadsGroupJid = null; // JID of the configured leads group
    this._leadsGroupName = 'Leads Sneakers';
    this.onLeadParsed = null;  // Callback set by index.js: async (lead) => {}
    this.botSentIds = new Set(); // Track bot's own replies to avoid loops
    this.processedMsgIds = this._loadProcessedIds(); // Persistent deduplication across restarts
  }

  _loadProcessedIds() {
    try {
      if (fs.existsSync(this.processedIdsFile)) {
        const arr = JSON.parse(fs.readFileSync(this.processedIdsFile, 'utf8'));
        if (Array.isArray(arr)) return new Set(arr.slice(-1000));
      }
    } catch {}
    return new Set();
  }

  _markProcessed(msgId) {
    if (!msgId) return;
    this.processedMsgIds.add(msgId);
    if (this.processedMsgIds.size > 1000) {
      const first = this.processedMsgIds.values().next().value;
      this.processedMsgIds.delete(first);
    }
    try {
      const dir = path.dirname(this.processedIdsFile);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.processedIdsFile, JSON.stringify([...this.processedMsgIds]), 'utf8');
    } catch {}
  }

  /**
   * Format phone number to Moroccan international standard: 2126XXXXXXXX / 2127XXXXXXXX
   */
  formatPhone(tel) {
    let t = String(tel || '').replace(/\D/g, '');
    if (!t) return '';
    if (t.startsWith('0')) {
      t = '212' + t.substring(1);
    } else if (t.length === 9 && (t.startsWith('6') || t.startsWith('7') || t.startsWith('5'))) {
      t = '212' + t;
    } else if (!t.startsWith('212')) {
      t = '212' + t;
    }
    return t;
  }

  /**
   * Generate direct WhatsApp click-to-chat URL as 1-click fallback
   */
  getDirectChatLink(phone, message = '') {
    const formatted = this.formatPhone(phone);
    if (!formatted) return '';
    return `https://wa.me/${formatted}?text=${encodeURIComponent(message)}`;
  }

  setPrisma(prisma, storeId) {
    this.prisma = prisma || null;
    if (storeId) this.storeId = storeId;
  }

  getStatus() {
    return {
      status: this.status,
      qrCode: this.qrCode,
      phoneNumber: this.phoneNumber,
      connected: this.status === 'CONNECTED',
      storage: this.authStorageMode
    };
  }

  /**
   * Auto initialize on server boot if previous valid session exists (Supabase first, then local disk)
   */
  async init() {
    if (this.prisma) {
      const hasDbSession = await hasSupabaseAuthSession(this.prisma, this.storeId);
      if (hasDbSession) {
        console.log('🔄 [WhatsApp Local] Session Supabase détectée, reconnexion automatique...');
        await this.connect();
        return;
      }
    }
    const credsPath = path.join(this.authFolder, 'creds.json');
    if (fs.existsSync(credsPath)) {
      console.log('🔄 [WhatsApp Local] Session locale détectée, reconnexion automatique...');
      await this.connect();
    }
  }

  /**
   * Start WhatsApp connection or generate QR Code
   */
  async connect() {
    if (this.isConnecting || this.status === 'CONNECTED') return;
    this.isConnecting = true;
    this.status = 'CONNECTING';

    try {
      let authBundle;
      if (this.prisma) {
        try {
          authBundle = await useSupabaseAuthState(this.prisma, this.storeId);
          this.authStorageMode = 'supabase';
          console.log('☁️ [WhatsApp Local] Stockage session activé sur Supabase PostgreSQL.');
        } catch (dbErr) {
          console.error('⚠️ [WhatsApp Local] Fallback stockage local (erreur Supabase auth):', dbErr.message);
        }
      }
      if (!authBundle) {
        if (!fs.existsSync(this.authFolder)) {
          fs.mkdirSync(this.authFolder, { recursive: true });
        }
        authBundle = await useMultiFileAuthState(this.authFolder);
        this.authStorageMode = 'local';
      }

      const { state, saveCreds } = authBundle;
      const { version } = await fetchLatestWaWebVersion({}).catch(() => ({ version: [2, 3000, 1057620564] }));

      this.sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'warn' }),
        printQRInTerminal: false,
        browser: ['MaberrCOD Pro', 'Chrome', '1.0.0'],
        markOnlineOnConnect: false,
        syncFullHistory: false,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000
      });

      this.sock.ev.on('creds.update', saveCreds);

      this.sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            this.qrCode = await QRCode.toDataURL(qr, { margin: 2, scale: 6 });
            this.status = 'SCAN_QR';
            console.log('📱 [WhatsApp Local] Nouveau QR Code prêt à être scanné dans les Paramètres.');
          } catch (err) {
            console.error('[WhatsApp Local] Erreur conversion QR code:', err.message);
          }
        }

        if (connection === 'close') {
          const statusCode = (lastDisconnect?.error)?.output?.statusCode;
          const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
          console.log(`🔌 [WhatsApp Local] Connexion fermée (statut: ${statusCode}). Reconnexion autorisée: ${shouldReconnect}`);

          this.status = 'DISCONNECTED';
          this.phoneNumber = null;
          this.qrCode = null;

          if (statusCode === DisconnectReason.loggedOut) {
            this.clearAuth();
          } else if (shouldReconnect && this.reconnectAttempts < this.maxReconnectAttempts) {
            this.reconnectAttempts++;
            setTimeout(() => this.connect(), 5000);
          }
        } else if (connection === 'open') {
          this.status = 'CONNECTED';
          this.reconnectAttempts = 0;
          this.qrCode = null;
          const userJid = this.sock.user?.id || '';
          this.phoneNumber = userJid.split(':')[0] || userJid.split('@')[0];
          console.log(`✅ [WhatsApp Local] Connecté avec succès ! Numéro WhatsApp: +${this.phoneNumber}`);
          // Try to resolve group JID after connection
          setTimeout(() => this.refreshLeadsGroupJid(), 5000);
        }
      });

      // ── Incoming messages listener ──────────────────────────────────────
      this.sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' && type !== 'append') return;
        const nowSec = Math.floor(Date.now() / 1000);
        for (const msg of messages) {
          const msgId = msg.key?.id;
          if (!msgId) continue;
          if (this.botSentIds.has(msgId) || this.processedMsgIds.has(msgId)) continue;

          const jid = msg.key?.remoteJid || '';
          const ts = Number(msg.messageTimestamp) || 0;

          // For 'append' (history/self-sync on connect), catch up messages from last 2 hours (7200s)
          if (type === 'append') {
            if (ts > 0 && nowSec - ts > 7200) continue;
          }

          this._markProcessed(msgId);

          if (jid.endsWith('@g.us')) {
            console.log(`🔍 [WA Upsert] type=${type} jid=${jid} target=${this.leadsGroupJid} fromMe=${msg.key?.fromMe}`);
          }
          await this._handleIncomingMessage(msg);
        }
      });

    } catch (err) {
      console.error('❌ [WhatsApp Local] Erreur initialisation Baileys:', err.message);
      this.status = 'DISCONNECTED';
    } finally {
      this.isConnecting = false;
    }
  }

  /**
   * Handle any incoming WhatsApp message
   */
  async _handleIncomingMessage(msg) {
    try {
      const jid = msg.key.remoteJid || '';
      const isGroup = jid.endsWith('@g.us');
      if (!isGroup) return; // only handle group messages

      // Check if this message is from the configured leads group
      if (!this.leadsGroupJid) {
        await this.refreshLeadsGroupJid();
      }
      if (!this.leadsGroupJid || jid !== this.leadsGroupJid) return;

      const rawMsg =
        msg.message?.ephemeralMessage?.message ||
        msg.message?.viewOnceMessage?.message ||
        msg.message?.viewOnceMessageV2?.message ||
        msg.message?.editedMessage?.message ||
        msg.message;

      const text =
        rawMsg?.conversation ||
        rawMsg?.extendedTextMessage?.text ||
        rawMsg?.imageMessage?.caption ||
        rawMsg?.videoMessage?.caption ||
        '';

      if (!text || text.trim().length < 5) return;
      if (text.includes('Lead enregistré!') || text.includes('DOUBLON DÉTECTÉ')) return;

      console.log(`📩 [Leads Group] Message reçu: "${text.substring(0, 80)}..."`);

      // Call the callback set by index.js to parse + save the lead
      if (typeof this.onLeadParsed === 'function') {
        await this.onLeadParsed(text, jid, msg);
      }
    } catch (err) {
      console.error('❌ [WhatsApp Local] Erreur traitement message groupe:', err.message);
    }
  }

  /**
   * Find and cache the JID of the configured leads group by name
   */
  async refreshLeadsGroupJid(groupName) {
    if (this.status !== 'CONNECTED' || !this.sock) return null;
    try {
      const groups = await this.sock.groupFetchAllParticipating();
      const groupsArr = Object.values(groups);
      
      // If groupName provided, search by it; otherwise use stored name
      const targetName = groupName || this._leadsGroupName;
      if (!targetName) return null;

      const found = groupsArr.find(g =>
        g.subject && g.subject.trim().toLowerCase() === targetName.trim().toLowerCase()
      );

      if (found) {
        this.leadsGroupJid = found.id;
        this._leadsGroupName = targetName;
        console.log(`✅ [WhatsApp Local] Groupe leads trouvé: "${found.subject}" → ${found.id}`);
        return found.id;
      } else {
        console.warn(`⚠️ [WhatsApp Local] Groupe "${targetName}" non trouvé parmi ${groupsArr.length} groupes.`);
        // Log available groups to help user
        groupsArr.forEach(g => console.log(`   - "${g.subject}" (${g.id})`));
        return null;
      }
    } catch (err) {
      console.error('❌ [WhatsApp Local] Erreur récupération groupes:', err.message);
      return null;
    }
  }

  /**
   * Get list of all WhatsApp groups (for UI display)
   */
  async getGroups() {
    if (this.status !== 'CONNECTED' || !this.sock) return [];
    try {
      const groups = await this.sock.groupFetchAllParticipating();
      return Object.values(groups).map(g => ({
        jid: g.id,
        name: g.subject || g.id,
        participants: g.participants?.length || 0
      }));
    } catch (err) {
      console.error('❌ [WhatsApp Local] Erreur liste groupes:', err.message);
      return [];
    }
  }

  /**
   * Disconnect and clear local session
   */
  async disconnect() {
    try {
      if (this.sock) {
        await this.sock.logout().catch(() => {});
        this.sock.end();
      }
    } catch (e) {}
    this.clearAuth();
    this.status = 'DISCONNECTED';
    this.phoneNumber = null;
    this.qrCode = null;
    this.sock = null;
    return { success: true, message: 'Déconnecté avec succès.' };
  }

  clearAuth() {
    if (this.prisma) {
      clearSupabaseAuthState(this.prisma, this.storeId).catch(() => {});
    }
    try {
      if (fs.existsSync(this.authFolder)) {
        fs.rmSync(this.authFolder, { recursive: true, force: true });
      }
    } catch (e) {
      console.error('[WhatsApp Local] Erreur nettoyage auth:', e.message);
    }
  }

  /**
   * Send WhatsApp message to a recipient
   */
  async sendMessage(phone, message) {
    if (!phone) {
      return { success: false, message: 'Numéro de téléphone manquant.' };
    }

    const formatted = this.formatPhone(phone);
    if (!formatted || formatted.length < 11) {
      return { success: false, message: `Numéro de téléphone invalide: ${phone}` };
    }

    if (this.status !== 'CONNECTED' || !this.sock) {
      return {
        success: false,
        notConnected: true,
        message: 'WhatsApp Local non connecté. Veuillez scanner le QR Code dans les Paramètres (Onglet WhatsApp).'
      };
    }

    try {
      console.log(`[WhatsApp Local] Vérification numéro ${formatted}...`);
      let targetJid = `${formatted}@s.whatsapp.net`;

      // Vérifier si le numéro existe sur WhatsApp pour obtenir le JID exact
      try {
        const checkResults = await this.sock.onWhatsApp(formatted);
        if (checkResults && checkResults.length > 0 && checkResults[0].exists) {
          targetJid = checkResults[0].jid;
          console.log(`[WhatsApp Local] Numéro validé sur WhatsApp: ${targetJid}`);
        } else {
          console.warn(`[WhatsApp Local] Attention: ${formatted} n'a pas été trouvé sur WhatsApp.`);
        }
      } catch (checkErr) {
        console.warn(`[WhatsApp Local] Impossible de vérifier onWhatsApp:`, checkErr.message);
      }

      console.log(`[WhatsApp Local] Envoi du message à ${targetJid}...`);
      const res = await this.sock.sendMessage(targetJid, { text: message });
      console.log(`[WhatsApp Local] Message envoyé avec succès à ${targetJid}:`, res?.key?.id);

      return {
        success: true,
        message: `Message WhatsApp envoyé avec succès à +${formatted}`,
        key: res?.key
      };
    } catch (err) {
      console.error(`[WhatsApp Local] Erreur envoi à ${formatted}:`, err);
      return {
        success: false,
        message: `Erreur d'envoi WhatsApp: ${err.message}`
      };
    }
  }

  /**
   * Resolve template message for a given confirmation/status key
   */
  resolveTemplateMessage(settings, etat, name, product, codeSuivi = '') {
    const templates = (settings && settings.whatsappTemplates) || {};
    const key = etat === 'Valider' ? (templates['Valider'] ? 'Valider' : 'Commande Validee') : etat;
    let template = templates[key];

    if (!template) {
      const defaults = {
        'Pas de reponse 1': "Salam {nom}, 3andna commande dyalek ({produit}) mazal mab9atch confirmé. Momkin tjawbna bach nkamlo l'livraison? Chokran 🙏",
        'Pas de reponse 2': "Salam {nom}, hada 2ème rappel bach nkonfirmiw commande dyalek ({produit}). Ila mabghitich, 3afak 3lemna bach nlghiwha.",
        'Pas de reponse 3': "Salam {nom}, hada akhir rappel dyal commande ({produit}). Ila matjawabnach, ghadi ntlgho commande automatiquement.",
        'Att de répondre': "السلام عليكم {nom} 👋\nبخصوص الطلب ديالكم ({produit})، واش مازال مهتمين به؟\nإلا كنتو باغين تأكدو الطلب، جاوبونا باش نوجده ليكم . شكراً على ثقتكم 🙏",
        'Commande Validee': "Salam {nom}, commande dyalek ({produit}) tvalidat o hiya db f tri9 m3a livreur Maberr. Numéro de suivi: {code}. Chokran bzaf!",
        'Valider': "Salam {nom}, commande dyalek ({produit}) tvalidat o hiya db f tri9 m3a livreur Maberr. Numéro de suivi: {code}. Chokran bzaf!",
        'Annuler': "Salam {nom}, t-annulat commande dyalek ({produit}). Ila bghiti t-3awed t-commander wla 3andek ay istifsar, merhba bik f ay we9t! 🙏"
      };
      template = defaults[key] || defaults[etat];
    }

    if (!template) return null;

    return template
      .replace(/{nom}/g, name || 'client')
      .replace(/{produit}/g, product || 'votre commande')
      .replace(/{code}/g, codeSuivi || '');
  }

  /**
   * Send template reminder ('Pas de reponse 1/2/3', 'Commande Validee', 'Valider', 'Annuler')
   */
  async sendReminder(settings, phone, name, product, etat, codeSuivi = '') {
    const message = this.resolveTemplateMessage(settings, etat, name, product, codeSuivi);
    if (!message) {
      return { success: false, message: `Aucun modèle WhatsApp configuré pour: "${etat}"` };
    }

    return await this.sendMessage(phone, message);
  }
}

module.exports = new LocalWhatsAppService();


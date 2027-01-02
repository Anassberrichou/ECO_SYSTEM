const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./db');
const maberrService = require('./services/maberrService');
const forcelogService = require('./services/forcelogService');
const metaAdsService = require('./services/metaAdsService');
const versionHistoryService = require('./services/versionHistoryService');
const whatsappService = require('./services/whatsappService');
const webhookService = require('./services/webhookService');
const googleSheetSyncService = require('./services/googleSheetSyncService');
const sheetQueueWorker = require('./services/sheetQueueWorker');
const {
  MABERR_STATUS_LABELS,
  MABERR_STATUS_COLORS,
  MABERR_STATUS_MESSAGES,
  normalizeMaberrStatus,
  FINAL_STATUSES,
  MABERR_CITIES
} = require('./constants');

process.on('uncaughtException', (err) => {
  console.error('⚠️ Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('⚠️ Unhandled Rejection at:', promise, 'reason:', reason);
});

const app = express();
const PORT = process.env.PORT || 5000;
const crypto = require('crypto');

// Initialiser le WhatsApp Gateway Local (Baileys) au démarrage
whatsappService.local.init().catch(e => console.error('Error initializing Local WhatsApp:', e));

// ─── LEADS GROUP PARSER HOOK ──────────────────────────────────────────────
const { parseLeadMessage } = require('./services/leadParser');

// Helper: Auto-detect which Agent sent a Lead in WhatsApp Group
// Priority: 1) Sender WhatsApp Phone -> 2) Explicit "agent:" or WhatsApp pushName -> 3) Only 1 active agent -> 4) Non assigné
function resolveWhatsAppLeadAgent(msg, text, dbInstance, parsedProduct = '') {
  try {
    const users = typeof dbInstance.getUsers === 'function' ? dbInstance.getUsers(false) : [];
    const activeAgents = users.filter(u => u.role !== 'admin' && u.statut !== 'Inactif');
    const allActiveUsers = users.filter(u => u.statut !== 'Inactif');

    const last9 = (raw) => {
      const d = String(raw || '').replace(/\D/g, '');
      return d.length >= 9 ? d.slice(-9) : d;
    };
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

    // 1. Match by sender WhatsApp phone number (participantAlt or participant)
    const senderJids = [msg?.key?.participantAlt, msg?.key?.participant, msg?.participant].filter(Boolean);
    for (const jid of senderJids) {
      if (String(jid).endsWith('@lid')) continue;
      const sender9 = last9(String(jid).split('@')[0]);
      if (sender9.length === 9) {
        const match = allActiveUsers.find(u => u.telephone && last9(u.telephone) === sender9);
        if (match) return match.nom || match.username;
      }
    }

    // 2a. Explicit "agent: Name" inside message text
    const explicitMatch = String(text || '').match(/agent\s*[:=-]\s*([^\n,;]+)/i);
    if (explicitMatch && explicitMatch[1]) {
      const wanted = norm(explicitMatch[1]);
      const found = allActiveUsers.find(u => {
        const n = norm(u.nom);
        const un = norm(u.username);
        return n === wanted || un === wanted || (n && wanted.includes(n)) || (un && wanted.includes(un));
      });
      if (found) return found.nom || found.username;
      return explicitMatch[1].trim();
    }

    // 2b. Match by WhatsApp sender profile name (pushName)
    const pushName = norm(msg?.pushName || '');
    if (pushName.length >= 2) {
      const found = allActiveUsers.find(u => {
        const n = norm(u.nom);
        const un = norm(u.username);
        const first = n.split(' ')[0];
        return (n && (pushName === n || pushName.includes(n) || n.includes(pushName)))
          || (un && (pushName === un || pushName.includes(un)))
          || (first && first.length >= 3 && pushName.includes(first));
      });
      if (found) return found.nom || found.username;
    }

    // 2c. Product-based routing: if ONLY 1 active agent is explicitly assigned to this product
    const normProd = norm(parsedProduct);
    if (normProd) {
      const prodAgents = activeAgents.filter(u =>
        Array.isArray(u.allowedProducts) &&
        u.allowedProducts.some(p => {
          const np = norm(p);
          return np && (np === normProd || normProd.includes(np) || np.includes(normProd));
        })
      );
      if (prodAgents.length === 1) {
        return prodAgents[0].nom || prodAgents[0].username;
      }
    }

    // 3. Single Active Agent Rule: if ONLY 1 non-admin agent is active, attribute automatically to them!
    if (activeAgents.length === 1) {
      return activeAgents[0].nom || activeAgents[0].username;
    }

    return 'Non assigné';
  } catch (e) {
    console.error('⚠️ [Leads Parser] Agent resolve error:', e.message);
    return 'Non assigné';
  }
}

// Set the callback on localWhatsAppService — called on every group message
whatsappService.local.onLeadParsed = async (text, groupJid, msg) => {
  try {
    if (typeof db.init === 'function' && db.initialized === false) {
      await db.init();
    }
    const settings = db.getSettings();
    const inventory = db.data.inventory || [];
    const products = typeof db.getProducts === 'function' ? db.getProducts() : (db.data.products || []);
    const combinedCatalog = [
      ...inventory,
      ...products.map(p => ({ produit: p.nom, prixVente: p.prixVente, prefix: p.prefix }))
    ];

    const parsed = parseLeadMessage(text, combinedCatalog);
    if (!parsed || !parsed.telephone) {
      console.log('⚠️ [Leads Parser] Message ignoré (pas de téléphone détecté)');
      return;
    }

    const detectedAgent = resolveWhatsAppLeadAgent(msg, text, db, parsed.produit);

    // Build lead object
    const today = new Date();
    const dateStr = `${String(today.getDate()).padStart(2,'0')}/${String(today.getMonth()+1).padStart(2,'0')}/${today.getFullYear()}`;
    
    const leadData = {
      nom: parsed.nom,
      telephone: parsed.telephone,
      ville: parsed.ville,
      adresse: parsed.adresse || parsed.ville,
      produit: parsed.produit,
      variante: parsed.variante,
      prix: parsed.prix,
      commentaire: parsed.commentaire || '',
      source: 'WhatsApp Groupe',
      agent: detectedAgent,
      date: dateStr,
      confirmation: 'Réserve',
    };

    const lead = db.addLead(leadData);
    console.log(`✅ [Leads Parser] Lead créé: ${lead.nom} - ${lead.produit} - ${lead.ville} - ${lead.prix} DH (Agent: ${lead.agent})`);

    // Sync to Google Sheet
    googleSheetSyncService.syncLead(lead).catch(e =>
      console.error('❌ [Leads Parser] Erreur sync Google Sheet:', e.message)
    );

    // Send confirmation to group (with duplicate warning + attributed Agent)
    const agentLine = lead.agent && lead.agent !== 'Non assigné' ? `\n🎧 Agent: *${lead.agent}*` : '';
    let confirmMsg = `✅ Lead enregistré!\n👤 *${lead.nom}*\n📱 ${lead.telephone}\n📦 ${lead.produit}${lead.variante ? ' - ' + lead.variante : ''}\n📍 ${lead.ville}\n💰 *${lead.prix} DH*${agentLine}`;
    if (lead.isDuplicate) {
      confirmMsg = `⚠️ *ATTENTION : DOUBLON DÉTECTÉ (<48h)*\n${lead.duplicateReason || 'Ce client a déjà commandé récemment.'}\n\n` + confirmMsg;
    }
    
    if (whatsappService.local.sock && whatsappService.local.status === 'CONNECTED') {
      const sent = await whatsappService.local.sock.sendMessage(groupJid, { text: confirmMsg });
      if (sent?.key?.id && whatsappService.local.botSentIds) {
        whatsappService.local.botSentIds.add(sent.key.id);
      }
    }

  } catch (err) {
    console.error('❌ [Leads Parser] Erreur:', err.message);
  }
};

// After WhatsApp connects, resolve the leads group JID from settings
(async () => {
  // Wait a bit for WhatsApp to connect
  await new Promise(r => setTimeout(r, 8000));
  const settings = db.getSettings();
  if (settings.leadsGroupName && whatsappService.local.status === 'CONNECTED') {
    await whatsappService.local.refreshLeadsGroupJid(settings.leadsGroupName);
  }
})();

// ─── AUTO WHATSAPP ON STATUS CHANGE ──────────────────────────
async function sendStatusWhatsApp(order, newStatus) {
  try {
    const settings = db.getSettings();
    // STOP AUTO WHATSAPP ON STATUS: Do not send unless explicitly enabled
    if (settings.autoWhatsAppOnStatus !== true) {
      return;
    }

    // 🛡️ SÉCURITÉ 1: Ne JAMAIS envoyer de message aux anciennes commandes (plus de 3 jours)
    if (order.createdAt || order.date) {
      const parsedTime = new Date(order.createdAt || order.date).getTime();
      if (!isNaN(parsedTime)) {
        const daysOld = (Date.now() - parsedTime) / (1000 * 60 * 60 * 24);
        if (daysOld > 3) {
          console.log(`🛡️ [Auto-WA] Ignoré car ancienne commande (${Math.round(daysOld)}j): ${order.codeSuivi}`);
          return;
        }
      }
    }

    // 🛡️ SÉCURITÉ 2: Ne jamais envoyer pour les statuts finaux anciens (Annulé, Retourné, Livré)
    const normalized = normalizeMaberrStatus(newStatus);
    if (['CANCELED', 'CANCELED_BY_VENDEUR', 'RETURNED', 'REFUSE'].includes(normalized)) {
      console.log(`🛡️ [Auto-WA] Ignoré car statut d'annulation/retour: ${order.codeSuivi}`);
      return;
    }

    // Check if there's a custom message in settings first, then fallback to default
    const customMessages = settings.statusWhatsAppMessages || {};
    const messageTemplate = customMessages[newStatus] || customMessages[normalized] || MABERR_STATUS_MESSAGES[normalized] || MABERR_STATUS_MESSAGES[newStatus];

    if (!messageTemplate) {
      console.log(`ℹ️ [Auto-WA] Pas de message configuré pour statut: ${newStatus} (normalisé: ${normalized})`);
      return;
    }

    const phone = order.telephone;
    if (!phone) {
      console.log(`⚠️ [Auto-WA] Pas de téléphone pour commande ${order.codeSuivi}`);
      return;
    }

    // Replace template variables
    const message = messageTemplate
      .replace(/\{nom\}/g, order.destinataire || 'Client')
      .replace(/\{produit\}/g, order.marchandise || 'votre commande')
      .replace(/\{code\}/g, order.codeSuivi || '')
      .replace(/\{ville\}/g, order.ville || '')
      .replace(/\{prix\}/g, String(order.prix || order.montantCOD || ''));

    const result = await whatsappService.sendMessage(phone, message, settings);

    if (result.success) {
      console.log(`✅ [Auto-WA] Message envoyé pour ${order.codeSuivi} → ${newStatus} (${phone})`);
      db.logAction("AUTO_WA_STATUS", `WhatsApp auto envoyé: ${order.codeSuivi} → ${newStatus} → ${phone}`);
    } else {
      console.error(`❌ [Auto-WA] Échec envoi ${order.codeSuivi}: ${result.message || result.error || 'unknown'}`);
    }
  } catch (err) {
    console.error(`❌ [Auto-WA] Erreur pour ${order.codeSuivi}:`, err.message);
  }
}

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// ─── SIGNED TOKENS, RATE LIMIT & AUTHENTICATION MIDDLEWARES ──
const TOKEN_SECRET = crypto
  .createHash('sha256')
  .update(process.env.AUTH_SECRET || process.env.DATABASE_URL || 'maberr_cod_pro_fallback_secret')
  .digest();
const revokedTokens = new Set();
const loginAttempts = new Map(); // ip -> { count, resetAt }

function getPasswordFingerprint(userId) {
  const raw = typeof db._getRawUserById === 'function' ? db._getRawUserById(userId) : null;
  if (!raw || !raw.password) return '';
  return crypto.createHash('sha256').update(String(raw.password)).digest('hex').slice(0, 16);
}

function createSession(user) {
  const payload = {
    userId: user.id,
    username: user.username,
    role: user.role,
    nom: user.nom,
    pv: getPasswordFingerprint(user.id),
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000 // 7 days
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `mbt_${body}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || !token.startsWith('mbt_') || revokedTokens.has(token)) return null;
  const parts = token.slice(4).split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.userId || !payload.exp || Date.now() > payload.exp) return null;

    // Live DB check: reject deleted, deactivated, or password-changed accounts immediately
    const liveUser = db.getUserById(payload.userId);
    if (!liveUser || liveUser.statut === 'Inactif') return null;
    if (payload.pv && getPasswordFingerprint(payload.userId) !== payload.pv) return null;

    return {
      id: liveUser.id,
      userId: liveUser.id,
      username: liveUser.username,
      role: liveUser.role,
      nom: liveUser.nom,
      telephone: liveUser.telephone || '',
      allowedProducts: Array.isArray(liveUser.allowedProducts) ? liveUser.allowedProducts : []
    };
  } catch {
    return null;
  }
}

function optionalAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  const session = verifySessionToken(token);
  if (session) req.user = session;
  next();
}

function getActorName(req) {
  try {
    if (req?.user) return req.user.nom || req.user.username || 'admin';
    const authHeader = req?.headers?.['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (token) {
      const s = verifySessionToken(token);
      if (s) return s.nom || s.username || 'admin';
    }
  } catch {}
  return 'admin';
}

function getAllowedProductsForReq(req) {
  try {
    const authHeader = req?.headers?.['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return null;
    const session = verifySessionToken(token);
    if (!session || session.role === 'admin') return null;
    const uid = session.userId || session.id;
    const perms = db.getSettings()?.agentAllowedProducts || {};
    const list = Array.isArray(session.allowedProducts) && session.allowedProducts.length > 0
      ? session.allowedProducts
      : perms[uid];
    if (!Array.isArray(list) || list.length === 0) return null;
    return list.map(p => String(p || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()).filter(Boolean);
  } catch {
    return null;
  }
}

function matchesAllowedProducts(productName, allowedLower) {
  if (!allowedLower || allowedLower.length === 0) return true;
  const normP = String(productName || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  if (!normP) return false;
  return allowedLower.some(a => normP === a || normP.includes(a) || a.includes(normP));
}

function requireAuth(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentification requise.' });
  }
  const session = verifySessionToken(token);
  if (!session) {
    return res.status(401).json({ success: false, message: 'Session expirée ou compte désactivé. Veuillez vous reconnecter.' });
  }
  req.user = session;
  next();
}

function requireAdmin(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentification requise.' });
  }
  const session = verifySessionToken(token);
  if (!session) {
    return res.status(401).json({ success: false, message: 'Session expirée.' });
  }
  if (session.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Accès interdit: Réservé à l\'administrateur.' });
  }
  req.user = session;
  next();
}

app.use(optionalAuth);

// ─── AUTHENTICATION ROUTES ──────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  try {
    const ip = req.ip || req.headers['x-forwarded-for'] || 'local';
    const now = Date.now();
    const entry = loginAttempts.get(ip);
    if (entry && entry.resetAt > now && entry.count >= 10) {
      return res.status(429).json({
        success: false,
        message: 'Trop de tentatives échouées. Réessayez dans 15 minutes.'
      });
    }

    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Nom d\'utilisateur et mot de passe requis.' });
    }
    const user = db.authenticate(username, password);
    if (!user) {
      const nextCount = entry && entry.resetAt > now ? entry.count + 1 : 1;
      loginAttempts.set(ip, { count: nextCount, resetAt: now + 15 * 60 * 1000 });
      return res.status(401).json({ success: false, message: 'Identifiant ou mot de passe incorrect (ou compte désactivé).' });
    }
    loginAttempts.delete(ip);
    const token = createSession(user);
    db.logAction("AUTH_LOGIN", `Connexion réussie: ${user.username} (${user.role === 'admin' ? '👑 Admin' : '🎧 Agent'})`);
    res.json({ success: true, token, user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = db.getUserById(req.user.userId);
  if (!user) {
    return res.status(404).json({ success: false, message: 'Utilisateur introuvable.' });
  }
  res.json({ success: true, user });
});

app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (token) revokedTokens.add(token);
  res.json({ success: true, message: 'Déconnecté avec succès.' });
});

// ─── USER ACCOUNTS MANAGEMENT ───────────────────────────────
app.get('/api/users', requireAdmin, (req, res) => {
  res.json({ success: true, data: db.getUsers(true) });
});

app.post('/api/users', requireAdmin, (req, res) => {
  try {
    const newUser = db.addUser(req.body);
    res.status(201).json({ success: true, data: newUser });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.put('/api/users/:id', requireAuth, (req, res) => {
  try {
    if (req.user.role !== 'admin' && req.user.userId !== req.params.id) {
      return res.status(403).json({ success: false, message: 'Action non autorisée.' });
    }
    const updated = db.updateUser(req.params.id, req.body);
    if (!updated) return res.status(404).json({ success: false, message: 'Utilisateur introuvable.' });
    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.delete('/api/users/:id', requireAdmin, (req, res) => {
  try {
    const ok = db.deleteUser(req.params.id);
    res.json({ success: ok });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ─── REAL-TIME LIVE EVENTS (SSE) ────────────────────────────
const sseClients = new Set();
let sseBroadcastTimer = null;

function broadcastLiveUpdate(entity = 'all') {
  if (sseClients.size === 0) return;
  if (sseBroadcastTimer) clearTimeout(sseBroadcastTimer);
  sseBroadcastTimer = setTimeout(() => {
    const payload = `data: ${JSON.stringify({ type: 'update', entity, ts: Date.now() })}\n\n`;
    for (const res of sseClients) {
      try { res.write(payload); } catch { sseClients.delete(res); }
    }
  }, 250);
}

if (typeof db.onChange === 'function') {
  db.onChange((entity) => broadcastLiveUpdate(entity));
}

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);

  sseClients.add(res);
  const keepAlive = setInterval(() => {
    try { res.write(': ping\n\n'); } catch { clearInterval(keepAlive); sseClients.delete(res); }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(res);
  });
});

// ─── DASHBOARD & METADATA ───────────────────────────────────
app.get('/api/dashboard', (req, res) => {
  try {
    const stats = db.getDashboardStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/cities', (req, res) => {
  res.json({ success: true, count: MABERR_CITIES.length, data: MABERR_CITIES });
});

app.get('/api/statuses', (req, res) => {
  res.json({
    success: true,
    labels: MABERR_STATUS_LABELS,
    colors: MABERR_STATUS_COLORS,
    finalStatuses: FINAL_STATUSES
  });
});

// ─── LEADS ROUTES ───────────────────────────────────────────
app.get('/api/leads', (req, res) => {
  const allowed = getAllowedProductsForReq(req);
  let leads = db.getLeads();
  if (allowed) leads = leads.filter(l => matchesAllowedProducts(l.produit, allowed));
  res.json({ success: true, data: leads });
});

app.post('/api/leads', (req, res) => {
  try {
    const lead = db.addLead(req.body);
    // Background sync to Google Sheet
    googleSheetSyncService.syncLead(lead).catch(e => console.error('Sheet Sync Lead Error:', e.message));
    res.status(201).json({ success: true, data: lead });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

async function sendOrderToCarrier(order, settings) {
  const carrier = (order.transporteur || settings.defaultTransporteur || 'maberr').toLowerCase();
  if (carrier === 'forcelog') {
    return { carrier: 'forcelog', ...(await forcelogService.sendParcel(order, settings)) };
  }
  return { carrier: 'maberr', ...(await maberrService.sendParcel(order, settings)) };
}

async function autoSendConvertedOrderToMaberr(conversionResult, settings) {
  if (!conversionResult?.order) return null;
  if (settings.autoSendMaberrOnValidate === false) return null;

  const order = conversionResult.order;
  if (order.maberrSent) return { success: true, code: order.codeSuivi, alreadySent: true };

  const carrierRes = await sendOrderToCarrier(order, settings);
  const carrierLabel = carrierRes.carrier === 'forcelog' ? 'Forcelog' : 'Maberr';
  if (carrierRes.success) {
    const finalCode = carrierRes.code || order.codeSuivi;
    const updatedOrder = db.updateOrder(order.id, {
      codeSuivi: finalCode,
      transporteur: carrierRes.carrier,
      statut: "NEW_PARCEL",
      statutLabel: "🆕 En Attente",
      maberrSent: true,
      lastSync: new Date().toISOString()
    });
    if (conversionResult.lead && finalCode !== order.codeSuivi) {
      db.updateLead(conversionResult.lead.id, { orderCode: finalCode });
    }
    conversionResult.order = updatedOrder || { ...order, codeSuivi: finalCode, maberrSent: true };
    db.logAction("MABERR_SENT", `Colis ${finalCode} auto-expédié vers ${carrierLabel} lors de validation (${order.ville})`);
  } else {
    db.logAction("MABERR_ERROR", `Échec auto-envoi ${carrierLabel} pour ${order.codeSuivi}: ${carrierRes.message}`);
  }
  return carrierRes;
}

app.put('/api/leads/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const oldLead = db.getLeadById(id);
    if (!oldLead) return res.status(404).json({ success: false, message: "Lead introuvable" });

    const newValues = { ...req.body };
    // Auto-assign logged-in agent if lead was unassigned
    if ((!oldLead.agent || oldLead.agent === 'Non assigné') && !newValues.agent) {
      const authHeader = req.headers['authorization'];
      const token = authHeader && authHeader.split(' ')[1];
      const session = token ? verifySessionToken(token) : null;
      if (session && session.role !== 'admin') {
        newValues.agent = session.nom || session.username;
      }
    }
    const updatedLead = db.updateLead(id, newValues);

    versionHistoryService.recordRevision(db, {
      actor: getActorName(req),
      entity: 'lead',
      action: 'UPDATE',
      entityId: id,
      summary: `Modification Lead : ${oldLead.nom || oldLead.telephone || id}`,
      before: oldLead,
      after: updatedLead
    });

    // Background sync to Google Sheet (if enabled)
    googleSheetSyncService.updateLead(updatedLead).catch(e => console.error('Sheet Sync Lead Update Error:', e.message));

    // If db.updateLead performed a conversion, grab it and auto-send to Maberr
    const conversionResult = updatedLead.converted || null;
    const settings = db.getSettings();
    let maberrResult = null;
    if (conversionResult?.order) {
      maberrResult = await autoSendConvertedOrderToMaberr(conversionResult, settings);
    }

    // Automation 2: Auto WhatsApp message when Lead confirmation status changes
    let whatsappResult = null;
    const autoTriggers = ["Pas de reponse 1", "Pas de reponse 2", "Pas de reponse 3", "Att de répondre", "Valider", "Annuler"];
    const isLeadAutoWaEnabled = settings.autoWhatsAppOnLeadStatus !== false;

    if (isLeadAutoWaEnabled && newValues.confirmation && autoTriggers.includes(newValues.confirmation) && newValues.confirmation !== oldLead.confirmation) {
      const trackingCode = conversionResult?.order?.codeSuivi || updatedLead.orderCode || '';
      const templateKey = newValues.confirmation === 'Valider' ? 'Commande Validee' : newValues.confirmation;
      whatsappResult = await whatsappService.sendReminder(
        settings,
        updatedLead.telephone,
        updatedLead.nom,
        updatedLead.produit,
        templateKey,
        trackingCode
      );
      if (whatsappResult.success) {
        db.logAction("WHATSAPP_SENT", `Message WhatsApp auto (${newValues.confirmation}) envoyé à ${updatedLead.nom} (${updatedLead.telephone})`);
      } else {
        db.logAction("WHATSAPP_ERROR", `Échec WhatsApp auto (${newValues.confirmation}) pour ${updatedLead.nom}: ${whatsappResult.message}`);
      }
    }

    res.json({
      success: true,
      data: updatedLead,
      converted: conversionResult,
      maberr: maberrResult,
      whatsapp: whatsappResult
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/leads/:id', (req, res) => {
  const oldLead = db.getLeadById(req.params.id);
  const success = db.deleteLead(req.params.id);
  if (success && oldLead) {
    versionHistoryService.recordRevision(db, {
      actor: getActorName(req),
      entity: 'lead',
      action: 'DELETE',
      entityId: req.params.id,
      summary: `Suppression Lead : ${oldLead.nom || oldLead.telephone || req.params.id}`,
      before: oldLead,
      after: null
    });
  }
  res.json({ success });
});

app.post('/api/leads/:id/convert', async (req, res) => {
  try {
    const result = db.convertLeadToOrder(req.params.id);
    if (!result) return res.status(404).json({ success: false, message: "Lead introuvable ou erreur" });
    const settings = db.getSettings();
    const maberrResult = await autoSendConvertedOrderToMaberr(result, settings);

    if (result.order) {
      googleSheetSyncService.syncOrder(result.order).catch(e => console.error('Sheet Sync Order on Convert Error:', e.message));
    }
    if (result.lead) {
      googleSheetSyncService.updateLead(result.lead).catch(e => console.error('Sheet Sync Lead on Convert Error:', e.message));
    }
    res.json({ success: true, ...result, maberr: maberrResult });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/leads/:id/send-whatsapp', async (req, res) => {
  try {
    const lead = db.getLeadById(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: "Lead introuvable" });

    const { etat, customMessage } = req.body;
    const settings = db.getSettings();

    let result;
    if (customMessage) {
      result = await whatsappService.sendMessage(
        settings.greenApiInstanceId,
        settings.greenApiToken,
        lead.telephone,
        customMessage
      );
    } else {
      result = await whatsappService.sendReminder(
        settings,
        lead.telephone,
        lead.nom,
        lead.produit,
        etat || lead.confirmation || "Pas de reponse 1"
      );
    }

    if (result.success) {
      db.logAction("WHATSAPP_SENT", `WhatsApp envoyé à ${lead.nom}`);
    }
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── ORDERS ROUTES ──────────────────────────────────────────
app.get('/api/orders', (req, res) => {
  const allowed = getAllowedProductsForReq(req);
  let orders = db.getOrders();
  if (allowed) orders = orders.filter(o => matchesAllowedProducts(o.marchandise, allowed));
  res.json({ success: true, data: orders });
});

app.post('/api/orders', (req, res) => {
  try {
    const order = db.addOrder(req.body);
    // Background sync to Google Sheet
    googleSheetSyncService.syncOrder(order).catch(e => console.error('Sheet Sync Order Error:', e.message));
    res.status(201).json({ success: true, data: order });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.put('/api/orders/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const oldOrder = db.getOrderById(id);
    if (!oldOrder) return res.status(404).json({ success: false, message: "Commande introuvable" });

    const newValues = req.body;

    // ↩️ Si l'utilisateur remet une commande en "Réserve", la renvoyer dans Leads et la retirer de Commandes
    if (newValues.confirmation === 'Réserve' && oldOrder.confirmation !== 'Réserve') {
      const linkedLead = db.getLeads().find(
        l => l.convertedOrderId === id || (oldOrder.codeSuivi && l.orderCode === oldOrder.codeSuivi)
      );
      let lead;
      if (linkedLead) {
        lead = db.updateLead(linkedLead.id, {
          confirmation: 'Réserve',
          convertedOrderId: null,
          orderCode: null
        });
      } else {
        lead = db.addLead({
          date: oldOrder.date,
          nom: oldOrder.destinataire,
          telephone: oldOrder.telephone,
          ville: oldOrder.ville,
          adresse: oldOrder.adresse,
          produit: oldOrder.marchandise,
          variante: oldOrder.variante,
          quantite: oldOrder.quantite || 1,
          prix: oldOrder.prix || 0,
          commentaire: oldOrder.commentaire || '',
          source: 'Retour Commande',
          confirmation: 'Réserve'
        });
      }
      db.deleteOrder(id);
      versionHistoryService.recordRevision(db, {
        actor: getActorName(req),
        entity: 'order',
        action: 'ORDER_TO_LEAD',
        entityId: id,
        summary: `Commande ${oldOrder.codeSuivi || id} (${oldOrder.destinataire || ''}) remise en Réserve dans Leads`,
        before: { ...oldOrder },
        after: {
          movedToLeadId: lead?.id || null,
          wasExistingLead: Boolean(linkedLead),
          confirmation: 'Réserve'
        }
      });
      db.logAction('ORDER_TO_LEAD', `Commande ${oldOrder.codeSuivi || id} remise en Réserve dans Leads`);
      return res.json({ success: true, movedToLeads: true, lead });
    }

    const updatedOrder = db.updateOrder(id, newValues);

    versionHistoryService.recordRevision(db, {
      actor: getActorName(req),
      entity: 'order',
      action: 'UPDATE',
      entityId: id,
      summary: `Modification Commande ${oldOrder.codeSuivi || id} (${oldOrder.destinataire || ''})`,
      before: oldOrder,
      after: updatedOrder
    });

    // Background sync to Google Sheet
    googleSheetSyncService.updateOrderStatus(updatedOrder).catch(e => console.error('Sheet Sync Order Update Error:', e.message));

    // WhatsApp reminder for orders if status is 'Pas de reponse 1/2/3'
    let whatsappResult = null;
    const reminderTriggers = ["Pas de reponse 1", "Pas de reponse 2", "Pas de reponse 3"];
    if (reminderTriggers.includes(newValues.confirmation) && newValues.confirmation !== oldOrder.confirmation) {
      const settings = db.getSettings();
      whatsappResult = await whatsappService.sendReminder(
        settings,
        updatedOrder.telephone,
        updatedOrder.destinataire,
        updatedOrder.marchandise,
        newValues.confirmation
      );
    }

    // 🔔 Auto WhatsApp on Maberr status change (manual or API edit)
    if (newValues.statut && newValues.statut !== oldOrder.statut) {
      sendStatusWhatsApp(updatedOrder, newValues.statut).catch(e => console.error('Auto-WA manual update error:', e.message));
    }

    res.json({ success: true, data: updatedOrder, whatsapp: whatsappResult });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/orders/:id', (req, res) => {
  const oldOrder = db.getOrderById(req.params.id);
  const success = db.deleteOrder(req.params.id);
  if (success && oldOrder) {
    versionHistoryService.recordRevision(db, {
      actor: getActorName(req),
      entity: 'order',
      action: 'DELETE',
      entityId: req.params.id,
      summary: `Suppression Commande ${oldOrder.codeSuivi || req.params.id} (${oldOrder.destinataire || ''})`,
      before: oldOrder,
      after: null
    });
  }
  res.json({ success });
});

// Send single order to selected carrier (Maberr or Forcelog)
app.post('/api/orders/:id/send-maberr', async (req, res) => {
  try {
    let order = db.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Commande introuvable" });

    if (req.body?.transporteur) {
      order = db.updateOrder(order.id, { transporteur: req.body.transporteur });
    }

    const settings = db.getSettings();
    const result = await sendOrderToCarrier(order, settings);
    const carrierLabel = result.carrier === 'forcelog' ? 'Forcelog' : 'Maberr';

    if (result.success) {
      const updated = db.updateOrder(order.id, {
        codeSuivi: result.code || order.codeSuivi,
        transporteur: result.carrier,
        statut: "NEW_PARCEL",
        statutLabel: "🆕 En Attente",
        maberrSent: true,
        lastSync: new Date().toISOString(),
        trackingHistory: [
          ...(order.trackingHistory || []),
          { status: "NEW_PARCEL", label: "🆕 En Attente", date: new Date().toISOString() }
        ]
      });
      db.logAction("MABERR_SENT", `Colis ${updated.codeSuivi} expédié vers ${carrierLabel} (${updated.ville})`);
      googleSheetSyncService.updateOrderStatus(updated).catch(e => console.error('Sheet Sync Sent Error:', e.message));
      res.json({ success: true, data: updated, result });
    } else {
      db.logAction("MABERR_ERROR", `Échec envoi ${carrierLabel} colis ${order.codeSuivi}: ${result.message}`);
      res.status(400).json({ success: false, message: result.message, raw: result.raw });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Bulk send validated unsent orders to their selected carrier (Maberr / Forcelog)
app.post('/api/orders/bulk-send-maberr', async (req, res) => {
  try {
    const orders = db.getOrders();
    const settings = db.getSettings();

    const eligibleOrders = orders.filter(o => o.confirmation === 'Valider' && !o.maberrSent);

    let sent = 0;
    let errors = 0;
    const details = [];

    for (const order of eligibleOrders) {
      const result = await sendOrderToCarrier(order, settings);
      if (result.success) {
        db.updateOrder(order.id, {
          codeSuivi: result.code || order.codeSuivi,
          transporteur: result.carrier,
          statut: "NEW_PARCEL",
          statutLabel: "🆕 En Attente",
          maberrSent: true,
          lastSync: new Date().toISOString()
        });
        sent++;
        details.push({ id: order.id, code: result.code, carrier: result.carrier, status: "OK" });
      } else {
        errors++;
        details.push({ id: order.id, code: order.codeSuivi, carrier: result.carrier, status: "ERROR", error: result.message });
      }
      await new Promise(r => setTimeout(r, 300));
    }

    db.logAction("MABERR_BULK_SEND", `Envoi groupé: ${sent} envoyés, ${errors} erreurs.`);
    res.json({ success: true, sent, errors, total: eligibleOrders.length, details });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Helper: check if an order's status has been manually locked (e.g. confirmed "Reçu par client")
function isOrderStatusLocked(order) {
  return Array.isArray(order?.trackingHistory) && order.trackingHistory.some(h => h && h.locked === true);
}

// Confirm physical return receipt ("Reçu par client") and lock status permanently
app.post('/api/orders/:id/confirm-return-received', requireAdmin, (req, res) => {
  try {
    const order = db.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Commande introuvable.' });

    const now = new Date().toISOString();
    const history = Array.isArray(order.trackingHistory) ? [...order.trackingHistory] : [];
    const alreadyRestored = history.some(h => h && h.stockRestored === true);
    const wasAlreadyRecu = String(order.statut || '').toUpperCase() === 'RECU_PAR_CLIENT';

    // For historical imported orders (not deducted from live stockBase), explicitly add +qty back to Stock Restant once
    let restoredInfo = { restoredCount: 0, items: [] };
    if (order.importedFromSheet && !alreadyRestored && !wasAlreadyRecu && typeof db.restoreInventoryForOrder === 'function') {
      restoredInfo = db.restoreInventoryForOrder(order);
    }

    history.push({
      status: 'RECU_PAR_CLIENT',
      label: 'Reçu par client',
      date: now,
      locked: true,
      stockRestored: true,
      source: 'manual_confirm',
      by: req.user?.username || 'admin'
    });

    const updated = db.updateOrder(order.id, {
      statut: 'RECU_PAR_CLIENT',
      statutLabel: 'Reçu par client',
      lastSync: now,
      trackingHistory: history
    });

    db.logAction(
      'RETURN_CONFIRMED_LOCKED',
      `Retour confirmé "Reçu par client" & verrouillé 🔒 (${order.codeSuivi || order.id})${restoredInfo.restoredCount > 0 ? ` (+${restoredInfo.restoredCount} remis en stock)` : ''} par ${req.user?.username || 'admin'}`
    );

    res.json({ success: true, data: updated, stockRestored: restoredInfo });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Helper: normalize Moroccan phone for matching original delivered order on an Exchange
function normPhoneForMatch(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00212')) d = d.slice(5);
  else if (d.startsWith('212') && d.length >= 12) d = d.slice(3);
  if (d.length === 9 && /^[5-7]/.test(d)) d = '0' + d;
  return d;
}

function findOriginalOrderForExchange(exchangeOrder, allOrders) {
  const phone = normPhoneForMatch(exchangeOrder?.telephone);
  if (!phone) return null;
  const exTime = new Date(exchangeOrder.createdAt || exchangeOrder.date || Date.now()).getTime();
  const candidates = (allOrders || []).filter(o => {
    if (!o || o.id === exchangeOrder.id || o.echange) return false;
    if (normPhoneForMatch(o.telephone) !== phone) return false;
    const st = String(o.statut || '').toUpperCase();
    const lbl = String(o.statutLabel || '').toLowerCase();
    return st.includes('DELIVERED') || lbl.includes('livré') || lbl.includes('livre');
  });
  if (candidates.length === 0) return null;
  // Prefer most recent delivered order before this exchange
  candidates.sort((a, b) => new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime());
  return candidates.find(c => new Date(c.createdAt || c.date || 0).getTime() <= exTime) || candidates[0];
}

// Confirm receipt of an exchanged OLD item ("Échange récupéré") -> add OLD variant back to Stock Restant
app.post('/api/returns/exchange/:orderId/receive', requireAdmin, (req, res) => {
  try {
    const order = db.getOrderById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Commande introuvable.' });

    const history = Array.isArray(order.trackingHistory) ? [...order.trackingHistory] : [];
    if (history.some(h => h && h.source === 'exchange_received')) {
      return res.status(200).json({
        success: false,
        status: 'DUPLICATE',
        message: `Échange déjà récupéré et remis en stock (${order.codeSuivi}) !`,
        order
      });
    }

    const orig = findOriginalOrderForExchange(order, db.getOrders());
    const targetProd = String(req.body?.produit || orig?.marchandise || order.marchandise || '').trim();
    const targetVar = String(req.body?.variante || orig?.variante || order.variante || '').trim();
    const targetQty = Math.max(1, Number(req.body?.quantite || orig?.quantite || order.quantite) || 1);

    let restoredInfo = { restoredCount: 0, items: [] };
    if (typeof db.restoreInventoryForOrder === 'function') {
      restoredInfo = db.restoreInventoryForOrder(
        { marchandise: targetProd, variante: targetVar, quantite: targetQty },
        1
      );
    }

    const now = new Date().toISOString();
    history.push({
      status: 'EXCHANGE_RECEIVED',
      label: 'Échange récupéré',
      date: now,
      locked: true,
      stockRestored: true,
      importedStockAdded: true,
      restoredProduit: targetProd,
      restoredVariante: targetVar,
      restoredQty: targetQty,
      originalOrderCode: orig?.codeSuivi || '',
      source: 'exchange_received',
      by: req.user?.username || 'admin'
    });

    const updated = db.updateOrder(order.id, {
      lastSync: now,
      trackingHistory: history
    });

    db.logAction(
      'EXCHANGE_RECEIVED',
      `🔄 Échange récupéré (${order.codeSuivi}): ancienne pièce ${targetProd} (${targetVar}) +${targetQty} remise en stock par ${req.user?.username || 'admin'}`
    );

    res.json({
      success: true,
      status: 'SCANNED',
      isExchange: true,
      code: order.codeSuivi,
      qty: targetQty,
      restoredProduit: targetProd,
      restoredVariante: targetVar,
      order: updated,
      stockRestored: restoredInfo,
      message: `✅ ÉCHANGE ${order.codeSuivi} — Ancienne pièce ${targetProd} (${targetVar || 'Standard'}) ➜ +${targetQty} Stock Restant`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Scan a returned parcel barcode/QR code -> confirm "Reçu par client", lock status, return to Stock Restant
app.post('/api/returns/scan', requireAdmin, (req, res) => {
  try {
    const rawCode = String(req.body?.code || '').trim();
    if (!rawCode) {
      return res.status(400).json({ success: false, status: 'INVALID', message: 'Code-barres vide.' });
    }

    const cleanCode = rawCode.replace(/\s+/g, '');
    const lowerCode = cleanCode.toLowerCase();
    const orders = db.getOrders();

    // Match exact codeSuivi first, then fallback if barcode is a URL containing the codeSuivi
    let order = orders.find(o => String(o.codeSuivi || '').trim().toLowerCase() === lowerCode);
    if (!order) {
      order = orders.find(o => {
        const c = String(o.codeSuivi || '').trim().toLowerCase();
        return c.length >= 4 && lowerCode.includes(c);
      });
    }

    if (!order) {
      return res.status(404).json({
        success: false,
        status: 'NOT_FOUND',
        code: rawCode,
        message: `Colis "${rawCode}" introuvable dans les commandes.`
      });
    }

    const history = Array.isArray(order.trackingHistory) ? [...order.trackingHistory] : [];
    const alreadyPhysicallyConfirmed = history.some(
      h => h && (h.locked === true || h.stockRestored === true || h.source === 'return_scan' || h.source === 'manual_confirm')
    );

    if (alreadyPhysicallyConfirmed) {
      return res.status(200).json({
        success: false,
        status: 'DUPLICATE',
        code: order.codeSuivi,
        message: `Déjà scanné / déjà remis en stock (${order.codeSuivi}) !`,
        order
      });
    }

    const stUpper = String(order.statut || '').toUpperCase();
    const stLbl = String(order.statutLabel || '').toLowerCase();
    const isDelivered = stUpper === 'DELIVERED' || stLbl.includes('livré') || stLbl.includes('livre');

    // Special case: Delivered EXCHANGE parcel -> scanning it receives the OLD exchanged pair back into Stock Restant!
    if (isDelivered && order.echange) {
      const orig = findOriginalOrderForExchange(order, orders);
      const targetProd = String(orig?.marchandise || order.marchandise || '').trim();
      const targetVar = String(orig?.variante || order.variante || '').trim();
      const targetQty = Math.max(1, Number(orig?.quantite || order.quantite) || 1);

      let restoredInfo = { restoredCount: 0, items: [] };
      if (typeof db.restoreInventoryForOrder === 'function') {
        restoredInfo = db.restoreInventoryForOrder(
          { marchandise: targetProd, variante: targetVar, quantite: targetQty },
          1
        );
      }

      const now = new Date().toISOString();
      history.push({
        status: 'EXCHANGE_RECEIVED',
        label: 'Échange récupéré',
        date: now,
        locked: true,
        stockRestored: true,
        importedStockAdded: true,
        restoredProduit: targetProd,
        restoredVariante: targetVar,
        restoredQty: targetQty,
        originalOrderCode: orig?.codeSuivi || '',
        source: 'exchange_received',
        by: req.user?.username || 'admin'
      });

      const updated = db.updateOrder(order.id, {
        lastSync: now,
        trackingHistory: history
      });

      db.logAction(
        'EXCHANGE_SCANNED',
        `📷 Scan Échange: ${order.codeSuivi} — ancienne pièce ${targetProd} (${targetVar}) +${targetQty} remise en stock par ${req.user?.username || 'admin'}`
      );

      return res.json({
        success: true,
        status: 'SCANNED',
        isExchange: true,
        code: order.codeSuivi,
        qty: targetQty,
        restoredProduit: targetProd,
        restoredVariante: targetVar,
        order: updated,
        stockRestored: restoredInfo,
        message: `✅ ÉCHANGE ${order.codeSuivi} — Ancienne pièce ${targetProd} (${targetVar || 'Standard'}) ➜ +${targetQty} Stock Restant`
      });
    }

    if (isDelivered) {
      return res.status(400).json({
        success: false,
        status: 'ALREADY_DELIVERED',
        code: order.codeSuivi,
        message: `Attention : ${order.codeSuivi} est marqué "Livré" (pas un retour) !`,
        order
      });
    }

    const now = new Date().toISOString();
    const prevStatut = order.statut || 'RETURNED';
    const prevStatutLabel = order.statutLabel || prevStatut;

    let restoredInfo = { restoredCount: 0, items: [] };
    if (order.importedFromSheet && typeof db.restoreInventoryForOrder === 'function') {
      restoredInfo = db.restoreInventoryForOrder(order, 1);
    }

    history.push({
      status: 'RECU_PAR_CLIENT',
      label: 'Reçu par client',
      date: now,
      locked: true,
      stockRestored: true,
      importedStockAdded: restoredInfo.restoredCount > 0,
      prevStatut,
      prevStatutLabel,
      source: 'return_scan',
      by: req.user?.username || 'admin'
    });

    const updated = db.updateOrder(order.id, {
      statut: 'RECU_PAR_CLIENT',
      statutLabel: 'Reçu par client',
      lastSync: now,
      trackingHistory: history
    });

    db.logAction(
      'RETURN_SCANNED',
      `📷 Scan Retour: ${order.codeSuivi} (${order.marchandise || ''} ${order.variante || ''} x${order.quantite || 1}) remis en stock par ${req.user?.username || 'admin'}`
    );

    res.json({
      success: true,
      status: 'SCANNED',
      code: order.codeSuivi,
      qty: Number(order.quantite) || 1,
      order: updated,
      stockRestored: restoredInfo,
      message: `✅ ${order.codeSuivi} — ${order.marchandise || ''} (${order.variante || 'Standard'}) ➜ +${order.quantite || 1} Stock Restant`
    });
  } catch (err) {
    res.status(500).json({ success: false, status: 'ERROR', message: err.message });
  }
});

// Undo a scanned/confirmed return in case of mistake
app.post('/api/returns/scan/:orderId/undo', requireAdmin, (req, res) => {
  try {
    const order = db.getOrderById(req.params.orderId);
    if (!order) return res.status(404).json({ success: false, message: 'Commande introuvable.' });

    const history = Array.isArray(order.trackingHistory) ? [...order.trackingHistory] : [];
    const scanIdx = [...history].reverse().findIndex(
      h => h && (h.source === 'return_scan' || h.source === 'manual_confirm' || h.source === 'exchange_received')
    );
    if (scanIdx === -1) {
      return res.status(400).json({ success: false, message: 'Aucun scan à annuler pour cette commande.' });
    }
    const realIdx = history.length - 1 - scanIdx;
    const scanEntry = history[realIdx];

    // Special undo for exchange_received: deduct the restored OLD item and keep order DELIVERED
    if (scanEntry.source === 'exchange_received') {
      if (typeof db.restoreInventoryForOrder === 'function') {
        db.restoreInventoryForOrder(
          {
            marchandise: scanEntry.restoredProduit || order.marchandise,
            variante: scanEntry.restoredVariante || order.variante,
            quantite: scanEntry.restoredQty || order.quantite || 1
          },
          -1
        );
      }
      history.splice(realIdx, 1);
      const updated = db.updateOrder(order.id, {
        lastSync: new Date().toISOString(),
        trackingHistory: history
      });
      db.logAction('EXCHANGE_SCAN_UNDONE', `↩️ Annulation réception échange: ${order.codeSuivi} par ${req.user?.username || 'admin'}`);
      return res.json({ success: true, data: updated, message: `Réception d'échange annulée pour ${order.codeSuivi}.` });
    }

    // If imported stock was explicitly incremented on scan, subtract it back
    if (scanEntry.importedStockAdded && typeof db.restoreInventoryForOrder === 'function') {
      db.restoreInventoryForOrder(order, -1);
    }

    history.splice(realIdx, 1);
    const prevStatut = scanEntry.prevStatut || 'EXPEDIER_VERS_CLIENT';
    const prevStatutLabel = scanEntry.prevStatutLabel || 'Expédier vers client';

    const updated = db.updateOrder(order.id, {
      statut: prevStatut,
      statutLabel: prevStatutLabel,
      lastSync: new Date().toISOString(),
      trackingHistory: history
    });

    db.logAction(
      'RETURN_SCAN_UNDONE',
      `↩️ Annulation scan retour: ${order.codeSuivi} remis à "${prevStatutLabel}" par ${req.user?.username || 'admin'}`
    );

    res.json({ success: true, data: updated, message: `Scan annulé pour ${order.codeSuivi}.` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Sync single order tracking with its carrier (Maberr or Forcelog)
app.post('/api/orders/:id/sync', async (req, res) => {
  try {
    const order = db.getOrderById(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: "Commande introuvable" });
    if (isOrderStatusLocked(order)) {
      return res.json({ success: true, locked: true, message: 'Statut verrouillé (Reçu par client).', data: order });
    }

    const settings = db.getSettings();
    const carrier = (order.transporteur || 'maberr').toLowerCase();
    const result = carrier === 'forcelog'
      ? await forcelogService.trackParcel(order.codeSuivi, settings)
      : await maberrService.trackParcel(order.codeSuivi, settings);

    if (result.success) {
      const history = order.trackingHistory || [];
      const statusChanged = order.statut !== result.rawStatus;
      if (statusChanged) {
        history.push({
          status: result.rawStatus,
          label: result.friendlyLabel,
          date: new Date().toISOString()
        });
      }

      const updated = db.updateOrder(order.id, {
        statut: result.rawStatus,
        statutLabel: result.friendlyLabel,
        lastSync: new Date().toISOString(),
        trackingHistory: history
      });

      // Background sync new status to Google Sheet
      googleSheetSyncService.updateOrderStatus(updated).catch(e => console.error('Sheet Sync Order Maberr Error:', e.message));

      // 🔔 Auto WhatsApp on status change
      if (statusChanged) {
        sendStatusWhatsApp(updated, result.rawStatus).catch(e => console.error('Auto-WA single sync error:', e.message));
      }

      res.json({ success: true, data: updated, result });
    } else {
      res.status(400).json({ success: false, message: result.message });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

async function applyMaberrSyncUpdates(syncResult, { delayWhatsAppMs = 0 } = {}) {
  if (!syncResult || !Array.isArray(syncResult.details)) return;
  for (const item of syncResult.details) {
    const order = db.getOrderById(item.orderId);
    if (order && item.changed) {
      const history = order.trackingHistory || [];
      history.push({
        status: item.newStatus,
        label: item.newLabel,
        date: new Date().toISOString()
      });
      const updated = db.updateOrder(item.orderId, {
        statut: item.newStatus,
        statutLabel: item.newLabel,
        lastSync: new Date().toISOString(),
        trackingHistory: history
      });

      // 🔔 Auto WhatsApp on status change (if enabled in settings)
      try {
        await sendStatusWhatsApp(updated, item.newStatus);
        if (delayWhatsAppMs > 0) {
          await new Promise(r => setTimeout(r, delayWhatsAppMs));
        }
      } catch (e) {
        console.error('Auto-WA sync error:', e.message);
      }
    }
  }
}

// Bulk sync all active orders from Maberr & Forcelog
app.post('/api/orders/bulk-sync-maberr', async (req, res) => {
  try {
    const orders = db.getOrders();
    const settings = db.getSettings();

    const maberrOrders = orders.filter(o => (o.transporteur || 'maberr') !== 'forcelog');
    const forcelogOrders = orders.filter(o => o.transporteur === 'forcelog');

    const resMaberr = await maberrService.syncOrders(maberrOrders, settings);
    const resForcelog = await forcelogService.syncOrders(forcelogOrders, settings);

    await applyMaberrSyncUpdates(resMaberr);
    await applyMaberrSyncUpdates(resForcelog);

    const updated = resMaberr.updated + resForcelog.updated;
    const errors = resMaberr.errors + resForcelog.errors;
    db.logAction("MABERR_BULK_SYNC", `Synchronisation (Maberr + Forcelog): ${updated} statuts mis à jour, ${errors} erreurs.`);
    res.json({ success: true, updated, errors, details: [...resMaberr.details, ...resForcelog.details] });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

function saveDeliveryNoteRecord({ ref, carrier, parcelCodes, createdBy }) {
  const settings = db.getSettings();
  const existing = Array.isArray(settings.deliveryNotes) ? settings.deliveryNotes : [];
  const note = {
    id: 'bn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
    ref: String(ref || `${carrier === 'forcelog' ? 'FL' : 'BL'}-${Date.now()}`),
    carrier: carrier === 'forcelog' ? 'forcelog' : 'maberr',
    createdAt: new Date().toISOString(),
    parcelCodes: Array.isArray(parcelCodes) ? parcelCodes : [],
    createdBy: createdBy || 'admin'
  };
  db.updateSettings({ deliveryNotes: [note, ...existing] });
  return note;
}

app.get('/api/delivery-notes', (req, res) => {
  try {
    const settings = db.getSettings();
    const notes = Array.isArray(settings.deliveryNotes) ? settings.deliveryNotes : [];
    const orders = db.getOrders();
    const orderByCode = {};
    for (const o of orders) {
      if (o.codeSuivi) orderByCode[String(o.codeSuivi).trim().toLowerCase()] = o;
    }

    const enriched = notes.map(n => {
      const parcels = (n.parcelCodes || []).map(code => {
        const o = orderByCode[String(code).trim().toLowerCase()];
        return o || { codeSuivi: code, destinataire: '—', statut: 'UNKNOWN', statutLabel: 'Inconnu', prix: 0 };
      });
      const totalCount = parcels.length;
      let deliveredCount = 0;
      let returnedCount = 0;
      let pickedUpOrBeyond = 0;
      let totalCOD = 0;

      for (const p of parcels) {
        totalCOD += Number(p.prix) || 0;
        const st = String(p.statut || '').toUpperCase();
        const lbl = String(p.statutLabel || '').toLowerCase();
        if (st.includes('DELIVERED') || lbl.includes('livré') || lbl.includes('livre')) {
          deliveredCount++;
          pickedUpOrBeyond++;
        } else if (st.includes('RETURN') || st === 'RECU_PAR_CLIENT' || lbl.includes('retour') || lbl.includes('reçu par client')) {
          returnedCount++;
          pickedUpOrBeyond++;
        } else if (st !== 'NEW_PARCEL' && st !== 'WAITING_PICKUP' && !lbl.includes('en attente') && !lbl.includes('ramassage en cours')) {
          pickedUpOrBeyond++;
        }
      }

      const bonStatus = pickedUpOrBeyond > 0 ? 'REÇU' : 'NOUVEAU';
      return {
        ...n,
        totalCount,
        deliveredCount,
        returnedCount,
        totalCOD,
        bonStatus,
        parcels
      };
    });

    res.json({ success: true, data: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/delivery-notes/:id', requireAuth, (req, res) => {
  try {
    const id = req.params.id;
    const settings = db.getSettings();
    const existing = Array.isArray(settings.deliveryNotes) ? settings.deliveryNotes : [];
    const next = existing.filter(n => n.id !== id);
    if (next.length === existing.length) {
      return res.status(404).json({ success: false, message: 'Bon introuvable.' });
    }
    db.updateSettings({ deliveryNotes: next });
    db.logAction('DELIVERY_NOTE_DELETED', `Bon de livraison supprimé (${id}) par ${req.user?.username || 'admin'}`);
    res.json({ success: true, message: 'Bon supprimé.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── FORCELOG STICKER PDF & PICKUP + MABERR DELIVERY NOTE ───
app.get('/api/forcelog/label/:code', async (req, res) => {
  try {
    const code = String(req.params.code || '').trim();
    const settings = db.getSettings();
    const result = await forcelogService.getParcelLabel(code, settings);
    if (!result.success) {
      return res.status(400).json(result);
    }
    const pdfBuffer = Buffer.from(result.base64, 'base64');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${result.fileName}"`);
    res.send(pdfBuffer);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/forcelog/pickup', requireAuth, async (req, res) => {
  try {
    const settings = db.getSettings();
    let codes = Array.isArray(req.body?.parcel_codes) ? req.body.parcel_codes : [];
    if (codes.length === 0) {
      codes = db
        .getOrders()
        .filter(
          o =>
            o.transporteur === 'forcelog' &&
            o.maberrSent &&
            o.codeSuivi &&
            (String(o.statut || '').toUpperCase() === 'NEW_PARCEL' || String(o.statutLabel || '').includes('En Attente'))
        )
        .map(o => o.codeSuivi);
    }
    if (codes.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Aucun colis Forcelog au statut "En Attente (NEW_PARCEL)" à ramasser.'
      });
    }

    const result = await forcelogService.createPickupRequest(codes, settings);
    if (result.success) {
      const now = new Date().toISOString();
      for (const code of codes) {
        const ord = db.getOrders().find(o => o.codeSuivi === code);
        if (ord) {
          db.updateOrder(ord.id, {
            statut: 'WAITING_PICKUP',
            statutLabel: '⏳ Ramassage en cours',
            lastSync: now
          });
        }
      }
      saveDeliveryNoteRecord({
        ref: `FL-${result.pickupId || Date.now()}`,
        carrier: 'forcelog',
        parcelCodes: codes,
        createdBy: req.user?.username || 'admin'
      });
      db.logAction('FORCELOG_PICKUP', `Bon de ramassage Forcelog #${result.pickupId} créé (${codes.length} colis).`);
    }
    res.status(result.success ? 200 : 400).json({ ...result, count: codes.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/maberr/delivery-note', requireAuth, async (req, res) => {
  try {
    const settings = db.getSettings();
    const requestedCodes = Array.isArray(req.body?.parcel_codes) ? req.body.parcel_codes : [];
    const localNewMaberrCodes = db
      .getOrders()
      .filter(
        o =>
          (o.transporteur || 'maberr') !== 'forcelog' &&
          o.maberrSent &&
          o.codeSuivi &&
          !o.importedFromSheet &&
          (String(o.statut || '').toUpperCase() === 'NEW_PARCEL' || String(o.statutLabel || '').includes('En Attente'))
      )
      .map(o => o.codeSuivi);

    const result = await maberrService.createDeliveryNote(requestedCodes, settings);
    if (result.success) {
      const now = new Date().toISOString();
      const addedCodes = (result.addedParcels || [])
        .map(p => (typeof p === 'string' ? p : (p.parcel_code || p.code || '')))
        .filter(Boolean);
      const finalCodes = addedCodes.length > 0 ? addedCodes : (requestedCodes.length > 0 ? requestedCodes : localNewMaberrCodes);

      for (const code of finalCodes) {
        const ord = db.getOrders().find(o => String(o.codeSuivi || '').toLowerCase() === String(code).toLowerCase());
        if (ord) {
          db.updateOrder(ord.id, {
            statut: 'WAITING_PICKUP',
            statutLabel: '⏳ Ramassage en cours',
            lastSync: now
          });
        }
      }
      saveDeliveryNoteRecord({
        ref: result.ref || `BL-${result.id || Date.now()}`,
        carrier: 'maberr',
        parcelCodes: finalCodes,
        createdBy: req.user?.username || 'admin'
      });
      db.logAction('MABERR_DELIVERY_NOTE', `Bon de livraison Maberr ${result.ref} créé (${finalCodes.length} colis).`);
    }
    res.status(result.success ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── DAILY WHATSAPP REPORT GENERATOR & ENDPOINT ─────────────
function buildDailyWhatsAppReport() {
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
  const todayFR = todayStr.split('-').reverse().join('/');
  const leads = db.getLeads() || [];
  const orders = db.getOrders() || [];
  const inventory = db.getInventoryWithCalculations() || [];

  const isToday = (d) => String(d || '').slice(0, 10) === todayStr;

  const todayLeads = leads.filter(l => isToday(l.date) || isToday(l.createdAt));
  const todayValidated = todayLeads.filter(l => String(l.confirmation || '').toLowerCase().includes('valid') || l.convertedOrderId);
  const confRate = todayLeads.length > 0 ? Math.round((todayValidated.length / todayLeads.length) * 100) : 0;

  const todayOrders = orders.filter(o => !o.importedFromSheet && (isToday(o.date) || isToday(o.createdAt)));
  const liveOrders = orders.filter(o => !o.importedFromSheet);
  const todayDelivered = liveOrders.filter(o => {
    const st = `${o.statut || ''} ${o.statutLabel || ''}`.toLowerCase();
    return (st.includes('delivered') || st.includes('livr')) && (isToday(o.lastSync) || isToday(o.date));
  });
  const todayCA = todayDelivered.reduce((s, o) => s + (Number(o.prix) || 0), 0);

  const todayReturns = liveOrders.filter(o => {
    const st = `${o.statut || ''} ${o.statutLabel || ''}`.toLowerCase();
    return (st.includes('retour') || st.includes('return') || st.includes('refus') || st.includes('recu par client')) && (isToday(o.lastSync) || isToday(o.date));
  });

  const ruptureItems = inventory.filter(i => (Number(i.stockRestant) || 0) <= 0);
  const lowItems = inventory.filter(i => (Number(i.stockRestant) || 0) > 0 && (Number(i.stockRestant) || 0) <= 3);

  let msg = `📊 *RAPPORT QUOTIDIEN — ECO_SYSTEM PRO*\n📅 Date : *${todayFR}*\n\n`;
  msg += `👥 *LEADS DU JOUR*\n• Total reçus : *${todayLeads.length}*\n• Validés : *${todayValidated.length}* (${confRate}%)\n\n`;
  msg += `📦 *COMMANDES & LIVRAISONS*\n• Nouvelles commandes : *${todayOrders.length}*\n• Livrées aujourd'hui : *${todayDelivered.length}* (*${todayCA.toLocaleString()} DH*)\n• Retours du jour : *${todayReturns.length}*\n\n`;

  if (ruptureItems.length > 0 || lowItems.length > 0) {
    msg += `⚠️ *ALERTES STOCK*\n`;
    if (ruptureItems.length > 0) {
      msg += `• 🔴 Rupture (${ruptureItems.length}) : ${ruptureItems.slice(0, 6).map(i => `${i.produit} ${i.variante}`).join(', ')}${ruptureItems.length > 6 ? '...' : ''}\n`;
    }
    if (lowItems.length > 0) {
      msg += `• 🟡 Stock faible (${lowItems.length}) : ${lowItems.slice(0, 6).map(i => `${i.produit} ${i.variante} (${i.stockRestant})`).join(', ')}${lowItems.length > 6 ? '...' : ''}\n`;
    }
  } else {
    msg += `✅ *STOCK :* Aucune rupture critique.\n`;
  }

  msg += `\n🔗 https://ecosystem-production-e39e06c2.up.railway.app`;
  return msg;
}

async function sendDailyWhatsAppReport(settings) {
  const rawPhones = String(settings.dailyReportPhones || '').trim();
  const phones = rawPhones.split(/[,;\n]+/).map(p => p.trim()).filter(Boolean);
  if (phones.length === 0) {
    return { success: false, message: 'Aucun numéro destinataire configuré pour le rapport quotidien.' };
  }
  const message = buildDailyWhatsAppReport();
  let sent = 0;
  const errors = [];
  for (const phone of phones) {
    const r = await whatsappService.sendMessage(phone, message, settings);
    if (r.success) sent++;
    else errors.push(`${phone}: ${r.message}`);
  }
  if (sent > 0) {
    db.logAction('DAILY_WA_REPORT', `Rapport WhatsApp quotidien envoyé à ${sent}/${phones.length} numéro(s).`);
  }
  return {
    success: sent > 0,
    sent,
    total: phones.length,
    message: sent > 0 ? `✅ Rapport envoyé sur WhatsApp à ${sent}/${phones.length} numéro(s) !` : `Échec: ${errors.join(' | ')}`
  };
}

app.post('/api/reports/send-daily-whatsapp', requireAdmin, async (req, res) => {
  try {
    const settings = db.getSettings();
    const result = await sendDailyWhatsAppReport(settings);
    res.status(result.success ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Test Forcelog API connection
app.post('/api/forcelog/test', async (req, res) => {
  try {
    const settings = { ...db.getSettings(), ...(req.body || {}) };
    const result = await forcelogService.testConnection(settings);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── INVENTORY ROUTES ───────────────────────────────────────
app.get('/api/inventory', (req, res) => {
  const allowed = getAllowedProductsForReq(req);
  let items = db.getInventoryWithCalculations();
  if (allowed) items = items.filter(i => matchesAllowedProducts(i.produit, allowed));
  res.json({ success: true, data: items });
});

app.post('/api/inventory', requireAdmin, (req, res) => {
  try {
    const item = db.addInventoryItem(req.body);
    versionHistoryService.recordRevision(db, {
      actor: getActorName(req),
      entity: 'inventory',
      action: 'CREATE',
      entityId: item.id,
      summary: `Ajout Inventaire : ${item.produit} (${item.variante || 'Standard'})`,
      before: null,
      after: item
    });
    // Background sync to Google Sheet
    googleSheetSyncService.syncInventory(item).catch(e => console.error('Sheet Sync Inventory Error:', e.message));
    res.status(201).json({ success: true, data: item });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.post('/api/inventory/batch', requireAdmin, (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) return res.status(400).json({ success: false, message: 'Aucun article fourni' });
    const created = items.map(it => db.addInventoryItem(it));
    res.status(201).json({ success: true, count: created.length, data: created });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.put('/api/inventory/:id', requireAdmin, (req, res) => {
  const oldItem = (db.data.inventory || []).find(i => i.id === req.params.id);
  const item = db.updateInventoryItem(req.params.id, req.body);
  if (!item) return res.status(404).json({ success: false, message: "Produit introuvable" });
  if (oldItem) {
    versionHistoryService.recordRevision(db, {
      actor: getActorName(req),
      entity: 'inventory',
      action: 'UPDATE',
      entityId: item.id,
      summary: `Modification Stock : ${item.produit} (${item.variante || 'Standard'})`,
      before: { ...oldItem },
      after: { ...item }
    });
  }
  // Background sync to Google Sheet
  googleSheetSyncService.syncInventory(item).catch(e => console.error('Sheet Sync Inventory Update Error:', e.message));
  res.json({ success: true, data: item });
});

app.delete('/api/inventory/:id', requireAdmin, (req, res) => {
  const oldItem = (db.data.inventory || []).find(i => i.id === req.params.id);
  const success = db.deleteInventoryItem(req.params.id);
  if (success && oldItem) {
    versionHistoryService.recordRevision(db, {
      actor: getActorName(req),
      entity: 'inventory',
      action: 'DELETE',
      entityId: req.params.id,
      summary: `Suppression Stock : ${oldItem.produit} (${oldItem.variante || 'Standard'})`,
      before: { ...oldItem },
      after: null
    });
  }
  res.json({ success });
});

// ─── TEAM ROUTES (Admin-only write, backed by Supabase User table) ──
app.get('/api/team', (req, res) => {
  const team = db.getTeam();
  res.json({ success: true, data: team });
});

app.post('/api/team', requireAdmin, (req, res) => {
  try {
    const member = db.addTeamMember(req.body);
    res.status(201).json({ success: true, data: member });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.put('/api/team/:id', requireAdmin, (req, res) => {
  try {
    const member = db.updateTeamMember(req.params.id, req.body);
    if (!member) return res.status(404).json({ success: false, message: "Agent introuvable" });
    res.json({ success: true, data: member });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.delete('/api/team/:id', requireAdmin, (req, res) => {
  try {
    const ok = db.deleteTeamMember(req.params.id);
    res.json({ success: ok });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ─── MEDIA ROUTES ───────────────────────────────────────────
app.get('/api/media', (req, res) => {
  const { query, collection, storage } = req.query;
  const result = db.getMedia(query, collection, storage);
  res.json({ success: true, data: result.items, productAlbums: result.productAlbums, stats: result.stats });
});

app.post('/api/media', (req, res) => {
  try {
    const item = db.addMedia(req.body);
    res.status(201).json({ success: true, data: item });
  } catch (err) {
    console.error('Error adding media:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/media/:id', (req, res) => {
  const item = db.updateMedia(req.params.id, req.body);
  if (!item) return res.status(404).json({ success: false, message: "Asset introuvable" });
  res.json({ success: true, data: item });
});

app.delete('/api/media/:id', (req, res) => {
  const permanent = req.query.permanent === 'true';
  const success = db.deleteMedia(req.params.id, permanent);
  res.json({ success });
});

app.post('/api/media/:id/restore', (req, res) => {
  const item = db.restoreMedia(req.params.id);
  if (!item) return res.status(404).json({ success: false, message: "Asset introuvable" });
  res.json({ success: true, data: item });
});

// ─── SETTINGS & INTEGRATIONS ────────────────────────────────
app.get('/api/settings', (req, res) => {
  const settings = db.getSettings();
  res.json({ success: true, data: settings });
});

app.put('/api/settings', (req, res) => {
  const updated = db.updateSettings(req.body);
  res.json({ success: true, data: updated });
});

app.post('/api/settings/test-maberr', async (req, res) => {
  const settings = { ...db.getSettings(), ...req.body };
  const result = await maberrService.testConnection(settings);
  res.json(result);
});

// 🟢 WHATSAPP GATEWAY LOCAL (Baileys) ENDPOINTS
app.get('/api/whatsapp/status', (req, res) => {
  res.json({ success: true, ...whatsappService.local.getStatus() });
});

app.post('/api/whatsapp/connect', async (req, res) => {
  whatsappService.local.connect().catch(e => console.error('Connect error:', e));
  res.json({ success: true, message: "Connexion initiée...", ...whatsappService.local.getStatus() });
});

app.post('/api/whatsapp/disconnect', async (req, res) => {
  const result = await whatsappService.local.disconnect();
  res.json(result);
});

app.post('/api/whatsapp/send', async (req, res) => {
  const { phone, message } = req.body;
  const result = await whatsappService.sendMessage(null, null, phone, message);
  res.json(result);
});

app.post('/api/settings/test-whatsapp', async (req, res) => {
  const { phone, message } = req.body;
  const settings = { ...db.getSettings(), ...req.body };

  const testMessage = message || "Salam! Ceci est un test de connexion WhatsApp Maberr COD Pro.";
  const result = await whatsappService.sendMessage(
    settings.greenApiInstanceId,
    settings.greenApiToken,
    phone,
    testMessage
  );
  res.json(result);
});

app.post('/api/settings/test-google-sheet', async (req, res) => {
  const webhookUrl = (req.body && req.body.url) || db.getSettings().googleSheetWebhookUrl;
  if (!webhookUrl) {
    return res.json({ success: false, message: "URL Google Sheet Webhook non renseignée." });
  }

  try {
    const axios = require('axios');
    const resp = await axios.get(webhookUrl, { timeout: 10000, maxRedirects: 5 });
    if (resp.status >= 200 && resp.status < 400) {
      return res.json({ success: true, message: "Connexion réussie avec Google Sheet !" });
    }
    return res.json({ success: false, message: `Code retour inattendu: ${resp.status}` });
  } catch (e) {
    return res.json({ success: false, message: `Erreur de connexion: ${e.message}` });
  }
});

// ─── LEADS GROUP ROUTES ──────────────────────────────────────────────────────

// Get all WhatsApp groups (for dropdown in UI)
app.get('/api/whatsapp/groups', async (req, res) => {
  try {
    const groups = await whatsappService.local.getGroups();
    res.json({ success: true, data: groups });
  } catch (err) {
    res.json({ success: false, message: err.message, data: [] });
  }
});

// Set leads group by name → find JID + save to settings
app.post('/api/whatsapp/leads-group', async (req, res) => {
  const { groupName } = req.body;
  if (!groupName) return res.json({ success: false, message: 'Nom du groupe manquant.' });
  
  try {
    const settings = db.getSettings();
    settings.leadsGroupName = groupName.trim();
    db.updateSettings(settings);
    
    // Try to resolve JID
    const jid = await whatsappService.local.refreshLeadsGroupJid(groupName.trim());
    
    if (jid) {
      res.json({ success: true, message: `Groupe configuré: "${groupName}" ✅`, jid });
    } else {
      res.json({ 
        success: false, 
        message: `Groupe "${groupName}" non trouvé. Vérifiez le nom exact (majuscules comprises).`,
        saved: true // name is saved, will retry on next connection
      });
    }
  } catch (err) {
    res.json({ success: false, message: err.message });
  }
});

// Test: parse a sample message
app.post('/api/whatsapp/parse-lead-test', (req, res) => {
  const { text } = req.body;
  if (!text) return res.json({ success: false, message: 'Texte manquant.' });
  const inventory = db.data.inventory || [];
  const products = typeof db.getProducts === 'function' ? db.getProducts() : (db.data.products || []);
  const combinedCatalog = [
    ...inventory,
    ...products.map(p => ({ produit: p.nom, prixVente: p.prixVente, prefix: p.prefix }))
  ];
  const result = parseLeadMessage(text, combinedCatalog);
  res.json({ success: !!result, data: result });
});

// ─── LOGS ROUTE ─────────────────────────────────────────────
app.get('/api/logs', (req, res) => {
  const logs = db.getLogs();
  res.json({ success: true, data: logs });
});

// ─── DATA IMPORT ROUTES (Google Sheet & JSON) ───────────────
const importerService = require('./services/importer');

app.post('/api/import/google-sheet-url', async (req, res) => {
  try {
    const { sheetUrl } = req.body;
    if (!sheetUrl) return res.status(400).json({ success: false, message: "URL Google Sheet manquante." });
    const result = await importerService.importFromGoogleSheetUrl(sheetUrl);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/import/historical-orders', async (req, res) => {
  try {
    const { sheetUrl, csvText } = req.body || {};
    const result = await importerService.importHistoricalOrders({ sheetUrl, csvText });
    res.status(result.success ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/import/json', (req, res) => {
  try {
    const result = importerService.importFromJSON(req.body);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/import/apps-script-code', (req, res) => {
  const protocol = req.protocol;
  const host = req.get('host');
  const serverUrl = `${protocol}://${host}`;
  const code = importerService.getAppsScriptSnippet(serverUrl);
  res.json({ success: true, code });
});

// ─── 🛡️ BLACKLIST & CLIENT SCORING API ───────────────────────
app.get('/api/blacklist', (req, res) => {
  const list = db.getBlacklist();
  res.json({ success: true, data: list });
});

app.post('/api/blacklist', (req, res) => {
  try {
    const entry = db.addToBlacklist(req.body);
    res.status(201).json({ success: true, data: entry });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.delete('/api/blacklist/:id', (req, res) => {
  const success = db.deleteFromBlacklist(req.params.id);
  res.json({ success });
});

app.get('/api/clients/trust-score/:phone', (req, res) => {
  const score = db.getClientTrustScore(req.params.phone);
  res.json({ success: true, data: score });
});

// ─── 💰 EXPENSES & ADVANCED FINANCIAL API ────────────────────
app.get('/api/expenses', (req, res) => {
  const expenses = db.getExpenses();
  res.json({ success: true, data: expenses });
});

app.post('/api/expenses', (req, res) => {
  try {
    const expense = db.addExpense(req.body);
    res.status(201).json({ success: true, data: expense });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.delete('/api/expenses/:id', (req, res) => {
  const oldExp = (db.getExpenses ? db.getExpenses() : []).find(e => e.id === req.params.id);
  const success = db.deleteExpense(req.params.id);
  if (success && oldExp) {
    versionHistoryService.recordRevision(db, {
      actor: getActorName(req),
      entity: 'expense',
      action: 'DELETE',
      entityId: req.params.id,
      summary: `Suppression Finance : ${oldExp.type || 'Transaction'} (${oldExp.montant} DH)`,
      before: { ...oldExp },
      after: null
    });
  }
  res.json({ success });
});

app.post('/api/expenses/import-viper', (req, res) => {
  try {
    const transactions = req.body.transactions || [];
    const updated = db.importViperTransactions(transactions);
    res.json({ success: true, count: transactions.length, data: updated });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.get('/api/finance/advanced', (req, res) => {
  try {
    const data = db.getFinancialOverview();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── 👟 PRODUITS (PRODUCTS MANAGEMENT API) ────────────────────
app.get('/api/products', (req, res) => {
  try {
    const allowed = getAllowedProductsForReq(req);
    let products = db.getProducts();
    if (allowed) products = products.filter(p => matchesAllowedProducts(p.nom, allowed));
    const stats = db.getProductsStats();
    res.json({ success: true, data: products, stats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/products/:id', (req, res) => {
  try {
    const product = db.getProductById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Produit introuvable' });
    res.json({ success: true, data: product });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/products', requireAdmin, (req, res) => {
  try {
    const newProduct = db.addProduct(req.body);
    const stats = db.getProductsStats();
    res.status(201).json({ success: true, data: newProduct, stats });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.put('/api/products/:id', requireAdmin, (req, res) => {
  try {
    const updated = db.updateProduct(req.params.id, req.body);
    if (!updated) return res.status(404).json({ success: false, message: 'Produit introuvable' });
    const stats = db.getProductsStats();
    res.json({ success: true, data: updated, stats });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.patch('/api/products/:id/toggle-status', requireAdmin, (req, res) => {
  try {
    const updated = db.toggleProductStatus(req.params.id);
    if (!updated) return res.status(404).json({ success: false, message: 'Produit introuvable' });
    const stats = db.getProductsStats();
    res.json({ success: true, data: updated, stats });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.delete('/api/products/:id', requireAdmin, (req, res) => {
  try {
    const success = db.deleteProduct(req.params.id);
    const stats = db.getProductsStats();
    res.json({ success, stats });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// ─── E-COMMERCE WEBHOOKS (YOUCAN & SHOPIFY) ───────────────────
app.post('/api/webhooks/youcan', async (req, res) => {
  try {
    const settings = db.getSettings();
    const result = await webhookService.processYouCanWebhook(req.body, settings);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/webhooks/shopify', async (req, res) => {
  try {
    const settings = db.getSettings();
    const result = await webhookService.processShopifyWebhook(req.body, settings);
    res.json({ success: true, ...result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── MABERR DELIVERY REAL-TIME WEBHOOK ──────────────────────
app.post('/api/webhooks/maberr', async (req, res) => {
  try {
    const body = req.body || {};
    console.log('📦 [Maberr Webhook] Reçu:', JSON.stringify(body).substring(0, 400));

    const parcel = body.parcel || body.data?.parcel || body.data || body;
    const codeSuivi = String(
      body.parcel_code || body.code || parcel.parcel_code || parcel.code || ''
    ).trim();

    const rawStatus = String(
      body.new_status || body.status || body.delivery_status ||
      parcel.status_second || parcel.delivery_status || parcel.status || body.data?.status || ''
    ).trim();

    if (!codeSuivi || !rawStatus) {
      return res.status(200).json({ success: true, ignored: true, message: 'Code ou statut manquant (ping/test accepté)' });
    }

    const orders = db.getOrders();
    const order = orders.find(o => String(o.codeSuivi || '').trim().toLowerCase() === codeSuivi.toLowerCase());

    if (!order) {
      console.log(`⚠️ [Maberr Webhook] Commande introuvable pour code: ${codeSuivi}`);
      return res.status(200).json({ success: true, found: false, codeSuivi });
    }
    if (isOrderStatusLocked(order)) {
      console.log(`🔒 [Maberr Webhook] Ignoré (statut verrouillé Reçu par client): ${codeSuivi}`);
      return res.status(200).json({ success: true, locked: true, updated: false, codeSuivi });
    }

    const normalized = normalizeMaberrStatus(rawStatus);
    const isTechCode = /^[A-Z0-9_]+$/.test(rawStatus);
    const label = !isTechCode ? rawStatus : (MABERR_STATUS_LABELS[normalized] || rawStatus);
    const changed = order.statut !== normalized || order.statutLabel !== label;

    const history = Array.isArray(order.trackingHistory) ? [...order.trackingHistory] : [];
    if (changed) {
      history.push({
        status: normalized,
        label,
        date: new Date().toISOString(),
        source: 'webhook'
      });
    }

    const updated = db.updateOrder(order.id, {
      statut: normalized,
      statutLabel: label,
      lastSync: new Date().toISOString(),
      trackingHistory: history
    });

    if (changed) {
      versionHistoryService.recordRevision(db, {
        actor: 'Système (Maberr)',
        origin: 'auto',
        entity: 'order',
        action: 'UPDATE',
        entityId: order.id,
        summary: `Webhook Maberr : ${codeSuivi} → ${label}`,
        before: { ...order },
        after: { ...updated }
      });
      db.logAction('MABERR_WEBHOOK', `Webhook Maberr: ${codeSuivi} → ${label}`);
      try {
        await sendStatusWhatsApp(updated, normalized);
      } catch (e) {
        console.error('Auto-WA webhook error:', e.message);
      }
    }

    return res.json({ success: true, updated: changed, codeSuivi, statut: normalized, statutLabel: label });
  } catch (err) {
    console.error('❌ [Maberr Webhook] Error:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── FORCELOG DELIVERY REAL-TIME WEBHOOK ────────────────────
app.post('/api/webhooks/forcelog', async (req, res) => {
  try {
    const body = req.body || {};
    console.log('📦 [Forcelog Webhook] Reçu:', JSON.stringify(body).substring(0, 400));

    const data = body.data || body;
    const codeSuivi = String(data.parcel_code || body.parcel_code || '').trim();
    const rawStatus = String(data.secondary_status || data.status || body.status || '').trim();

    if (!codeSuivi || !rawStatus) {
      return res.status(200).json({ success: true, ignored: true, message: 'Code ou statut manquant' });
    }

    const orders = db.getOrders();
    const order = orders.find(o => String(o.codeSuivi || '').trim().toLowerCase() === codeSuivi.toLowerCase());

    if (!order) {
      console.log(`⚠️ [Forcelog Webhook] Commande introuvable pour code: ${codeSuivi}`);
      return res.status(200).json({ success: true, found: false, codeSuivi });
    }
    if (isOrderStatusLocked(order)) {
      console.log(`🔒 [Forcelog Webhook] Ignoré (statut verrouillé Reçu par client): ${codeSuivi}`);
      return res.status(200).json({ success: true, locked: true, updated: false, codeSuivi });
    }

    const normalized = normalizeMaberrStatus(rawStatus);
    const isTechCode = /^[A-Z0-9_]+$/.test(rawStatus);
    const label = !isTechCode ? rawStatus : (MABERR_STATUS_LABELS[normalized] || rawStatus);
    const changed = order.statut !== normalized || order.statutLabel !== label;

    const history = Array.isArray(order.trackingHistory) ? [...order.trackingHistory] : [];
    if (changed) {
      history.push({
        status: normalized,
        label,
        date: new Date().toISOString(),
        source: 'forcelog_webhook',
        agent: data.delivery_agent || undefined
      });
    }

    const updated = db.updateOrder(order.id, {
      transporteur: 'forcelog',
      statut: normalized,
      statutLabel: label,
      lastSync: new Date().toISOString(),
      trackingHistory: history
    });

    if (changed) {
      versionHistoryService.recordRevision(db, {
        actor: 'Système (Forcelog)',
        origin: 'auto',
        entity: 'order',
        action: 'UPDATE',
        entityId: order.id,
        summary: `Webhook Forcelog : ${codeSuivi} → ${label}`,
        before: { ...order },
        after: { ...updated }
      });
      db.logAction('FORCELOG_WEBHOOK', `Webhook Forcelog: ${codeSuivi} → ${label}`);
      try {
        await sendStatusWhatsApp(updated, normalized);
      } catch (e) {
        console.error('Auto-WA Forcelog webhook error:', e.message);
      }
    }

    return res.json({ success: true, updated: changed, codeSuivi, statut: normalized, statutLabel: label });
  } catch (err) {
    console.error('❌ [Forcelog Webhook] Error:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/webhooks/logs', (req, res) => {
  res.json({ success: true, data: webhookService.getWebhookLogs() });
});

app.post('/api/webhooks/test', async (req, res) => {
  try {
    const { platform } = req.body;
    const settings = db.getSettings();
    const randomNum = Math.floor(1000 + Math.random() * 9000);

    let result;
    if (platform === 'shopify') {
      const mockShopify = {
        id: randomNum,
        order_number: `#SH-${randomNum}`,
        total_price: '499.00',
        note: 'Test automatique Shopify COD',
        shipping_address: {
          first_name: 'Youssef',
          last_name: 'Bennani',
          phone: '0661234567',
          city: 'Casablanca',
          address1: 'Boulevard d\'Anfa, N° 120'
        },
        line_items: [
          { title: 'Asics Gel Kayano 14', variant_title: 'Noir 43', quantity: 1, price: '499.00' }
        ]
      };
      result = await webhookService.processShopifyWebhook(mockShopify, settings);
    } else {
      const mockYouCan = {
        id: randomNum,
        number: `YC-${randomNum}`,
        total_price: 390,
        note: 'Livrer l\'après-midi svp',
        customer: {
          first_name: 'Khadija',
          last_name: 'El Idrissi',
          phone: '0678912345'
        },
        shipping_address: {
          city: 'Marrakech',
          address1: 'Guéliz, Résidence Al Manar'
        },
        order_items: [
          { name: 'Montre Smartwatch Ultra', variant_title: 'Orange', quantity: 1, price: 390 }
        ]
      };
      result = await webhookService.processYouCanWebhook(mockYouCan, settings);
    }

    res.json({ success: true, simulated: platform || 'youcan', result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── ♻️ SMART RELANCE (REASSIGN AGENCY PARCEL TO NEW LEAD) ───
app.post('/api/smart-relance/execute', async (req, res) => {
  try {
    const { leadId, orderId, nom, telephone, adresse, ville, prix, commentaire } = req.body || {};
    if (!leadId || !orderId) {
      return res.status(400).json({ success: false, message: 'leadId et orderId sont requis.' });
    }

    const lead = db.getLeads().find(l => l.id === leadId);
    const order = db.getOrders().find(o => o.id === orderId);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead introuvable.' });
    if (!order) return res.status(404).json({ success: false, message: 'Colis introuvable.' });

    const settings = db.getSettings();
    const carrier = (order.transporteur || 'maberr').toLowerCase();
    const newClient = {
      nom: nom || lead.nom || order.destinataire,
      telephone: telephone || lead.telephone || order.telephone,
      adresse: adresse || lead.adresse || order.adresse,
      ville: ville || lead.ville || order.ville,
      prix: prix !== undefined ? Number(prix) : (Number(lead.prix) || Number(order.prix) || 0),
      commentaire: commentaire || lead.commentaire || `Smart Relance depuis Lead ${lead.nom}`
    };

    // Attempt live carrier API relaunch (Forcelog / Maberr)
    let carrierRes = { success: false, carrierAccepted: false, message: '' };
    if (order.codeSuivi) {
      if (carrier === 'forcelog') {
        carrierRes = await forcelogService.relaunchParcel(order.codeSuivi, newClient, settings);
      } else {
        carrierRes = await maberrService.relaunchParcel(order.codeSuivi, newClient, settings);
      }
    }

    // Update the existing order in-place (NO new stock deduction because parcel is already out!)
    const prevClientInfo = `${order.destinataire || ''} (${order.telephone || ''})`;
    const history = Array.isArray(order.trackingHistory) ? [...order.trackingHistory] : [];
    history.push({
      status: 'RELENCE_NEW_CLIENT',
      label: `♻️ Smart Relance → ${newClient.nom} (${newClient.telephone})`,
      previousClient: prevClientInfo,
      carrierAccepted: Boolean(carrierRes.carrierAccepted),
      carrierMessage: carrierRes.message || '',
      date: new Date().toISOString(),
      source: 'smart_relance'
    });

    const updatedOrder = db.updateOrder(order.id, {
      destinataire: newClient.nom,
      telephone: newClient.telephone,
      adresse: newClient.adresse,
      ville: newClient.ville,
      prix: newClient.prix,
      montantCOD: newClient.prix,
      commentaire: `${newClient.commentaire} [♻️ Relancé depuis ${prevClientInfo}]`,
      statut: 'RELENCE_NEW_CLIENT',
      statutLabel: '🔁 Relancé nouveau client',
      lastSync: new Date().toISOString(),
      trackingHistory: history
    });

    // Mark lead as validated & linked to this existing order (zero duplicate order, zero double stock deduction)
    const updatedLead = db.updateLead(lead.id, {
      confirmation: 'Valider',
      convertedOrderId: order.id,
      commentaire: `${lead.commentaire ? lead.commentaire + ' | ' : ''}♻️ Smart Relance sur colis ${order.codeSuivi}`
    });

    db.logAction(
      'SMART_RELANCE',
      `♻️ Smart Relance (${carrier.toUpperCase()}): Colis ${order.codeSuivi} réaffecté de ${prevClientInfo} → ${newClient.nom} (${newClient.telephone}, ${newClient.ville}). API: ${carrierRes.carrierAccepted ? 'OK' : 'Manuel'}`
    );

    res.json({
      success: true,
      carrier,
      carrierAccepted: Boolean(carrierRes.carrierAccepted),
      carrierMessage: carrierRes.message || '',
      order: updatedOrder,
      lead: updatedLead,
      message: carrierRes.carrierAccepted
        ? `♻️ Smart Relance réussie sur ${carrier === 'forcelog' ? 'Forcelog' : 'Maberr'} ! Colis ${order.codeSuivi} réaffecté à ${newClient.nom} (0 stock redéduit).`
        : `♻️ Colis ${order.codeSuivi} réaffecté à ${newClient.nom} dans le système (0 stock redéduit). Pensez à confirmer le changement de destinataire dans ${carrier === 'forcelog' ? 'Forcelog' : 'Maberr'} (${carrierRes.message || 'API manuelle'}).`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── 📣 META ADS MARKETING API ────────────────────────────────
// Helper: split a PAID Meta billing charge across products based on campaign spend in that billing period
function splitPaidPaymentByProduct(pay, prevPayDate, dailyRows = []) {
  const accountRows = dailyRows.filter(r => !pay.accountId || r.accountId === pay.accountId);
  const payDate = String(pay.date || '');

  // 1. Primary window: spend between prevPayDate and payDate (inclusive)
  let windowRows = accountRows.filter(r => {
    const d = String(r.date || '');
    if (!d) return false;
    if (prevPayDate) return d >= prevPayDate && d <= payDate;
    // First payment in range: look back up to 14 days
    const start14 = new Date(new Date(`${payDate}T00:00:00Z`).getTime() - 14 * 86400000).toISOString().split('T')[0];
    return d >= start14 && d <= payDate;
  });

  // 2. Fallback: look back 7 days if exact window had 0 spend
  if (windowRows.length === 0 && payDate) {
    const start7 = new Date(new Date(`${payDate}T00:00:00Z`).getTime() - 7 * 86400000).toISOString().split('T')[0];
    windowRows = accountRows.filter(r => String(r.date || '') >= start7 && String(r.date || '') <= payDate);
  }

  // 3. Fallback: use all account spend in range
  if (windowRows.length === 0) windowRows = accountRows;

  const byProd = {};
  let totalWindowSpend = 0;
  for (const r of windowRows) {
    const sp = Number(r.spendMad) || 0;
    if (sp <= 0) continue;
    const prod = (r.produit && r.produit !== 'Non assigné') ? r.produit : 'Non assigné';
    byProd[prod] = (byProd[prod] || 0) + sp;
    totalWindowSpend += sp;
  }

  const entries = Object.entries(byProd).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0 || totalWindowSpend <= 0) {
    return [{ produit: 'Général', sharePct: 100, amountMad: pay.amountMad }];
  }

  // Allocate exact pay.amountMad proportionally (fix rounding on largest share)
  const splits = [];
  let allocated = 0;
  for (let i = 0; i < entries.length; i++) {
    const [produit, sp] = entries[i];
    const ratio = sp / totalWindowSpend;
    const sharePct = Math.round(ratio * 100);
    const amountMad = Math.round(pay.amountMad * ratio * 100) / 100;
    allocated = Math.round((allocated + amountMad) * 100) / 100;
    splits.push({ produit, sharePct, amountMad });
  }
  const diff = Math.round((pay.amountMad - allocated) * 100) / 100;
  if (Math.abs(diff) > 0 && splits.length > 0) {
    splits[0].amountMad = Math.round((splits[0].amountMad + diff) * 100) / 100;
  }
  return splits.filter(s => s.amountMad > 0);
}

async function syncMetaAdsToDb(options = {}) {
  const settings = { ...db.getSettings(), ...(options.settingsOverride || {}) };
  const inventory = db.data.inventory || [];
  const products = typeof db.getProducts === 'function' ? db.getProducts() : (db.data.products || []);
  const orders = db.getOrders ? db.getOrders() : [];

  const productNames = [
    ...inventory.map(i => i.produit),
    ...products.map(p => p.nom),
    ...orders.map(o => o.marchandise)
  ].filter(Boolean);

  const result = await metaAdsService.fetchMetaAdsData(settings, {
    days: options.days || 30,
    since: options.since,
    until: options.until
  }, productNames);

  if (!result.success) return result;

  // Merge new dailyRows & paidPayments with older cached rows outside this sync window
  const prevDaily = Array.isArray(settings.metaAdsData?.dailyRows) ? settings.metaAdsData.dailyRows : [];
  const mergedMap = new Map();
  for (const oldRow of prevDaily) mergedMap.set(oldRow.id, oldRow);
  for (const newRow of result.dailyRows) mergedMap.set(newRow.id, newRow);
  const mergedDaily = Array.from(mergedMap.values()).sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const prevPays = Array.isArray(settings.metaAdsData?.paidPayments) ? settings.metaAdsData.paidPayments : [];
  const payMap = new Map();
  for (const p of prevPays) payMap.set(p.id, p);
  for (const p of result.paidPayments || []) payMap.set(p.id, p);
  const mergedPayments = Array.from(payMap.values()).sort((a, b) => String(b.eventTime || b.date).localeCompare(String(a.eventTime || a.date)));

  // Remove old meta_* expense rows so re-splitting per product never leaves duplicates
  for (const existing of [...db.getExpenses()]) {
    if (String(existing.id || '').startsWith('meta_')) {
      db.deleteExpense(existing.id);
    }
  }

  // Sort chronological ascending to compute each billing window accurately
  const chronoPayments = [...mergedPayments].sort((a, b) => String(a.eventTime || a.date).localeCompare(String(b.eventTime || b.date)));
  const lastPayDateByAcc = {};
  let upsertedCount = 0;

  for (const pay of chronoPayments) {
    if (pay.status !== 'PAID' || pay.amountMad <= 0) continue;
    const prevDate = lastPayDateByAcc[pay.accountId] || null;
    lastPayDateByAcc[pay.accountId] = pay.date;

    const splits = splitPaidPaymentByProduct(pay, prevDate, mergedDaily);
    pay.productSplits = splits;

    for (const sp of splits) {
      const safeProdKey = String(sp.produit || 'GEN').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 20) || 'GEN';
      const expId = `${pay.id}_${safeProdKey}`;
      const descParts = [`Meta PAID • ${sp.produit}`];
      if (splits.length > 1) descParts.push(`${sp.sharePct}% de ${pay.amountNative} ${pay.currency}`);
      else if (pay.currency !== 'MAD') descParts.push(`${pay.amountNative} ${pay.currency}`);
      if (pay.paymentMethod) descParts.push(pay.paymentMethod);
      descParts.push(`Tx: ${pay.transactionId}`);

      db.upsertExpense({
        id: expId,
        date: pay.date,
        type: 'ADS spent',
        source: `Meta Ads (Paid) • ${sp.produit}`,
        montant: sp.amountMad,
        description: descParts.join(' • '),
        produit: sp.produit === 'Général' || sp.produit === 'Non assigné' ? '' : sp.produit
      });
      upsertedCount++;
    }
  }

  const metaAdsData = {
    syncedAt: result.syncedAt,
    range: result.range,
    accounts: result.accounts,
    campaigns: result.campaigns,
    dailyRows: mergedDaily.slice(0, 1500),
    paidPayments: mergedPayments.slice(0, 500),
    tokenInfo: result.tokenInfo || settings.metaTokenInfo || null
  };

  db.updateSettings({
    metaAdsData,
    ...(result.tokenInfo ? { metaTokenInfo: result.tokenInfo } : {})
  });
  db.logAction('META_ADS_SYNC', `Sync Meta Ads (${result.range.since} → ${result.range.until}): ${result.campaigns.length} campagnes, ${mergedPayments.length} paiements PAID ventilés en ${upsertedCount} lignes produit dans Finances.`);

  if (result.tokenInfo) {
    checkMetaTokenAndNotify(result.tokenInfo).catch(() => {});
  }

  return {
    ...result,
    upsertedCount,
    metaAdsData
  };
}

async function checkMetaTokenAndNotify(prefetchedTokenInfo = null) {
  const settings = db.getSettings();
  const token = String(settings.metaAccessToken || '').trim();
  if (!token) return null;

  const tokenInfo = prefetchedTokenInfo || await metaAdsService.checkTokenStatus(settings);
  if (tokenInfo) {
    db.updateSettings({ metaTokenInfo: tokenInfo });
  }

  if (!tokenInfo || !['WARNING', 'CRITICAL', 'EXPIRED'].includes(tokenInfo.status)) {
    return tokenInfo;
  }

  const phonesRaw = String(settings.dailyReportPhones || '').trim();
  if (!phonesRaw) return tokenInfo;

  const fingerprint = token.slice(-16);
  const sentState = settings.metaTokenAlertsSent?.fingerprint === fingerprint
    ? { ...settings.metaTokenAlertsSent }
    : { fingerprint, sent7d: false, sent2d: false, sentExpired: false };

  let alertKey = null;
  let alertMsg = '';
  const expDateFr = tokenInfo.expiresAt
    ? new Date(tokenInfo.expiresAt).toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca' })
    : 'bientôt';

  if (tokenInfo.status === 'EXPIRED' && !sentState.sentExpired) {
    alertKey = 'sentExpired';
    alertMsg =
      `🔴 *تنبيه مهم — Meta Ads Token سالا!*\n\n` +
      `الـ Token ديال Meta Ads (${tokenInfo.appName || 'ECO_SYSTEM'}) سالا ووقف Sync الأوتوماتيكي ديال المصاريف.\n\n` +
      `🔄 *باش تجدّدو فـ 30 ثانية:*\n` +
      `1. دخل لـ https://developers.facebook.com/apps/\n` +
      `2. Marketing API → Tools → علم على ads_read → Get Token\n` +
      `3. لصقو فـ Paramètres → 📣 Meta Ads API ودير Enregistrer.`;
  } else if (tokenInfo.status === 'CRITICAL' && !sentState.sent2d) {
    alertKey = 'sent2d';
    alertMsg =
      `🚨 *تنبيه — Meta Ads Token باقي ليه ${tokenInfo.daysRemaining} يوم فقط!*\n\n` +
      `غيسالي نهار *${expDateFr}*.\n` +
      `جدّدو من دابا باش ما يتوقفش Sync ديال المصاريف فـ Finances:\n` +
      `👉 https://developers.facebook.com/apps/ (Marketing API → Tools → Get Token)`;
  } else if (tokenInfo.status === 'WARNING' && !sentState.sent7d) {
    alertKey = 'sent7d';
    alertMsg =
      `⚠️ *تذكير — Meta Ads Token قرب يسالي*\n\n` +
      `باقي ليه *${tokenInfo.daysRemaining} أيام* (غيسالي نهار *${expDateFr}*).\n` +
      `ملي تلقى دقيقة، جدّدو من Marketing API → Tools وحطو فـ Paramètres → 📣 Meta Ads API.`;
  }

  if (alertKey && alertMsg) {
    const phones = phonesRaw.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
    let anySent = false;
    for (const phone of phones) {
      try {
        const waRes = await whatsappService.sendMessage(phone, alertMsg, settings);
        if (waRes?.success) anySent = true;
      } catch (e) {
        console.error('Meta token WA alert error:', e.message);
      }
    }
    if (anySent) {
      sentState[alertKey] = true;
      db.updateSettings({ metaTokenAlertsSent: sentState });
      db.logAction('META_TOKEN_ALERT', `Alerte WhatsApp envoyée (${tokenInfo.status}, ${tokenInfo.daysRemaining}j restants).`);
    }
  }

  return tokenInfo;
}

app.post('/api/meta-ads/test', async (req, res) => {
  try {
    const mergedSettings = { ...db.getSettings(), ...(req.body || {}) };
    const result = await metaAdsService.testConnection(mergedSettings);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/meta-ads/sync', async (req, res) => {
  try {
    const { days, since, until, metaAccessToken, metaAdAccountIds, metaUsdRate, metaEurRate } = req.body || {};
    const settingsOverride = {};
    if (metaAccessToken !== undefined) settingsOverride.metaAccessToken = metaAccessToken;
    if (metaAdAccountIds !== undefined) settingsOverride.metaAdAccountIds = metaAdAccountIds;
    if (metaUsdRate !== undefined) settingsOverride.metaUsdRate = metaUsdRate;
    if (metaEurRate !== undefined) settingsOverride.metaEurRate = metaEurRate;

    const result = await syncMetaAdsToDb({ days: days || 30, since, until, settingsOverride });
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/meta-ads/summary', (req, res) => {
  try {
    const settings = db.getSettings();
    res.json({
      success: true,
      configured: Boolean(settings.metaAccessToken && settings.metaAdAccountIds),
      data: settings.metaAdsData || null,
      tokenInfo: settings.metaTokenInfo || settings.metaAdsData?.tokenInfo || null,
      campaignProductMap: settings.metaCampaignProductMap || {}
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/meta-ads/token-status', async (req, res) => {
  try {
    const tokenInfo = await checkMetaTokenAndNotify();
    res.json({ success: true, tokenInfo });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/meta-ads/map-product', (req, res) => {
  try {
    const { campaignId, produit } = req.body || {};
    if (!campaignId) return res.status(400).json({ success: false, message: 'campaignId requis' });

    const settings = db.getSettings();
    const nextMap = { ...(settings.metaCampaignProductMap || {}) };
    const cleanProd = String(produit || '').trim();
    if (!cleanProd || cleanProd === 'Non assigné') {
      delete nextMap[campaignId];
    } else {
      nextMap[campaignId] = cleanProd;
    }

    // Update cached metaAdsData immediately
    const metaAdsData = settings.metaAdsData ? { ...settings.metaAdsData } : null;
    if (metaAdsData) {
      metaAdsData.campaigns = (metaAdsData.campaigns || []).map(c =>
        c.campaignId === campaignId ? { ...c, produit: cleanProd || 'Non assigné' } : c
      );
      metaAdsData.dailyRows = (metaAdsData.dailyRows || []).map(r =>
        r.campaignId === campaignId ? { ...r, produit: cleanProd || 'Non assigné' } : r
      );
    }

    db.updateSettings({
      metaCampaignProductMap: nextMap,
      ...(metaAdsData ? { metaAdsData } : {})
    });

    // Re-split PAID Meta payments across products in Finances with updated mapping
    if (metaAdsData && Array.isArray(metaAdsData.paidPayments) && metaAdsData.paidPayments.length > 0) {
      for (const exp of [...db.getExpenses()]) {
        if (String(exp.id || '').startsWith('meta_')) db.deleteExpense(exp.id);
      }
      const chrono = [...metaAdsData.paidPayments].sort((a, b) => String(a.eventTime || a.date).localeCompare(String(b.eventTime || b.date)));
      const lastPayByAcc = {};
      for (const pay of chrono) {
        if (pay.status !== 'PAID' || pay.amountMad <= 0) continue;
        const prevDate = lastPayByAcc[pay.accountId] || null;
        lastPayByAcc[pay.accountId] = pay.date;
        const splits = splitPaidPaymentByProduct(pay, prevDate, metaAdsData.dailyRows || []);
        pay.productSplits = splits;
        for (const sp of splits) {
          const safeProdKey = String(sp.produit || 'GEN').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 20) || 'GEN';
          const descParts = [`Meta PAID • ${sp.produit}`];
          if (splits.length > 1) descParts.push(`${sp.sharePct}% de ${pay.amountNative} ${pay.currency}`);
          else if (pay.currency !== 'MAD') descParts.push(`${pay.amountNative} ${pay.currency}`);
          if (pay.paymentMethod) descParts.push(pay.paymentMethod);
          descParts.push(`Tx: ${pay.transactionId}`);
          db.upsertExpense({
            id: `${pay.id}_${safeProdKey}`,
            date: pay.date,
            type: 'ADS spent',
            source: `Meta Ads (Paid) • ${sp.produit}`,
            montant: sp.amountMad,
            description: descParts.join(' • '),
            produit: sp.produit === 'Général' || sp.produit === 'Non assigné' ? '' : sp.produit
          });
        }
      }
      db.updateSettings({ metaAdsData });
    }

    res.json({ success: true, campaignProductMap: nextMap, data: metaAdsData });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── 🕘 VERSION HISTORY & ROLLBACK (ADMIN ONLY, AUTO-PRUNED 10/15 DAYS) ───
app.get('/api/versions', requireAdmin, (req, res) => {
  try {
    const pruned = versionHistoryService.pruneAll(db);
    const settings = db.getSettings();
    const revisions = (settings.versionHistory || []).map(r => {
      const inferredOrigin = r.origin
        || (String(r.actor || '').toLowerCase().includes('syst') || /webhook|sync|auto/i.test(String(r.summary || '')) ? 'auto' : 'manual');
      return {
        id: r.id,
        timestamp: r.timestamp,
        actor: r.actor,
        origin: inferredOrigin,
        entity: r.entity,
        action: r.action,
        entityId: r.entityId,
        summary: r.summary,
        changes: r.changes || [],
        canRestore: Boolean(r.before || r.action === 'CREATE')
      };
    });
    const snapshots = (settings.versionSnapshots || []).map(s => ({
      id: s.id,
      timestamp: s.timestamp,
      actor: s.actor,
      auto: s.auto,
      label: s.label,
      counts: s.counts || {}
    }));
    res.json({
      success: true,
      retentionDays: pruned.retentionDays,
      revisions,
      snapshots
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/versions/retention', requireAdmin, (req, res) => {
  try {
    const days = Number(req.body?.retentionDays);
    if (![7, 10, 15, 30].includes(days)) {
      return res.status(400).json({ success: false, message: 'Durée invalide (7, 10, 15 ou 30 jours).' });
    }
    db.updateSettings({ versionRetentionDays: days });
    const stats = versionHistoryService.pruneAll(db);
    res.json({ success: true, ...stats, message: `Nettoyage automatique configuré sur ${days} jours.` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/versions/snapshot', requireAdmin, (req, res) => {
  try {
    const label = String(req.body?.label || '').trim() || 'Point de sauvegarde manuel';
    const snap = versionHistoryService.createSnapshot(db, {
      actor: getActorName(req),
      label,
      auto: false
    });
    res.json({
      success: true,
      snapshot: snap ? { id: snap.id, timestamp: snap.timestamp, actor: snap.actor, label: snap.label, counts: snap.counts } : null,
      message: '📸 Point de sauvegarde créé avec succès !'
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/versions/restore/:id', requireAdmin, (req, res) => {
  try {
    const revId = req.params.id;
    const settings = db.getSettings();
    const rev = (settings.versionHistory || []).find(r => r.id === revId);
    if (!rev) return res.status(404).json({ success: false, message: 'Version introuvable ou expirée.' });

    const actor = getActorName(req);
    let restoredMsg = '';

    if (rev.entity === 'inventory') {
      if (rev.action === 'CREATE') {
        db.deleteInventoryItem(rev.entityId);
        restoredMsg = `Ajout annulé : ${rev.summary}`;
      } else if (rev.action === 'DELETE' && rev.before) {
        db.addInventoryItem(rev.before);
        restoredMsg = `Article d'inventaire restauré : ${rev.before.produit} (${rev.before.variante || ''})`;
      } else if (rev.action === 'UPDATE' && rev.before) {
        const current = (db.data.inventory || []).find(i => i.id === rev.entityId);
        if (current) {
          db.updateInventoryItem(rev.entityId, rev.before);
          versionHistoryService.recordRevision(db, {
            actor,
            entity: 'inventory',
            action: 'UPDATE',
            entityId: rev.entityId,
            summary: `↩️ Restauration Stock : ${rev.before.produit} (${rev.before.variante || ''})`,
            before: current,
            after: rev.before
          });
        } else {
          db.addInventoryItem(rev.before);
        }
        restoredMsg = `Stock restauré à l'état d'avant : ${rev.before.produit} (${rev.before.variante || ''})`;
      }
    } else if (rev.entity === 'order') {
      if ((rev.action === 'DELETE' || rev.action === 'ORDER_TO_LEAD') && rev.before) {
        const restoredOrder = db.addOrder(rev.before);
        // If it had been moved to Leads (Réserve), clean up or re-link that lead
        const movedLeadId = rev.after?.movedToLeadId;
        if (movedLeadId) {
          if (rev.after?.wasExistingLead) {
            db.updateLead(movedLeadId, {
              confirmation: 'Valider',
              convertedOrderId: restoredOrder.id,
              orderCode: restoredOrder.codeSuivi || null
            });
          } else {
            db.deleteLead(movedLeadId);
          }
        }
        restoredMsg = `Commande ${rev.before.codeSuivi || rev.entityId} restaurée dans Commandes !`;
      } else if (rev.action === 'UPDATE' && rev.before) {
        const current = db.getOrderById(rev.entityId);
        if (current) {
          db.updateOrder(rev.entityId, rev.before);
          versionHistoryService.recordRevision(db, {
            actor,
            entity: 'order',
            action: 'UPDATE',
            entityId: rev.entityId,
            summary: `↩️ Restauration Commande ${rev.before.codeSuivi || rev.entityId}`,
            before: current,
            after: rev.before
          });
        } else {
          db.addOrder(rev.before);
        }
        restoredMsg = `Commande ${rev.before.codeSuivi || rev.entityId} restaurée à l'état précédent !`;
      }
    } else if (rev.entity === 'lead') {
      if (rev.action === 'DELETE' && rev.before) {
        db.addLead(rev.before);
        restoredMsg = `Lead restauré : ${rev.before.nom || rev.before.telephone}`;
      } else if (rev.action === 'UPDATE' && rev.before) {
        const current = db.getLeadById(rev.entityId);
        if (current) {
          db.updateLead(rev.entityId, rev.before);
          versionHistoryService.recordRevision(db, {
            actor,
            entity: 'lead',
            action: 'UPDATE',
            entityId: rev.entityId,
            summary: `↩️ Restauration Lead : ${rev.before.nom || rev.entityId}`,
            before: current,
            after: rev.before
          });
        } else {
          db.addLead(rev.before);
        }
        restoredMsg = `Lead ${rev.before.nom || ''} restauré à l'état précédent !`;
      }
    } else if (rev.entity === 'expense') {
      if (rev.action === 'DELETE' && rev.before) {
        db.upsertExpense(rev.before);
        restoredMsg = `Transaction financière restaurée (${rev.before.montant} DH) !`;
      }
    } else {
      return res.status(400).json({ success: false, message: 'Type de version non restaurable.' });
    }

    db.logAction('VERSION_RESTORE', `${actor} a restauré : ${restoredMsg}`);
    res.json({ success: true, message: `↩️ ${restoredMsg}` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/versions/snapshot/:id/restore', requireAdmin, (req, res) => {
  try {
    const snapId = req.params.id;
    const scope = String(req.body?.scope || 'inventory'); // 'inventory' | 'expenses'
    const settings = db.getSettings();
    const snap = (settings.versionSnapshots || []).find(s => s.id === snapId);
    if (!snap || !snap.data) {
      return res.status(404).json({ success: false, message: 'Point de sauvegarde introuvable.' });
    }

    const actor = getActorName(req);
    // Safety net: snapshot current state before rolling back!
    versionHistoryService.createSnapshot(db, {
      actor,
      label: `Auto-sauvegarde avant restauration (${snap.label})`,
      auto: true
    });

    let count = 0;
    if (scope === 'inventory' && Array.isArray(snap.data.inventory)) {
      for (const item of snap.data.inventory) {
        const exists = (db.data.inventory || []).find(i => i.id === item.id);
        if (exists) db.updateInventoryItem(item.id, item);
        else db.addInventoryItem(item);
        count++;
      }
    } else if (scope === 'expenses' && Array.isArray(snap.data.expenses)) {
      for (const exp of snap.data.expenses) {
        db.upsertExpense(exp);
        count++;
      }
    }

    db.logAction('SNAPSHOT_RESTORE', `${actor} a restauré le snapshot "${snap.label}" (${scope}: ${count} éléments).`);
    res.json({
      success: true,
      count,
      message: `↩️ Snapshot "${snap.label}" restauré (${count} éléments dans ${scope === 'inventory' ? 'Inventaire' : 'Finances'}) ! Une sauvegarde de sécurité a été créée avant.`
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── 💾 FULL SYSTEM BACKUP EXPORT (ADMIN ONLY) ──────────────
app.get('/api/backup/full', requireAdmin, (req, res) => {
  try {
    const leads = db.getLeads ? db.getLeads() : [];
    const orders = db.getOrders ? db.getOrders() : [];
    const inventory = db.getInventoryWithCalculations ? db.getInventoryWithCalculations() : (db.data.inventory || []);
    const expenses = db.getExpenses ? db.getExpenses() : [];
    const products = typeof db.getProducts === 'function' ? db.getProducts() : (db.data.products || []);
    const users = typeof db.getUsers === 'function' ? db.getUsers(false) : [];

    res.json({
      success: true,
      exportedAt: new Date().toISOString(),
      counts: {
        leads: leads.length,
        orders: orders.length,
        inventory: inventory.length,
        expenses: expenses.length,
        products: products.length,
        users: users.length
      },
      data: {
        leads,
        orders,
        inventory,
        expenses,
        products,
        users
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ─── STATIC FRONTEND SERVING ────────────────────────────────
const clientDist = path.resolve(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDist));

app.use((req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'Endpoint introuvable' });
  }
  const fs = require('fs');
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    return res.sendFile('index.html', { root: clientDist }, (err) => {
      if (err && !res.headersSent) {
        res.status(500).send('Erreur lors du chargement de la page.');
      }
    });
  }
  res.send('Maberr COD Pro API Server Running');
});

// Daily WhatsApp Report Scheduler (checks every minute against Africa/Casablanca HH:mm)
let lastDailyReportSentDate = '';
setInterval(async () => {
  try {
    const settings = db.getSettings();
    if (!settings.dailyReportEnabled || !String(settings.dailyReportPhones || '').trim()) return;
    const now = new Date();
    const casaDate = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
    const casaTime = now.toLocaleTimeString('en-GB', { timeZone: 'Africa/Casablanca', hour: '2-digit', minute: '2-digit', hour12: false });
    const targetTime = String(settings.dailyReportHour || '22:00').trim();
    if (casaTime === targetTime && lastDailyReportSentDate !== casaDate) {
      lastDailyReportSentDate = casaDate;
      console.log(`📲 Envoi automatique du rapport quotidien WhatsApp (${casaDate} ${casaTime})...`);
      await sendDailyWhatsAppReport(settings);
    }
  } catch (e) {
    console.error('Daily WA report scheduler error:', e.message);
  }
}, 60 * 1000);

// Periodic Meta Ads auto-sync every 60 minutes if enabled
setInterval(async () => {
  try {
    const settings = db.getSettings();
    if (settings.metaAdsAutoSync && settings.metaAccessToken && settings.metaAdAccountIds) {
      console.log('📣 Auto-syncing Meta Ads daily spend (60 min)...');
      await syncMetaAdsToDb({ days: 3 });
    }
  } catch (e) {
    console.error('Meta Ads auto-sync error:', e.message);
  }
}, 60 * 60 * 1000);

// Daily automatic lightweight Snapshot + 12h auto-pruning (10/15 days retention)
setInterval(() => {
  try {
    versionHistoryService.pruneAll(db);
  } catch (e) {
    console.error('Version prune error:', e.message);
  }
}, 12 * 60 * 60 * 1000);

setInterval(() => {
  try {
    versionHistoryService.createSnapshot(db, { actor: 'Système', auto: true });
  } catch (e) {
    console.error('Daily snapshot error:', e.message);
  }
}, 24 * 60 * 60 * 1000);

// Check Meta Ads Token expiration every 6 hours and send WhatsApp alert if <= 7d / <= 2d / expired
setInterval(async () => {
  try {
    await checkMetaTokenAndNotify();
  } catch (e) {
    console.error('Meta token check scheduler error:', e.message);
  }
}, 6 * 60 * 60 * 1000);

// Periodic background auto-sync every 30 minutes if enabled
setInterval(async () => {
  try {
    const settings = db.getSettings();
    if (settings.autoSyncMaberr !== false) {
      console.log('⏰ Auto-syncing orders with Maberr & Forcelog API (30 min)...');
      const orders = db.getOrders();
      const maberrOrders = orders.filter(o => (o.transporteur || 'maberr') !== 'forcelog');
      const forcelogOrders = orders.filter(o => o.transporteur === 'forcelog');
      const resM = await maberrService.syncOrders(maberrOrders, settings);
      const resF = await forcelogService.syncOrders(forcelogOrders, settings);
      const totalUpdated = resM.updated + resF.updated;
      if (resM.updated > 0) await applyMaberrSyncUpdates(resM, { delayWhatsAppMs: 2000 });
      if (resF.updated > 0) await applyMaberrSyncUpdates(resF, { delayWhatsAppMs: 2000 });
      if (totalUpdated > 0) {
        db.logAction("MABERR_AUTO_SYNC", `Auto-sync (30 min): ${totalUpdated} statuts mis à jour (Maberr + Forcelog).`);
        console.log(`✅ Auto-sync: ${totalUpdated} status updated and saved.`);
      }
    }
  } catch (e) {
    console.error('Auto-sync error:', e.message);
  }
}, 30 * 60 * 1000); // Every 30 minutes

(async () => {
  if (typeof db.init === 'function') {
    try {
      await db.init();
    } catch (err) {
      console.error('⚠️ Initial db.init() failed, retrying in 5s:', err.message);
      setTimeout(() => db.init().catch(e => console.error('⚠️ Retry db.init() failed:', e.message)), 5000);
    }
  }

  app.listen(PORT, () => {
    console.log(`🚀 Maberr COD Pro server running on http://localhost:${PORT}`);

    // Ensure WhatsApp Leads Group JID is resolved once DB settings are loaded
    const initSettings = db.getSettings();
    if (initSettings.leadsGroupName) {
      const tryResolveGroup = () => {
        if (whatsappService.local.status === 'CONNECTED') {
          whatsappService.local.refreshLeadsGroupJid(initSettings.leadsGroupName).catch(() => {});
        } else {
          setTimeout(tryResolveGroup, 3000);
        }
      };
      tryResolveGroup();
    }

    // 🔄 Démarrage de la file d'attente de synchronisation Google Sheet
    sheetQueueWorker.start();

    // 💾 Backup auto SQLite quotidien (toutes les 24 heures)
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    try {
      db.backupDatabase();
    } catch (e) {
      console.error('Backup initial warning:', e.message);
    }

    setInterval(() => {
      try {
        console.log('⏰ Exécution du backup quotidien de la base SQLite...');
        db.backupDatabase();
      } catch (err) {
        console.error('❌ Erreur lors du backup automatique SQLite:', err.message);
      }
    }, TWENTY_FOUR_HOURS);
  });
})();

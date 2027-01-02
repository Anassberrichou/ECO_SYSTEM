const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./db');
const maberrService = require('./services/maberrService');
const forcelogService = require('./services/forcelogService');
const metaAdsService = require('./services/metaAdsService');
const versionHistoryService = require('./services/versionHistoryService');
const aiAdvisorService = require('./services/aiAdvisorService');
const whatsappService = require('./services/whatsappService');
const webhookService = require('./services/webhookService');
const googleSheetSyncService = require('./services/googleSheetSyncService');
const sheetQueueWorker = require('./services/sheetQueueWorker');
const { createAuthMiddleware } = require('./middleware/auth');
const { registerMetaAdsRoutes } = require('./routes/metaAds');
const { registerVersionRoutes } = require('./routes/versions');
const { registerSmartRelanceRoutes } = require('./routes/smartRelance');
const { registerAiAdvisorRoutes } = require('./routes/aiAdvisor');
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

// WhatsApp Gateway Local (Baileys) sera initialisé après db.init() avec Supabase auth state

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

// ─── SIGNED TOKENS, RATE LIMIT & FAIL-CLOSED AUTH MIDDLEWARE ──
const {
  createSessionToken: createSession,
  verifySessionToken,
  revokeSessionToken,
  extractToken,
  apiAuthGate,
  requireAuth,
  requireAdmin,
  getActorName,
  getAllowedProductsForReq,
  matchesAllowedProducts,
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginAttempts
} = createAuthMiddleware(db);

// Fail-closed global API guard (all /api/* require valid Bearer or ?token= except login/logout/webhooks)
app.use('/api', apiAuthGate);

// ─── AUTHENTICATION ROUTES ──────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  try {
    const ip = req.ip || req.headers['x-forwarded-for'] || 'local';
    const rl = checkLoginRateLimit(ip);
    if (!rl.allowed) {
      return res.status(429).json({ success: false, message: rl.message });
    }

    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Nom d\'utilisateur et mot de passe requis.' });
    }
    const user = db.authenticate(username, password);
    if (!user) {
      recordFailedLogin(ip);
      return res.status(401).json({ success: false, message: 'Identifiant ou mot de passe incorrect (ou compte désactivé).' });
    }
    clearLoginAttempts(ip);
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
  const token = extractToken(req);
  if (token) revokeSessionToken(token);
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

app.delete('/api/leads/:id', requireAdmin, (req, res) => {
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

app.delete('/api/orders/:id', requireAdmin, (req, res) => {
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
app.post('/api/forcelog/test', requireAdmin, async (req, res) => {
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

app.post('/api/media', requireAdmin, (req, res) => {
  try {
    const item = db.addMedia(req.body);
    res.status(201).json({ success: true, data: item });
  } catch (err) {
    console.error('Error adding media:', err.message);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/media/:id', requireAdmin, (req, res) => {
  const item = db.updateMedia(req.params.id, req.body);
  if (!item) return res.status(404).json({ success: false, message: "Asset introuvable" });
  res.json({ success: true, data: item });
});

app.delete('/api/media/:id', requireAdmin, (req, res) => {
  const permanent = req.query.permanent === 'true';
  const success = db.deleteMedia(req.params.id, permanent);
  res.json({ success });
});

app.post('/api/media/:id/restore', requireAdmin, (req, res) => {
  const item = db.restoreMedia(req.params.id);
  if (!item) return res.status(404).json({ success: false, message: "Asset introuvable" });
  res.json({ success: true, data: item });
});

// ─── SETTINGS & INTEGRATIONS (SANITIZED BY ROLE) ────────────
app.get('/api/settings', requireAuth, (req, res) => {
  const settings = db.getSettings() || {};
  if (req.user?.role !== 'admin') {
    return res.json({
      success: true,
      data: {
        defaultTransporteur: settings.defaultTransporteur || 'maberr',
        productCodePrefixes: settings.productCodePrefixes || {},
        fraisLivraisonLivre: settings.fraisLivraisonLivre || 38,
        fraisLivraisonRetour: settings.fraisLivraisonRetour || 15,
        coutEmballage: settings.coutEmballage || 5
      }
    });
  }
  // Never expose raw encrypted agent code vault in generic settings response
  const { agentCodeVault, ...safeAdminSettings } = settings;
  res.json({ success: true, data: safeAdminSettings });
});

app.put('/api/settings', requireAdmin, (req, res) => {
  const updated = db.updateSettings(req.body);
  const { agentCodeVault, ...safeAdminSettings } = updated || {};
  res.json({ success: true, data: safeAdminSettings });
});

app.post('/api/settings/test-maberr', requireAdmin, async (req, res) => {
  const settings = { ...db.getSettings(), ...req.body };
  const result = await maberrService.testConnection(settings);
  res.json(result);
});

// 🟢 WHATSAPP GATEWAY LOCAL (Baileys) ENDPOINTS
app.get('/api/whatsapp/status', (req, res) => {
  res.json({ success: true, ...whatsappService.local.getStatus() });
});

app.post('/api/whatsapp/connect', requireAdmin, async (req, res) => {
  whatsappService.local.connect().catch(e => console.error('Connect error:', e));
  res.json({ success: true, message: "Connexion initiée...", ...whatsappService.local.getStatus() });
});

app.post('/api/whatsapp/disconnect', requireAdmin, async (req, res) => {
  const result = await whatsappService.local.disconnect();
  res.json(result);
});

app.post('/api/whatsapp/send', async (req, res) => {
  const { phone, message } = req.body;
  const result = await whatsappService.sendMessage(null, null, phone, message);
  res.json(result);
});

app.post('/api/settings/test-whatsapp', requireAdmin, async (req, res) => {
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

app.post('/api/settings/test-google-sheet', requireAdmin, async (req, res) => {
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
app.get('/api/whatsapp/groups', requireAdmin, async (req, res) => {
  try {
    const groups = await whatsappService.local.getGroups();
    res.json({ success: true, data: groups });
  } catch (err) {
    res.json({ success: false, message: err.message, data: [] });
  }
});

// Set leads group by name → find JID + save to settings
app.post('/api/whatsapp/leads-group', requireAdmin, async (req, res) => {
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
app.post('/api/whatsapp/parse-lead-test', requireAdmin, (req, res) => {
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
app.get('/api/logs', requireAdmin, (req, res) => {
  const logs = db.getLogs();
  res.json({ success: true, data: logs });
});

// ─── DATA IMPORT ROUTES (Google Sheet & JSON) ───────────────
const importerService = require('./services/importer');

app.post('/api/import/google-sheet-url', requireAdmin, async (req, res) => {
  try {
    const { sheetUrl } = req.body;
    if (!sheetUrl) return res.status(400).json({ success: false, message: "URL Google Sheet manquante." });
    const result = await importerService.importFromGoogleSheetUrl(sheetUrl);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/import/historical-orders', requireAdmin, async (req, res) => {
  try {
    const { sheetUrl, csvText } = req.body || {};
    const result = await importerService.importHistoricalOrders({ sheetUrl, csvText });
    res.status(result.success ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/import/json', requireAdmin, (req, res) => {
  try {
    const result = importerService.importFromJSON(req.body);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/import/apps-script-code', requireAdmin, (req, res) => {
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
app.get('/api/expenses', requireAdmin, (req, res) => {
  const expenses = db.getExpenses();
  res.json({ success: true, data: expenses });
});

app.post('/api/expenses', requireAdmin, (req, res) => {
  try {
    const expense = db.addExpense(req.body);
    res.status(201).json({ success: true, data: expense });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.delete('/api/expenses/:id', requireAdmin, (req, res) => {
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

app.post('/api/expenses/import-viper', requireAdmin, (req, res) => {
  try {
    const transactions = req.body.transactions || [];
    const updated = db.importViperTransactions(transactions);
    res.json({ success: true, count: transactions.length, data: updated });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

app.get('/api/finance/advanced', requireAdmin, (req, res) => {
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

app.get('/api/webhooks/logs', requireAdmin, (req, res) => {
  res.json({ success: true, data: webhookService.getWebhookLogs() });
});

app.post('/api/webhooks/test', requireAdmin, async (req, res) => {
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

// ─── MODULAR ROUTES (Smart Relance, Meta Ads API, Version History & Full Backup) ───
registerSmartRelanceRoutes(app, { db, forcelogService, maberrService, requireAuth });
const { syncMetaAdsToDb, checkMetaTokenAndNotify } = registerMetaAdsRoutes(app, {
  db,
  metaAdsService,
  whatsappService,
  requireAdmin
});
registerVersionRoutes(app, { db, versionHistoryService, requireAdmin, getActorName });
registerAiAdvisorRoutes(app, { db, aiAdvisorService, whatsappService, requireAdmin });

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
      if (settings.aiDailyWhatsappEnabled) {
        await aiAdvisorService.sendAiWhatsAppDigest(db, whatsappService, { mode: 'daily' }).catch(e => {
          console.error('AI daily WhatsApp digest error:', e.message);
        });
      }
    }
  } catch (e) {
    console.error('Daily WA report scheduler error:', e.message);
  }
}, 60 * 1000);

// Periodic AI Advisor critical-alert WhatsApp check (every 60 minutes, only sends NEW critical IDs)
setInterval(async () => {
  try {
    const settings = db.getSettings();
    if (!settings.aiCriticalWhatsappEnabled || !String(settings.dailyReportPhones || '').trim()) return;
    const analysis = aiAdvisorService.analyzeBusiness(db, { periodDays: 30 });
    const criticalIds = analysis.decisions
      .filter(d => d.status === 'pending' && d.priority === 'critical')
      .map(d => d.id);
    const alreadyNotified = new Set(Array.isArray(settings.aiNotifiedCriticalIds) ? settings.aiNotifiedCriticalIds : []);
    const newIds = criticalIds.filter(id => !alreadyNotified.has(id));
    if (newIds.length > 0) {
      const waRes = await aiAdvisorService.sendAiWhatsAppDigest(db, whatsappService, {
        mode: 'critical',
        onlyIds: newIds
      });
      if (waRes?.success) {
        db.updateSettings({ aiNotifiedCriticalIds: criticalIds.slice(0, 100) });
      }
    } else if (criticalIds.length !== alreadyNotified.size) {
      // Keep notified set synced when alerts are resolved
      db.updateSettings({ aiNotifiedCriticalIds: criticalIds.slice(0, 100) });
    }
  } catch (e) {
    console.error('AI critical alert scheduler error:', e.message);
  }
}, 60 * 60 * 1000);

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

  // Bind Supabase Prisma client to WhatsApp Baileys so session persists across Railway deploys without a Volume
  if (db.prisma && typeof whatsappService.local.setPrisma === 'function') {
    whatsappService.local.setPrisma(db.prisma, process.env.STORE_ID || 'store_default_primary');
  }
  whatsappService.local.init().catch(e => console.error('Error initializing Local WhatsApp:', e));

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

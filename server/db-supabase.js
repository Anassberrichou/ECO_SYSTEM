
/**
 * server/db-supabase.js
 * Supabase (PostgreSQL via Prisma) backed Database manager.
 * - Loads all store data from Supabase on init() into fast in-memory cache (this.data)
 * - Keeps synchronous read API for full compatibility with existing routes & services
 * - Persists every create/update/delete immediately to Supabase PostgreSQL
 */

require('dotenv').config();
const crypto = require('crypto');
const { PrismaClient } = require('@prisma/client');
const { SORTIE_STATUS_KEYWORDS } = require('./constants');

const STORE_ID = process.env.STORE_ID || 'store_default_primary';

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(plain, stored) {
  if (!stored || !plain) return false;
  const s = String(stored);
  if (s.startsWith('scrypt:')) {
    const parts = s.split(':');
    if (parts.length !== 3) return false;
    const [, salt, hashHex] = parts;
    const derived = crypto.scryptSync(String(plain), salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }
  // Legacy plaintext compatibility (auto-upgraded to scrypt on login)
  const a = Buffer.from(String(plain), 'utf8');
  const b = Buffer.from(s, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function sanitizeUser(u) {
  if (!u) return null;
  const { password, passwordHash, ...safe } = u;
  return safe;
}

const CODE_VAULT_KEY = crypto
  .createHash('sha256')
  .update(process.env.AUTH_SECRET || process.env.DATABASE_URL || 'maberr_cod_pro_fallback_secret')
  .digest();

function encryptVaultCode(plain) {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', CODE_VAULT_KEY, iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

function decryptVaultCode(blob) {
  if (!blob || !String(blob).startsWith('v1:')) return '';
  try {
    const [, ivHex, tagHex, encHex] = String(blob).split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', CODE_VAULT_KEY, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const dec = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]);
    return dec.toString('utf8');
  } catch {
    return '';
  }
}

class SupabaseDatabase {
  constructor() {
    this.prisma = new PrismaClient();
    this.initialized = false;
    this._changeListeners = new Set();
    this.data = {
      settings: {
        maberrApiToken: '',
        maberrBaseUrl: 'https://maberr.ma/apiclient',
        greenApiInstanceId: '',
        greenApiToken: '',
        autoSyncMaberr: true,
        syncIntervalMinutes: 30,
        googleSheetWebhookUrl: '',
        whatsappTemplates: {},
        leadsGroupName: 'Leads Sneakers',
        autoWhatsAppOnStatus: true,
        autoWhatsAppOnLeadStatus: true,
        enableGoogleSheetSync: false,
        autoSendMaberrOnValidate: true
      },
      leads: [],
      orders: [],
      inventory: [],
      team: [],
      expenses: [],
      users: [],
      blacklist: [],
      logs: [],
      media: [],
      products: []
    };
  }

  onChange(fn) {
    this._changeListeners.add(fn);
    return () => this._changeListeners.delete(fn);
  }

  _emitChange(entity = 'all') {
    for (const fn of this._changeListeners) {
      try { fn(entity); } catch {}
    }
  }

  _persist(label, promiseFn) {
    const run = async (attempt = 1) => {
      try {
        await promiseFn();
      } catch (err) {
        if (attempt < 3 && (err.code === 'P1017' || err.code === 'P1001' || String(err.message).includes('closed the connection'))) {
          await new Promise(r => setTimeout(r, 1000 * attempt));
          return run(attempt + 1);
        }
        console.error(`❌ [Supabase:${label}]`, err.message);
      }
    };
    run();
  }

  async _queryWithRetry(label, fn) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        return await fn();
      } catch (err) {
        console.warn(`⚠️ [Supabase:${label}] Tentative ${attempt}/4 échouée: ${err.message}`);
        if (attempt === 4) throw err;
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  }

  async init() {
    if (this.initialized) return;
    console.log('🔌 [Supabase] Connexion à PostgreSQL...');

    await this._queryWithRetry('store', () =>
      this.prisma.store.upsert({
        where: { id: STORE_ID },
        update: {},
        create: { id: STORE_ID, slug: 'default-store', name: 'ECO_SYSTEM Store', status: 'ACTIVE', plan: 'PRO' }
      })
    );

    const settingsRow = await this._queryWithRetry('settings', () => this.prisma.storeSettings.findUnique({ where: { storeId: STORE_ID } }));
    const leadsRows = await this._queryWithRetry('leads', () => this.prisma.lead.findMany({ where: { storeId: STORE_ID }, orderBy: { createdAt: 'desc' } }));
    const ordersRows = await this._queryWithRetry('orders', () => this.prisma.order.findMany({ where: { storeId: STORE_ID }, orderBy: { createdAt: 'desc' } }));
    const inventoryRows = await this._queryWithRetry('inventory', () => this.prisma.inventoryItem.findMany({ where: { storeId: STORE_ID } }));
    const expensesRows = await this._queryWithRetry('expenses', () => this.prisma.expense.findMany({ where: { storeId: STORE_ID }, orderBy: { date: 'desc' } }));
    const usersRows = await this._queryWithRetry('users', () => this.prisma.user.findMany({ where: { storeId: STORE_ID } }));
    const blacklistRows = await this._queryWithRetry('blacklist', () => this.prisma.blacklist.findMany({ where: { storeId: STORE_ID } }));
    const productsRows = await this._queryWithRetry('products', () => this.prisma.product.findMany({ where: { storeId: STORE_ID }, orderBy: { createdAt: 'desc' } }));
    const mediaRows = [];
    const logsRows = [];

    // Load heavy media/logs in background so server starts immediately
    setTimeout(async () => {
      try {
        const mRows = await this._queryWithRetry('media-bg', () => this.prisma.media.findMany({ where: { storeId: STORE_ID }, orderBy: { uploadedAt: 'desc' }, take: 100 }));
        this.data.media = mRows.map(m => ({
          id: m.id, filename: m.filename, title: m.title || '', produit: m.produit || '',
          collection: m.collection || '', storage: m.storage || 'local', altText: m.altText || '',
          url: m.url, sizeKB: m.sizeKB || 0, dimensions: m.dimensions || '',
          tags: Array.isArray(m.tags) ? m.tags : [], subtitle: m.subtitle || '',
          status: m.status || 'Actif',
          uploadedAt: m.uploadedAt ? m.uploadedAt.toISOString() : new Date().toISOString()
        }));
      } catch (e) {
        console.warn('⚠️ [Supabase:media-bg]', e.message);
      }
      try {
        const lRows = await this._queryWithRetry('logs-bg', () => this.prisma.activityLog.findMany({ where: { storeId: STORE_ID }, orderBy: { timestamp: 'desc' }, take: 200 }));
        this.data.logs = lRows.map(l => ({
          id: l.id,
          timestamp: l.timestamp ? l.timestamp.toISOString() : new Date().toISOString(),
          action: l.action,
          description: l.details || ''
        }));
      } catch (e) {
        console.warn('⚠️ [Supabase:logs-bg]', e.message);
      }
    }, 1000);

    if (settingsRow) {
      const extra = (settingsRow.extraConfig && typeof settingsRow.extraConfig === 'object') ? settingsRow.extraConfig : {};
      this.data.settings = {
        ...this.data.settings,
        maberrApiToken: settingsRow.maberrApiToken || '',
        maberrBaseUrl: settingsRow.maberrBaseUrl || 'https://maberr.ma/apiclient',
        autoSyncMaberr: settingsRow.autoSyncMaberr !== false,
        syncIntervalMinutes: Number(settingsRow.syncIntervalMinutes) || 30,
        greenApiInstanceId: settingsRow.greenApiInstanceId || '',
        greenApiToken: settingsRow.greenApiToken || '',
        whatsappTemplates: settingsRow.whatsappTemplates || {},
        ...extra
      };
    }

    this.data.leads = leadsRows.map(l => ({
      id: l.id,
      date: l.date || '',
      nom: l.nom || '',
      telephone: l.telephone || '',
      ville: l.ville || '',
      adresse: l.adresse || '',
      produit: l.produit || '',
      variante: l.variante || '',
      quantite: Number(l.quantite) || 1,
      prix: Number(l.prix) || 0,
      commentaire: l.commentaire || '',
      source: l.source || '',
      agent: l.agentUsername || 'Non assigné',
      confirmation: l.confirmation || 'Nouveau',
      transporteur: l.transporteur || 'maberr',
      isDuplicate: Boolean(l.isDuplicate),
      duplicateOfId: l.duplicateOfId || null,
      duplicateReason: l.duplicateReason || null,
      createdAt: l.createdAt ? l.createdAt.toISOString() : new Date().toISOString(),
      convertedOrderId: l.convertedOrderId || null,
      orderCode: l.orderCode || null
    }));

    const leadAgentByOrderId = {};
    const leadAgentByCode = {};
    for (const l of this.data.leads) {
      if (l.agent && l.agent !== 'Non assigné') {
        if (l.convertedOrderId) leadAgentByOrderId[l.convertedOrderId] = l.agent;
        if (l.orderCode) leadAgentByCode[String(l.orderCode).trim().toLowerCase()] = l.agent;
      }
    }

    this.data.orders = ordersRows.map(o => {
      const th = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
      const metaAgent = th.find(h => h && h.agentOwner)?.agentOwner || '';
      const codeKey = String(o.codeSuivi || '').trim().toLowerCase();
      const resolvedAgent = metaAgent || leadAgentByOrderId[o.id] || (codeKey ? leadAgentByCode[codeKey] : '') || '';
      return {
        id: o.id,
        date: o.date || '',
        codeSuivi: o.codeSuivi || '',
        destinataire: o.destinataire || '',
        telephone: o.telephone || '',
        ville: o.ville || '',
        adresse: o.adresse || '',
        marchandise: o.marchandise || '',
        variante: o.variante || '',
        quantite: Number(o.quantite) || 1,
        prix: Number(o.prix) || 0,
        commentaire: o.commentaire || '',
        confirmation: o.confirmation || 'Valider',
        transporteur: o.transporteur || 'maberr',
        statut: o.statut || 'En attente',
        statutLabel: o.statutLabel || o.statut || 'En attente',
        agent: resolvedAgent,
        interditOuvrir: Boolean(o.interditOuvrir),
        echange: Boolean(o.echange),
        interditEssaie: Boolean(o.interditEssaie),
        maberrSent: Boolean(o.maberrSent),
        lastSync: o.lastSync ? o.lastSync.toISOString() : null,
        trackingHistory: th,
        importedFromSheet: Boolean(o.importedFromSheet),
        createdAt: o.createdAt ? o.createdAt.toISOString() : new Date().toISOString()
      };
    });

    this.data.inventory = inventoryRows.map(i => ({
      id: i.id,
      produit: i.produit,
      variante: i.variante || '',
      stockInitial: Number(i.stockInitial) || 0,
      prixVente: Number(i.prixVente) || 0,
      coutAchat: Number(i.coutAchat) || 0
    }));

    this.data.expenses = expensesRows.map(e => ({
      id: e.id,
      date: e.date,
      type: e.type,
      source: e.source || '',
      montant: Number(e.montant) || 0,
      description: e.description || '',
      produit: e.produit || '',
      createdAt: e.createdAt ? e.createdAt.toISOString() : new Date().toISOString()
    }));

    this.data.users = usersRows.map(u => ({
      id: u.id,
      username: u.username,
      password: u.passwordHash,
      nom: u.nom,
      role: u.role === 'STORE_ADMIN' || u.role === 'SUPER_ADMIN' ? 'admin' : 'agent',
      teamRole: u.teamRole || (u.role === 'STORE_ADMIN' || u.role === 'SUPER_ADMIN' ? 'Administrateur' : 'Confirmation'),
      telephone: u.telephone || '',
      statut: u.statut || 'Actif',
      createdAt: u.createdAt ? u.createdAt.toISOString() : new Date().toISOString()
    }));

    this.data.blacklist = blacklistRows.map(b => ({
      id: b.id,
      telephone: b.telephone,
      nom: b.nom || '',
      motif: b.motif || '',
      date: b.date || ''
    }));

    this.data.media = mediaRows.map(m => ({
      id: m.id,
      filename: m.filename,
      title: m.title || '',
      produit: m.produit || '',
      collection: m.collection || '',
      storage: m.storage || 'local',
      altText: m.altText || '',
      url: m.url,
      sizeKB: m.sizeKB || 0,
      dimensions: m.dimensions || '',
      tags: Array.isArray(m.tags) ? m.tags : [],
      subtitle: m.subtitle || '',
      status: m.status || 'Actif',
      uploadedAt: m.uploadedAt ? m.uploadedAt.toISOString() : new Date().toISOString()
    }));

    this.data.products = productsRows.map(p => ({
      id: p.id,
      nom: p.nom,
      sku: p.sku || '',
      categorie: p.categorie || '',
      marque: p.marque || '',
      description: p.description || '',
      prixAchat: Number(p.prixAchat) || 0,
      prixVente: Number(p.prixVente) || 0,
      statut: p.statut || 'Actif',
      imagePrincipale: p.imagePrincipale || '',
      images: Array.isArray(p.images) ? p.images : [],
      couleurs: Array.isArray(p.couleurs) ? p.couleurs : [],
      tailles: Array.isArray(p.tailles) ? p.tailles : [],
      createdAt: p.createdAt ? p.createdAt.toISOString() : new Date().toISOString(),
      updatedAt: p.updatedAt ? p.updatedAt.toISOString() : new Date().toISOString()
    }));

    this.data.logs = logsRows.map(l => ({
      id: l.id,
      timestamp: l.timestamp ? l.timestamp.toISOString() : new Date().toISOString(),
      action: l.action,
      description: l.details || ''
    }));

    this.initialized = true;
    console.log(`✅ [Supabase] Chargé: ${this.data.leads.length} leads, ${this.data.orders.length} orders, ${this.data.products.length} produits, ${this.data.inventory.length} stock`);
  }

  save() { }

  // ─── SETTINGS ──────────────────────────────────────────────────────────────
  getSettings() {
    return this.data.settings;
  }

  updateSettings(newSettings) {
    this.data.settings = { ...this.data.settings, ...newSettings };
    const s = this.data.settings;
    this._persist('updateSettings', () =>
      this.prisma.storeSettings.upsert({
        where: { storeId: STORE_ID },
        update: {
          maberrApiToken: s.maberrApiToken || null,
          maberrBaseUrl: s.maberrBaseUrl || 'https://maberr.ma/apiclient',
          autoSyncMaberr: s.autoSyncMaberr !== false,
          syncIntervalMinutes: Number(s.syncIntervalMinutes) || 30,
          greenApiInstanceId: s.greenApiInstanceId || null,
          greenApiToken: s.greenApiToken || null,
          whatsappTemplates: s.whatsappTemplates || {},
          extraConfig: {
            leadsGroupName: s.leadsGroupName || 'Leads Sneakers',
            autoWhatsAppOnStatus: s.autoWhatsAppOnStatus !== false,
            autoWhatsAppOnLeadStatus: s.autoWhatsAppOnLeadStatus !== false,
            autoSendMaberrOnValidate: s.autoSendMaberrOnValidate !== false,
            enableGoogleSheetSync: Boolean(s.enableGoogleSheetSync),
            googleSheetWebhookUrl: s.googleSheetWebhookUrl || '',
            forcelogApiToken: s.forcelogApiToken || '',
            forcelogBaseUrl: s.forcelogBaseUrl || 'https://api.forcelog.ma/customer',
            forcelogPickupPhone: s.forcelogPickupPhone || '',
            forcelogPickupCity: s.forcelogPickupCity || '',
            forcelogPickupAddress: s.forcelogPickupAddress || '',
            defaultTransporteur: s.defaultTransporteur || 'maberr',
            dailyReportEnabled: Boolean(s.dailyReportEnabled),
            dailyReportHour: s.dailyReportHour || '22:00',
            dailyReportPhones: s.dailyReportPhones || '',
            productCodePrefixes: s.productCodePrefixes || {},
            agentCodeVault: s.agentCodeVault || {},
            deliveryNotes: Array.isArray(s.deliveryNotes) ? s.deliveryNotes : []
          }
        },
        create: {
          storeId: STORE_ID,
          maberrApiToken: s.maberrApiToken || null,
          maberrBaseUrl: s.maberrBaseUrl || 'https://maberr.ma/apiclient',
          autoSyncMaberr: s.autoSyncMaberr !== false,
          syncIntervalMinutes: Number(s.syncIntervalMinutes) || 30,
          greenApiInstanceId: s.greenApiInstanceId || null,
          greenApiToken: s.greenApiToken || null,
          whatsappTemplates: s.whatsappTemplates || {},
          extraConfig: {
            leadsGroupName: s.leadsGroupName || 'Leads Sneakers',
            autoWhatsAppOnStatus: s.autoWhatsAppOnStatus !== false,
            autoWhatsAppOnLeadStatus: s.autoWhatsAppOnLeadStatus !== false,
            autoSendMaberrOnValidate: s.autoSendMaberrOnValidate !== false,
            enableGoogleSheetSync: Boolean(s.enableGoogleSheetSync),
            googleSheetWebhookUrl: s.googleSheetWebhookUrl || '',
            forcelogApiToken: s.forcelogApiToken || '',
            forcelogBaseUrl: s.forcelogBaseUrl || 'https://api.forcelog.ma/customer',
            forcelogPickupPhone: s.forcelogPickupPhone || '',
            forcelogPickupCity: s.forcelogPickupCity || '',
            forcelogPickupAddress: s.forcelogPickupAddress || '',
            defaultTransporteur: s.defaultTransporteur || 'maberr',
            dailyReportEnabled: Boolean(s.dailyReportEnabled),
            dailyReportHour: s.dailyReportHour || '22:00',
            dailyReportPhones: s.dailyReportPhones || '',
            productCodePrefixes: s.productCodePrefixes || {},
            agentCodeVault: s.agentCodeVault || {},
            deliveryNotes: Array.isArray(s.deliveryNotes) ? s.deliveryNotes : []
          }
        }
      })
    );
    return this.data.settings;
  }

  // ─── LEADS ─────────────────────────────────────────────────────────────────
  checkDuplicateLead(phone, product = '', hours = 48) {
    if (!phone) return null;
    const cleanPhone = String(phone).replace(/\s+/g, '').replace(/^\+212/, '0').replace(/^212/, '0').trim();
    if (cleanPhone.length < 8) return null;

    const cutoff = Date.now() - hours * 3600 * 1000;
    const normProd = (product || '').toLowerCase().trim();

    const matchingLead = this.data.leads.find(l => {
      const lPhone = String(l.telephone || '').replace(/\s+/g, '').replace(/^\+212/, '0').replace(/^212/, '0').trim();
      const created = l.createdAt ? new Date(l.createdAt).getTime() : 0;
      if (lPhone === cleanPhone && created >= cutoff) {
        if (!normProd) return true;
        const lProd = (l.produit || '').toLowerCase().trim();
        return !lProd || lProd.includes(normProd) || normProd.includes(lProd);
      }
      return false;
    });

    if (matchingLead) {
      return {
        isDuplicate: true,
        duplicateOfId: matchingLead.id,
        duplicateReason: `Doublon potentiel avec le lead du ${matchingLead.date || 'récemment'} (${matchingLead.produit || 'même client'})`
      };
    }

    const matchingOrder = this.data.orders.find(o => {
      const oPhone = String(o.telephone || '').replace(/\s+/g, '').replace(/^\+212/, '0').replace(/^212/, '0').trim();
      const created = o.createdAt ? new Date(o.createdAt).getTime() : 0;
      if (oPhone === cleanPhone && created >= cutoff) {
        if (!normProd) return true;
        const oProd = (o.marchandise || '').toLowerCase().trim();
        return !oProd || oProd.includes(normProd) || normProd.includes(oProd);
      }
      return false;
    });

    if (matchingOrder) {
      return {
        isDuplicate: true,
        duplicateOfId: matchingOrder.id,
        duplicateReason: `Commande existante (${matchingOrder.codeSuivi || ''}) dans les dernières ${hours}h`
      };
    }

    return null;
  }

  getLeads() {
    return this.data.leads;
  }

  getLeadById(id) {
    return this.data.leads.find(l => l.id === id) || null;
  }

  addLead(leadData) {
    const id = 'lead_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const createdAt = new Date().toISOString();
    const dupCheck = this.checkDuplicateLead(leadData.telephone, leadData.produit, 48);

    const lead = {
      id,
      date: leadData.date || createdAt.split('T')[0],
      nom: leadData.nom || 'Client',
      telephone: leadData.telephone || '',
      ville: leadData.ville || '',
      adresse: leadData.adresse || '',
      produit: leadData.produit || '',
      variante: leadData.variante || '',
      quantite: Number(leadData.quantite) || 1,
      prix: Number(leadData.prix) || 0,
      commentaire: leadData.commentaire || '',
      source: leadData.source || 'Manuel',
      agent: leadData.agent || 'Non assigné',
      confirmation: leadData.confirmation || 'Nouveau',
      transporteur: leadData.transporteur || this.data.settings.defaultTransporteur || 'maberr',
      isDuplicate: dupCheck ? true : false,
      duplicateOfId: dupCheck ? dupCheck.duplicateOfId : null,
      duplicateReason: dupCheck ? dupCheck.duplicateReason : null,
      createdAt,
      convertedOrderId: null,
      orderCode: null
    };

    this.data.leads.unshift(lead);
    this._emitChange('leads');
    this._persist('addLead', () =>
      this.prisma.lead.create({
        data: {
          id: lead.id,
          storeId: STORE_ID,
          date: lead.date,
          nom: lead.nom,
          telephone: lead.telephone,
          ville: lead.ville,
          adresse: lead.adresse,
          produit: lead.produit,
          variante: lead.variante,
          quantite: lead.quantite,
          prix: lead.prix,
          commentaire: lead.commentaire,
          source: lead.source,
          agentUsername: lead.agent,
          confirmation: lead.confirmation,
          transporteur: lead.transporteur,
          isDuplicate: lead.isDuplicate,
          duplicateOfId: lead.duplicateOfId,
          duplicateReason: lead.duplicateReason
        }
      })
    );
    return lead;
  }

  updateLead(id, updates) {
    const idx = this.data.leads.findIndex(l => l.id === id);
    if (idx === -1) return null;

    const current = this.data.leads[idx];
    const updated = { ...current, ...updates };
    this.data.leads[idx] = updated;
    this._emitChange('leads');

    this._persist('updateLead', () =>
      this.prisma.lead.update({
        where: { id },
        data: {
          date: updated.date,
          nom: updated.nom,
          telephone: updated.telephone,
          ville: updated.ville,
          adresse: updated.adresse,
          produit: updated.produit,
          variante: updated.variante,
          quantite: Number(updated.quantite) || 1,
          prix: Number(updated.prix) || 0,
          commentaire: updated.commentaire,
          source: updated.source,
          agentUsername: updated.agent,
          confirmation: updated.confirmation,
          transporteur: updated.transporteur || 'maberr',
          convertedOrderId: updated.convertedOrderId,
          orderCode: updated.orderCode
        }
      })
    );

    if (updates.confirmation === 'Valider' && !current.convertedOrderId && !updates.convertedOrderId) {
      const order = this.convertLeadToOrder(id);
      return { ...this.getLeadById(id), converted: true, order };
    }
    return updated;
  }

  deleteLead(id) {
    const lenBefore = this.data.leads.length;
    this.data.leads = this.data.leads.filter(l => l.id !== id);
    if (this.data.leads.length < lenBefore) {
      this._emitChange('leads');
      this._persist('deleteLead', () => this.prisma.lead.delete({ where: { id } }));
      return true;
    }
    return false;
  }

  // ─── ORDERS ────────────────────────────────────────────────────────────────
  getOrders() {
    return this.data.orders;
  }

  getOrderById(id) {
    return this.data.orders.find(o => o.id === id) || null;
  }

  addOrder(orderData) {
    const id = orderData.id || ('ord_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6));
    const createdAt = new Date().toISOString();
    const order = {
      id,
      date: orderData.date || createdAt.split('T')[0],
      codeSuivi: orderData.codeSuivi || this.generateNextCode(orderData.marchandise),
      destinataire: orderData.destinataire || 'Client',
      telephone: orderData.telephone || '',
      ville: orderData.ville || '',
      adresse: orderData.adresse || '',
      marchandise: orderData.marchandise || '',
      variante: orderData.variante || '',
      quantite: Number(orderData.quantite) || 1,
      prix: Number(orderData.prix) || 0,
      commentaire: orderData.commentaire || '',
      confirmation: orderData.confirmation || 'Valider',
      transporteur: orderData.transporteur || this.data.settings.defaultTransporteur || 'maberr',
      statut: orderData.statut || 'En attente',
      statutLabel: orderData.statutLabel || orderData.statut || 'En attente',
      interditOuvrir: Boolean(orderData.interditOuvrir),
      echange: Boolean(orderData.echange),
      interditEssaie: Boolean(orderData.interditEssaie),
      maberrSent: Boolean(orderData.maberrSent),
      lastSync: orderData.lastSync || null,
      trackingHistory: Array.isArray(orderData.trackingHistory) ? orderData.trackingHistory : [],
      importedFromSheet: Boolean(orderData.importedFromSheet),
      createdAt
    };

    this.data.orders.unshift(order);
    this._emitChange('orders');
    this._persist('addOrder', () =>
      this.prisma.order.create({
        data: {
          id: order.id,
          storeId: STORE_ID,
          date: order.date,
          codeSuivi: order.codeSuivi,
          destinataire: order.destinataire,
          telephone: order.telephone,
          ville: order.ville,
          adresse: order.adresse,
          marchandise: order.marchandise,
          variante: order.variante,
          quantite: order.quantite,
          prix: order.prix,
          commentaire: order.commentaire,
          confirmation: order.confirmation,
          transporteur: order.transporteur,
          statut: order.statut,
          statutLabel: order.statutLabel,
          interditOuvrir: order.interditOuvrir,
          echange: order.echange,
          interditEssaie: order.interditEssaie,
          maberrSent: order.maberrSent,
          lastSync: order.lastSync ? new Date(order.lastSync) : null,
          trackingHistory: order.trackingHistory,
          importedFromSheet: order.importedFromSheet
        }
      })
    );
    return order;
  }

  updateOrder(id, updates) {
    const idx = this.data.orders.findIndex(o => o.id === id);
    if (idx === -1) return null;

    const updated = { ...this.data.orders[idx], ...updates };
    this.data.orders[idx] = updated;
    this._emitChange('orders');

    this._persist('updateOrder', () =>
      this.prisma.order.update({
        where: { id },
        data: {
          date: updated.date,
          codeSuivi: updated.codeSuivi,
          destinataire: updated.destinataire,
          telephone: updated.telephone,
          ville: updated.ville,
          adresse: updated.adresse,
          marchandise: updated.marchandise,
          variante: updated.variante,
          quantite: Number(updated.quantite) || 1,
          prix: Number(updated.prix) || 0,
          commentaire: updated.commentaire,
          confirmation: updated.confirmation,
          transporteur: updated.transporteur || 'maberr',
          statut: updated.statut,
          statutLabel: updated.statutLabel,
          interditOuvrir: Boolean(updated.interditOuvrir),
          echange: Boolean(updated.echange),
          interditEssaie: Boolean(updated.interditEssaie),
          maberrSent: Boolean(updated.maberrSent),
          lastSync: updated.lastSync ? new Date(updated.lastSync) : null,
          trackingHistory: updated.trackingHistory || []
        }
      })
    );
    return updated;
  }

  deleteOrder(id) {
    const lenBefore = this.data.orders.length;
    this.data.orders = this.data.orders.filter(o => o.id !== id);
    if (this.data.orders.length < lenBefore) {
      this._emitChange('orders');
      this._persist('deleteOrder', () => this.prisma.order.delete({ where: { id } }));
      return true;
    }
    return false;
  }

  generateNextCode(produit = '') {
    const prefixes = this.data.settings?.productCodePrefixes || {};
    const normProd = String(produit || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

    // Find matching product prefix (exact match first, then word-boundary/contains match)
    let rawCodeSpec = '';
    if (normProd) {
      for (const [prodKey, val] of Object.entries(prefixes)) {
        if (!val) continue;
        const normKey = String(prodKey).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        if (normKey && normProd === normKey) {
          rawCodeSpec = String(val).trim();
          break;
        }
      }
      if (!rawCodeSpec) {
        for (const [prodKey, val] of Object.entries(prefixes)) {
          if (!val) continue;
          const normKey = String(prodKey).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
          if (normKey && (normProd.includes(normKey) || normKey.includes(normProd))) {
            rawCodeSpec = String(val).trim();
            break;
          }
        }
      }
    }

    if (rawCodeSpec) {
      // Support "ASI" (starts at 1), "ASI1" (starts at 1), or "ASICS280" (starts at 280)
      const specMatch = rawCodeSpec.match(/^([A-Za-z0-9_-]*?[A-Za-z_-])(\d*)$/);
      const prefix = specMatch ? specMatch[1].toUpperCase() : rawCodeSpec.toUpperCase();
      const startAt = specMatch && specMatch[2] ? parseInt(specMatch[2], 10) : 1;

      const esc = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`^${esc}(\\d+)$`, 'i');
      let maxNum = startAt - 1;
      for (const o of this.data.orders) {
        const m = String(o.codeSuivi || '').trim().match(re);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > maxNum && n < 999999) maxNum = n;
        }
      }
      return `${prefix}${maxNum + 1}`;
    }

    // Fallback default: CMD-1001, CMD-1002...
    const codes = this.data.orders.map(o => o.codeSuivi).filter(Boolean);
    let maxNum = 1000;
    codes.forEach(c => {
      const m = String(c).match(/^CMD-(\d+)$/i);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxNum && n < 999999) maxNum = n;
      }
    });
    return `CMD-${maxNum + 1}`;
  }

  convertLeadToOrder(leadId) {
    const lead = this.getLeadById(leadId);
    if (!lead) return null;
    if (lead.convertedOrderId) {
      return this.getOrderById(lead.convertedOrderId);
    }

    const order = this.addOrder({
      date: new Date().toISOString().split('T')[0],
      destinataire: lead.nom,
      telephone: lead.telephone,
      ville: lead.ville,
      adresse: lead.adresse,
      marchandise: lead.produit,
      variante: lead.variante,
      quantite: lead.quantite || 1,
      prix: lead.prix || 0,
      commentaire: lead.commentaire,
      agent: lead.agent && lead.agent !== 'Non assigné' ? lead.agent : '',
      confirmation: 'Valider',
      transporteur: lead.transporteur || this.data.settings.defaultTransporteur || 'maberr',
      statut: 'En attente',
      statutLabel: 'En attente',
      trackingHistory: lead.agent && lead.agent !== 'Non assigné'
        ? [{ status: 'AGENT_ASSIGNED', label: `Agent: ${lead.agent}`, agentOwner: lead.agent, date: new Date().toISOString() }]
        : []
    });

    this.updateLead(leadId, {
      confirmation: 'Valider',
      convertedOrderId: order.id,
      orderCode: order.codeSuivi
    });

    return order;
  }

  // ─── INVENTORY ─────────────────────────────────────────────────────────────
  getInventory() {
    return this.getInventoryWithCalculations();
  }

  getRawInventory() {
    return this.data.inventory;
  }

  getInventoryWithCalculations() {
    const orders = this.data.orders;
    const leads = this.data.leads;

    const normText = (s) =>
      String(s || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    const normVar = (s) => normText(s).replace(/[^a-z0-9]/g, '');

    const matchesProduct = (orderProd, invProd) => {
      const op = normText(orderProd);
      const ip = normText(invProd);
      if (!op || !ip) return false;
      if (op === ip) return true;
      // Word-boundary match (e.g. "asics kayano" matches "asics")
      const esc = ip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|\\s|\\-|\\/)${esc}($|\\s|\\-|\\/)`).test(op);
    };

    const getMatchedQty = (rawVar, invVar, rawQty) => {
      const qty = Math.max(1, Number(rawQty) || 1);
      const iv = normVar(invVar);
      if (!iv) return qty;
      const rv = String(rawVar || '').trim();
      if (!rv) return 0;

      // Split multi-variant strings like "Rouge/41, Noir/41" or "Rouge/41\nNoir/41"
      const tokens = rv.split(/[,;\n+]+/).map(t => normVar(t)).filter(Boolean);
      if (tokens.length > 1) {
        const hits = tokens.filter(t => t === iv || t.includes(iv) || iv.includes(t)).length;
        return hits;
      }

      const single = tokens[0] || normVar(rv);
      if (single === iv || single.includes(iv)) {
        return qty;
      }
      return 0;
    };

    return this.data.inventory.map(item => {
      let commandeSortie = 0;
      let commandeSortieLive = 0;
      let vendu = 0;
      let venduLive = 0;
      let leadsReserve = 0;

      for (const o of orders) {
        // Only validated orders impact stock (Annuler in Confirmation = ignored)
        const conf = normText(o.confirmation || 'Valider');
        if (conf.includes('annul')) continue;

        if (!matchesProduct(o.marchandise, item.produit)) continue;
        const matchedQty = getMatchedQty(o.variante, item.variante, o.quantite);
        if (matchedQty <= 0) continue;

        const st = String(o.statut || '').toUpperCase();
        const lbl = normText(o.statutLabel || o.statut || '');
        const isLive = !o.importedFromSheet;

        // UNIQUEMENT si scanné ou confirmé manuellement par l'utilisateur -> revient dans Stock Restant!
        // Si seul le transporteur a mis "Reçu par client" sans scan/confirmation, il reste en Sortie + alerte!
        const hist = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
        const isPhysicallyConfirmed = hist.some(
          h => h && (h.locked === true || h.stockRestored === true || h.source === 'return_scan' || h.source === 'manual_confirm')
        );

        // Livré -> Vendu (historique + nouveau affichés, seuls les nouveaux déduits du stock saisi manuellement)
        if (st.includes('DELIVERED') || lbl.includes('livre')) {
          vendu += matchedQty;
          if (isLive) venduLive += matchedQty;
        }
        // Retour confirmé physiquement (scanné ou confirmé manuellement) -> revenu au stock (ni Vendu ni Sortie)
        else if (isPhysicallyConfirmed) {
          // Stock restored automatically
        }
        // Ancienne commande importée déjà annulée/refusée/retournée/reçue -> pas en sortie active
        else if (!isLive && (st === 'RECU_PAR_CLIENT' || lbl.includes('recu par client') || st.includes('CANCEL') || lbl.includes('annul') || st.includes('REFUS') || lbl.includes('refus') || st.includes('RETURN') || lbl.includes('retour'))) {
          // Ignored for historical orders
        }
        // Tout autre statut (En attente, En transit, En cours, Reporté, Pas de réponse, En cours de retour, etc.) -> Commande Sortie
        else {
          commandeSortie += matchedQty;
          if (isLive) commandeSortieLive += matchedQty;
        }
      }

      // Leads en statut "Réserve" (non convertis) -> déduits du Stock Disponible uniquement
      for (const l of leads) {
        if (l.convertedOrderId) continue;
        const conf = normText(l.confirmation || '');
        if (!conf.includes('reserve')) continue;

        if (!matchesProduct(l.produit, item.produit)) continue;
        const matchedQty = getMatchedQty(l.variante, item.variante, l.quantite);
        if (matchedQty > 0) {
          leadsReserve += matchedQty;
        }
      }

      const stockBase = Number(item.stockInitial) || 0;
      const prixVente = Number(item.prixVente) || 0;
      const coutAchat = Number(item.coutAchat) || 0;
      const stockRestant = stockBase - commandeSortieLive - venduLive;
      const stockInitialTotal = stockRestant + commandeSortie + vendu;
      const stockDisponible = stockRestant - leadsReserve;
      const alerte =
        stockRestant <= 0
          ? '🔴 Rupture de stock'
          : stockRestant <= 5
          ? '🟡 À surveiller'
          : '🟢 En stock';

      return {
        ...item,
        stockBase,
        stockInitial: stockInitialTotal,
        prixVente,
        coutAchat,
        commandeSortie,
        vendu,
        leadsReserve,
        sortie: commandeSortie,
        stockRestant,
        stockActuel: stockRestant,
        stockDisponible,
        stockVendable: stockDisponible,
        alerte,
        valeurStock: Math.max(0, stockRestant) * prixVente,
        coutInitial: stockInitialTotal * coutAchat,
        coutStock: Math.max(0, stockRestant) * coutAchat,
        valeurSortie: commandeSortie * prixVente,
        coutSortie: commandeSortie * coutAchat,
        valeurVendu: vendu * prixVente,
        margeUnitaire: coutAchat > 0 ? prixVente - coutAchat : 0
      };
    });
  }

  addInventoryItem(itemData) {
    const produit = String(itemData.produit || 'Produit').trim();
    const variante = String(itemData.variante || '').trim();
    const stockInitial = Number(itemData.stockInitial) || 0;
    const prixVente = Number(itemData.prixVente) || 0;
    const coutAchat = Number(itemData.coutAchat) || 0;

    // Prevent duplicate in memory if same produit + variante exists
    const existingIdx = this.data.inventory.findIndex(
      i => i.produit.toLowerCase().trim() === produit.toLowerCase() && (i.variante || '').toLowerCase().trim() === variante.toLowerCase()
    );

    if (existingIdx !== -1) {
      const existing = this.data.inventory[existingIdx];
      const updated = {
        ...existing,
        produit,
        variante,
        stockInitial,
        prixVente: prixVente || existing.prixVente,
        coutAchat: coutAchat || existing.coutAchat
      };
      this.data.inventory[existingIdx] = updated;
      this._emitChange('inventory');
      this._persist('addInventoryItem:upsert', () =>
        this.prisma.inventoryItem.upsert({
          where: { storeId_produit_variante: { storeId: STORE_ID, produit: existing.produit, variante: existing.variante } },
          update: { stockInitial: updated.stockInitial, prixVente: updated.prixVente, coutAchat: updated.coutAchat },
          create: { id: updated.id, storeId: STORE_ID, produit: updated.produit, variante: updated.variante, stockInitial: updated.stockInitial, prixVente: updated.prixVente, coutAchat: updated.coutAchat }
        })
      );
      return updated;
    }

    const id = 'inv_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const item = { id, produit, variante, stockInitial, prixVente, coutAchat };
    this.data.inventory.push(item);
    this._emitChange('inventory');
    this._persist('addInventoryItem', () =>
      this.prisma.inventoryItem.upsert({
        where: { storeId_produit_variante: { storeId: STORE_ID, produit: item.produit, variante: item.variante } },
        update: { stockInitial: item.stockInitial, prixVente: item.prixVente, coutAchat: item.coutAchat },
        create: { id: item.id, storeId: STORE_ID, produit: item.produit, variante: item.variante, stockInitial: item.stockInitial, prixVente: item.prixVente, coutAchat: item.coutAchat }
      })
    );
    return item;
  }

  updateInventoryItem(id, updates) {
    const idx = this.data.inventory.findIndex(i => i.id === id);
    if (idx === -1) return null;
    const updated = { ...this.data.inventory[idx], ...updates };
    this.data.inventory[idx] = updated;
    this._emitChange('inventory');
    this._persist('updateInventoryItem', () =>
      this.prisma.inventoryItem.update({
        where: { id },
        data: {
          produit: updated.produit,
          variante: updated.variante || '',
          stockInitial: Number(updated.stockInitial) || 0,
          prixVente: Number(updated.prixVente) || 0,
          coutAchat: Number(updated.coutAchat) || 0
        }
      })
    );
    return updated;
  }

  restoreInventoryForOrder(order, multiplier = 1) {
    if (!order) return { restoredCount: 0, items: [] };
    const normText = (s) =>
      String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const normVar = (s) => normText(s).replace(/[^a-z0-9]/g, '');

    const matchesProduct = (orderProd, invProd) => {
      const op = normText(orderProd);
      const ip = normText(invProd);
      if (!op || !ip) return false;
      if (op === ip) return true;
      const esc = ip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(^|\\s|\\-|\\/)${esc}($|\\s|\\-|\\/)`).test(op);
    };

    const getMatchedQty = (rawVar, invVar, rawQty) => {
      const qty = Math.max(1, Number(rawQty) || 1);
      const iv = normVar(invVar);
      if (!iv) return qty;
      const rv = String(rawVar || '').trim();
      if (!rv) return 0;
      const tokens = rv.split(/[,;\n+]+/).map(t => normVar(t)).filter(Boolean);
      if (tokens.length > 1) {
        return tokens.filter(t => t === iv || t.includes(iv) || iv.includes(t)).length;
      }
      const single = tokens[0] || normVar(rv);
      return single === iv || single.includes(iv) ? qty : 0;
    };

    let restoredCount = 0;
    const restoredItems = [];
    for (const item of this.data.inventory) {
      if (!matchesProduct(order.marchandise, item.produit)) continue;
      const qty = getMatchedQty(order.variante, item.variante, order.quantite);
      if (qty > 0) {
        const nextBase = Math.max(0, (Number(item.stockInitial) || 0) + qty * multiplier);
        this.updateInventoryItem(item.id, { stockInitial: nextBase });
        restoredCount += qty;
        restoredItems.push({ produit: item.produit, variante: item.variante, qty });
      }
    }
    return { restoredCount, items: restoredItems };
  }

  deleteInventoryItem(id) {
    const lenBefore = this.data.inventory.length;
    this.data.inventory = this.data.inventory.filter(i => i.id !== id);
    if (this.data.inventory.length < lenBefore) {
      this._emitChange('inventory');
      this._persist('deleteInventoryItem', () => this.prisma.inventoryItem.delete({ where: { id } }));
      return true;
    }
    return false;
  }

  // ─── TEAM (backed directly by Supabase User table) ─────────────────────────
  getTeam() {
    return this.data.users.map(u => ({
      id: u.id,
      nom: u.nom,
      username: u.username,
      role: u.teamRole || (u.role === 'admin' ? 'Administrateur' : 'Confirmation'),
      accountRole: u.role,
      telephone: u.telephone || '',
      statut: u.statut || 'Actif',
      createdAt: u.createdAt
    }));
  }

  addTeamMember(memberData) {
    return this.addUser({
      username: memberData.username || String(memberData.nom || 'agent').toLowerCase().replace(/[^a-z0-9]/g, '') + Math.floor(Math.random() * 90 + 10),
      password: memberData.password || 'agent123',
      nom: memberData.nom,
      role: memberData.accountRole || 'agent',
      teamRole: memberData.role || 'Confirmation',
      telephone: memberData.telephone || '',
      statut: memberData.statut || 'Actif'
    });
  }

  updateTeamMember(id, updates) {
    return this.updateUser(id, {
      ...(updates.nom !== undefined ? { nom: updates.nom } : {}),
      ...(updates.telephone !== undefined ? { telephone: updates.telephone } : {}),
      ...(updates.role !== undefined ? { teamRole: updates.role } : {}),
      ...(updates.statut !== undefined ? { statut: updates.statut } : {})
    });
  }

  deleteTeamMember(id) {
    return this.deleteUser(id);
  }

  // ─── EXPENSES ──────────────────────────────────────────────────────────────
  getExpenses() {
    return this.data.expenses;
  }

  addExpense(expData) {
    const id = 'exp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const createdAt = new Date().toISOString();
    const exp = {
      id,
      date: expData.date || createdAt.split('T')[0],
      type: expData.type || 'AUTRE',
      source: expData.source || '',
      montant: Number(expData.montant) || 0,
      description: expData.description || '',
      produit: expData.produit || '',
      createdAt
    };
    this.data.expenses.unshift(exp);
    this._persist('addExpense', () =>
      this.prisma.expense.create({
        data: {
          id: exp.id,
          storeId: STORE_ID,
          date: exp.date,
          type: exp.type,
          source: exp.source,
          montant: exp.montant,
          description: exp.description,
          produit: exp.produit
        }
      })
    );
    return exp;
  }

  upsertExpense(expData) {
    const id = expData.id || ('exp_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6));
    const nowIso = new Date().toISOString();
    const existingIdx = this.data.expenses.findIndex(e => e.id === id);
    const prev = existingIdx !== -1 ? this.data.expenses[existingIdx] : null;
    const exp = {
      id,
      date: expData.date || prev?.date || nowIso.split('T')[0],
      type: expData.type || prev?.type || 'AUTRE',
      source: expData.source !== undefined ? expData.source : (prev?.source || ''),
      montant: Number(expData.montant) || 0,
      description: expData.description !== undefined ? expData.description : (prev?.description || ''),
      produit: expData.produit !== undefined ? expData.produit : (prev?.produit || ''),
      createdAt: prev?.createdAt || nowIso
    };
    if (existingIdx !== -1) {
      this.data.expenses[existingIdx] = exp;
    } else {
      this.data.expenses.unshift(exp);
    }
    this._persist('upsertExpense', () =>
      this.prisma.expense.upsert({
        where: { id: exp.id },
        update: {
          date: exp.date,
          type: exp.type,
          source: exp.source,
          montant: exp.montant,
          description: exp.description,
          produit: exp.produit
        },
        create: {
          id: exp.id,
          storeId: STORE_ID,
          date: exp.date,
          type: exp.type,
          source: exp.source,
          montant: exp.montant,
          description: exp.description,
          produit: exp.produit
        }
      })
    );
    return exp;
  }

  deleteExpense(id) {
    const lenBefore = this.data.expenses.length;
    this.data.expenses = this.data.expenses.filter(e => e.id !== id);
    if (this.data.expenses.length < lenBefore) {
      this._persist('deleteExpense', () => this.prisma.expense.delete({ where: { id } }));
      return true;
    }
    return false;
  }

  // ─── USERS (Secured with scrypt password hashing + Supabase persistence) ───
  getUsers(includeAdminVault = false) {
    const vault = this.data.settings?.agentCodeVault || {};
    const prodPerms = this.data.settings?.agentAllowedProducts || {};
    return this.data.users.map(u => {
      const safe = {
        ...sanitizeUser(u),
        allowedProducts: Array.isArray(prodPerms[u.id]) ? prodPerms[u.id] : []
      };
      if (includeAdminVault) {
        // Reveal AES-GCM encrypted code for Admin only (or legacy plaintext if not yet upgraded)
        const dec = decryptVaultCode(vault[u.id]);
        const legacyPlain = u.password && !String(u.password).startsWith('scrypt:') ? String(u.password) : '';
        return { ...safe, adminVisibleCode: dec || legacyPlain || '' };
      }
      return safe;
    });
  }

  _saveAgentAllowedProducts(userId, productsArr) {
    const nextPerms = { ...(this.data.settings?.agentAllowedProducts || {}) };
    const clean = [...new Set((Array.isArray(productsArr) ? productsArr : []).map(p => String(p || '').trim()).filter(Boolean))];
    if (clean.length > 0) {
      nextPerms[userId] = clean;
    } else {
      delete nextPerms[userId];
    }
    this.updateSettings({ agentAllowedProducts: nextPerms });
  }

  _saveAgentVaultCode(userId, plainPassword) {
    const nextVault = { ...(this.data.settings?.agentCodeVault || {}) };
    if (plainPassword) {
      nextVault[userId] = encryptVaultCode(plainPassword);
    } else {
      delete nextVault[userId];
    }
    this.updateSettings({ agentCodeVault: nextVault });
  }

  getUserById(id) {
    const u = this.data.users.find(x => x.id === id) || null;
    if (!u) return null;
    const prodPerms = this.data.settings?.agentAllowedProducts || {};
    return {
      ...sanitizeUser(u),
      allowedProducts: Array.isArray(prodPerms[u.id]) ? prodPerms[u.id] : []
    };
  }

  _getRawUserById(id) {
    return this.data.users.find(u => u.id === id) || null;
  }

  getUserByUsername(username) {
    const raw = String(username || '').trim().toLowerCase();
    if (!raw) return null;
    const noSpaces = raw.replace(/\s+/g, '');
    return (
      this.data.users.find(u => String(u.username || '').trim().toLowerCase() === raw) ||
      this.data.users.find(u => String(u.username || '').trim().toLowerCase() === noSpaces) ||
      this.data.users.find(u => String(u.nom || '').trim().toLowerCase() === raw) ||
      null
    );
  }

  authenticate(username, password) {
    const user = this.getUserByUsername(username);
    if (!user || !verifyPassword(password, user.password)) return null;
    if (user.statut === 'Inactif') return null;

    // Auto-upgrade legacy plaintext password to salted scrypt hash
    if (!String(user.password || '').startsWith('scrypt:')) {
      const hashed = hashPassword(password);
      user.password = hashed;
      this._persist('upgradePasswordHash', () =>
        this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: hashed } })
      );
    }

    const prodPerms = this.data.settings?.agentAllowedProducts || {};
    return {
      ...sanitizeUser(user),
      allowedProducts: Array.isArray(prodPerms[user.id]) ? prodPerms[user.id] : []
    };
  }

  addUser(userData) {
    const cleanUsername = String(userData.username || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!cleanUsername || cleanUsername.length < 3) {
      throw new Error("Le nom d'utilisateur doit contenir au moins 3 caractères.");
    }
    if (this.getUserByUsername(cleanUsername)) {
      throw new Error(`Le nom d'utilisateur "${cleanUsername}" est déjà utilisé.`);
    }
    const rawPassword = String(userData.password || '').trim();
    if (rawPassword.length < 4) {
      throw new Error('Le mot de passe doit contenir au moins 4 caractères.');
    }

    const id = 'usr_' + Date.now() + '_' + Math.random().toString(36).substring(2, 5);
    const hashed = hashPassword(rawPassword);
    const role = userData.role === 'admin' ? 'admin' : 'agent';
    const teamRole = userData.teamRole || (role === 'admin' ? 'Administrateur' : 'Confirmation');

    const user = {
      id,
      username: cleanUsername,
      password: hashed,
      nom: String(userData.nom || cleanUsername).trim(),
      role,
      teamRole,
      telephone: String(userData.telephone || '').trim(),
      statut: userData.statut === 'Inactif' ? 'Inactif' : 'Actif',
      createdAt: new Date().toISOString()
    };
    this.data.users.push(user);
    this._saveAgentVaultCode(user.id, rawPassword);
    if (Array.isArray(userData.allowedProducts)) {
      this._saveAgentAllowedProducts(user.id, userData.allowedProducts);
    }
    const prismaRole = user.role === 'admin' ? 'STORE_ADMIN' : 'AGENT';
    this._persist('addUser', () =>
      this.prisma.user.create({
        data: {
          id: user.id,
          storeId: STORE_ID,
          username: user.username,
          passwordHash: user.password,
          nom: user.nom,
          role: prismaRole,
          teamRole: user.teamRole,
          telephone: user.telephone,
          statut: user.statut
        }
      })
    );
    return sanitizeUser(user);
  }

  updateUser(id, updates) {
    const idx = this.data.users.findIndex(u => u.id === id);
    if (idx === -1) return null;
    const current = this.data.users[idx];

    if (updates.username && updates.username.trim().toLowerCase() !== current.username.toLowerCase()) {
      const cleanU = updates.username.trim().toLowerCase().replace(/\s+/g, '');
      if (this.getUserByUsername(cleanU)) {
        throw new Error(`Le nom d'utilisateur "${cleanU}" existe déjà.`);
      }
      updates.username = cleanU;
    }

    let nextPassword = current.password;
    let newPlainForVault = null;
    if (updates.password !== undefined && String(updates.password).trim() !== '') {
      const rawPw = String(updates.password).trim();
      if (rawPw.length < 4) {
        throw new Error('Le mot de passe doit contenir au moins 4 caractères.');
      }
      nextPassword = hashPassword(rawPw);
      newPlainForVault = rawPw;
    }

    const isPrimaryAdmin = current.username === 'admin';
    const nextRole = isPrimaryAdmin ? 'admin' : (updates.role === 'admin' ? 'admin' : (updates.role === 'agent' ? 'agent' : current.role));
    const nextStatut = isPrimaryAdmin ? 'Actif' : (updates.statut || current.statut);

    const updated = {
      ...current,
      username: updates.username || current.username,
      password: nextPassword,
      nom: updates.nom !== undefined ? String(updates.nom).trim() : current.nom,
      role: nextRole,
      teamRole: updates.teamRole !== undefined ? String(updates.teamRole).trim() : current.teamRole,
      telephone: updates.telephone !== undefined ? String(updates.telephone).trim() : current.telephone,
      statut: nextStatut
    };
    this.data.users[idx] = updated;
    if (newPlainForVault) {
      this._saveAgentVaultCode(id, newPlainForVault);
    }
    if (Array.isArray(updates.allowedProducts)) {
      this._saveAgentAllowedProducts(id, updates.allowedProducts);
    }
    const prismaRole = updated.role === 'admin' ? 'STORE_ADMIN' : 'AGENT';
    this._persist('updateUser', () =>
      this.prisma.user.update({
        where: { id },
        data: {
          username: updated.username,
          passwordHash: updated.password,
          nom: updated.nom,
          role: prismaRole,
          teamRole: updated.teamRole,
          telephone: updated.telephone,
          statut: updated.statut
        }
      })
    );
    return sanitizeUser(updated);
  }

  deleteUser(id) {
    const target = this.data.users.find(u => u.id === id);
    if (!target) return false;
    if (target.username === 'admin') {
      throw new Error('Impossible de supprimer le compte administrateur principal.');
    }
    this.data.users = this.data.users.filter(u => u.id !== id);
    this._saveAgentVaultCode(id, null);
    this._persist('deleteUser', () => this.prisma.user.delete({ where: { id } }));
    return true;
  }

  // ─── BLACKLIST & TRUST SCORE ───────────────────────────────────────────────
  getBlacklist() {
    return this.data.blacklist;
  }

  addToBlacklist(itemData) {
    const id = 'bl_' + Date.now();
    const item = {
      id,
      telephone: itemData.telephone || '',
      nom: itemData.nom || '',
      motif: itemData.motif || '',
      date: itemData.date || new Date().toISOString().split('T')[0]
    };
    this.data.blacklist.unshift(item);
    this._persist('addToBlacklist', () =>
      this.prisma.blacklist.upsert({
        where: { storeId_telephone: { storeId: STORE_ID, telephone: item.telephone } },
        update: { nom: item.nom, motif: item.motif, date: item.date },
        create: { id: item.id, storeId: STORE_ID, telephone: item.telephone, nom: item.nom, motif: item.motif, date: item.date }
      })
    );
    return item;
  }

  deleteFromBlacklist(id) {
    const lenBefore = this.data.blacklist.length;
    this.data.blacklist = this.data.blacklist.filter(b => b.id !== id);
    if (this.data.blacklist.length < lenBefore) {
      this._persist('deleteFromBlacklist', () => this.prisma.blacklist.delete({ where: { id } }));
      return true;
    }
    return false;
  }

  getClientTrustScore(phone) {
    if (!phone) return { score: 50, label: 'Inconnu', color: 'gray', history: [] };
    const norm = String(phone).replace(/\s+/g, '').replace(/^\+212/, '0').replace(/^212/, '0').trim();
    const isBl = this.data.blacklist.some(b => String(b.telephone || '').replace(/\s+/g, '') === norm);
    if (isBl) return { score: 0, label: 'Blacklisté', color: 'red', isBlacklisted: true, history: [] };

    const orders = this.data.orders.filter(o => String(o.telephone || '').replace(/\s+/g, '').replace(/^\+212/, '0').trim() === norm);
    if (orders.length === 0) return { score: 75, label: 'Nouveau Client', color: 'blue', history: [] };

    let delivered = 0, returned = 0;
    orders.forEach(o => {
      const st = (o.statut || '').toLowerCase();
      if (st.includes('livr')) delivered++;
      else if (st.includes('retour') || st.includes('refus') || st.includes('annul')) returned++;
    });

    const total = delivered + returned;
    const score = total > 0 ? Math.round((delivered / total) * 100) : 75;
    const label = score >= 80 ? 'Fiable' : (score >= 50 ? 'Moyen' : 'Risqué');
    const color = score >= 80 ? 'green' : (score >= 50 ? 'orange' : 'red');
    return { score, label, color, delivered, returned, total: orders.length, history: orders.slice(0, 5) };
  }

  // ─── LOGS ──────────────────────────────────────────────────────────────────
  logAction(action, description) {
    const id = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const entry = { id, timestamp: new Date().toISOString(), action, description };
    this.data.logs.unshift(entry);
    if (this.data.logs.length > 200) this.data.logs.pop();
    this._persist('logAction', () =>
      this.prisma.activityLog.create({
        data: { id: entry.id, storeId: STORE_ID, action, details: description }
      })
    );
  }

  getLogs() {
    return this.data.logs;
  }

  // ─── MEDIA ─────────────────────────────────────────────────────────────────
  getRawMedia() {
    return this.data.media;
  }

  getMedia(query = '', collection = 'all', storage = 'all') {
    let items = this.data.media.filter(m => m.status !== 'Supprimé');
    if (query) {
      const q = query.toLowerCase();
      items = items.filter(m =>
        (m.title || '').toLowerCase().includes(q) ||
        (m.filename || '').toLowerCase().includes(q) ||
        (m.produit || '').toLowerCase().includes(q)
      );
    }
    if (collection && collection !== 'all') items = items.filter(m => m.collection === collection);
    if (storage && storage !== 'all') items = items.filter(m => m.storage === storage);
    return items;
  }

  addMedia(mediaItem) {
    const id = 'med_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const item = {
      id,
      filename: mediaItem.filename || 'media',
      title: mediaItem.title || '',
      produit: mediaItem.produit || '',
      collection: mediaItem.collection || '',
      storage: mediaItem.storage || 'local',
      altText: mediaItem.altText || '',
      url: mediaItem.url || '',
      sizeKB: Number(mediaItem.sizeKB) || 0,
      dimensions: mediaItem.dimensions || '',
      tags: Array.isArray(mediaItem.tags) ? mediaItem.tags : [],
      subtitle: mediaItem.subtitle || '',
      status: mediaItem.status || 'Actif',
      uploadedAt: new Date().toISOString()
    };
    this.data.media.unshift(item);
    this._persist('addMedia', () =>
      this.prisma.media.create({
        data: {
          id: item.id,
          storeId: STORE_ID,
          filename: item.filename,
          title: item.title,
          produit: item.produit,
          collection: item.collection,
          storage: item.storage,
          altText: item.altText,
          url: item.url,
          sizeKB: item.sizeKB,
          dimensions: item.dimensions,
          tags: item.tags,
          subtitle: item.subtitle,
          status: item.status
        }
      })
    );
    return item;
  }

  updateMedia(id, updates) {
    const idx = this.data.media.findIndex(m => m.id === id);
    if (idx === -1) return null;
    const updated = { ...this.data.media[idx], ...updates };
    this.data.media[idx] = updated;
    this._persist('updateMedia', () =>
      this.prisma.media.update({
        where: { id },
        data: {
          title: updated.title,
          produit: updated.produit,
          collection: updated.collection,
          altText: updated.altText,
          tags: updated.tags,
          subtitle: updated.subtitle,
          status: updated.status
        }
      })
    );
    return updated;
  }

  deleteMedia(id, permanent = false) {
    if (permanent) {
      this.data.media = this.data.media.filter(m => m.id !== id);
      this._persist('deleteMedia', () => this.prisma.media.delete({ where: { id } }));
      return true;
    }
    return Boolean(this.updateMedia(id, { status: 'Supprimé' }));
  }

  restoreMedia(id) {
    return Boolean(this.updateMedia(id, { status: 'Actif' }));
  }

  // ─── PRODUCTS ──────────────────────────────────────────────────────────────
  getProducts() {
    return this.data.products;
  }

  getProductById(id) {
    return this.data.products.find(p => p.id === id) || null;
  }

  addProduct(productData) {
    const id = 'prod_' + Date.now();
    const now = new Date().toISOString();
    const prod = {
      id,
      nom: productData.nom || 'Nouveau Produit',
      sku: productData.sku || '',
      categorie: productData.categorie || '',
      marque: productData.marque || '',
      description: productData.description || '',
      prixAchat: Number(productData.prixAchat) || 0,
      prixVente: Number(productData.prixVente) || 0,
      statut: productData.statut || 'Actif',
      imagePrincipale: productData.imagePrincipale || '',
      images: Array.isArray(productData.images) ? productData.images : [],
      couleurs: Array.isArray(productData.couleurs) ? productData.couleurs : [],
      tailles: Array.isArray(productData.tailles) ? productData.tailles : [],
      createdAt: now,
      updatedAt: now
    };
    this.data.products.unshift(prod);
    this._persist('addProduct', () =>
      this.prisma.product.create({
        data: {
          id: prod.id,
          storeId: STORE_ID,
          nom: prod.nom,
          sku: prod.sku,
          categorie: prod.categorie,
          marque: prod.marque,
          description: prod.description,
          prixAchat: prod.prixAchat,
          prixVente: prod.prixVente,
          statut: prod.statut,
          imagePrincipale: prod.imagePrincipale,
          images: prod.images,
          couleurs: prod.couleurs,
          tailles: prod.tailles
        }
      })
    );
    return prod;
  }

  syncProductVariantsToInventory() { }

  updateProduct(id, updates) {
    const idx = this.data.products.findIndex(p => p.id === id);
    if (idx === -1) return null;
    const updated = { ...this.data.products[idx], ...updates, updatedAt: new Date().toISOString() };
    this.data.products[idx] = updated;
    this._persist('updateProduct', () =>
      this.prisma.product.update({
        where: { id },
        data: {
          nom: updated.nom,
          sku: updated.sku,
          categorie: updated.categorie,
          marque: updated.marque,
          description: updated.description,
          prixAchat: Number(updated.prixAchat) || 0,
          prixVente: Number(updated.prixVente) || 0,
          statut: updated.statut,
          imagePrincipale: updated.imagePrincipale,
          images: updated.images,
          couleurs: updated.couleurs,
          tailles: updated.tailles
        }
      })
    );
    return updated;
  }

  toggleProductStatus(id) {
    const p = this.getProductById(id);
    if (!p) return null;
    return this.updateProduct(id, { statut: p.statut === 'Actif' ? 'Inactif' : 'Actif' });
  }

  deleteProduct(id) {
    const lenBefore = this.data.products.length;
    this.data.products = this.data.products.filter(p => p.id !== id);
    if (this.data.products.length < lenBefore) {
      this._persist('deleteProduct', () => this.prisma.product.delete({ where: { id } }));
      return true;
    }
    return false;
  }

  getProductsStats() {
    const total = this.data.products.length;
    const actifs = this.data.products.filter(p => p.statut === 'Actif').length;
    return { total, actifs, inactifs: total - actifs };
  }

  // ─── BATCH IMPORTS ─────────────────────────────────────────────────────────
  importViperTransactions(transactions) {
    let added = 0;
    for (const t of transactions || []) {
      this.addExpense(t);
      added++;
    }
    return { added };
  }

  importOrdersBatch(orders) {
    let added = 0;
    for (const o of orders || []) {
      const code = o.codeSuivi || o.code || '';
      const stableId = code ? `ord_${code}` : undefined;
      if (stableId && this.data.orders.some(x => x.id === stableId)) continue;
      this.addOrder({ ...o, id: stableId, importedFromSheet: true });
      added++;
    }
    return { added };
  }

  async importHistoricalOrdersBatch(orders) {
    const existingIds = new Set(this.data.orders.map(o => o.id));
    const existingKeys = new Set(this.data.orders.map(o => `${o.codeSuivi}|${String(o.telephone || '').replace(/\D/g, '')}`));
    const toAdd = [];
    let skipped = 0;
    for (const o of orders || []) {
      const key = `${o.codeSuivi}|${String(o.telephone || '').replace(/\D/g, '')}`;
      if (existingIds.has(o.id) || existingKeys.has(key)) { skipped++; continue; }
      existingIds.add(o.id);
      existingKeys.add(key);
      toAdd.push({
        id: o.id,
        date: o.date,
        codeSuivi: o.codeSuivi,
        destinataire: o.destinataire || 'Client',
        telephone: o.telephone || '',
        ville: o.ville || '',
        adresse: o.adresse || '',
        marchandise: o.marchandise || '',
        variante: o.variante || '',
        quantite: Number(o.quantite) || 1,
        prix: Number(o.prix) || 0,
        commentaire: o.commentaire || '',
        confirmation: o.confirmation || 'Valider',
        transporteur: o.transporteur || 'maberr',
        statut: o.statut || 'En attente',
        statutLabel: o.statutLabel || o.statut || 'En attente',
        interditOuvrir: false,
        echange: false,
        interditEssaie: false,
        maberrSent: Boolean(o.maberrSent),
        lastSync: null,
        trackingHistory: [],
        importedFromSheet: true,
        createdAt: o.createdAt || new Date().toISOString()
      });
    }

    // Persist in chunks (fast bulk insert)
    const CHUNK = 200;
    for (let i = 0; i < toAdd.length; i += CHUNK) {
      const chunk = toAdd.slice(i, i + CHUNK);
      await this._queryWithRetry('importHistoricalOrders', () =>
        this.prisma.order.createMany({
          data: chunk.map(o => ({
            id: o.id,
            storeId: STORE_ID,
            date: o.date,
            codeSuivi: o.codeSuivi,
            destinataire: o.destinataire,
            telephone: o.telephone,
            ville: o.ville,
            adresse: o.adresse,
            marchandise: o.marchandise,
            variante: o.variante,
            quantite: o.quantite,
            prix: o.prix,
            commentaire: o.commentaire,
            confirmation: o.confirmation,
            transporteur: o.transporteur,
            statut: o.statut,
            statutLabel: o.statutLabel,
            interditOuvrir: false,
            echange: false,
            interditEssaie: false,
            maberrSent: o.maberrSent,
            trackingHistory: [],
            importedFromSheet: true,
            createdAt: new Date(o.createdAt)
          })),
          skipDuplicates: true
        })
      );
    }

    this.data.orders.push(...toAdd);
    this.data.orders.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return { added: toAdd.length, skipped };
  }

  importLeadsBatch(leads) {
    let added = 0;
    for (const l of leads || []) {
      this.addLead(l);
      added++;
    }
    return { added };
  }

  importInventoryBatch(inventory) {
    let added = 0;
    for (const i of inventory || []) {
      this.addInventoryItem(i);
      added++;
    }
    return { added };
  }

  importTeamBatch(team) {
    this.data.team = team || [];
    return { added: this.data.team.length };
  }

  // ─── STATS & FINANCE ───────────────────────────────────────────────────────
  getDashboardStats() {
    const leads = this.data.leads;
    const orders = this.data.orders;
    const totalLeads = leads.length;
    const confirmedLeads = leads.filter(l => (l.confirmation || '').toLowerCase().includes('valid')).length;
    const totalOrders = orders.length;
    const stOf = (o) => `${o.statut || ''} ${o.statutLabel || ''}`.toLowerCase();
    const isDelivered = (st) => st.includes('livr') || st.includes('delivered');
    const isReturned = (st) => st.includes('retour') || st.includes('returned') || st.includes('recu_par_client') || st.includes('reçu par client') || st.includes('refus') || st.includes('annul') || st.includes('cancel');
    const deliveredOrders = orders.filter(o => isDelivered(stOf(o)));
    const returnedOrders = orders.filter(o => !isDelivered(stOf(o)) && isReturned(stOf(o)));
    const inTransitOrders = orders.filter(o => {
      const st = stOf(o);
      return !isDelivered(st) && !isReturned(st);
    });
    const revenueDelivered = deliveredOrders.reduce((s, o) => s + (Number(o.prix) || 0), 0);
    const confirmationRate = totalLeads > 0 ? Math.round((confirmedLeads / totalLeads) * 100) : 0;
    const deliveryRate = totalOrders > 0 ? Math.round((deliveredOrders.length / totalOrders) * 100) : 0;

    return {
      totalLeads,
      confirmedLeads,
      totalOrders,
      deliveredCount: deliveredOrders.length,
      returnedCount: returnedOrders.length,
      inTransitCount: inTransitOrders.length,
      revenueDelivered,
      confirmationRate,
      deliveryRate
    };
  }

  getFinancialOverview() {
    const orders = this.data.orders;
    const expenses = this.data.expenses;
    const delivered = orders.filter(o => (o.statut || '').toLowerCase().includes('livr'));
    const totalRevenue = delivered.reduce((s, o) => s + (Number(o.prix) || 0), 0);
    const totalExpenses = expenses.reduce((s, e) => s + (Number(e.montant) || 0), 0);
    return {
      totalRevenue,
      totalExpenses,
      netProfit: totalRevenue - totalExpenses,
      deliveredCount: delivered.length
    };
  }

  // ─── SYNC QUEUE NO-OPS (Standalone / Supabase mode) ────────────────────────
  enqueueSync() { }
  getPendingSyncQueue() { return []; }
  getPendingSyncs() { return []; }
  markSyncSuccess() { }
  markSyncFailed() { }
  backupDatabase() { }
}

module.exports = new SupabaseDatabase();

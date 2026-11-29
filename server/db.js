/**
 * server/db-sqlite.js
 * SQLite-backed primary Database manager with:
 * - Direct SQLite operations (via native node:sqlite or better-sqlite3)
 * - Atomic persistence to data/database.sqlite
 * - Backward compatibility with db.js interface (including this.data)
 * - Duplicate lead detection (same phone + same product within 48h)
 * - Sync Queue for Google Sheets (reliable, single source of truth)
 * - Automatic daily database backups
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SORTIE_STATUS_KEYWORDS } = require('./constants');

let DatabaseSync;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch (e) {
  DatabaseSync = require('better-sqlite3');
}

const DATA_DIR = path.join(__dirname, '..', 'data');
const SQLITE_FILE = path.join(DATA_DIR, 'database.sqlite');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const JSON_MIRROR = path.join(DATA_DIR, 'db.json');

class SQLiteDatabase {
  constructor() {
    this.ensureDirs();
    this.initDatabase();
    this.refreshMemoryCache();
  }

  ensureDirs() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }

  initDatabase() {
    this.db = new DatabaseSync(SQLITE_FILE);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');

    // Création des tables nécessaires
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );

      CREATE TABLE IF NOT EXISTS leads (
        id TEXT PRIMARY KEY,
        date TEXT,
        nom TEXT,
        telephone TEXT,
        ville TEXT,
        adresse TEXT,
        produit TEXT,
        variante TEXT,
        quantite INTEGER DEFAULT 1,
        prix REAL DEFAULT 0,
        commentaire TEXT,
        source TEXT,
        agent TEXT,
        confirmation TEXT,
        is_duplicate INTEGER DEFAULT 0,
        duplicate_of_id TEXT,
        duplicate_reason TEXT,
        created_at TEXT,
        converted_order_id TEXT,
        order_code TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_leads_tel ON leads(telephone);
      CREATE INDEX IF NOT EXISTS idx_leads_created ON leads(created_at);

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        code_suivi TEXT,
        date TEXT,
        destinataire TEXT,
        telephone TEXT,
        marchandise TEXT,
        variante TEXT,
        quantite INTEGER DEFAULT 1,
        prix REAL DEFAULT 0,
        ville TEXT,
        adresse TEXT,
        commentaire TEXT,
        confirmation TEXT,
        statut TEXT,
        statut_label TEXT,
        maberr_sent INTEGER DEFAULT 0,
        imported_from_sheet INTEGER DEFAULT 0,
        last_sync TEXT,
        tracking_history TEXT,
        created_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_orders_code ON orders(code_suivi);
      CREATE INDEX IF NOT EXISTS idx_orders_tel ON orders(telephone);
      CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);

      CREATE TABLE IF NOT EXISTS inventory (
        id TEXT PRIMARY KEY,
        produit TEXT,
        variante TEXT,
        stock_initial INTEGER DEFAULT 0,
        prix_vente REAL DEFAULT 0,
        cout_achat REAL DEFAULT 0,
        created_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_inv_produit ON inventory(produit, variante);

      CREATE TABLE IF NOT EXISTS team (
        id TEXT PRIMARY KEY,
        nom TEXT,
        role TEXT,
        telephone TEXT,
        statut TEXT,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id TEXT PRIMARY KEY,
        date TEXT,
        type TEXT,
        source TEXT,
        montant REAL DEFAULT 0,
        description TEXT,
        produit TEXT,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE,
        password TEXT,
        role TEXT,
        nom TEXT,
        telephone TEXT,
        agent_id TEXT,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS blacklist (
        id TEXT PRIMARY KEY,
        telephone TEXT,
        nom TEXT,
        motif TEXT,
        date TEXT
      );

      CREATE TABLE IF NOT EXISTS logs (
        id TEXT PRIMARY KEY,
        action TEXT,
        description TEXT,
        timestamp TEXT
      );

      CREATE TABLE IF NOT EXISTS media (
        id TEXT PRIMARY KEY,
        title TEXT,
        product TEXT,
        type TEXT,
        url TEXT,
        source TEXT,
        status TEXT,
        created_at TEXT,
        deleted INTEGER DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        title TEXT,
        description TEXT,
        category TEXT,
        price REAL,
        compare_at_price REAL,
        status TEXT,
        images TEXT,
        options TEXT,
        variants TEXT,
        created_at TEXT
      );

      CREATE TABLE IF NOT EXISTS sync_queue (
        id TEXT PRIMARY KEY,
        entity_type TEXT,
        entity_id TEXT,
        action TEXT,
        payload TEXT,
        status TEXT DEFAULT 'PENDING',
        retry_count INTEGER DEFAULT 0,
        last_error TEXT,
        next_retry_at TEXT,
        created_at TEXT,
        updated_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_queue_status ON sync_queue(status, next_retry_at);
    `);
  }

  /**
   * Rafraîchit le cache mémoire this.data pour compatibilité avec le code existant
   */
  refreshMemoryCache() {
    this.data = {
      settings: this.getSettings(),
      leads: this.getLeads(),
      orders: this.getOrders(),
      inventory: this.getRawInventory(),
      team: this.getTeam(),
      expenses: this.getExpenses(),
      users: this.getUsers(),
      blacklist: this.getBlacklist(),
      logs: this.getLogs(),
      media: this.getRawMedia(),
      products: this.getProducts()
    };
  }

  save() {
    // SQLite est auto-committé en direct. Sauvegarde optionnelle en miroir JSON
    try {
      this.refreshMemoryCache();
      fs.writeFileSync(JSON_MIRROR, JSON.stringify(this.data, null, 2), 'utf-8');
      return true;
    } catch (e) {
      return false;
    }
  }

  // ─── Settings ─────────────────────────────────────────────────────────────
  getSettings() {
    try {
      const row = this.db.prepare("SELECT value FROM settings WHERE key = 'global'").get();
      if (row && row.value) {
        return JSON.parse(row.value);
      }
    } catch (e) {}
    return {};
  }

  updateSettings(newSettings) {
    const current = this.getSettings();
    const updated = { ...current, ...newSettings };
    this.db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('global', ?)").run(JSON.stringify(updated));
    if (this.data) this.data.settings = updated;
    this.save();
    return updated;
  }

  // ─── Duplicate Lead Detection (48 Heures) ─────────────────────────────────
  /**
   * Vérifie si un lead ou commande existe déjà avec ce téléphone et ce produit dans les 48h
   * @param {string} phone
   * @param {string} product
   * @param {number} hours - Par défaut 48h
   * @returns {Object} { isDuplicate: boolean, existingItem: Object|null, hoursAgo: number, reason: string }
   */
  checkDuplicateLead(phone, product = '', hours = 48) {
    if (!phone) return { isDuplicate: false };

    // Nettoyage téléphone (garder les 9 derniers chiffres pour correspondre 06... et 2126...)
    const digits = String(phone).replace(/\D/g, '');
    if (digits.length < 8) return { isDuplicate: false };
    const phoneSuffix = digits.slice(-9);

    const cutoffTime = new Date(Date.now() - hours * 3600 * 1000).toISOString();
    const cleanProduct = String(product || '').trim().toLowerCase();

    // 1. Chercher dans les Leads récents
    const recentLeads = this.db.prepare(`
      SELECT id, nom, telephone, produit, variante, created_at, confirmation, 'lead' as source_type
      FROM leads
      WHERE (telephone LIKE '%' || ? OR telephone = ?)
        AND created_at >= ?
      ORDER BY created_at DESC
    `).all(phoneSuffix, phone, cutoffTime);

    // 2. Chercher dans les Orders récents
    const recentOrders = this.db.prepare(`
      SELECT id, destinataire as nom, telephone, marchandise as produit, variante, created_at, statut, 'order' as source_type
      FROM orders
      WHERE (telephone LIKE '%' || ? OR telephone = ?)
        AND created_at >= ?
      ORDER BY created_at DESC
    `).all(phoneSuffix, phone, cutoffTime);

    const candidates = [...recentLeads, ...recentOrders];

    for (const item of candidates) {
      const itemProduct = String(item.produit || '').trim().toLowerCase();
      // Match si le produit est le même, ou si le produit n'est pas spécifié dans la nouvelle demande
      const productMatches = !cleanProduct || !itemProduct || cleanProduct.includes(itemProduct) || itemProduct.includes(cleanProduct);

      if (productMatches) {
        const itemDate = new Date(item.created_at || Date.now());
        const hoursAgo = Math.max(0, Math.round((Date.now() - itemDate.getTime()) / (3600 * 1000)));

        return {
          isDuplicate: true,
          existingItem: item,
          hoursAgo,
          reason: `Doublon détecté: ${item.nom} (${item.telephone}) a déjà commandé ${item.produit || 'ce produit'} il y a ${hoursAgo}h (${item.source_type === 'order' ? 'Commande' : 'Lead'})`
        };
      }
    }

    return { isDuplicate: false };
  }

  // ─── Leads ────────────────────────────────────────────────────────────────
  getLeads() {
    const rows = this.db.prepare('SELECT * FROM leads ORDER BY created_at DESC').all();
    return rows.map(r => ({
      id: r.id,
      date: r.date,
      nom: r.nom,
      telephone: r.telephone,
      ville: r.ville,
      adresse: r.adresse,
      produit: r.produit,
      variante: r.variante,
      quantite: r.quantite,
      prix: r.prix,
      commentaire: r.commentaire,
      source: r.source,
      agent: r.agent,
      confirmation: r.confirmation,
      isDuplicate: Boolean(r.is_duplicate),
      duplicateOfId: r.duplicate_of_id,
      duplicateReason: r.duplicate_reason,
      createdAt: r.created_at,
      convertedOrderId: r.converted_order_id,
      orderCode: r.order_code
    }));
  }

  getLeadById(id) {
    const r = this.db.prepare('SELECT * FROM leads WHERE id = ?').get(id);
    if (!r) return null;
    return {
      id: r.id,
      date: r.date,
      nom: r.nom,
      telephone: r.telephone,
      ville: r.ville,
      adresse: r.adresse,
      produit: r.produit,
      variante: r.variante,
      quantite: r.quantite,
      prix: r.prix,
      commentaire: r.commentaire,
      source: r.source,
      agent: r.agent,
      confirmation: r.confirmation,
      isDuplicate: Boolean(r.is_duplicate),
      duplicateOfId: r.duplicate_of_id,
      duplicateReason: r.duplicate_reason,
      createdAt: r.created_at,
      convertedOrderId: r.converted_order_id,
      orderCode: r.order_code
    };
  }

  addLead(leadData) {
    const id = leadData.id || `lead_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const dateStr = leadData.date || `${String(new Date().getDate()).padStart(2, '0')}/${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;

    // Vérification automatique des doublons sous 48h
    const dupCheck = this.checkDuplicateLead(leadData.telephone, leadData.produit, 48);

    const lead = {
      id,
      date: dateStr,
      nom: leadData.nom || 'Client',
      telephone: leadData.telephone || '',
      ville: leadData.ville || '',
      adresse: leadData.adresse || leadData.ville || '',
      produit: leadData.produit || '',
      variante: leadData.variante || '',
      quantite: Number(leadData.quantite) || 1,
      prix: Number(leadData.prix) || 0,
      commentaire: leadData.commentaire || '',
      source: leadData.source || 'Manuel',
      agent: leadData.agent || '',
      confirmation: leadData.confirmation || 'Réserve',
      isDuplicate: dupCheck.isDuplicate,
      duplicateOfId: dupCheck.isDuplicate ? dupCheck.existingItem?.id : null,
      duplicateReason: dupCheck.isDuplicate ? dupCheck.reason : null,
      createdAt: leadData.createdAt || now,
      convertedOrderId: leadData.convertedOrderId || null,
      orderCode: leadData.orderCode || null
    };

    this.db.prepare(`
      INSERT INTO leads (
        id, date, nom, telephone, ville, adresse, produit, variante,
        quantite, prix, commentaire, source, agent, confirmation,
        is_duplicate, duplicate_of_id, duplicate_reason, created_at,
        converted_order_id, order_code
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      lead.id, lead.date, lead.nom, lead.telephone, lead.ville, lead.adresse,
      lead.produit, lead.variante, lead.quantite, lead.prix, lead.commentaire,
      lead.source, lead.agent, lead.confirmation, lead.isDuplicate ? 1 : 0,
      lead.duplicateOfId, lead.duplicateReason, lead.createdAt,
      lead.convertedOrderId, lead.orderCode
    );

    // Mettre en file d'attente pour Google Sheet
    this.enqueueSync('LEAD', lead.id, 'ADD_LEAD', lead);

    this.save();
    return lead;
  }

  updateLead(id, updates) {
    const existing = this.getLeadById(id);
    if (!existing) return null;

    const updated = { ...existing, ...updates };

    this.db.prepare(`
      UPDATE leads SET
        date = ?, nom = ?, telephone = ?, ville = ?, adresse = ?,
        produit = ?, variante = ?, quantite = ?, prix = ?,
        commentaire = ?, source = ?, agent = ?, confirmation = ?,
        is_duplicate = ?, duplicate_of_id = ?, duplicate_reason = ?,
        converted_order_id = ?, order_code = ?
      WHERE id = ?
    `).run(
      updated.date, updated.nom, updated.telephone, updated.ville, updated.adresse,
      updated.produit, updated.variante, Number(updated.quantite) || 1, Number(updated.prix) || 0,
      updated.commentaire, updated.source, updated.agent, updated.confirmation,
      updated.isDuplicate ? 1 : 0, updated.duplicateOfId, updated.duplicateReason,
      updated.convertedOrderId, updated.orderCode, id
    );

    // Enqueue Google Sheet update
    this.enqueueSync('LEAD', id, 'UPDATE_LEAD', updated);

    this.save();
    return updated;
  }

  deleteLead(id) {
    this.db.prepare('DELETE FROM leads WHERE id = ?').run(id);
    this.save();
    return true;
  }

  // ─── Orders ───────────────────────────────────────────────────────────────
  getOrders() {
    const rows = this.db.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
    return rows.map(r => ({
      id: r.id,
      codeSuivi: r.code_suivi,
      date: r.date,
      destinataire: r.destinataire,
      telephone: r.telephone,
      marchandise: r.marchandise,
      variante: r.variante,
      quantite: r.quantite,
      prix: r.prix,
      ville: r.ville,
      adresse: r.adresse,
      commentaire: r.commentaire,
      confirmation: r.confirmation,
      statut: r.statut,
      statutLabel: r.statut_label,
      maberrSent: Boolean(r.maberr_sent),
      importedFromSheet: Boolean(r.imported_from_sheet),
      lastSync: r.last_sync,
      trackingHistory: r.tracking_history ? JSON.parse(r.tracking_history) : [],
      createdAt: r.created_at
    }));
  }

  getOrderById(id) {
    const r = this.db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!r) return null;
    return {
      id: r.id,
      codeSuivi: r.code_suivi,
      date: r.date,
      destinataire: r.destinataire,
      telephone: r.telephone,
      marchandise: r.marchandise,
      variante: r.variante,
      quantite: r.quantite,
      prix: r.prix,
      ville: r.ville,
      adresse: r.adresse,
      commentaire: r.commentaire,
      confirmation: r.confirmation,
      statut: r.statut,
      statutLabel: r.statut_label,
      maberrSent: Boolean(r.maberr_sent),
      importedFromSheet: Boolean(r.imported_from_sheet),
      lastSync: r.last_sync,
      trackingHistory: r.tracking_history ? JSON.parse(r.tracking_history) : [],
      createdAt: r.created_at
    };
  }

  addOrder(orderData) {
    const id = orderData.id || `ord_${Date.now()}`;
    const now = new Date().toISOString();
    const trackingHistory = orderData.trackingHistory || [
      { status: orderData.statut || 'NEW_PARCEL', label: orderData.statutLabel || 'En Attente', date: now }
    ];

    const order = {
      id,
      codeSuivi: orderData.codeSuivi || null,
      date: orderData.date || new Date().toISOString().split('T')[0],
      destinataire: orderData.destinataire || orderData.nom || 'Client',
      telephone: orderData.telephone || '',
      marchandise: orderData.marchandise || orderData.produit || '',
      variante: orderData.variante || '',
      quantite: Number(orderData.quantite) || 1,
      prix: Number(orderData.prix) || 0,
      ville: orderData.ville || '',
      adresse: orderData.adresse || orderData.ville || '',
      commentaire: orderData.commentaire || '',
      confirmation: orderData.confirmation || 'Valider',
      statut: orderData.statut || 'NEW_PARCEL',
      statutLabel: orderData.statutLabel || orderData.statut || 'En Attente',
      maberrSent: Boolean(orderData.maberrSent || orderData.codeSuivi),
      importedFromSheet: Boolean(orderData.importedFromSheet),
      lastSync: orderData.lastSync || now,
      trackingHistory,
      createdAt: orderData.createdAt || now
    };

    this.db.prepare(`
      INSERT INTO orders (
        id, code_suivi, date, destinataire, telephone, marchandise,
        variante, quantite, prix, ville, adresse, commentaire,
        confirmation, statut, statut_label, maberr_sent, imported_from_sheet,
        last_sync, tracking_history, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      order.id, order.codeSuivi, order.date, order.destinataire, order.telephone,
      order.marchandise, order.variante, order.quantite, order.prix, order.ville,
      order.adresse, order.commentaire, order.confirmation, order.statut,
      order.statutLabel, order.maberrSent ? 1 : 0, order.importedFromSheet ? 1 : 0,
      order.lastSync, JSON.stringify(order.trackingHistory), order.createdAt
    );

    // Enqueue Google Sheet order sync
    this.enqueueSync('ORDER', order.id, 'ADD_ORDER', order);

    this.save();
    return order;
  }

  updateOrder(id, updates) {
    const existing = this.getOrderById(id);
    if (!existing) return null;

    const updated = { ...existing, ...updates };
    const trackingHistory = Array.isArray(updated.trackingHistory) ? updated.trackingHistory : [];

    this.db.prepare(`
      UPDATE orders SET
        code_suivi = ?, date = ?, destinataire = ?, telephone = ?,
        marchandise = ?, variante = ?, quantite = ?, prix = ?,
        ville = ?, adresse = ?, commentaire = ?, confirmation = ?,
        statut = ?, statut_label = ?, maberr_sent = ?, imported_from_sheet = ?,
        last_sync = ?, tracking_history = ?
      WHERE id = ?
    `).run(
      updated.codeSuivi, updated.date, updated.destinataire, updated.telephone,
      updated.marchandise, updated.variante, Number(updated.quantite) || 1, Number(updated.prix) || 0,
      updated.ville, updated.adresse, updated.commentaire, updated.confirmation,
      updated.statut, updated.statutLabel, updated.maberrSent ? 1 : 0, updated.importedFromSheet ? 1 : 0,
      updated.lastSync || new Date().toISOString(), JSON.stringify(trackingHistory), id
    );

    this.save();
    return updated;
  }

  deleteOrder(id) {
    this.db.prepare('DELETE FROM orders WHERE id = ?').run(id);
    this.save();
    return true;
  }

  generateNextCode() {
    const orders = this.getOrders();
    let max = 0;
    orders.forEach(o => {
      const match = (o.codeSuivi || '').match(/CMD(\d+)/);
      if (match) {
        const num = parseInt(match[1]);
        if (num > max) max = num;
      }
    });
    return `CMD${String(max + 1).padStart(4, '0')}`;
  }

  convertLeadToOrder(leadId) {
    const lead = this.getLeadById(leadId);
    if (!lead) return { success: false, message: 'Lead introuvable' };

    const orderCode = this.generateNextCode();
    const order = this.addOrder({
      codeSuivi: orderCode,
      date: new Date().toISOString().split('T')[0],
      destinataire: lead.nom,
      telephone: lead.telephone,
      marchandise: lead.produit,
      variante: lead.variante,
      quantite: lead.quantite || 1,
      prix: lead.prix || 0,
      ville: lead.ville,
      adresse: lead.adresse,
      commentaire: lead.commentaire,
      confirmation: 'Valider',
      statut: 'NEW_PARCEL',
      statutLabel: '🆕 En Attente',
      maberrSent: false
    });

    this.updateLead(leadId, {
      confirmation: 'Valider',
      convertedOrderId: order.id,
      orderCode
    });

    return { success: true, order, lead };
  }

  // ─── Inventory ────────────────────────────────────────────────────────────
  getInventory() {
    return this.getInventoryWithCalculations();
  }

  getRawInventory() {
    return this.db.prepare('SELECT * FROM inventory').all().map(r => ({
      id: r.id,
      produit: r.produit,
      variante: r.variante,
      stockInitial: r.stock_initial,
      prixVente: r.prix_vente,
      coutAchat: r.cout_achat,
      createdAt: r.created_at
    }));
  }

  getInventoryWithCalculations() {
    const inventory = this.getRawInventory();
    const orders = this.getOrders();

    return inventory.map(item => {
      let sortieCount = 0;
      let venduCount = 0;

      orders.forEach(order => {
        const pMatch = String(order.marchandise || '').trim().toLowerCase() === String(item.produit || '').trim().toLowerCase();
        const vMatch = !item.variante || String(order.variante || '').trim().toLowerCase().includes(String(item.variante || '').trim().toLowerCase());

        if (pMatch && vMatch) {
          const qty = Number(order.quantite) || 1;
          const status = String(order.statut || '');
          const label = String(order.statutLabel || '');

          if (status.includes('DELIVERED') || label.includes('Livré')) {
            venduCount += qty;
          } else if (
            SORTIE_STATUS_KEYWORDS.some(k => status.includes(k) || label.includes(k)) &&
            !status.includes('RETURNED') &&
            !label.includes('Retourné') &&
            !status.includes('CANCELED') &&
            !label.includes('Annulé')
          ) {
            sortieCount += qty;
          }
        }
      });

      const initial = Number(item.stockInitial) || 0;
      const actuel = Math.max(0, initial - sortieCount - venduCount);

      return {
        ...item,
        stockSortie: sortieCount,
        stockVendu: venduCount,
        stockActuel: actuel
      };
    });
  }

  addInventoryItem(itemData) {
    const id = itemData.id || `inv_${Date.now()}`;
    const now = new Date().toISOString();

    const item = {
      id,
      produit: itemData.produit || '',
      variante: itemData.variante || '',
      stockInitial: Number(itemData.stockInitial) || 0,
      prixVente: Number(itemData.prixVente) || 0,
      coutAchat: Number(itemData.coutAchat) || 0,
      createdAt: now
    };

    this.db.prepare(`
      INSERT INTO inventory (id, produit, variante, stock_initial, prix_vente, cout_achat, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(item.id, item.produit, item.variante, item.stockInitial, item.prixVente, item.coutAchat, item.createdAt);

    this.save();
    return item;
  }

  updateInventoryItem(id, updates) {
    const raw = this.db.prepare('SELECT * FROM inventory WHERE id = ?').get(id);
    if (!raw) return null;

    const updated = {
      id,
      produit: updates.produit !== undefined ? updates.produit : raw.produit,
      variante: updates.variante !== undefined ? updates.variante : raw.variante,
      stockInitial: updates.stockInitial !== undefined ? Number(updates.stockInitial) : raw.stock_initial,
      prixVente: updates.prixVente !== undefined ? Number(updates.prixVente) : raw.prix_vente,
      coutAchat: updates.coutAchat !== undefined ? Number(updates.coutAchat) : raw.cout_achat,
      createdAt: raw.created_at
    };

    this.db.prepare(`
      UPDATE inventory SET
        produit = ?, variante = ?, stock_initial = ?, prix_vente = ?, cout_achat = ?
      WHERE id = ?
    `).run(updated.produit, updated.variante, updated.stockInitial, updated.prixVente, updated.coutAchat, id);

    this.save();
    return updated;
  }

  deleteInventoryItem(id) {
    this.db.prepare('DELETE FROM inventory WHERE id = ?').run(id);
    this.save();
    return true;
  }

  // ─── Team ─────────────────────────────────────────────────────────────────
  getTeam() {
    return this.db.prepare('SELECT * FROM team').all().map(r => ({
      id: r.id,
      nom: r.nom,
      role: r.role,
      telephone: r.telephone,
      statut: r.statut,
      createdAt: r.created_at
    }));
  }

  addTeamMember(memberData) {
    const id = memberData.id || `agent_${Date.now()}`;
    const member = {
      id,
      nom: memberData.nom || '',
      role: memberData.role || 'Confirmation',
      telephone: memberData.telephone || '',
      statut: memberData.statut || 'Actif',
      createdAt: new Date().toISOString()
    };
    this.db.prepare(`
      INSERT INTO team (id, nom, role, telephone, statut, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(member.id, member.nom, member.role, member.telephone, member.statut, member.createdAt);

    this.save();
    return member;
  }

  updateTeamMember(id, updates) {
    const raw = this.db.prepare('SELECT * FROM team WHERE id = ?').get(id);
    if (!raw) return null;
    const updated = {
      id,
      nom: updates.nom !== undefined ? updates.nom : raw.nom,
      role: updates.role !== undefined ? updates.role : raw.role,
      telephone: updates.telephone !== undefined ? updates.telephone : raw.telephone,
      statut: updates.statut !== undefined ? updates.statut : raw.statut,
      createdAt: raw.created_at
    };
    this.db.prepare(`
      UPDATE team SET nom = ?, role = ?, telephone = ?, statut = ? WHERE id = ?
    `).run(updated.nom, updated.role, updated.telephone, updated.statut, id);

    this.save();
    return updated;
  }

  deleteTeamMember(id) {
    this.db.prepare('DELETE FROM team WHERE id = ?').run(id);
    this.save();
    return true;
  }

  // ─── Expenses ─────────────────────────────────────────────────────────────
  getExpenses() {
    return this.db.prepare('SELECT * FROM expenses ORDER BY date DESC').all().map(r => ({
      id: r.id,
      date: r.date,
      type: r.type,
      source: r.source,
      montant: r.montant,
      description: r.description,
      produit: r.produit,
      createdAt: r.created_at
    }));
  }

  addExpense(expData) {
    const id = expData.id || `exp_${Date.now()}`;
    const exp = {
      id,
      date: expData.date || new Date().toISOString().split('T')[0],
      type: expData.type || 'AUTRE',
      source: expData.source || '',
      montant: Number(expData.montant) || 0,
      description: expData.description || '',
      produit: expData.produit || '',
      createdAt: new Date().toISOString()
    };
    this.db.prepare(`
      INSERT INTO expenses (id, date, type, source, montant, description, produit, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(exp.id, exp.date, exp.type, exp.source, exp.montant, exp.description, exp.produit, exp.createdAt);

    this.save();
    return exp;
  }

  deleteExpense(id) {
    this.db.prepare('DELETE FROM expenses WHERE id = ?').run(id);
    this.save();
    return true;
  }

  // ─── Users & Auth ─────────────────────────────────────────────────────────
  getUsers() {
    return this.db.prepare('SELECT id, username, role, nom, telephone, agent_id, created_at FROM users').all().map(r => ({
      id: r.id,
      username: r.username,
      role: r.role,
      nom: r.nom,
      telephone: r.telephone,
      agentId: r.agent_id,
      createdAt: r.created_at
    }));
  }

  getUserById(id) {
    const r = this.db.prepare('SELECT id, username, role, nom, telephone, agent_id, created_at FROM users WHERE id = ?').get(id);
    if (!r) return null;
    return {
      id: r.id,
      username: r.username,
      role: r.role,
      nom: r.nom,
      telephone: r.telephone,
      agentId: r.agent_id,
      createdAt: r.created_at
    };
  }

  getUserByUsername(username) {
    const r = this.db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!r) return null;
    return {
      id: r.id,
      username: r.username,
      password: r.password,
      role: r.role,
      nom: r.nom,
      telephone: r.telephone,
      agentId: r.agent_id,
      createdAt: r.created_at
    };
  }

  authenticate(username, password) {
    const user = this.getUserByUsername(username);
    if (!user) return null;
    if (user.password === password) {
      const { password, ...safe } = user;
      return safe;
    }
    return null;
  }

  addUser(userData) {
    const id = userData.id || `user_${Date.now()}`;
    const user = {
      id,
      username: userData.username,
      password: userData.password,
      role: userData.role || 'agent',
      nom: userData.nom || userData.username,
      telephone: userData.telephone || '',
      agentId: userData.agentId || null,
      createdAt: new Date().toISOString()
    };
    this.db.prepare(`
      INSERT INTO users (id, username, password, role, nom, telephone, agent_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(user.id, user.username, user.password, user.role, user.nom, user.telephone, user.agentId, user.createdAt);

    this.save();
    const { password, ...safe } = user;
    return safe;
  }

  updateUser(id, updates) {
    const raw = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!raw) return null;

    const username = updates.username !== undefined ? updates.username : raw.username;
    const password = updates.password !== undefined ? updates.password : raw.password;
    const role = updates.role !== undefined ? updates.role : raw.role;
    const nom = updates.nom !== undefined ? updates.nom : raw.nom;
    const telephone = updates.telephone !== undefined ? updates.telephone : raw.telephone;
    const agentId = updates.agentId !== undefined ? updates.agentId : raw.agent_id;

    this.db.prepare(`
      UPDATE users SET username = ?, password = ?, role = ?, nom = ?, telephone = ?, agent_id = ?
      WHERE id = ?
    `).run(username, password, role, nom, telephone, agentId, id);

    this.save();
    return this.getUserById(id);
  }

  deleteUser(id) {
    this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
    this.save();
    return true;
  }

  // ─── Blacklist ────────────────────────────────────────────────────────────
  getBlacklist() {
    return this.db.prepare('SELECT * FROM blacklist').all().map(r => ({
      id: r.id,
      telephone: r.telephone,
      nom: r.nom,
      motif: r.motif,
      date: r.date
    }));
  }

  addToBlacklist(itemData) {
    const id = itemData.id || `bl_${Date.now()}`;
    const item = {
      id,
      telephone: itemData.telephone || '',
      nom: itemData.nom || 'Inconnu',
      motif: itemData.motif || 'Non spécifié',
      date: itemData.date || new Date().toISOString().split('T')[0]
    };
    this.db.prepare(`
      INSERT OR REPLACE INTO blacklist (id, telephone, nom, motif, date)
      VALUES (?, ?, ?, ?, ?)
    `).run(item.id, item.telephone, item.nom, item.motif, item.date);

    this.save();
    return item;
  }

  deleteFromBlacklist(id) {
    this.db.prepare('DELETE FROM blacklist WHERE id = ?').run(id);
    this.save();
    return true;
  }

  getClientTrustScore(phone) {
    if (!phone) {
      return { score: 75, level: 'NEW', label: 'Nouveau client', isBlacklisted: false, stats: { total: 0, delivered: 0, returned: 0, canceled: 0 } };
    }
    const cleanPhone = String(phone).replace(/\D/g, '');
    const phoneSuffix = cleanPhone.slice(-9);

    // 1. Blacklist check
    const isBl = this.db.prepare("SELECT * FROM blacklist WHERE telephone LIKE '%' || ?").get(phoneSuffix);
    if (isBl) {
      return {
        score: 0,
        level: 'BLACKLIST',
        label: '⛔ BLACKLISTÉ / Risque Critique',
        isBlacklisted: true,
        motif: isBl.motif,
        stats: { total: 0, delivered: 0, returned: 0, canceled: 0 }
      };
    }

    // 2. Orders stats
    const clientOrders = this.db.prepare("SELECT statut, statut_label FROM orders WHERE telephone LIKE '%' || ?").all(phoneSuffix);
    const total = clientOrders.length;

    if (total === 0) {
      return { score: 75, level: 'NEW', label: 'Nouveau client (75%)', isBlacklisted: false, stats: { total: 0, delivered: 0, returned: 0, canceled: 0 } };
    }

    let delivered = 0;
    let returned = 0;
    let canceled = 0;

    clientOrders.forEach(o => {
      const st = (o.statut || '').toUpperCase();
      const lbl = (o.statut_label || '');
      if (st.includes('DELIVERED') || lbl.includes('Livré')) delivered++;
      else if (st.includes('RETURNED') || lbl.includes('Retourné')) returned++;
      else if (st.includes('CANCELED') || lbl.includes('Annulé')) canceled++;
    });

    let score = 50 + delivered * 25 - returned * 35 - canceled * 15;
    score = Math.max(0, Math.min(100, score));

    let level = 'MEDIUM';
    let label = `Client Moyen (${score}%)`;
    if (score >= 80) { level = 'EXCELLENT'; label = `Client VIP Fiable (${score}%)`; }
    else if (score < 40) { level = 'RISK'; label = `Client Risqué (${score}%)`; }

    return { score, level, label, isBlacklisted: false, stats: { total, delivered, returned, canceled } };
  }

  // ─── Logs ─────────────────────────────────────────────────────────────────
  logAction(action, description) {
    const id = `log_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const timestamp = new Date().toISOString();
    this.db.prepare('INSERT INTO logs (id, action, description, timestamp) VALUES (?, ?, ?, ?)').run(id, action, description, timestamp);
    // Keep logs under 1000 rows
    this.db.prepare('DELETE FROM logs WHERE id NOT IN (SELECT id FROM logs ORDER BY timestamp DESC LIMIT 500)').run();
  }

  getLogs() {
    return this.db.prepare('SELECT * FROM logs ORDER BY timestamp DESC LIMIT 200').all();
  }

  // ─── Media ────────────────────────────────────────────────────────────────
  getRawMedia() {
    return this.db.prepare('SELECT * FROM media WHERE deleted = 0').all().map(r => ({
      id: r.id,
      title: r.title,
      filename: r.filename || r.title,
      produit: r.product,
      product: r.product,
      collection: r.collection || 'Produits',
      storage: r.storage || 'Local',
      altText: r.alt_text || '',
      url: r.url,
      sizeKB: Number(r.size_kb) || 0,
      dimensions: r.dimensions || '',
      tags: r.tags ? JSON.parse(r.tags) : [],
      subtitle: r.subtitle || '',
      status: r.status || 'active',
      createdAt: r.created_at,
      uploadedAt: r.created_at,
      deleted: Boolean(r.deleted)
    }));
  }

  getMedia(query = '', collection = 'all', storage = 'all') {
    let rows = this.getRawMedia();

    if (collection !== 'Corbeille') {
      rows = rows.filter(m => m.status !== 'trashed');
    } else {
      rows = rows.filter(m => m.status === 'trashed');
    }

    if (collection && collection !== 'all' && collection !== 'Corbeille') {
      rows = rows.filter(m => m.collection === collection);
    }
    if (storage && storage !== 'all') {
      rows = rows.filter(m => m.storage === storage);
    }
    if (query) {
      const q = query.toLowerCase();
      rows = rows.filter(m =>
        (m.title && m.title.toLowerCase().includes(q)) ||
        (m.filename && m.filename.toLowerCase().includes(q)) ||
        (m.produit && m.produit.toLowerCase().includes(q)) ||
        (m.product && m.product.toLowerCase().includes(q)) ||
        (m.tags && Array.isArray(m.tags) && m.tags.some(t => t.toLowerCase().includes(q)))
      );
    }

    const all = this.getRawMedia();
    const stats = {
      total: all.filter(m => m.status !== 'trashed').length,
      trash: all.filter(m => m.status === 'trashed').length,
      collections: {
        all: all.filter(m => m.status !== 'trashed').length,
        Produits: all.filter(m => m.status !== 'trashed' && m.collection === 'Produits').length,
        Marketing: all.filter(m => m.status !== 'trashed' && m.collection === 'Marketing').length,
        Reçus: all.filter(m => m.status !== 'trashed' && m.collection === 'Reçus').length,
      }
    };

    return { media: rows, stats };
  }

  addMedia(mediaItem) {
    const id = `media_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const item = {
      id,
      title: mediaItem.title || mediaItem.filename || 'Nouveau média',
      filename: mediaItem.filename || `asset-${Date.now()}.jpg`,
      product: mediaItem.produit || mediaItem.product || 'Général',
      collection: mediaItem.collection || 'Produits',
      storage: mediaItem.storage || 'Local',
      alt_text: mediaItem.altText || '',
      url: mediaItem.url || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80',
      size_kb: Number(mediaItem.sizeKB) || 85.0,
      dimensions: mediaItem.dimensions || '1200x800',
      tags: JSON.stringify(mediaItem.tags || [mediaItem.produit || 'Produit', 'Utilisé']),
      subtitle: mediaItem.subtitle || (mediaItem.produit ? `Photos pour ${mediaItem.produit}` : 'Importé manuellement'),
      status: 'active',
      created_at: now,
      deleted: 0
    };

    this.db.prepare(`
      INSERT INTO media (
        id, title, product, type, url, source, status, created_at, deleted,
        filename, collection, storage, alt_text, size_kb, dimensions, tags, subtitle
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      item.id, item.title, item.product, 'image', item.url, 'upload', item.status, item.created_at, item.deleted,
      item.filename, item.collection, item.storage, item.alt_text, item.size_kb, item.dimensions, item.tags, item.subtitle
    );

    this.logAction("MEDIA_ADDED", `Asset photo "${item.filename}" attribué au produit "${item.product}".`);
    this.save();
    return { ...item, produit: item.product, sizeKB: item.size_kb, tags: JSON.parse(item.tags) };
  }

  updateMedia(id, updates) {
    const existing = this.db.prepare('SELECT * FROM media WHERE id = ?').get(id);
    if (!existing) return null;

    const title = updates.title || existing.title;
    const product = updates.produit || updates.product || existing.product;
    const collection = updates.collection || existing.collection;
    const storage = updates.storage || existing.storage;
    const status = updates.status || existing.status;
    const altText = updates.altText !== undefined ? updates.altText : existing.alt_text;

    this.db.prepare(`
      UPDATE media SET
        title = ?, product = ?, collection = ?, storage = ?, status = ?, alt_text = ?
      WHERE id = ?
    `).run(title, product, collection, storage, status, altText, id);

    this.save();
    const updated = this.db.prepare('SELECT * FROM media WHERE id = ?').get(id);
    return {
      ...updated,
      produit: updated.product,
      sizeKB: updated.size_kb,
      altText: updated.alt_text,
      tags: updated.tags ? JSON.parse(updated.tags) : []
    };
  }

  deleteMedia(id, permanent = false) {
    const existing = this.db.prepare('SELECT * FROM media WHERE id = ?').get(id);
    if (!existing) return false;

    if (permanent || existing.status === 'trashed') {
      this.db.prepare('DELETE FROM media WHERE id = ?').run(id);
      this.logAction("MEDIA_DELETED", `Fichier média supprimé définitivement.`);
    } else {
      this.db.prepare("UPDATE media SET status = 'trashed' WHERE id = ?").run(id);
      this.logAction("MEDIA_TRASHED", `Fichier média déplacé dans la corbeille.`);
    }

    this.save();
    return true;
  }

  restoreMedia(id) {
    const existing = this.db.prepare('SELECT * FROM media WHERE id = ?').get(id);
    if (!existing) return false;

    this.db.prepare("UPDATE media SET status = 'active' WHERE id = ?").run(id);
    this.logAction("MEDIA_RESTORED", `Fichier média restauré.`);
    this.save();
    return this.db.prepare('SELECT * FROM media WHERE id = ?').get(id);
  }

  // ─── Products ─────────────────────────────────────────────────────────────
  getProducts() {
    return this.db.prepare('SELECT * FROM products').all().map(r => {
      const variants = r.variants ? JSON.parse(r.variants) : [];
      const totalVariantes = variants.length;
      const stockTotal = variants.reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
      return {
        id: r.id,
        nom: r.title,
        title: r.title,
        sku: r.sku || `SKU-${r.id}`,
        categorie: r.category || 'Sneakers',
        category: r.category || 'Sneakers',
        marque: r.brand || '',
        description: r.description || '',
        prixAchat: Number(r.compare_at_price) || 0,
        compare_at_price: Number(r.compare_at_price) || 0,
        prixVente: Number(r.price) || 0,
        price: Number(r.price) || 0,
        prefix: r.prefix || '',
        statut: r.status || 'Actif',
        status: r.status || 'Actif',
        imagePrincipale: r.image_principale || '',
        images: r.images ? JSON.parse(r.images) : [],
        options: r.options ? JSON.parse(r.options) : [],
        couleurs: r.couleurs ? JSON.parse(r.couleurs) : ['Noir'],
        tailles: r.tailles ? JSON.parse(r.tailles) : ['40', '41', '42'],
        variantes: variants,
        variants: variants,
        totalVariantes,
        stockTotal,
        createdAt: r.created_at,
        updatedAt: r.updated_at || r.created_at
      };
    });
  }

  getProductById(id) {
    const p = this.getProducts().find(x => x.id === id);
    return p || null;
  }

  addProduct(productData) {
    const id = "prod_" + Date.now();
    const now = new Date().toISOString();
    const title = productData.nom || productData.title || 'Nouveau Produit';
    const sku = productData.sku || `SKU-${Date.now().toString().slice(-4)}`;
    const category = productData.categorie || productData.category || 'Sneakers';
    const brand = productData.marque || productData.brand || '';
    const description = productData.description || '';
    const price = Number(productData.prixVente || productData.price) || 0;
    const compareAtPrice = Number(productData.prixAchat || productData.compare_at_price) || 0;
    const prefix = (productData.prefix || '').toUpperCase().trim();
    const status = productData.statut || productData.status || 'Actif';
    const imagePrincipale = productData.imagePrincipale || productData.image_principale || '';
    const images = JSON.stringify(Array.isArray(productData.images) ? productData.images : []);
    const options = JSON.stringify(Array.isArray(productData.options) ? productData.options : []);
    const couleurs = JSON.stringify(Array.isArray(productData.couleurs) ? productData.couleurs : ['Noir']);
    const tailles = JSON.stringify(Array.isArray(productData.tailles) ? productData.tailles : ['40', '41', '42']);
    const variants = JSON.stringify(Array.isArray(productData.variantes || productData.variants) ? (productData.variantes || productData.variants) : []);

    this.db.prepare(`
      INSERT INTO products (
        id, title, description, category, price, compare_at_price,
        status, images, options, variants, created_at,
        sku, brand, couleurs, tailles, image_principale, prefix, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, title, description, category, price, compareAtPrice,
      status, images, options, variants, now,
      sku, brand, couleurs, tailles, imagePrincipale, prefix, now
    );

    // Sync des variantes dans la table inventory
    const variantsParsed = Array.isArray(productData.variantes || productData.variants) ? (productData.variantes || productData.variants) : [];
    this.syncProductVariantsToInventory(title, variantsParsed, price, compareAtPrice);

    this.logAction("PRODUCT_ADDED", `Nouveau produit créé: ${title} (SKU: ${sku})`);
    this.save();
    return this.getProductById(id);
  }

  syncProductVariantsToInventory(productTitle, variantsList, prixVente, coutAchat) {
    if (!productTitle || !Array.isArray(variantsList)) return;
    const now = new Date().toISOString();

    const insertOrReplace = this.db.prepare(`
      INSERT INTO inventory (id, produit, variante, stock_initial, prix_vente, cout_achat, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        produit = excluded.produit,
        variante = excluded.variante,
        stock_initial = excluded.stock_initial,
        prix_vente = excluded.prix_vente,
        cout_achat = excluded.cout_achat
    `);

    // Existing inventory for this product
    const existing = this.db.prepare('SELECT id, variante FROM inventory WHERE produit = ?').all(productTitle);
    const existingMap = new Map();
    existing.forEach(row => existingMap.set(String(row.variante || '').trim().toLowerCase(), row.id));

    variantsList.forEach(v => {
      const varName = v.taille ? `${v.couleur}/${v.taille}` : (v.couleur || 'Standard');
      const key = varName.trim().toLowerCase();
      const existingId = existingMap.get(key);
      const invId = existingId || `inv_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const stock = Number(v.stock) || 0;

      insertOrReplace.run(
        invId,
        productTitle,
        varName,
        stock,
        Number(prixVente) || 0,
        Number(coutAchat) || 0,
        now
      );
    });
  }

  updateProduct(id, updates) {
    const existing = this.getProductById(id);
    if (!existing) return null;

    const title = updates.nom || updates.title || existing.title;
    const sku = updates.sku || existing.sku;
    const category = updates.categorie || updates.category || existing.category;
    const brand = updates.marque || updates.brand || existing.brand;
    const description = updates.description !== undefined ? updates.description : existing.description;
    const price = updates.prixVente !== undefined ? Number(updates.prixVente) : (updates.price !== undefined ? Number(updates.price) : existing.price);
    const compareAtPrice = updates.prixAchat !== undefined ? Number(updates.prixAchat) : (updates.compare_at_price !== undefined ? Number(updates.compare_at_price) : existing.compare_at_price);
    const prefix = updates.prefix !== undefined ? updates.prefix : existing.prefix;
    const status = updates.statut || updates.status || existing.status;
    const imagePrincipale = updates.imagePrincipale || updates.image_principale || existing.imagePrincipale;
    const images = updates.images ? JSON.stringify(updates.images) : JSON.stringify(existing.images);
    const options = updates.options ? JSON.stringify(updates.options) : JSON.stringify(existing.options);
    const couleurs = updates.couleurs ? JSON.stringify(updates.couleurs) : JSON.stringify(existing.couleurs);
    const tailles = updates.tailles ? JSON.stringify(updates.tailles) : JSON.stringify(existing.tailles);
    const variants = (updates.variantes || updates.variants) ? JSON.stringify(updates.variantes || updates.variants) : JSON.stringify(existing.variants);
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE products SET
        title = ?, description = ?, category = ?, price = ?, compare_at_price = ?,
        status = ?, images = ?, options = ?, variants = ?,
        sku = ?, brand = ?, couleurs = ?, tailles = ?, image_principale = ?, prefix = ?, updated_at = ?
      WHERE id = ?
    `).run(
      title, description, category, price, compareAtPrice,
      status, images, options, variants,
      sku, brand, couleurs, tailles, imagePrincipale, prefix, now,
      id
    );

    // Sync des variantes dans la table inventory
    const variantsParsed = (updates.variantes || updates.variants) || existing.variants;
    if (Array.isArray(variantsParsed)) {
      this.syncProductVariantsToInventory(title, variantsParsed, price, compareAtPrice);
    }

    this.logAction("PRODUCT_UPDATED", `Produit mis à jour: ${title}`);
    this.save();
    return this.getProductById(id);
  }

  toggleProductStatus(id) {
    const product = this.getProductById(id);
    if (!product) return null;
    const newStatus = (product.status === 'Actif' || product.statut === 'Actif') ? 'Inactif' : 'Actif';
    return this.updateProduct(id, { status: newStatus, statut: newStatus });
  }

  deleteProduct(id) {
    const existing = this.getProductById(id);
    if (!existing) return false;
    this.db.prepare('DELETE FROM products WHERE id = ?').run(id);
    this.db.prepare('DELETE FROM inventory WHERE produit = ?').run(existing.nom || existing.title);
    this.logAction("PRODUCT_DELETED", `Produit supprimé: ${existing.nom || existing.title}`);
    this.save();
    return true;
  }

  getProductsStats() {
    const products = this.getProducts();
    const totalProduits = products.length;
    const produitsActifs = products.filter(p => p.status === 'Actif' || p.statut === 'Actif').length;
    const produitsInactifs = products.filter(p => p.status === 'Inactif' || p.statut === 'Inactif').length;
    const totalVariantes = products.reduce((sum, p) => sum + (p.totalVariantes || 0), 0);
    const stockTotal = products.reduce((sum, p) => sum + (p.stockTotal || 0), 0);

    return {
      totalProduits,
      produitsActifs,
      produitsInactifs,
      totalVariantes,
      stockTotal
    };
  }

  // ─── VIPER Transactions ───────────────────────────────────────────────────
  importViperTransactions(transactions) {
    if (!transactions || !Array.isArray(transactions)) return this.getExpenses();
    this.db.prepare("DELETE FROM expenses WHERE source LIKE '%VIPER%'").run();
    const insert = this.db.prepare(`
      INSERT OR REPLACE INTO expenses (id, date, type, source, montant, description, produit, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = new Date().toISOString();
    transactions.forEach(t => {
      insert.run(
        String(t.id || ('exp_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5))),
        t.date || now.split('T')[0],
        t.category || t.type || 'AUTRE',
        'Google Sheet VIPER',
        Number(t.montant) || 0,
        t.description || '',
        t.produit || null,
        now
      );
    });
    this.logAction("VIPER_IMPORTED", `${transactions.length} transactions importées depuis VIPER Sheet.`);
    this.save();
    return this.getExpenses();
  }

  // ─── Batch Importers for Google Sheet / JSON ──────────────────────────────
  importOrdersBatch(orders) {
    if (!Array.isArray(orders) || orders.length === 0) return 0;
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO orders (
        id, code_suivi, date, destinataire, telephone, marchandise,
        variante, quantite, prix, ville, adresse, commentaire,
        confirmation, statut, statut_label, maberr_sent, imported_from_sheet,
        last_sync, tracking_history, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    for (let idx = 0; idx < orders.length; idx++) {
      const o = orders[idx];
      const trackingHistory = Array.isArray(o.trackingHistory)
        ? o.trackingHistory
        : [{ status: o.statut || 'NEW_PARCEL', label: o.statutLabel || o.statut || '🆕 En Attente', date: now }];

      const id = o.id || (o.codeSuivi ? `ord_${o.codeSuivi}` : `ord_sheet_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`);

      stmt.run(
        id,
        o.codeSuivi || '',
        o.date || now.split('T')[0],
        o.destinataire || o.nom || 'Client',
        o.telephone || '',
        o.marchandise || o.produit || '',
        o.variante || '',
        Number(o.quantite) || 1,
        Number(o.prix) || 0,
        o.ville || '',
        o.adresse || '',
        o.commentaire || '',
        o.confirmation || 'Valider',
        o.statut || 'NEW_PARCEL',
        o.statutLabel || o.statut || '🆕 En Attente',
        o.codeSuivi ? 1 : 0,
        1,
        now,
        JSON.stringify(trackingHistory),
        o.createdAt || now
      );
    }
    this.refreshMemoryCache();
    return orders.length;
  }

  importLeadsBatch(leads) {
    if (!Array.isArray(leads) || leads.length === 0) return 0;
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO leads (
        id, date, nom, telephone, ville, adresse, produit, variante,
        quantite, prix, commentaire, source, agent, confirmation,
        is_duplicate, duplicate_of_id, duplicate_reason, created_at,
        converted_order_id, order_code
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    for (const l of leads) {
      stmt.run(
        l.id || `lead_sheet_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        l.date || now.split('T')[0],
        l.nom || 'Client',
        l.telephone || '',
        l.ville || '',
        l.adresse || '',
        l.produit || '',
        l.variante || '',
        Number(l.quantite) || 1,
        Number(l.prix) || 0,
        l.commentaire || '',
        l.source || 'Google Sheet',
        l.agent || '',
        l.confirmation || 'Réserve',
        l.isDuplicate ? 1 : 0,
        l.duplicateOfId || null,
        l.duplicateReason || null,
        l.createdAt || now,
        l.convertedOrderId || null,
        l.orderCode || null
      );
    }
    this.refreshMemoryCache();
    return leads.length;
  }

  importInventoryBatch(inventory) {
    if (!Array.isArray(inventory) || inventory.length === 0) return 0;
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO inventory (
        id, produit, variante, stock_initial, prix_vente, cout_achat, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    for (const i of inventory) {
      stmt.run(
        i.id || `inv_sheet_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        i.produit || '',
        i.variante || '',
        Number(i.stockInitial || i.stock_initial) || 0,
        Number(i.prixVente || i.prix_vente) || 0,
        Number(i.coutAchat || i.cout_achat) || 0,
        now
      );
    }
    this.refreshMemoryCache();
    return inventory.length;
  }

  importTeamBatch(team) {
    if (!Array.isArray(team) || team.length === 0) return 0;
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO team (id, nom, role, telephone, statut, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    for (const t of team) {
      stmt.run(
        t.id || `agent_sheet_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        t.nom || '',
        t.role || 'Confirmation',
        t.telephone || '',
        t.statut || 'Actif',
        now
      );
    }
    this.refreshMemoryCache();
    return team.length;
  }

  // ─── Dashboard & Financials ───────────────────────────────────────────────
  getDashboardStats() {
    const orders = this.getOrders();
    const leads = this.getLeads();
    const inventory = this.getInventoryWithCalculations();

    const totalOrders = orders.length;
    let deliveredOrders = 0;
    let returnedOrders = 0;
    let canceledOrders = 0;
    let inProgressOrders = 0;
    let totalRevenue = 0;
    let projectedRevenue = 0;

    orders.forEach(o => {
      const price = Number(o.prix) || 0;
      projectedRevenue += price;
      const status = String(o.statut || '');
      const label = String(o.statutLabel || '');

      if (status.includes('DELIVERED') || label.includes('Livré')) {
        deliveredOrders++;
        totalRevenue += price;
      } else if (status.includes('RETURNED') || label.includes('Retourné')) {
        returnedOrders++;
      } else if (status.includes('CANCELED') || label.includes('Annulé')) {
        canceledOrders++;
      } else {
        inProgressOrders++;
      }
    });

    const deliveryRate = totalOrders > 0 ? ((deliveredOrders / totalOrders) * 100).toFixed(1) : '0';
    const returnRate = totalOrders > 0 ? ((returnedOrders / totalOrders) * 100).toFixed(1) : '0';

    return {
      totalOrders,
      deliveredOrders,
      returnedOrders,
      canceledOrders,
      inProgressOrders,
      totalRevenue,
      projectedRevenue,
      deliveryRate,
      returnRate,
      totalLeads: leads.length,
      newLeads: leads.filter(l => l.confirmation === 'Réserve' || l.confirmation === 'Nouveau').length,
      confirmedLeads: leads.filter(l => l.confirmation === 'Valider').length,
      inventoryCount: inventory.length,
      lowStockCount: inventory.filter(i => (i.stockActuel || 0) <= 5).length
    };
  }

  getFinancialOverview() {
    const orders = this.getOrders();
    const expenses = this.getExpenses();
    const settings = this.getSettings();

    const fraisLivre = Number(settings.fraisLivraisonLivre) || 38;
    const fraisRetour = Number(settings.fraisLivraisonRetour) || 15;
    const coutEmballage = Number(settings.coutEmballage) || 5;

    let codEncaisse = 0;
    let nbLivre = 0;
    let nbRetour = 0;
    let nbEnCours = 0;

    orders.forEach(o => {
      const st = String(o.statut || '');
      const lbl = String(o.statutLabel || '');
      if (st.includes('DELIVERED') || lbl.includes('Livré')) {
        codEncaisse += Number(o.prix) || 0;
        nbLivre++;
      } else if (st.includes('RETURNED') || lbl.includes('Retourné')) {
        nbRetour++;
      } else if (!st.includes('CANCELED') && !lbl.includes('Annulé')) {
        nbEnCours++;
      }
    });

    const totalFraisLivraison = nbLivre * fraisLivre + nbRetour * fraisRetour;
    const totalEmballage = (nbLivre + nbRetour + nbEnCours) * coutEmballage;
    const totalExpenses = expenses.reduce((acc, curr) => acc + (Number(curr.montant) || 0), 0);

    const netNet = codEncaisse - totalFraisLivraison - totalEmballage - totalExpenses;

    return {
      codEncaisse,
      totalFraisLivraison,
      totalEmballage,
      totalExpenses,
      netNet,
      nbLivre,
      nbRetour,
      nbEnCours
    };
  }

  // ─── Sync Queue (Google Sheet Mirror) ─────────────────────────────────────
  enqueueSync(entityType, entityId, action, payload) {
    try {
      const settings = this.getSettings();
      if (!settings || settings.enableGoogleSheetSync !== true) {
        return null;
      }
    } catch (e) {}

    const id = `queue_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    try {
      this.db.prepare(`
        INSERT INTO sync_queue (
          id, entity_type, entity_id, action, payload, status, retry_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'PENDING', 0, ?, ?)
      `).run(id, entityType, String(entityId), action, JSON.stringify(payload), now, now);
      return id;
    } catch (e) {
      console.error('❌ [SyncQueue] Erreur enqueue:', e.message);
      return null;
    }
  }

  getPendingSyncQueue(limit = 10) {
    return this.getPendingSyncs(limit);
  }

  getPendingSyncs(limit = 10) {
    const now = new Date().toISOString();
    return this.db.prepare(`
      SELECT * FROM sync_queue
      WHERE (status = 'PENDING' OR (status = 'FAILED' AND (next_retry_at IS NULL OR next_retry_at <= ?)))
        AND retry_count < 5
      ORDER BY created_at ASC
      LIMIT ?
    `).all(now, limit).map(r => ({
      id: r.id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      action: r.action,
      payload: JSON.parse(r.payload || '{}'),
      status: r.status,
      retryCount: r.retry_count,
      lastError: r.last_error,
      nextRetryAt: r.next_retry_at,
      createdAt: r.created_at
    }));
  }

  markSyncSuccess(queueId) {
    const now = new Date().toISOString();
    this.db.prepare("UPDATE sync_queue SET status = 'SYNCED', updated_at = ? WHERE id = ?").run(now, queueId);
  }

  markSyncFailed(queueId, errorMsg) {
    const item = this.db.prepare('SELECT retry_count FROM sync_queue WHERE id = ?').get(queueId);
    const newCount = (item ? item.retry_count : 0) + 1;
    // Exponential backoff: 30s, 2min, 10min, 30min
    const backoffSeconds = [30, 120, 600, 1800][Math.min(newCount - 1, 3)];
    const nextRetry = new Date(Date.now() + backoffSeconds * 1000).toISOString();
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE sync_queue SET
        status = 'FAILED',
        retry_count = ?,
        last_error = ?,
        next_retry_at = ?,
        updated_at = ?
      WHERE id = ?
    `).run(newCount, String(errorMsg).substring(0, 300), nextRetry, now, queueId);
  }

  // ─── Automatic Daily Backup ───────────────────────────────────────────────
  backupDatabase() {
    try {
      if (!fs.existsSync(BACKUPS_DIR)) fs.mkdirSync(BACKUPS_DIR, { recursive: true });
      const dateStr = new Date().toISOString().split('T')[0];
      const backupPath = path.join(BACKUPS_DIR, `maberr_backup_${dateStr}.sqlite`);

      // Copie directe du fichier SQLite
      fs.copyFileSync(SQLITE_FILE, backupPath);
      console.log(`💾 [AutoBackup] Sauvegarde SQLite quotidienne créée: ${backupPath}`);

      // Rotation : Conserver uniquement les 14 derniers backups
      const files = fs.readdirSync(BACKUPS_DIR)
        .filter(f => f.endsWith('.sqlite'))
        .sort()
        .reverse();

      if (files.length > 14) {
        files.slice(14).forEach(f => {
          try {
            fs.unlinkSync(path.join(BACKUPS_DIR, f));
            console.log(`🧹 [AutoBackup] Ancien backup supprimé: ${f}`);
          } catch (e) {}
        });
      }

      return { success: true, backupPath };
    } catch (e) {
      console.error('❌ [AutoBackup] Erreur lors de la sauvegarde:', e.message);
      return { success: false, error: e.message };
    }
  }
}

const sqliteDb = new SQLiteDatabase();
module.exports = sqliteDb;

/**
 * scripts/migrate-to-sqlite.js
 * Migrates data/db.json into data/database.sqlite safely with backup.
 */

const fs = require('fs');
const path = require('path');

let DatabaseSync;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch (e) {
  DatabaseSync = require('better-sqlite3');
}

const DATA_DIR = path.join(__dirname, '..', 'data');
const JSON_FILE = path.join(DATA_DIR, 'db.json');
const JSON_BACKUP = path.join(DATA_DIR, 'db.backup.json');
const SQLITE_FILE = path.join(DATA_DIR, 'database.sqlite');
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');

async function runMigration() {
  console.log('🚀 [Migration] Démarrage de la migration db.json -> SQLite...');

  if (!fs.existsSync(JSON_FILE)) {
    console.error('❌ Fichier data/db.json introuvable !');
    process.exit(1);
  }

  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }

  // 1. Sauvegarde de sécurité de db.json
  fs.copyFileSync(JSON_FILE, JSON_BACKUP);
  const todayStr = new Date().toISOString().split('T')[0];
  const dateBackup = path.join(BACKUPS_DIR, `db_${todayStr}.json`);
  fs.copyFileSync(JSON_FILE, dateBackup);
  console.log(`✅ [Backup] Copie de sécurité créée: ${JSON_BACKUP} et ${dateBackup}`);

  // 2. Lecture des données JSON
  const raw = fs.readFileSync(JSON_FILE, 'utf8');
  const data = JSON.parse(raw);

  // 3. Initialisation de SQLite
  const db = new DatabaseSync(SQLITE_FILE);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  // 4. Création des tables
  console.log('📦 [Schema] Création des tables SQLite...');

  db.exec(`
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
    CREATE INDEX IF NOT EXISTS idx_bl_tel ON blacklist(telephone);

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

  // 5. Insertion des données
  console.log('🚚 [Data] Migration des enregistrements...');

  // Settings
  if (data.settings) {
    const insertSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    insertSetting.run('global', JSON.stringify(data.settings));
    console.log('   ✓ Settings migrés.');
  }

  // Leads
  if (Array.isArray(data.leads)) {
    const insertLead = db.prepare(`
      INSERT OR REPLACE INTO leads (
        id, date, nom, telephone, ville, adresse, produit, variante,
        quantite, prix, commentaire, source, agent, confirmation,
        is_duplicate, duplicate_of_id, duplicate_reason, created_at,
        converted_order_id, order_code
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let count = 0;
    for (const l of data.leads) {
      insertLead.run(
        String(l.id),
        l.date || null,
        l.nom || '',
        l.telephone || '',
        l.ville || '',
        l.adresse || '',
        l.produit || '',
        l.variante || '',
        Number(l.quantite) || 1,
        Number(l.prix) || 0,
        l.commentaire || '',
        l.source || 'Manuel',
        l.agent || '',
        l.confirmation || 'Réserve',
        l.isDuplicate ? 1 : 0,
        l.duplicateOfId || null,
        l.duplicateReason || null,
        l.createdAt || new Date().toISOString(),
        l.convertedOrderId || null,
        l.orderCode || null
      );
      count++;
    }
    console.log(`   ✓ ${count} Leads migrés.`);
  }

  // Orders
  if (Array.isArray(data.orders)) {
    const insertOrder = db.prepare(`
      INSERT OR REPLACE INTO orders (
        id, code_suivi, date, destinataire, telephone, marchandise,
        variante, quantite, prix, ville, adresse, commentaire,
        confirmation, statut, statut_label, maberr_sent, imported_from_sheet,
        last_sync, tracking_history, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    let count = 0;
    for (const o of data.orders) {
      insertOrder.run(
        String(o.id),
        o.codeSuivi || null,
        o.date || null,
        o.destinataire || o.nom || '',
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
        o.statutLabel || o.statut || 'En Attente',
        o.maberrSent ? 1 : 0,
        o.importedFromSheet ? 1 : 0,
        o.lastSync || null,
        JSON.stringify(o.trackingHistory || []),
        o.createdAt || new Date().toISOString()
      );
      count++;
    }
    console.log(`   ✓ ${count} Orders migrés.`);
  }

  // Inventory
  if (Array.isArray(data.inventory)) {
    const insertInv = db.prepare(`
      INSERT OR REPLACE INTO inventory (
        id, produit, variante, stock_initial, prix_vente, cout_achat, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    let count = 0;
    for (const item of data.inventory) {
      insertInv.run(
        String(item.id),
        item.produit || '',
        item.variante || '',
        Number(item.stockInitial) || 0,
        Number(item.prixVente) || 0,
        Number(item.coutAchat) || 0,
        item.createdAt || new Date().toISOString()
      );
      count++;
    }
    console.log(`   ✓ ${count} Articles de stock migrés.`);
  }

  // Team
  if (Array.isArray(data.team)) {
    const insertTeam = db.prepare(`
      INSERT OR REPLACE INTO team (id, nom, role, telephone, statut, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    let count = 0;
    for (const t of data.team) {
      insertTeam.run(
        String(t.id),
        t.nom || '',
        t.role || 'Confirmation',
        t.telephone || '',
        t.statut || 'Actif',
        t.createdAt || new Date().toISOString()
      );
      count++;
    }
    console.log(`   ✓ ${count} Membres d'équipe migrés.`);
  }

  // Expenses
  if (Array.isArray(data.expenses)) {
    const insertExp = db.prepare(`
      INSERT OR REPLACE INTO expenses (id, date, type, source, montant, description, produit, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let count = 0;
    for (const exp of data.expenses) {
      insertExp.run(
        String(exp.id),
        exp.date || null,
        exp.type || 'AUTRE',
        exp.source || '',
        Number(exp.montant) || 0,
        exp.description || '',
        exp.produit || '',
        exp.createdAt || new Date().toISOString()
      );
      count++;
    }
    console.log(`   ✓ ${count} Dépenses migrées.`);
  }

  // Users
  if (Array.isArray(data.users)) {
    const insertUser = db.prepare(`
      INSERT OR REPLACE INTO users (id, username, password, role, nom, telephone, agent_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let count = 0;
    for (const u of data.users) {
      insertUser.run(
        String(u.id),
        u.username || '',
        u.password || '',
        u.role || 'agent',
        u.nom || '',
        u.telephone || '',
        u.agentId || null,
        u.createdAt || new Date().toISOString()
      );
      count++;
    }
    console.log(`   ✓ ${count} Utilisateurs migrés.`);
  }

  // Blacklist
  if (Array.isArray(data.blacklist)) {
    const insertBl = db.prepare(`
      INSERT OR REPLACE INTO blacklist (id, telephone, nom, motif, date)
      VALUES (?, ?, ?, ?, ?)
    `);
    let count = 0;
    for (const b of data.blacklist) {
      insertBl.run(String(b.id), b.telephone || '', b.nom || '', b.motif || '', b.date || '');
      count++;
    }
    console.log(`   ✓ ${count} Numéros blacklistés migrés.`);
  }

  // Logs
  if (Array.isArray(data.logs)) {
    const insertLog = db.prepare(`
      INSERT OR REPLACE INTO logs (id, action, description, timestamp)
      VALUES (?, ?, ?, ?)
    `);
    let count = 0;
    for (const l of data.logs) {
      insertLog.run(String(l.id || `log_${count}`), l.action || 'INFO', l.description || '', l.timestamp || new Date().toISOString());
      count++;
    }
    console.log(`   ✓ ${count} Logs migrés.`);
  }

  // Media
  if (Array.isArray(data.media)) {
    const insertMedia = db.prepare(`
      INSERT OR REPLACE INTO media (id, title, product, type, url, source, status, created_at, deleted)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let count = 0;
    for (const m of data.media) {
      insertMedia.run(
        String(m.id),
        m.title || '',
        m.product || '',
        m.type || 'image',
        m.url || '',
        m.source || '',
        m.status || 'active',
        m.createdAt || new Date().toISOString(),
        m.deleted ? 1 : 0
      );
      count++;
    }
    console.log(`   ✓ ${count} Fichiers média migrés.`);
  }

  // Products
  if (Array.isArray(data.products)) {
    const insertProd = db.prepare(`
      INSERT OR REPLACE INTO products (id, title, description, category, price, compare_at_price, status, images, options, variants, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    let count = 0;
    for (const p of data.products) {
      insertProd.run(
        String(p.id),
        p.title || p.nom || '',
        p.description || '',
        p.category || p.categorie || '',
        Number(p.price || p.prixVente) || 0,
        Number(p.compare_at_price || p.prixAchat) || 0,
        p.status || p.statut || 'Actif',
        JSON.stringify(p.images || []),
        JSON.stringify(p.options || []),
        JSON.stringify(p.variants || p.variantes || []),
        p.createdAt || new Date().toISOString()
      );
      count++;
    }
    console.log(`   ✓ ${count} Produits catalogue migrés.`);
  }

  // Clôture
  db.close();

  console.log('🎉 [Migration Terminée avec Succès] La base SQLite est prête à data/database.sqlite !');
}

runMigration().catch(err => {
  console.error('❌ Erreur de migration:', err);
  process.exit(1);
});


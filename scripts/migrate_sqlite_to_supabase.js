require('dotenv').config();
const path = require('path');
const Database = require('better-sqlite3');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const SQLITE_PATH = path.join(__dirname, '..', 'data', 'database.sqlite');
const STORE_ID = 'store_default_primary';

function safeJson(val, fallback) {
  if (!val) return fallback;
  if (typeof val === 'object') return val;
  try { return JSON.parse(val); } catch { return fallback; }
}

async function run() {
  console.log('🚀 Migrating SQLite -> Supabase...');
  const sqlite = new Database(SQLITE_PATH, { readonly: true });

  // 1. Ensure primary Store
  await prisma.store.upsert({
    where: { id: STORE_ID },
    update: { name: 'ECO_SYSTEM Store', status: 'ACTIVE', plan: 'PRO' },
    create: { id: STORE_ID, slug: 'default-store', name: 'ECO_SYSTEM Store', status: 'ACTIVE', plan: 'PRO' }
  });
  console.log('✅ Store ready');

  // 2. Settings
  const settingsRows = sqlite.prepare('SELECT key, value FROM settings').all();
  const settings = {};
  for (const r of settingsRows) {
    try { settings[r.key] = JSON.parse(r.value); } catch { settings[r.key] = r.value; }
  }
  await prisma.storeSettings.upsert({
    where: { storeId: STORE_ID },
    update: {
      maberrApiToken: settings.maberrApiToken || null,
      maberrBaseUrl: settings.maberrBaseUrl || 'https://maberr.ma/apiclient',
      autoSyncMaberr: settings.autoSyncMaberr !== false,
      syncIntervalMinutes: Number(settings.syncIntervalMinutes) || 30,
      greenApiInstanceId: settings.greenApiInstanceId || null,
      greenApiToken: settings.greenApiToken || null,
      whatsappTemplates: settings.whatsappTemplates || {},
      extraConfig: {
        leadsGroupName: settings.leadsGroupName || 'Leads Sneakers',
        autoWhatsAppOnStatus: settings.autoWhatsAppOnStatus !== false,
        autoWhatsAppOnLeadStatus: settings.autoWhatsAppOnLeadStatus !== false,
        autoSendMaberrOnValidate: settings.autoSendMaberrOnValidate !== false,
        enableGoogleSheetSync: Boolean(settings.enableGoogleSheetSync),
        googleSheetWebhookUrl: settings.googleSheetWebhookUrl || ''
      }
    },
    create: {
      storeId: STORE_ID,
      maberrApiToken: settings.maberrApiToken || null,
      maberrBaseUrl: settings.maberrBaseUrl || 'https://maberr.ma/apiclient',
      autoSyncMaberr: settings.autoSyncMaberr !== false,
      syncIntervalMinutes: Number(settings.syncIntervalMinutes) || 30,
      greenApiInstanceId: settings.greenApiInstanceId || null,
      greenApiToken: settings.greenApiToken || null,
      whatsappTemplates: settings.whatsappTemplates || {},
      extraConfig: {
        leadsGroupName: settings.leadsGroupName || 'Leads Sneakers',
        autoWhatsAppOnStatus: settings.autoWhatsAppOnStatus !== false,
        autoWhatsAppOnLeadStatus: settings.autoWhatsAppOnLeadStatus !== false,
        autoSendMaberrOnValidate: settings.autoSendMaberrOnValidate !== false,
        enableGoogleSheetSync: Boolean(settings.enableGoogleSheetSync),
        googleSheetWebhookUrl: settings.googleSheetWebhookUrl || ''
      }
    }
  });
  console.log('✅ Settings migrated');

  // 3. Users
  const users = sqlite.prepare('SELECT * FROM users').all();
  for (const u of users) {
    const role = u.role === 'admin' || u.role === 'STORE_ADMIN' ? 'STORE_ADMIN' : (u.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'AGENT');
    await prisma.user.upsert({
      where: { storeId_username: { storeId: STORE_ID, username: u.username } },
      update: { nom: u.nom || u.username, passwordHash: u.password || '1234', role, telephone: u.telephone || null, statut: u.statut || 'Actif' },
      create: { id: String(u.id), storeId: STORE_ID, username: u.username, passwordHash: u.password || '1234', nom: u.nom || u.username, role, telephone: u.telephone || null, statut: u.statut || 'Actif' }
    });
  }
  console.log(`✅ Users migrated: ${users.length}`);

  // 4. Products
  const products = sqlite.prepare('SELECT * FROM products').all();
  for (const p of products) {
    await prisma.product.upsert({
      where: { id: String(p.id) },
      update: {
        nom: p.nom || 'Produit',
        sku: p.sku || null,
        categorie: p.categorie || null,
        marque: p.marque || null,
        description: p.description || null,
        prixAchat: Number(p.prix_achat) || 0,
        prixVente: Number(p.prix_vente) || 0,
        statut: p.statut || 'Actif',
        imagePrincipale: p.image_principale || null,
        images: safeJson(p.images, []),
        couleurs: safeJson(p.couleurs, []),
        tailles: safeJson(p.tailles, [])
      },
      create: {
        id: String(p.id),
        storeId: STORE_ID,
        nom: p.nom || 'Produit',
        sku: p.sku || null,
        categorie: p.categorie || null,
        marque: p.marque || null,
        description: p.description || null,
        prixAchat: Number(p.prix_achat) || 0,
        prixVente: Number(p.prix_vente) || 0,
        statut: p.statut || 'Actif',
        imagePrincipale: p.image_principale || null,
        images: safeJson(p.images, []),
        couleurs: safeJson(p.couleurs, []),
        tailles: safeJson(p.tailles, [])
      }
    });
  }
  console.log(`✅ Products migrated: ${products.length}`);

  // 5. Inventory (batch via createMany skipDuplicates)
  const inv = sqlite.prepare('SELECT * FROM inventory').all();
  if (inv.length > 0) {
    await prisma.inventoryItem.createMany({
      data: inv.map(i => ({
        id: String(i.id),
        storeId: STORE_ID,
        produit: i.produit || 'Produit',
        variante: i.variante || '',
        stockInitial: Number(i.stock_initial) || 0,
        prixVente: Number(i.prix_vente) || 0,
        coutAchat: Number(i.cout_achat) || 0
      })),
      skipDuplicates: true
    });
  }
  console.log(`✅ Inventory migrated: ${inv.length}`);

  // 6. Expenses
  const expenses = sqlite.prepare('SELECT * FROM expenses').all();
  if (expenses.length > 0) {
    await prisma.expense.createMany({
      data: expenses.map(e => ({
        id: String(e.id),
        storeId: STORE_ID,
        date: e.date || new Date().toISOString().split('T')[0],
        type: e.type || 'AUTRE',
        source: e.source || null,
        montant: Number(e.montant) || 0,
        description: e.description || null,
        produit: e.produit || null
      })),
      skipDuplicates: true
    });
  }
  console.log(`✅ Expenses migrated: ${expenses.length}`);

  // 7. Blacklist
  const blacklist = sqlite.prepare('SELECT * FROM blacklist').all();
  if (blacklist.length > 0) {
    await prisma.blacklist.createMany({
      data: blacklist.map(b => ({
        id: String(b.id),
        storeId: STORE_ID,
        telephone: b.telephone || '',
        nom: b.nom || null,
        motif: b.motif || null,
        date: b.date || null
      })),
      skipDuplicates: true
    });
  }
  console.log(`✅ Blacklist migrated: ${blacklist.length}`);

  // 8. Media
  const media = sqlite.prepare('SELECT * FROM media').all();
  if (media.length > 0) {
    await prisma.media.createMany({
      data: media.map(m => ({
        id: String(m.id),
        storeId: STORE_ID,
        filename: m.filename || 'file',
        title: m.title || null,
        produit: m.produit || null,
        collection: m.collection || null,
        storage: m.storage || 'local',
        altText: m.alt_text || null,
        url: m.url || '',
        sizeKB: Number(m.size_kb) || null,
        dimensions: m.dimensions || null,
        tags: safeJson(m.tags, []),
        subtitle: m.subtitle || null,
        status: m.status || 'Actif'
      })),
      skipDuplicates: true
    });
  }
  console.log(`✅ Media migrated: ${media.length}`);

  // 9. Leads
  const leads = sqlite.prepare('SELECT * FROM leads').all();
  if (leads.length > 0) {
    await prisma.lead.createMany({
      data: leads.map(l => ({
        id: String(l.id),
        storeId: STORE_ID,
        date: l.date || null,
        nom: l.nom || 'Client',
        telephone: l.telephone || '',
        ville: l.ville || null,
        adresse: l.adresse || null,
        produit: l.produit || null,
        variante: l.variante || null,
        quantite: Number(l.quantite) || 1,
        prix: Number(l.prix) || 0,
        commentaire: l.commentaire || null,
        source: l.source || null,
        agentUsername: l.agent || null,
        confirmation: l.confirmation || 'Nouveau',
        isDuplicate: Boolean(l.is_duplicate),
        duplicateOfId: l.duplicate_of_id || null,
        duplicateReason: l.duplicate_reason || null,
        convertedOrderId: l.converted_order_id || null,
        orderCode: l.order_code || null
      })),
      skipDuplicates: true
    });
  }
  console.log(`✅ Leads migrated: ${leads.length}`);

  // 10. Orders
  const orders = sqlite.prepare('SELECT * FROM orders').all();
  if (orders.length > 0) {
    await prisma.order.createMany({
      data: orders.map(o => ({
        id: String(o.id),
        storeId: STORE_ID,
        date: o.date || null,
        codeSuivi: o.code_suivi || null,
        destinataire: o.destinataire || 'Client',
        telephone: o.telephone || '',
        marchandise: o.marchandise || null,
        variante: o.variante || null,
        quantite: Number(o.quantite) || 1,
        prix: Number(o.prix) || 0,
        ville: o.ville || null,
        adresse: o.adresse || null,
        commentaire: o.commentaire || null,
        confirmation: o.confirmation || 'Valider',
        statut: o.statut || 'En attente',
        statutLabel: o.statut_label || o.statut || 'En attente',
        interditOuvrir: Boolean(o.interdit_ouvrir),
        echange: Boolean(o.echange),
        interditEssaie: Boolean(o.interdit_essaie),
        maberrSent: Boolean(o.maberr_sent),
        trackingHistory: safeJson(o.tracking_history, []),
        importedFromSheet: Boolean(o.imported_from_sheet)
      })),
      skipDuplicates: true
    });
  }
  console.log(`✅ Orders migrated: ${orders.length}`);

  sqlite.close();
  await prisma.$disconnect();
  console.log('🎉 Migration SQLite -> Supabase terminée !');
}

run().catch(async (e) => {
  console.error('❌ Migration error:', e);
  await prisma.$disconnect();
  process.exit(1);
});


// ==============================================================================
// ECO_SYSTEM PRO - Database Migration Execution Script
// Migrates data from JSON file (data/db.json) to PostgreSQL via Prisma Client
// ==============================================================================

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
const DB_PATH = path.join(__dirname, '..', 'data', 'db.json');

async function migrate() {
  console.log('🚀 [MIGRATION] Starting database migration to PostgreSQL...');
  console.log('📂 Source file:', DB_PATH);

  if (!fs.existsSync(DB_PATH)) {
    console.error('❌ Database file not found at:', DB_PATH);
    process.exit(1);
  }


  if (!process.env.DATABASE_URL) {
    console.error('❌ DATABASE_URL is not defined in .env! Please set your PostgreSQL connection string.');
    process.exit(1);
  }

  const raw = fs.readFileSync(DB_PATH, 'utf8');
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    console.error('❌ Failed to parse JSON:', err.message);
    process.exit(1);
  }

  // 1. Create Default Initial Store
  console.log('🏢 Ensuring Primary Store exists...');
  const initialStore = await prisma.store.upsert({
    where: { slug: 'default-store' },
    update: {
      name: 'ECO_SYSTEM Store (Initial)',
      status: 'ACTIVE',
      plan: 'PRO'
    },
    create: {
      id: 'store_default_primary',
      slug: 'default-store',
      name: 'ECO_SYSTEM Store (Initial)',
      status: 'ACTIVE',
      plan: 'PRO'
    }
  });
  console.log(`✅ Store ready: ${initialStore.name} (${initialStore.id})`);

  // 2. Migrate Store Settings
  if (data.settings) {
    console.log('⚙️ Migrating Store Settings...');
    await prisma.storeSettings.upsert({
      where: { storeId: initialStore.id },
      update: {
        maberrApiToken: data.settings.maberrApiToken || null,
        maberrBaseUrl: data.settings.maberrBaseUrl || 'https://maberr.ma/apiclient',
        autoSyncMaberr: Boolean(data.settings.autoSyncMaberr),
        syncIntervalMinutes: Number(data.settings.syncIntervalMinutes) || 60,
        greenApiInstanceId: data.settings.greenApiInstanceId || null,
        greenApiToken: data.settings.greenApiToken || null,
        fraisLivraisonLivre: data.settings.fraisLivraisonLivre ?? 38,
        fraisLivraisonRetour: data.settings.fraisLivraisonRetour ?? 15,
        coutEmballage: data.settings.coutEmballage ?? 5,
        whatsappTemplates: data.settings.whatsappTemplates || {}
      },
      create: {
        storeId: initialStore.id,
        maberrApiToken: data.settings.maberrApiToken || null,
        maberrBaseUrl: data.settings.maberrBaseUrl || 'https://maberr.ma/apiclient',
        autoSyncMaberr: Boolean(data.settings.autoSyncMaberr),
        syncIntervalMinutes: Number(data.settings.syncIntervalMinutes) || 60,
        greenApiInstanceId: data.settings.greenApiInstanceId || null,
        greenApiToken: data.settings.greenApiToken || null,
        fraisLivraisonLivre: data.settings.fraisLivraisonLivre ?? 38,
        fraisLivraisonRetour: data.settings.fraisLivraisonRetour ?? 15,
        coutEmballage: data.settings.coutEmballage ?? 5,
        whatsappTemplates: data.settings.whatsappTemplates || {}
      }
    });
    console.log('✅ Store Settings migrated.');
  }

  // 3. Migrate Users & Team
  const teamUsers = data.team || [];
  console.log(`👥 Migrating ${teamUsers.length} Team Users...`);
  for (const u of teamUsers) {
    const username = (u.nom || u.id).toLowerCase().replace(/[^a-z0-9]/g, '_');
    await prisma.user.upsert({
      where: {
        storeId_username: {
          storeId: initialStore.id,
          username: username
        }
      },
      update: {
        nom: u.nom || 'Agent',
        role: u.role === 'Admin' ? 'STORE_ADMIN' : 'AGENT',
        telephone: u.telephone || null,
        statut: u.statut || 'Actif',
        teamRole: u.role || 'Confirmation'
      },
      create: {
        id: u.id || undefined,
        storeId: initialStore.id,
        username: username,
        passwordHash: '$2a$10$temporaryPlaceholderHashChangeMe',
        nom: u.nom || 'Agent',
        role: u.role === 'Admin' ? 'STORE_ADMIN' : 'AGENT',
        telephone: u.telephone || null,
        statut: u.statut || 'Actif',
        teamRole: u.role || 'Confirmation'
      }
    });
  }

  // 4. Extract and Create Unique Customers
  console.log('📇 Extracting and migrating unique customers from orders and leads...');
  const customerMap = new Map();

  function normalizePhone(rawPhone) {
    if (!rawPhone) return '';
    const clean = String(rawPhone).replace(/\D/g, '');
    return clean.startsWith('212') ? '0' + clean.slice(3) : clean;
  }

  const allOrders = data.orders || [];
  const allLeads = data.leads || [];

  for (const o of allOrders) {
    const norm = normalizePhone(o.telephone);
    if (norm) {
      if (!customerMap.has(norm)) {
        customerMap.set(norm, {
          telephone: o.telephone,
          normalizedPhone: norm,
          nom: o.destinataire || null,
          ville: o.ville || null,
          adresse: o.adresse || null,
          totalOrders: 1,
          deliveredOrders: (o.statut === 'DELIVERED' || o.statutLabel === 'Livré') ? 1 : 0,
          returnedOrders: (o.statut === 'RETURNED' || o.statutLabel === 'Retourné') ? 1 : 0,
          canceledOrders: (o.statut === 'CANCELED' || o.statutLabel === 'Annulé') ? 1 : 0,
        });
      } else {
        const c = customerMap.get(norm);
        c.totalOrders++;
        if (o.statut === 'DELIVERED' || o.statutLabel === 'Livré') c.deliveredOrders++;
        if (o.statut === 'RETURNED' || o.statutLabel === 'Retourné') c.returnedOrders++;
        if (o.statut === 'CANCELED' || o.statutLabel === 'Annulé') c.canceledOrders++;
      }
    }
  }

  const customerIdMap = new Map();
  for (const [normPhone, cData] of customerMap.entries()) {
    const customer = await prisma.customer.upsert({
      where: {
        storeId_normalizedPhone: {
          storeId: initialStore.id,
          normalizedPhone: normPhone
        }
      },
      update: {
        totalOrders: cData.totalOrders,
        deliveredOrders: cData.deliveredOrders,
        returnedOrders: cData.returnedOrders,
        canceledOrders: cData.canceledOrders
      },
      create: {
        storeId: initialStore.id,
        telephone: cData.telephone,
        normalizedPhone: normPhone,
        nom: cData.nom,
        ville: cData.ville,
        adresse: cData.adresse,
        totalOrders: cData.totalOrders,
        deliveredOrders: cData.deliveredOrders,
        returnedOrders: cData.returnedOrders,
        canceledOrders: cData.canceledOrders
      }
    });
    customerIdMap.set(normPhone, customer.id);
  }
  console.log(`✅ ${customerMap.size} Customers migrated.`);

  // 5. Migrate Products
  const products = data.products || [];
  console.log(`📦 Migrating ${products.length} Products...`);
  for (const p of products) {
    await prisma.product.upsert({
      where: { id: String(p.id) },
      update: {
        nom: p.nom || 'Sans nom',
        sku: p.sku || null,
        categorie: p.categorie || null,
        marque: p.marque || null,
        description: p.description || null,
        prixAchat: p.prixAchat ?? 0,
        prixVente: p.prixVente ?? 0,
        statut: p.statut || 'Actif',
        imagePrincipale: p.imagePrincipale || null,
        images: p.images || [],
        couleurs: p.couleurs || [],
        tailles: p.tailles || []
      },
      create: {
        id: String(p.id),
        storeId: initialStore.id,
        nom: p.nom || 'Sans nom',
        sku: p.sku || null,
        categorie: p.categorie || null,
        marque: p.marque || null,
        description: p.description || null,
        prixAchat: p.prixAchat ?? 0,
        prixVente: p.prixVente ?? 0,
        statut: p.statut || 'Actif',
        imagePrincipale: p.imagePrincipale || null,
        images: p.images || [],
        couleurs: p.couleurs || [],
        tailles: p.tailles || []
      }
    });
  }

  // 6. Migrate Inventory Items
  const inventory = data.inventory || [];
  console.log(`📊 Migrating ${inventory.length} Inventory items...`);
  for (const inv of inventory) {
    await prisma.inventoryItem.upsert({
      where: {
        storeId_produit_variante: {
          storeId: initialStore.id,
          produit: inv.produit,
          variante: inv.variante || ''
        }
      },
      update: {
        stockInitial: Number(inv.stockInitial) || 0,
        prixVente: inv.prixVente ?? 0,
        coutAchat: inv.coutAchat ?? 0
      },
      create: {
        id: inv.id ? String(inv.id) : undefined,
        storeId: initialStore.id,
        produit: inv.produit,
        variante: inv.variante || '',
        stockInitial: Number(inv.stockInitial) || 0,
        prixVente: inv.prixVente ?? 0,
        coutAchat: inv.coutAchat ?? 0
      }
    });
  }

  // 7. Migrate Leads
  console.log(`🎯 Migrating ${allLeads.length} Leads...`);
  for (const l of allLeads) {
    const norm = normalizePhone(l.telephone);
    const customerId = customerIdMap.get(norm) || null;

    await prisma.lead.upsert({
      where: { id: String(l.id) },
      update: {
        nom: l.nom || 'Client',
        telephone: l.telephone || '',
        produit: l.produit || null,
        variante: l.variante || null,
        quantite: Number(l.quantite) || 1,
        prix: l.prix ?? null,
        ville: l.ville || null,
        adresse: l.adresse || null,
        commentaire: l.commentaire || null,
        source: l.source || null,
        agentUsername: l.agent || null,
        confirmation: l.confirmation || null,
        convertedOrderId: l.convertedOrderId ? String(l.convertedOrderId) : null,
        orderCode: l.orderCode || null,
        customerId: customerId
      },
      create: {
        id: String(l.id),
        storeId: initialStore.id,
        date: l.date || null,
        nom: l.nom || 'Client',
        telephone: l.telephone || '',
        produit: l.produit || null,
        variante: l.variante || null,
        quantite: Number(l.quantite) || 1,
        prix: l.prix ?? null,
        ville: l.ville || null,
        adresse: l.adresse || null,
        commentaire: l.commentaire || null,
        source: l.source || null,
        agentUsername: l.agent || null,
        confirmation: l.confirmation || null,
        convertedOrderId: l.convertedOrderId ? String(l.convertedOrderId) : null,
        orderCode: l.orderCode || null,
        customerId: customerId
      }
    });
  }

  // 8. Migrate Orders
  console.log(`📦 Migrating ${allOrders.length} Orders...`);
  for (const o of allOrders) {
    const norm = normalizePhone(o.telephone);
    const customerId = customerIdMap.get(norm) || null;

    await prisma.order.upsert({
      where: { id: String(o.id) },
      update: {
        codeSuivi: o.codeSuivi || null,
        destinataire: o.destinataire || 'Client',
        telephone: o.telephone || '',
        marchandise: o.marchandise || null,
        variante: o.variante || null,
        quantite: Number(o.quantite) || 1,
        prix: o.prix ?? 0,
        ville: o.ville || null,
        adresse: o.adresse || null,
        commentaire: o.commentaire || null,
        confirmation: o.confirmation || null,
        statut: o.statut || null,
        statutLabel: o.statutLabel || null,
        interditOuvrir: Boolean(o.interditOuvrir),
        echange: Boolean(o.echange),
        interditEssaie: Boolean(o.interditEssaie),
        maberrSent: Boolean(o.maberrSent),
        trackingHistory: o.trackingHistory || [],
        importedFromSheet: Boolean(o.importedFromSheet),
        customerId: customerId
      },
      create: {
        id: String(o.id),
        storeId: initialStore.id,
        date: o.date || null,
        codeSuivi: o.codeSuivi || null,
        destinataire: o.destinataire || 'Client',
        telephone: o.telephone || '',
        marchandise: o.marchandise || null,
        variante: o.variante || null,
        quantite: Number(o.quantite) || 1,
        prix: o.prix ?? 0,
        ville: o.ville || null,
        adresse: o.adresse || null,
        commentaire: o.commentaire || null,
        confirmation: o.confirmation || null,
        statut: o.statut || null,
        statutLabel: o.statutLabel || null,
        interditOuvrir: Boolean(o.interditOuvrir),
        echange: Boolean(o.echange),
        interditEssaie: Boolean(o.interditEssaie),
        maberrSent: Boolean(o.maberrSent),
        trackingHistory: o.trackingHistory || [],
        importedFromSheet: Boolean(o.importedFromSheet),
        customerId: customerId
      }
    });
  }

  // 9. Migrate Expenses
  const expenses = data.expenses || [];
  console.log(`💰 Migrating ${expenses.length} Expenses...`);
  for (const exp of expenses) {
    await prisma.expense.upsert({
      where: { id: String(exp.id) },
      update: {
        date: exp.date || new Date().toISOString().split('T')[0],
        type: exp.type || 'AUTRE',
        source: exp.source || null,
        montant: exp.montant ?? 0,
        description: exp.description || null,
        produit: exp.produit || null,
        flowType: exp.flowType || null,
        category: exp.category || null,
        initialAmount: exp.initialAmount ?? null,
        frais: exp.frais ?? null
      },
      create: {
        id: String(exp.id),
        storeId: initialStore.id,
        date: exp.date || new Date().toISOString().split('T')[0],
        type: exp.type || 'AUTRE',
        source: exp.source || null,
        montant: exp.montant ?? 0,
        description: exp.description || null,
        produit: exp.produit || null,
        flowType: exp.flowType || null,
        category: exp.category || null,
        initialAmount: exp.initialAmount ?? null,
        frais: exp.frais ?? null
      }
    });
  }

  // 10. Migrate Blacklist
  const blacklist = data.blacklist || [];
  console.log(`🚫 Migrating ${blacklist.length} Blacklist records...`);
  for (const bl of blacklist) {
    await prisma.blacklist.upsert({
      where: {
        storeId_telephone: {
          storeId: initialStore.id,
          telephone: bl.telephone
        }
      },
      update: {
        nom: bl.nom || null,
        motif: bl.motif || null,
        date: bl.date || null
      },
      create: {
        id: bl.id ? String(bl.id) : undefined,
        storeId: initialStore.id,
        telephone: bl.telephone,
        nom: bl.nom || null,
        motif: bl.motif || null,
        date: bl.date || null
      }
    });
  }

  // 11. Migrate Media
  const mediaItems = data.media || [];
  console.log(`🖼️ Migrating ${mediaItems.length} Media items...`);
  for (const m of mediaItems) {
    await prisma.media.upsert({
      where: { id: String(m.id) },
      update: {
        filename: m.filename || 'media',
        title: m.title || null,
        produit: m.produit || null,
        collection: m.collection || null,
        storage: m.storage || 'local',
        altText: m.altText || null,
        url: m.url || '',
        sizeKB: m.sizeKB || null,
        dimensions: m.dimensions || null,
        tags: m.tags || [],
        subtitle: m.subtitle || null,
        status: m.status || 'Actif'
      },
      create: {
        id: String(m.id),
        storeId: initialStore.id,
        filename: m.filename || 'media',
        title: m.title || null,
        produit: m.produit || null,
        collection: m.collection || null,
        storage: m.storage || 'local',
        altText: m.altText || null,
        url: m.url || '',
        sizeKB: m.sizeKB || null,
        dimensions: m.dimensions || null,
        tags: m.tags || [],
        subtitle: m.subtitle || null,
        status: m.status || 'Actif'
      }
    });
  }

  console.log('\n🎉 ==============================================================');
  console.log('✅ ALL COLLECTIONS SUCCESSFULLY MIGRATED TO POSTGRESQL / PRISMA!');
  console.log('🎉 ==============================================================\n');
}

migrate()
  .catch((e) => {
    console.error('❌ Migration Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

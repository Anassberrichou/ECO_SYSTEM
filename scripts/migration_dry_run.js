// ==============================================================================
// ECO_SYSTEM PRO - Multi-Tenant Migration Dry-Run Analysis Tool
// Read-only inspection of data/db.json to verify migration readiness
// ==============================================================================

const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'data', 'db.json');

function runDryRun() {
  console.log('🔍 [DRY RUN] Starting read-only inspection of:', DB_PATH);

  if (!fs.existsSync(DB_PATH)) {
    console.error('❌ Database file not found at:', DB_PATH);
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

  const report = {
    timestamp: new Date().toISOString(),
    sourceFile: DB_PATH,
    fileSizeBytes: Buffer.byteLength(raw, 'utf8'),
    targetInitialStore: {
      id: 'store_default_primary',
      name: 'ECO_SYSTEM Store (Initial)',
      slug: 'default-store',
      plan: 'PRO',
      status: 'ACTIVE'
    },
    collections: {},
    anomalies: [],
    preservationChecks: {}
  };

  // Inspect Collections
  const collections = [
    'settings', 'users', 'team', 'inventory', 'products',
    'leads', 'orders', 'expenses', 'blacklist', 'media', 'logs'
  ];

  collections.forEach(col => {
    const val = data[col];
    if (val === undefined) {
      report.collections[col] = { count: 0, status: 'MISSING' };
    } else if (Array.isArray(val)) {
      report.collections[col] = { count: val.length, status: 'OK' };
    } else if (typeof val === 'object' && val !== null) {
      report.collections[col] = { count: Object.keys(val).length, status: 'OBJECT_CONFIG' };
    }
  });

  // Unique Customer Extraction Check (from orders & leads)
  const phoneMap = new Map();
  (data.orders || []).forEach(o => {
    if (o.telephone) {
      const clean = String(o.telephone).replace(/\D/g, '');
      const norm = clean.startsWith('212') ? '0' + clean.slice(3) : clean;
      if (!phoneMap.has(norm)) {
        phoneMap.set(norm, { phone: o.telephone, name: o.destinataire, orderCount: 1 });
      } else {
        phoneMap.get(norm).orderCount++;
      }
    }
  });

  report.preservationChecks.extractedUniqueCustomers = phoneMap.size;
  report.preservationChecks.totalOrdersWithTrackingCode = (data.orders || []).filter(o => Boolean(o.codeSuivi)).length;
  report.preservationChecks.totalOrdersSentToMaberr = (data.orders || []).filter(o => o.maberrSent === true).length;
  report.preservationChecks.totalConvertedLeads = (data.leads || []).filter(l => Boolean(l.convertedOrderId)).length;

  // Check for orphan converted leads
  const orderIds = new Set((data.orders || []).map(o => String(o.id)));
  let orphanConvertedLeads = 0;
  (data.leads || []).forEach(l => {
    if (l.convertedOrderId && !orderIds.has(String(l.convertedOrderId))) {
      orphanConvertedLeads++;
    }
  });
  report.preservationChecks.orphanConvertedLeads = orphanConvertedLeads;

  console.log('\n📊 Migration Dry-Run Summary:');
  console.log('--------------------------------------------------');
  console.log(`• Total Orders to migrate:      ${report.collections.orders?.count || 0}`);
  console.log(`• Total Leads to migrate:       ${report.collections.leads?.count || 0}`);
  console.log(`• Total Products to migrate:    ${report.collections.products?.count || 0}`);
  console.log(`• Total Inventory items:        ${report.collections.inventory?.count || 0}`);
  console.log(`• Total Expenses to migrate:    ${report.collections.expenses?.count || 0}`);
  console.log(`• Total Media items:            ${report.collections.media?.count || 0}`);
  console.log(`• Extracted Unique Customers:   ${report.preservationChecks.extractedUniqueCustomers}`);
  console.log(`• Target Initial Store:         ${report.targetInitialStore.name} (${report.targetInitialStore.slug})`);
  console.log('--------------------------------------------------');
  console.log('✅ Dry-run completed with 0 modifications to source file.');

  return report;
}

if (require.main === module) {
  runDryRun();
}

module.exports = { runDryRun };

const assert = require('assert');
const { createAuthMiddleware } = require('../middleware/auth');
const { parseLeadMessage } = require('../services/leadParser');
const versionHistoryService = require('../services/versionHistoryService');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`✅ PASS: ${name}`);
  } catch (err) {
    console.error(`❌ FAIL: ${name}`);
    console.error(err.stack || err.message);
    process.exitCode = 1;
  }
}

function makeMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; }
  };
}

// Mock DB for Auth & Version History tests
const adminUser = {
  id: 'usr_admin',
  username: 'admin',
  password: 'scrypt:hashed_admin_pw',
  role: 'admin',
  nom: 'Admin',
  statut: 'Actif',
  allowedProducts: []
};
const agentAsics = {
  id: 'usr_agent1',
  username: 'fatima',
  password: 'scrypt:hashed_agent_pw',
  role: 'agent',
  nom: 'Fatima',
  statut: 'Actif',
  allowedProducts: ['ASICS']
};
const mockDb = {
  data: {
    users: [adminUser, agentAsics],
    settings: {
      versionRetentionDays: 15,
      versionHistory: [],
      versionSnapshots: [],
      agentAllowedProducts: { usr_agent1: ['ASICS'] }
    },
    inventory: [{ id: 'inv_1', produit: 'ASICS', variante: 'Rouge/42', stockInitial: 10, stockBase: 10, coutAchat: 240, prixVente: 440 }],
    orders: [{ id: 'ord_1', codeSuivi: 'ASI99', destinataire: 'Test Client', confirmation: 'Valider', statut: 'NEW_PARCEL' }],
    leads: [],
    expenses: []
  },
  _getRawUserById(id) { return this.data.users.find(u => u.id === id) || null; },
  getUserById(id) { return this.data.users.find(u => u.id === id) || null; },
  getSettings() { return this.data.settings; },
  updateSettings(patch) { this.data.settings = { ...this.data.settings, ...patch }; },
  getOrders() { return this.data.orders; },
  getLeads() { return this.data.leads; },
  getExpenses() { return this.data.expenses; }
};

const auth = createAuthMiddleware(mockDb);
const adminToken = auth.createSessionToken(adminUser);
const agentToken = auth.createSessionToken(agentAsics);

// ─── 1. Security: apiAuthGate ───────────────────────────────────────────────
for (const path of ['/settings', '/orders', '/leads', '/expenses', '/meta-ads/summary']) {
  test(`apiAuthGate blocks unauthenticated GET /api${path} with 401`, () => {
    const req = { method: 'GET', path, headers: {}, query: {} };
    const res = makeMockRes();
    let nextCalled = false;
    auth.apiAuthGate(req, res, () => { nextCalled = true; });
    assert.strictEqual(nextCalled, false);
    assert.strictEqual(res.statusCode, 401);
  });
}

for (const pub of [
  { method: 'POST', path: '/auth/login' },
  { method: 'POST', path: '/webhooks/maberr' },
  { method: 'POST', path: '/webhooks/forcelog' },
  { method: 'POST', path: '/webhooks/youcan' },
  { method: 'POST', path: '/webhooks/shopify' }
]) {
  test(`apiAuthGate allows public ${pub.method} /api${pub.path}`, () => {
    const req = { method: pub.method, path: pub.path, headers: {}, query: {} };
    const res = makeMockRes();
    let nextCalled = false;
    auth.apiAuthGate(req, res, () => { nextCalled = true; });
    assert.strictEqual(nextCalled, true);
  });
}

test('apiAuthGate accepts valid query ?token= for SSE & PDF labels', () => {
  const req = { method: 'GET', path: '/events', headers: {}, query: { token: adminToken } };
  const res = makeMockRes();
  let nextCalled = false;
  auth.apiAuthGate(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);
  assert.strictEqual(req.user.role, 'admin');
});

// ─── 2. Role Isolation: requireAdmin ────────────────────────────────────────
test('requireAdmin blocks Agent token with 403', () => {
  const req = { method: 'GET', path: '/settings', headers: { authorization: `Bearer ${agentToken}` }, query: {} };
  const res = makeMockRes();
  let nextCalled = false;
  auth.requireAdmin(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false);
  assert.strictEqual(res.statusCode, 403);
});

test('requireAdmin allows Admin token', () => {
  const req = { method: 'GET', path: '/settings', headers: { authorization: `Bearer ${adminToken}` }, query: {} };
  const res = makeMockRes();
  let nextCalled = false;
  auth.requireAdmin(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);
});

// ─── 3. Per-Agent Product Permissions ───────────────────────────────────────
test('getAllowedProductsForReq + matchesAllowedProducts isolates ASICS from RMAX', () => {
  const req = { headers: { authorization: `Bearer ${agentToken}` }, query: {} };
  const allowed = auth.getAllowedProductsForReq(req);
  assert.deepStrictEqual(allowed, ['asics']);
  assert.strictEqual(auth.matchesAllowedProducts('ASICS', allowed), true);
  assert.strictEqual(auth.matchesAllowedProducts('Asics Kayano', allowed), true);
  assert.strictEqual(auth.matchesAllowedProducts('RMAX', allowed), false);
});

// ─── 4. Ordered WhatsApp Lead Parser ────────────────────────────────────────
const catalog = [
  { produit: 'ASICS', prixVente: 440 },
  { produit: 'RMAX', prixVente: 380 }
];

test('parseLeadMessage ordered form keeps address separate & preserves custom price', () => {
  const res = parseLeadMessage(
    'محمد العلوي\nكازا\nحي الحسني الزنقة 12 رقم 45\n0661234567\nASICS\n400\nRouge/42\nLivraison apres midi',
    catalog
  );
  assert.strictEqual(res.nom, 'محمد العلوي');
  assert.strictEqual(res.ville, 'Casablanca');
  assert.strictEqual(res.adresse, 'حي الحسني الزنقة 12 رقم 45');
  assert.strictEqual(res.telephone, '0661234567');
  assert.strictEqual(res.produit, 'ASICS');
  assert.strictEqual(res.prix, 400);
  assert.strictEqual(res.variante, 'Rouge/42');
  assert.strictEqual(res.commentaire, 'Livraison apres midi');
});

test('parseLeadMessage ordered form auto-fills catalog price when omitted', () => {
  const res = parseLeadMessage(
    'Youssef Bennani\nفاس\nHay Narjis Bloc B\n0678912345\nRMAX\nNoir 43\nClient pressé',
    catalog
  );
  assert.strictEqual(res.nom, 'Youssef Bennani');
  assert.strictEqual(res.ville, 'Fes');
  assert.strictEqual(res.adresse, 'Hay Narjis Bloc B');
  assert.strictEqual(res.produit, 'RMAX');
  assert.strictEqual(res.prix, 380);
  assert.strictEqual(res.variante, 'Noir/43');
});

// ─── 5. Version History: Manual vs Auto, ORDER_TO_LEAD, Prune, Snapshot ─────
test('versionHistoryService records manual/auto, ORDER_TO_LEAD, prunes expired & creates snapshots', () => {
  const r1 = versionHistoryService.recordRevision(mockDb, {
    actor: 'Anass',
    origin: 'manual',
    entity: 'inventory',
    action: 'UPDATE',
    entityId: 'inv_1',
    summary: 'Modif stock',
    before: { ...mockDb.data.inventory[0] },
    after: { ...mockDb.data.inventory[0], stockBase: 5 }
  });
  assert.strictEqual(r1.origin, 'manual');
  assert.strictEqual(r1.changes.length, 1);

  const r2 = versionHistoryService.recordRevision(mockDb, {
    actor: 'Anass',
    origin: 'manual',
    entity: 'order',
    action: 'ORDER_TO_LEAD',
    entityId: 'ord_1',
    summary: 'Order to Lead',
    before: { ...mockDb.data.orders[0] },
    after: { movedToLeadId: 'l1' }
  });
  assert.strictEqual(r2.action, 'ORDER_TO_LEAD');

  const r3 = versionHistoryService.recordRevision(mockDb, {
    actor: 'Système (Maberr)',
    origin: 'auto',
    entity: 'order',
    action: 'UPDATE',
    entityId: 'ord_1',
    summary: 'Webhook update',
    before: { ...mockDb.data.orders[0], statut: 'DISTRIBUTION' },
    after: { ...mockDb.data.orders[0], statut: 'DELIVERED' }
  });
  assert.strictEqual(r3.origin, 'auto');

  // Inject expired 20-day-old item
  mockDb.data.settings.versionHistory.push({
    id: 'rev_expired',
    timestamp: new Date(Date.now() - 20 * 86400000).toISOString(),
    actor: 'Old',
    origin: 'manual',
    entity: 'lead',
    action: 'DELETE',
    summary: 'Expired'
  });
  const pruned = versionHistoryService.pruneAll(mockDb);
  assert.strictEqual(pruned.revisionsCount, 3);
  assert.strictEqual(mockDb.data.settings.versionHistory.some(r => r.id === 'rev_expired'), false);

  const snap = versionHistoryService.createSnapshot(mockDb, { actor: 'Anass', label: 'Unit Test Snap' });
  assert.strictEqual(snap.counts.inventory, 1);
});

console.log(`\n🎉 ${passed} tests passed!`);

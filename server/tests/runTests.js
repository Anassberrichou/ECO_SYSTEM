const assert = require('assert');
const { createAuthMiddleware } = require('../middleware/auth');
const { parseLeadMessage } = require('../services/leadParser');
const versionHistoryService = require('../services/versionHistoryService');
const aiAdvisorService = require('../services/aiAdvisorService');
const {
  useSupabaseAuthState,
  hasSupabaseAuthSession,
  clearSupabaseAuthState
} = require('../services/supabaseAuthState');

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
for (const path of ['/settings', '/orders', '/leads', '/expenses', '/meta-ads/summary', '/ai/overview']) {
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

// ─── 6. AI Advisor & Decision Engine ────────────────────────────────────────
test('requireAdmin blocks Agent token on GET /api/ai/overview with 403', () => {
  const req = { method: 'GET', path: '/ai/overview', headers: { authorization: `Bearer ${agentToken}` }, query: {} };
  const res = makeMockRes();
  let nextCalled = false;
  auth.requireAdmin(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, false);
  assert.strictEqual(res.statusCode, 403);
});

test('aiAdvisorService.analyzeBusiness detects burning ad, low stock, unscanned return & stuck return', () => {
  const nowIso = new Date().toISOString();
  const fiveDaysAgoIso = new Date(Date.now() - 5 * 86400000).toISOString();
  const aiMockDb = {
    getSettings: () => ({
      defaultDeliveryFee: 35,
      aiDecisionStates: {
        'returns-unscanned-recu-client': { status: 'applied', updatedAt: nowIso }
      },
      metaAdsData: {
        campaigns: [
          { campaignId: 'c_burn', campaignName: 'ASICS Burn Test', produit: 'ASICS', spendMad: 420, status: 'ACTIVE' }
        ],
        dailyRows: [
          { date: nowIso.slice(0, 10), campaignId: 'c_burn', campaignName: 'ASICS Burn Test', produit: 'ASICS', spendMad: 420, results: 5 }
        ]
      }
    }),
    getOrders: () => [
      { id: 'o1', date: nowIso, produit: 'ASICS', variante: 'Rouge/42', prix: 440, statut: 'RECU_PAR_CLIENT', statutLabel: 'Reçu par client', trackingHistory: [] },
      { id: 'o2', date: fiveDaysAgoIso, produit: 'RMAX', variante: 'Noir/40', prix: 380, statut: 'RETURN_REQUESTED', statutLabel: 'Demande de retour', trackingHistory: [{ status: 'RETURN_REQUESTED', date: fiveDaysAgoIso }] }
    ],
    getLeads: () => [
      { id: 'l1', date: nowIso, produit: 'ASICS', variante: 'Rouge/42', confirmation: 'Réserve', quantite: 2 }
    ],
    getInventory: () => [
      { id: 'i1', produit: 'ASICS', variante: 'Rouge/42', stockActuel: 2, prixVente: 440, coutAchat: 240, leadsReserve: 2 },
      { id: 'i2', produit: 'RMAX', variante: 'Noir/40', stockActuel: 0, prixVente: 380, coutAchat: 200, leadsReserve: 1 },
      { id: 'i3', produit: 'RMAX', variante: 'Noir/41', stockActuel: 0, prixVente: 380, coutAchat: 200, leadsReserve: 3 }
    ],
    getExpenses: () => [],
    getUsers: () => [agentAsics]
  };

  const result = aiAdvisorService.analyzeBusiness(aiMockDb, { periodDays: 30 });
  assert.ok(result.healthScore >= 0 && result.healthScore <= 100);
  assert.ok(result.decisions.some(d => d.decisionType === 'STOP_OR_REDUCE_AD'), 'Should flag burning ad');
  const oosCard = result.decisions.find(d => d.id === 'stock-oos-grouped');
  assert.ok(oosCard, 'Should group all OOS variants into 1 card');
  assert.strictEqual(oosCard.items.length, 2, 'Grouped OOS card should contain both OOS variants');
  const unscanned = result.decisions.find(d => d.decisionType === 'SCAN_RETURNS');
  assert.ok(unscanned, 'Should detect unscanned RECU_PAR_CLIENT return');
  assert.strictEqual(unscanned.status, 'applied', 'Should preserve saved decision state');
  assert.ok(result.decisions.some(d => d.decisionType === 'FOLLOW_UP_RETURNS'), 'Should detect stuck RETURN_REQUESTED > 3d');
});

console.log(`\n🎉 ${passed} tests passed!`);

// ─── 7. Async Test: Supabase Baileys Auth State ─────────────────────────────
(async () => {
  try {
    const store = new Map();
    const mockPrisma = {
      async $executeRawUnsafe(sql, ...params) {
        if (sql.includes('INSERT INTO "wa_auth_keys"')) {
          store.set(`${params[0]}::${params[1]}`, params[2]);
        } else if (sql.includes('DELETE FROM "wa_auth_keys"') && params.length === 2) {
          store.delete(`${params[0]}::${params[1]}`);
        } else if (sql.includes('DELETE FROM "wa_auth_keys"') && params.length === 1) {
          for (const k of [...store.keys()]) {
            if (k.startsWith(`${params[0]}::`)) store.delete(k);
          }
        }
      },
      async $queryRawUnsafe(sql, storeId) {
        const rows = [];
        for (const [k, v] of store.entries()) {
          if (k.startsWith(`${storeId}::`)) {
            const key = k.slice(storeId.length + 2);
            if (!sql.includes("= 'creds'") || key === 'creds') {
              rows.push({ key, value: v });
            }
          }
        }
        return rows;
      }
    };

    assert.strictEqual(await hasSupabaseAuthSession(mockPrisma, 'st1'), false);
    const { state, saveCreds } = await useSupabaseAuthState(mockPrisma, 'st1');
    await saveCreds();
    assert.strictEqual(await hasSupabaseAuthSession(mockPrisma, 'st1'), true);

    const buf = Buffer.from([1, 2, 3, 4]);
    await state.keys.set({ 'pre-key': { '1': { keyPair: { public: buf } } } });
    // Reload fresh state from mock Supabase to verify persistence & BufferJSON revival
    const reloaded = await useSupabaseAuthState(mockPrisma, 'st1');
    const fetched = await reloaded.state.keys.get('pre-key', ['1']);
    assert.ok(Buffer.isBuffer(fetched['1'].keyPair.public), 'Should revive Buffer via BufferJSON');
    assert.deepStrictEqual(fetched['1'].keyPair.public, buf);

    await clearSupabaseAuthState(mockPrisma, 'st1');
    assert.strictEqual(await hasSupabaseAuthSession(mockPrisma, 'st1'), false);
    console.log('✅ PASS: supabaseAuthState persists creds & Buffer keys across restarts and clears cleanly');
  } catch (err) {
    console.error('❌ FAIL: supabaseAuthState', err.stack || err.message);
    process.exitCode = 1;
  }
})();

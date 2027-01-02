const MAX_REVISIONS = 150;
const MAX_SNAPSHOTS = 6;

const IGNORED_DIFF_KEYS = new Set([
  'updatedAt', 'lastSync', 'trackingHistory', 'metaAdsData', 'versionHistory',
  'versionSnapshots', 'agentCodeVault', 'deliveryNotes', 'passwordHash'
]);

function computeDiff(beforeObj, afterObj) {
  if (!beforeObj || !afterObj || typeof beforeObj !== 'object' || typeof afterObj !== 'object') {
    return [];
  }
  const keys = new Set([...Object.keys(beforeObj), ...Object.keys(afterObj)]);
  const diffs = [];
  for (const k of keys) {
    if (IGNORED_DIFF_KEYS.has(k)) continue;
    const bVal = beforeObj[k];
    const aVal = afterObj[k];
    const bStr = bVal === undefined || bVal === null ? '' : (typeof bVal === 'object' ? JSON.stringify(bVal) : String(bVal));
    const aStr = aVal === undefined || aVal === null ? '' : (typeof aVal === 'object' ? JSON.stringify(aVal) : String(aVal));
    if (bStr !== aStr) {
      diffs.push({
        field: k,
        before: bStr.slice(0, 120),
        after: aStr.slice(0, 120)
      });
    }
    if (diffs.length >= 12) break;
  }
  return diffs;
}

function sanitizeSnapshotObj(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const copy = { ...obj };
  // Never store giant nested blobs or secrets inside a single-item revision
  delete copy.versionHistory;
  delete copy.versionSnapshots;
  delete copy.metaAdsData;
  delete copy.agentCodeVault;
  delete copy.passwordHash;
  return copy;
}

function getRetentionDays(settings = {}) {
  const n = Number(settings.versionRetentionDays);
  if ([7, 10, 15, 30].includes(n)) return n;
  return 15;
}

function pruneList(list = [], retentionDays = 15, maxItems = MAX_REVISIONS) {
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  return (Array.isArray(list) ? list : [])
    .filter(item => {
      const ts = new Date(item?.timestamp || 0).getTime();
      return !isNaN(ts) && ts >= cutoff;
    })
    .slice(0, maxItems);
}

function recordRevision(db, { actor = 'admin', origin = 'manual', entity, action, entityId, summary, before = null, after = null }) {
  try {
    const settings = db.getSettings();
    const retentionDays = getRetentionDays(settings);
    const changes = action === 'UPDATE' ? computeDiff(before, after) : [];

    // Skip no-op updates
    if (action === 'UPDATE' && changes.length === 0) return null;

    const entry = {
      id: 'rev_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      timestamp: new Date().toISOString(),
      actor: String(actor || 'admin'),
      origin: origin === 'auto' ? 'auto' : 'manual',
      entity: String(entity || 'system'),
      action: String(action || 'UPDATE'),
      entityId: String(entityId || ''),
      summary: String(summary || `${action} ${entity}`),
      changes,
      before: sanitizeSnapshotObj(before),
      after: sanitizeSnapshotObj(after)
    };

    const existing = Array.isArray(settings.versionHistory) ? settings.versionHistory : [];
    const nextHistory = pruneList([entry, ...existing], retentionDays, MAX_REVISIONS);
    db.updateSettings({ versionHistory: nextHistory });
    return entry;
  } catch (e) {
    console.error('⚠️ [VersionHistory] recordRevision error:', e.message);
    return null;
  }
}

function createSnapshot(db, { actor = 'admin', label = '', auto = false } = {}) {
  try {
    const settings = db.getSettings();
    const retentionDays = getRetentionDays(settings);

    const inventory = (db.data.inventory || []).map(i => ({
      id: i.id,
      produit: i.produit,
      variante: i.variante,
      stockInitial: i.stockInitial,
      stockBase: i.stockBase,
      coutAchat: i.coutAchat,
      prixVente: i.prixVente,
      seuilAlerte: i.seuilAlerte
    }));

    const expenses = (db.getExpenses ? db.getExpenses() : []).slice(0, 500).map(e => ({
      id: e.id,
      date: e.date,
      type: e.type,
      source: e.source,
      montant: e.montant,
      description: e.description,
      produit: e.produit
    }));

    const snap = {
      id: 'snap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      timestamp: new Date().toISOString(),
      actor: String(actor || 'Système'),
      auto: Boolean(auto),
      label: label || (auto ? 'Sauvegarde automatique quotidienne' : 'Point de sauvegarde manuel'),
      counts: {
        inventory: inventory.length,
        expenses: expenses.length,
        orders: (db.getOrders ? db.getOrders() : []).length,
        leads: (db.getLeads ? db.getLeads() : []).length
      },
      data: {
        inventory,
        expenses
      }
    };

    const existing = Array.isArray(settings.versionSnapshots) ? settings.versionSnapshots : [];
    const nextSnaps = pruneList([snap, ...existing], retentionDays, MAX_SNAPSHOTS);
    db.updateSettings({ versionSnapshots: nextSnaps });
    return snap;
  } catch (e) {
    console.error('⚠️ [VersionHistory] createSnapshot error:', e.message);
    return null;
  }
}

function pruneAll(db) {
  const settings = db.getSettings();
  const retentionDays = getRetentionDays(settings);
  const nextHistory = pruneList(settings.versionHistory || [], retentionDays, MAX_REVISIONS);
  const nextSnaps = pruneList(settings.versionSnapshots || [], retentionDays, MAX_SNAPSHOTS);
  db.updateSettings({ versionHistory: nextHistory, versionSnapshots: nextSnaps });
  return {
    retentionDays,
    revisionsCount: nextHistory.length,
    snapshotsCount: nextSnaps.length
  };
}

module.exports = {
  getRetentionDays,
  computeDiff,
  recordRevision,
  createSnapshot,
  pruneAll
};

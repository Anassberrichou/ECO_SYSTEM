import React, { useState, useEffect, useMemo } from 'react';
import {
  History,
  RotateCcw,
  Camera,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Clock,
  CheckCircle2,
  Trash2,
  Edit3,
  PlusCircle,
  Filter
} from 'lucide-react';
import {
  fetchVersionHistory,
  updateVersionRetention,
  createVersionSnapshot,
  restoreVersionRevision,
  restoreVersionSnapshot
} from '../api';

const ENTITY_META = {
  inventory: { label: 'Inventaire', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  order: { label: 'Commandes', cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  lead: { label: 'Leads', cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  expense: { label: 'Finances', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  settings: { label: 'Paramètres', cls: 'bg-slate-100 text-slate-700 border-slate-200' }
};

function getDateBucket(isoStr) {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return 'Plus ancien';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 86400000;
  const startWeek = startToday - 7 * 86400000;
  const t = d.getTime();
  if (t >= startToday) return "Aujourd'hui";
  if (t >= startYesterday) return 'Hier';
  if (t >= startWeek) return 'Cette semaine';
  return 'Plus ancien';
}

function formatGoogleDate(isoStr) {
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) +
    ' à ' +
    d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function VersionHistorySection({ onShowToast, onRestored }) {
  const [loading, setLoading] = useState(true);
  const [revisions, setRevisions] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [retentionDays, setRetentionDays] = useState(15);
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [originFilter, setOriginFilter] = useState('ALL'); // 'ALL' | 'manual' | 'auto'
  const [expandedId, setExpandedId] = useState(null);
  const [restoringId, setRestoringId] = useState(null);
  const [creatingSnap, setCreatingSnap] = useState(false);
  const [snapLabel, setSnapLabel] = useState('');

  const loadHistory = async () => {
    setLoading(true);
    try {
      const res = await fetchVersionHistory();
      if (res.success) {
        setRevisions(res.revisions || []);
        setSnapshots(res.snapshots || []);
        setRetentionDays(res.retentionDays || 15);
      }
    } catch (e) {
      if (onShowToast) onShowToast('error', 'Erreur chargement historique');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const handleChangeRetention = async (days) => {
    try {
      const res = await updateVersionRetention(days);
      if (res.success) {
        setRetentionDays(days);
        if (onShowToast) onShowToast('success', res.message);
        loadHistory();
      }
    } catch (e) {
      if (onShowToast) onShowToast('error', e.message);
    }
  };

  const handleCreateSnapshot = async () => {
    setCreatingSnap(true);
    try {
      const res = await createVersionSnapshot(snapLabel);
      if (res.success) {
        setSnapLabel('');
        if (onShowToast) onShowToast('success', res.message);
        loadHistory();
      } else {
        if (onShowToast) onShowToast('error', res.message);
      }
    } catch (e) {
      if (onShowToast) onShowToast('error', e.message);
    } finally {
      setCreatingSnap(false);
    }
  };

  const handleRestoreRevision = async (rev) => {
    if (!window.confirm(`Voulez-vous restaurer l'état avant :\n"${rev.summary}" ?`)) return;
    setRestoringId(rev.id);
    try {
      const res = await restoreVersionRevision(rev.id);
      if (res.success) {
        if (onShowToast) onShowToast('success', res.message);
        await loadHistory();
        if (onRestored) onRestored();
      } else {
        if (onShowToast) onShowToast('error', res.message || 'Erreur de restauration');
      }
    } catch (e) {
      if (onShowToast) onShowToast('error', e.message);
    } finally {
      setRestoringId(null);
    }
  };

  const handleRestoreSnapshot = async (snap, scope) => {
    const scopeLabel = scope === 'inventory' ? 'Inventaire' : 'Finances';
    if (!window.confirm(`Restaurer "${scopeLabel}" depuis le point de sauvegarde :\n"${snap.label}" (${formatGoogleDate(snap.timestamp)}) ?\n\nUne sauvegarde de sécurité sera créée automatiquement avant.`)) {
      return;
    }
    setRestoringId(`${snap.id}_${scope}`);
    try {
      const res = await restoreVersionSnapshot(snap.id, scope);
      if (res.success) {
        if (onShowToast) onShowToast('success', res.message);
        await loadHistory();
        if (onRestored) onRestored();
      } else {
        if (onShowToast) onShowToast('error', res.message);
      }
    } catch (e) {
      if (onShowToast) onShowToast('error', e.message);
    } finally {
      setRestoringId(null);
    }
  };

  const manualCount = useMemo(() => revisions.filter(r => r.origin !== 'auto').length, [revisions]);
  const autoCount = useMemo(() => revisions.filter(r => r.origin === 'auto').length, [revisions]);

  const filteredRevisions = useMemo(() => {
    return revisions.filter(r => {
      if (entityFilter !== 'ALL' && r.entity !== entityFilter) return false;
      if (originFilter === 'manual' && r.origin === 'auto') return false;
      if (originFilter === 'auto' && r.origin !== 'auto') return false;
      return true;
    });
  }, [revisions, entityFilter, originFilter]);

  // Group revisions by Google-Sheets-style buckets
  const groupedRevisions = useMemo(() => {
    const order = ["Aujourd'hui", 'Hier', 'Cette semaine', 'Plus ancien'];
    const groups = { "Aujourd'hui": [], 'Hier': [], 'Cette semaine': [], 'Plus ancien': [] };
    filteredRevisions.forEach(r => {
      const b = getDateBucket(r.timestamp);
      groups[b].push(r);
    });
    return order.map(label => ({ label, items: groups[label] })).filter(g => g.items.length > 0);
  }, [filteredRevisions]);

  return (
    <div className="space-y-6">
      {/* Top Header & Retention Control */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600" />
              Historique des versions & Retour en arrière (Undo)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Chaque modification ou suppression est enregistrée automatiquement. Revenez à l'étape précédente en 1 clic — nettoyage automatique pour garder le système rapide et léger.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-600" />
              <span className="text-[11px] font-bold text-slate-600">Nettoyage auto :</span>
              {[7, 10, 15, 30].map(d => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleChangeRetention(d)}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-black cursor-pointer transition-all ${
                    retentionDays === d
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {d}j
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={loadHistory}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>

        {/* Manual Snapshot Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-indigo-50/60 border border-indigo-100 p-3.5 rounded-xl">
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-900 shrink-0">
            <Camera className="w-4 h-4 text-indigo-600" />
            <span>Point de sauvegarde complet :</span>
          </div>
          <input
            type="text"
            value={snapLabel}
            onChange={e => setSnapLabel(e.target.value)}
            placeholder="Nom optionnel (ex: Avant inventaire Janvier)..."
            className="flex-1 px-3 py-1.5 rounded-lg border border-indigo-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <button
            type="button"
            onClick={handleCreateSnapshot}
            disabled={creatingSnap}
            className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer shadow-xs disabled:opacity-50 shrink-0"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{creatingSnap ? 'Sauvegarde...' : '📸 Sauvegarder maintenant'}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Left = Google Sheets Version Timeline | Right = Complete Snapshots */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* LEFT (2 cols): Google-Sheets-Style Revision Timeline */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Filter className="w-4 h-4 text-slate-400" />
              <span className="font-black text-slate-900 text-sm">
                Modifications ({filteredRevisions.length})
              </span>
              <div className="flex items-center bg-slate-100 p-0.5 rounded-xl text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setOriginFilter('ALL')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                    originFilter === 'ALL' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tout ({revisions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOriginFilter('manual')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                    originFilter === 'manual' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  👤 Manuel ({manualCount})
                </button>
                <button
                  type="button"
                  onClick={() => setOriginFilter('auto')}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                    originFilter === 'auto' ? 'bg-cyan-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  🤖 Automatique ({autoCount})
                </button>
              </div>
            </div>
            <select
              value={entityFilter}
              onChange={e => setEntityFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold bg-white cursor-pointer"
            >
              <option value="ALL">Toutes les sections</option>
              <option value="inventory">📦 Inventaire</option>
              <option value="order">🚚 Commandes</option>
              <option value="lead">📞 Leads</option>
              <option value="expense">💰 Finances</option>
            </select>
          </div>

          <div className="p-4 space-y-5 max-h-[600px] overflow-y-auto">
            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400">Chargement de l'historique...</div>
            ) : groupedRevisions.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 space-y-1">
                <History className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="font-bold text-slate-500">Aucune modification enregistrée sur les {retentionDays} derniers jours.</div>
                <div>Dès que vous modifiez ou supprimez un stock, une commande ou un lead, il apparaîtra ici avec son bouton Retour arrière.</div>
              </div>
            ) : (
              groupedRevisions.map(group => (
                <div key={group.label} className="space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-slate-400 px-1">
                    {group.label}
                  </div>
                  <div className="space-y-2">
                    {group.items.map(rev => {
                      const isExpanded = expandedId === rev.id;
                      const meta = ENTITY_META[rev.entity] || ENTITY_META.settings;
                      return (
                        <div
                          key={rev.id}
                          className={`rounded-xl border transition-all ${
                            isExpanded ? 'border-indigo-300 bg-indigo-50/30 shadow-xs' : 'border-slate-200/80 bg-slate-50/50 hover:bg-slate-50'
                          }`}
                        >
                          <div className="p-3.5 flex items-start justify-between gap-3">
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : rev.id)}
                              className="flex items-start gap-2.5 text-left flex-1 cursor-pointer"
                            >
                              <span className="mt-0.5 text-slate-400">
                                {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                              </span>
                              <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-black text-slate-900 text-xs">
                                    {formatGoogleDate(rev.timestamp)}
                                  </span>
                                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border ${meta.cls}`}>
                                    {meta.label}
                                  </span>
                                  <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black ${
                                    rev.origin === 'auto'
                                      ? 'bg-cyan-50 text-cyan-800 border border-cyan-200'
                                      : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                                  }`}>
                                    {rev.origin === 'auto' ? '🤖 Auto' : '👤 Manuel'}
                                  </span>
                                  <span className={`inline-flex items-center gap-1 text-[10px] font-bold ${
                                    rev.action === 'DELETE' ? 'text-rose-600' : rev.action === 'CREATE' ? 'text-emerald-600' : 'text-indigo-600'
                                  }`}>
                                    {rev.action === 'DELETE' ? <Trash2 className="w-3 h-3" /> : rev.action === 'CREATE' ? <PlusCircle className="w-3 h-3" /> : <Edit3 className="w-3 h-3" />}
                                    {rev.action}
                                  </span>
                                </div>
                                <div className="text-xs font-semibold text-slate-700">{rev.summary}</div>
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                  <span className="w-2 h-2 rounded-full bg-teal-500 inline-block" />
                                  <span className="font-bold">{rev.actor}</span>
                                  {rev.changes?.length > 0 && (
                                    <span className="text-slate-400">• {rev.changes.length} champ(s) modifié(s)</span>
                                  )}
                                </div>
                              </div>
                            </button>

                            {rev.canRestore && (
                              <button
                                type="button"
                                disabled={restoringId === rev.id}
                                onClick={() => handleRestoreRevision(rev)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-600 hover:text-white text-indigo-700 border border-indigo-200 text-[11px] font-black cursor-pointer transition-colors shrink-0 disabled:opacity-50"
                              >
                                <RotateCcw className={`w-3.5 h-3.5 ${restoringId === rev.id ? 'animate-spin' : ''}`} />
                                <span>{restoringId === rev.id ? '...' : 'Restaurer'}</span>
                              </button>
                            )}
                          </div>

                          {/* Expanded Diff Details (Google Sheets style highlighted changes) */}
                          {isExpanded && rev.changes?.length > 0 && (
                            <div className="px-10 pb-3.5 pt-1 border-t border-indigo-100/80 space-y-1.5">
                              <div className="text-[10px] font-black uppercase text-slate-400">Détail des modifications :</div>
                              {rev.changes.map((ch, idx) => (
                                <div key={idx} className="text-[11px] flex flex-wrap items-center gap-1.5 bg-white px-2.5 py-1 rounded-lg border border-slate-200/70">
                                  <span className="font-mono font-bold text-slate-600">{ch.field} :</span>
                                  <span className="line-through text-rose-600 bg-rose-50 px-1.5 rounded">{ch.before || '(vide)'}</span>
                                  <span className="text-slate-400">→</span>
                                  <span className="font-bold text-emerald-700 bg-emerald-50 px-1.5 rounded">{ch.after || '(vide)'}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* RIGHT (1 col): Complete Snapshots (Auto-Daily + Manual) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
          <div className="p-4 border-b border-slate-100 bg-slate-50/70">
            <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Points de sauvegarde ({snapshots.length})
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Sauvegarde automatique chaque 24h (max 6 points récents gardés pour rester léger).
            </p>
          </div>

          <div className="p-4 space-y-3 max-h-[600px] overflow-y-auto flex-1">
            {snapshots.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Aucun point de sauvegarde encore. Cliquez sur <strong>📸 Sauvegarder maintenant</strong> ci-dessus pour créer votre premier point !
              </div>
            ) : (
              snapshots.map(snap => (
                <div key={snap.id} className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/60 space-y-2.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-slate-900 text-xs">{snap.label}</span>
                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                        snap.auto ? 'bg-slate-200 text-slate-700' : 'bg-indigo-100 text-indigo-800'
                      }`}>
                        {snap.auto ? 'AUTO' : 'MANUEL'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{formatGoogleDate(snap.timestamp)}</div>
                    <div className="text-[10px] text-slate-400 mt-1 flex flex-wrap gap-2">
                      <span>📦 {snap.counts?.inventory ?? 0} stocks</span>
                      <span>💰 {snap.counts?.expenses ?? 0} finances</span>
                      <span>• {snap.actor}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      disabled={restoringId === `${snap.id}_inventory`}
                      onClick={() => handleRestoreSnapshot(snap, 'inventory')}
                      className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restaurer Stock</span>
                    </button>
                    <button
                      type="button"
                      disabled={restoringId === `${snap.id}_expenses`}
                      onClick={() => handleRestoreSnapshot(snap, 'expenses')}
                      className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restaurer Finances</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
export default VersionHistorySection;

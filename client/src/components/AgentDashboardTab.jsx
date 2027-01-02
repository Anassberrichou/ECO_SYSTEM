import React, { useState, useMemo, useEffect } from 'react';
import {
  Phone,
  MessageCircle,
  MessageSquare,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Boxes,
  Search,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Package,
  MapPin,
  User,
  Sparkles,
  LayoutDashboard,
  Headphones,
  Bookmark,
  PhoneMissed,
  Truck,
  Save,
  Plus
} from 'lucide-react';
import { EditLeadModal } from './EditLeadModal';
import { formatDateFR, parseDateOrCreatedAtToTime } from '../utils/dateUtils';

const normT = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
const normV = (s) => normT(s).replace(/[^a-z0-9]/g, '');
const normPhone = (p) => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00212')) d = d.slice(5);
  else if (d.startsWith('212') && d.length >= 12) d = d.slice(3);
  if (d.length === 9 && /^[5-7]/.test(d)) d = '0' + d;
  return d;
};

export function AgentDashboardTab({
  leads = [],
  orders = [],
  inventory = [],
  cities = [],
  team = [],
  currentUser,
  onUpdateLead,
  onOpenNewLeadModal,
  onShowToast
}) {
  const [workspaceMode, setWorkspaceMode] = useState('confirmation'); // 'dashboard' | 'confirmation'
  const [queueFilter, setQueueFilter] = useState('IN_STOCK'); // 'IN_STOCK' | 'RESERVE' | 'NO_ANSWER' | 'OUT_OF_STOCK' | 'ALL'
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState(null);
  const [quickNote, setQuickNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [editingLead, setEditingLead] = useState(null);

  // Match inventory item for any lead (product + variant)
  const findInventoryMatch = (produit, variante) => {
    if (!inventory || inventory.length === 0) return null;
    const cleanP = normT(produit);
    const cleanV = normV(variante);
    if (!cleanP) return null;
    // Exact product + variant first
    const exact = inventory.find(i => {
      const ip = normT(i.produit);
      const iv = normV(i.variante);
      const pMatch = ip === cleanP || cleanP.includes(ip) || ip.includes(cleanP);
      const vMatch = cleanV && iv && (iv === cleanV || cleanV.includes(iv) || iv.includes(cleanV));
      return pMatch && vMatch;
    });
    if (exact) return exact;
    if (!cleanV) {
      return inventory.find(i => {
        const ip = normT(i.produit);
        return ip === cleanP || cleanP.includes(ip) || ip.includes(cleanP);
      }) || null;
    }
    return null;
  };

  // Previous order history by phone (for client trust / return alert)
  const clientHistoryByPhone = useMemo(() => {
    const map = {};
    for (const o of orders || []) {
      const ph = normPhone(o.telephone);
      if (!ph) continue;
      if (!map[ph]) map[ph] = { delivered: 0, returned: 0, total: 0 };
      map[ph].total++;
      const st = normT(`${o.statut || ''} ${o.statutLabel || ''}`);
      if (st.includes('delivered') || st.includes('livre')) map[ph].delivered++;
      else if (st.includes('return') || st.includes('retour') || st.includes('refus') || st.includes('recu par client')) map[ph].returned++;
    }
    return map;
  }, [orders]);

  // All active (non-converted) leads enriched with live inventory match
  const activeLeads = useMemo(() => {
    return (leads || [])
      .filter(l => l.confirmation !== 'Valider' && l.confirmation !== 'Converti' && !l.convertedOrderId)
      .map(l => {
        const inv = findInventoryMatch(l.produit, l.variante);
        const stockRestant = inv ? Number(inv.stockRestant) || 0 : 0;
        const stockDispo = inv
          ? (inv.stockDisponible !== undefined ? Number(inv.stockDisponible) : stockRestant)
          : 0;
        const inStock = Boolean(inv && stockRestant > 0);
        return {
          ...l,
          _inv: inv,
          _stockRestant: stockRestant,
          _stockDispo: stockDispo,
          _inStock: inStock
        };
      })
      .sort((a, b) => parseDateOrCreatedAtToTime(b) - parseDateOrCreatedAtToTime(a));
  }, [leads, inventory]);

  // Today's stats for the top status ribbon
  const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
  const kpis = useMemo(() => {
    let reserve = 0;
    let noAnswer1 = 0;
    let noAnswer2 = 0;
    let noAnswer3 = 0;
    let attente = 0;
    let canceled = 0;
    let inStockReady = 0;
    let outOfStock = 0;

    for (const l of activeLeads) {
      const c = String(l.confirmation || '');
      if (c === 'Annuler') {
        canceled++;
        continue;
      }
      if (l._inStock) inStockReady++;
      else outOfStock++;

      if (c === 'Réserve') reserve++;
      else if (c === 'Pas de reponse 1') noAnswer1++;
      else if (c === 'Pas de reponse 2') noAnswer2++;
      else if (c.startsWith('Pas de reponse')) noAnswer3++;
      else attente++;
    }

    // Confirmed today & Delivered CA
    let confirmedToday = 0;
    let deliveredCA = 0;
    for (const o of orders || []) {
      const d = String(o.date || o.createdAt || '').slice(0, 10);
      if (d === todayIso) confirmedToday++;
      const st = normT(`${o.statut || ''} ${o.statutLabel || ''}`);
      if (st.includes('delivered') || st.includes('livre')) {
        deliveredCA += Number(o.montantCOD || o.prix) || 0;
      }
    }

    return {
      totalActive: activeLeads.filter(l => l.confirmation !== 'Annuler').length,
      inStockReady,
      outOfStock,
      reserve,
      noAnswer: noAnswer1 + noAnswer2 + noAnswer3,
      noAnswer1,
      noAnswer2,
      noAnswer3,
      attente,
      canceled,
      confirmedToday,
      deliveredCA: Math.round(deliveredCA)
    };
  }, [activeLeads, orders, todayIso]);

  // Stock vs Pending Leads per Variant (for Dashboard overview)
  const stockVsLeadsSummary = useMemo(() => {
    return (inventory || [])
      .map(item => {
        const ip = normT(item.produit);
        const iv = normV(item.variante);
        let reserveCount = 0;
        let pendingCount = 0;
        for (const l of activeLeads) {
          if (l.confirmation === 'Annuler') continue;
          const lp = normT(l.produit);
          const lv = normV(l.variante);
          if (!lp || !ip) continue;
          const pMatch = ip === lp || lp.includes(ip) || ip.includes(lp);
          const vMatch = (!iv && !lv) || (iv && lv && (iv === lv || lv.includes(iv) || iv.includes(lv)));
          if (!pMatch || !vMatch) continue;
          const qty = Number(l.quantite) || 1;
          if (l.confirmation === 'Réserve') reserveCount += qty;
          else pendingCount += qty;
        }
        const restant = Number(item.stockRestant) || 0;
        const dispo = item.stockDisponible !== undefined ? Number(item.stockDisponible) : (restant - reserveCount);
        return {
          id: item.id,
          produit: item.produit,
          variante: item.variante || 'Standard',
          prixVente: item.prixVente || 0,
          restant,
          dispo,
          reserveCount,
          pendingCount,
          totalDemand: reserveCount + pendingCount
        };
      })
      .filter(x => x.totalDemand > 0 || x.restant > 0)
      .sort((a, b) => b.totalDemand - a.totalDemand || b.restant - a.restant);
  }, [inventory, activeLeads]);

  // Filtered Confirmation Queue
  const queueLeads = useMemo(() => {
    return activeLeads.filter(l => {
      if (l.confirmation === 'Annuler' && queueFilter !== 'ALL') return false;
      if (queueFilter === 'IN_STOCK' && !l._inStock) return false;
      if (queueFilter === 'OUT_OF_STOCK' && l._inStock) return false;
      if (queueFilter === 'RESERVE' && l.confirmation !== 'Réserve') return false;
      if (queueFilter === 'NO_ANSWER' && !String(l.confirmation || '').startsWith('Pas de reponse')) return false;

      if (searchTerm.trim()) {
        const q = normT(searchTerm);
        const hit =
          normT(l.nom).includes(q) ||
          String(l.telephone || '').includes(q) ||
          normT(l.ville).includes(q) ||
          normT(l.produit).includes(q) ||
          normT(l.variante).includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [activeLeads, queueFilter, searchTerm]);

  // Keep selected lead valid inside queue
  const currentIndex = useMemo(() => {
    if (queueLeads.length === 0) return -1;
    const idx = queueLeads.findIndex(l => l.id === selectedLeadId);
    return idx >= 0 ? idx : 0;
  }, [queueLeads, selectedLeadId]);

  const currentLead = currentIndex >= 0 ? queueLeads[currentIndex] : null;

  useEffect(() => {
    if (currentLead) {
      setQuickNote(currentLead.commentaire || '');
    } else {
      setQuickNote('');
    }
  }, [currentLead?.id]);

  const handleApplyStatus = async (newStatus) => {
    if (!currentLead || updatingStatus) return;
    setUpdatingStatus(true);
    try {
      const nextLeadInQueue = queueLeads[currentIndex + 1] || queueLeads[currentIndex - 1] || null;
      await onUpdateLead(currentLead.id, {
        confirmation: newStatus,
        ...(quickNote.trim() !== (currentLead.commentaire || '').trim() ? { commentaire: quickNote.trim() } : {})
      });
      if (nextLeadInQueue) setSelectedLeadId(nextLeadInQueue.id);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSaveQuickNote = async () => {
    if (!currentLead) return;
    setSavingNote(true);
    try {
      await onUpdateLead(currentLead.id, { commentaire: quickNote.trim() });
      onShowToast?.('success', '📝 Note enregistrée sur le lead');
    } finally {
      setSavingNote(false);
    }
  };

  const handleCopyPhone = (phone) => {
    navigator.clipboard.writeText(String(phone || ''));
    onShowToast?.('success', `📋 Numéro ${phone} copié !`);
  };

  const openWhatsApp = (lead) => {
    const phone = String(lead.telephone || '').replace(/\D/g, '').replace(/^0/, '212');
    const msg = `Salam ${lead.nom || ''}, m3ak le service client concernant votre commande (${lead.produit || ''} ${lead.variante || ''}). Wach momkin n2akdo m3ak l'adresse f ${lead.ville || ''} ? Chokran!`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const clientHist = currentLead ? (clientHistoryByPhone[normPhone(currentLead.telephone)] || null) : null;

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* TOP STATUS BAR (Espace Agent Live — Lead2Door style) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-black">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              En ligne
            </span>
            <span className="text-sm font-black text-slate-900">
              Espace {currentUser?.nom || currentUser?.username || 'Agent'}
            </span>
          </div>

          <div className="h-4 w-px bg-slate-200 hidden sm:block" />

          <div className="flex items-center gap-2 flex-wrap text-xs font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-100">
              ✅ {kpis.confirmedToday} confirmé(s) aujourd'hui
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-100">
              📦 {kpis.inStockReady} prêts en stock
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-100">
              📌 {kpis.reserve} Réserve • 📵 {kpis.noAnswer} Pas rép.
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Mode Switcher: Dashboard vs Confirmation Live */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-black">
            <button
              type="button"
              onClick={() => setWorkspaceMode('confirmation')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                workspaceMode === 'confirmation'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Confirmation ({kpis.inStockReady})</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('dashboard')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                workspaceMode === 'dashboard'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Dashboard & Stock</span>
            </button>
          </div>

          {onOpenNewLeadModal && (
            <button
              type="button"
              onClick={onOpenNewLeadModal}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Nouveau Lead</span>
            </button>
          )}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODE 1: DASHBOARD AGENT & STOCK DISPONIBLE PAR VARIANTE             */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {workspaceMode === 'dashboard' && (
        <div className="space-y-5">
          {/* 5 Clickable KPI Cards (click jumps into Confirmation with that filter!) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
            <button
              type="button"
              onClick={() => { setQueueFilter('IN_STOCK'); setWorkspaceMode('confirmation'); }}
              className="text-left bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-4 rounded-2xl shadow-sm hover:shadow-md transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-bold text-emerald-100">
                <span>Prêts à Confirmer</span>
                <Sparkles className="w-4 h-4" />
              </div>
              <p className="text-3xl font-black mt-1">{kpis.inStockReady}</p>
              <span className="text-[10px] text-emerald-100 font-semibold">variante disponible en stock →</span>
            </button>

            <button
              type="button"
              onClick={() => { setQueueFilter('RESERVE'); setWorkspaceMode('confirmation'); }}
              className="text-left bg-white p-4 rounded-2xl border border-blue-200/80 shadow-xs hover:border-blue-400 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-bold text-blue-700">
                <span>📌 En Réserve</span>
                <Bookmark className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-3xl font-black text-blue-700 mt-1">{kpis.reserve}</p>
              <span className="text-[10px] text-slate-400 font-semibold">cliquer pour confirmer</span>
            </button>

            <button
              type="button"
              onClick={() => { setQueueFilter('NO_ANSWER'); setWorkspaceMode('confirmation'); }}
              className="text-left bg-white p-4 rounded-2xl border border-amber-200/80 shadow-xs hover:border-amber-400 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-bold text-amber-700">
                <span>📵 Pas de Réponse</span>
                <PhoneMissed className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-3xl font-black text-amber-600 mt-1">{kpis.noAnswer}</p>
              <span className="text-[10px] text-amber-700 font-bold">
                1x: {kpis.noAnswer1} • 2x: {kpis.noAnswer2} • 3x: {kpis.noAnswer3}
              </span>
            </button>

            <button
              type="button"
              onClick={() => { setQueueFilter('IN_STOCK'); setWorkspaceMode('confirmation'); }}
              className="text-left bg-white p-4 rounded-2xl border border-purple-200/80 shadow-xs hover:border-purple-400 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs font-bold text-purple-700">
                <span>⏳ Att. / Nouveau</span>
                <Clock className="w-4 h-4 text-purple-500" />
              </div>
              <p className="text-3xl font-black text-purple-700 mt-1">{kpis.attente}</p>
              <span className="text-[10px] text-slate-400 font-semibold">à appeler en priorité</span>
            </button>

            <button
              type="button"
              onClick={() => { setQueueFilter('OUT_OF_STOCK'); setWorkspaceMode('confirmation'); }}
              className="text-left bg-white p-4 rounded-2xl border border-rose-200/80 shadow-xs hover:border-rose-400 transition-all cursor-pointer col-span-2 sm:col-span-1"
            >
              <div className="flex items-center justify-between text-xs font-bold text-rose-600">
                <span>⚠️ Hors Stock</span>
                <AlertCircle className="w-4 h-4 text-rose-500" />
              </div>
              <p className="text-3xl font-black text-rose-600 mt-1">{kpis.outOfStock}</p>
              <span className="text-[10px] text-rose-500 font-semibold">variante en rupture</span>
            </button>
          </div>

          {/* Live Stock Disponible vs Pending Leads per Variant */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <Boxes className="w-4 h-4 text-amber-600" />
                  Stock Disponible vs Demandes en Attente ({stockVsLeadsSummary.length} variantes)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cliquez sur une variante pour ouvrir directement ses leads dans l'espace Confirmation.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setQueueFilter('IN_STOCK'); setWorkspaceMode('confirmation'); }}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer shadow-xs shrink-0"
              >
                📞 Lancer la Confirmation ({kpis.inStockReady})
              </button>
            </div>

            <div className="p-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3">
              {stockVsLeadsSummary.length === 0 ? (
                <div className="col-span-full py-8 text-center text-xs text-slate-400">
                  Aucun stock disponible pour vos produits autorisés.
                </div>
              ) : (
                stockVsLeadsSummary.map(s => {
                  const isNeg = s.dispo < 0;
                  const isZero = s.dispo === 0;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSearchTerm(s.variante === 'Standard' ? s.produit : s.variante);
                        setQueueFilter(s.restant > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK');
                        setWorkspaceMode('confirmation');
                      }}
                      className={`p-3 rounded-xl border text-left cursor-pointer transition-all hover:shadow-md ${
                        isNeg
                          ? 'bg-rose-50/70 border-rose-200'
                          : isZero
                          ? 'bg-amber-50/70 border-amber-200'
                          : 'bg-emerald-50/40 border-emerald-200/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black text-slate-500 uppercase truncate">{s.produit}</span>
                        <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                          isNeg ? 'bg-rose-600 text-white' : isZero ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white'
                        }`}>
                          {s.dispo > 0 ? `+${s.dispo}` : s.dispo} dispo
                        </span>
                      </div>
                      <div className="font-black text-slate-900 text-sm mt-1 truncate">{s.variante}</div>
                      <div className="flex items-center justify-between text-[10px] text-slate-600 font-bold mt-2 pt-1.5 border-t border-slate-200/70">
                        <span>Stock: {s.restant}</span>
                        <span className="text-blue-700">Rés: {s.reserveCount}</span>
                        <span className="text-amber-700">Att: {s.pendingCount}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* MODE 2: CONFIRMATION LIVE (3-COLUMN CALL CENTER WORKSPACE)          */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {workspaceMode === 'confirmation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT COLUMN (3 cols): Smart In-Stock Queue */}
          <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col max-h-[78vh]">
            <div className="p-3 border-b border-slate-100 space-y-2.5 bg-slate-50/60">
              {/* Queue Filter Pills */}
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-black">
                <button
                  type="button"
                  onClick={() => setQueueFilter('IN_STOCK')}
                  className={`px-2.5 py-2 rounded-xl cursor-pointer transition-all flex items-center justify-between ${
                    queueFilter === 'IN_STOCK'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  <span>📦 En Stock</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-black/15 text-[10px]">{kpis.inStockReady}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQueueFilter('RESERVE')}
                  className={`px-2.5 py-2 rounded-xl cursor-pointer transition-all flex items-center justify-between ${
                    queueFilter === 'RESERVE'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-blue-50'
                  }`}
                >
                  <span>📌 Réserve</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-black/15 text-[10px]">{kpis.reserve}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQueueFilter('NO_ANSWER')}
                  className={`px-2.5 py-1.5 rounded-xl cursor-pointer transition-all flex items-center justify-between ${
                    queueFilter === 'NO_ANSWER'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-amber-50'
                  }`}
                >
                  <span>📵 Pas rép.</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-black/15 text-[10px]">{kpis.noAnswer}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQueueFilter('OUT_OF_STOCK')}
                  className={`px-2.5 py-1.5 rounded-xl cursor-pointer transition-all flex items-center justify-between ${
                    queueFilter === 'OUT_OF_STOCK'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-rose-50'
                  }`}
                >
                  <span>⚠️ Rupture</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-black/15 text-[10px]">{kpis.outOfStock}</span>
                </button>
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  placeholder="Rechercher nom, tel, variante..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
            </div>

            {/* Scrollable Queue List */}
            <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
              {queueLeads.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 space-y-1">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                  <div className="font-bold text-slate-600">File vide !</div>
                  <div>Aucun lead dans ce filtre.</div>
                </div>
              ) : (
                queueLeads.map((l, idx) => {
                  const isSelected = currentLead?.id === l.id;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setSelectedLeadId(l.id)}
                      className={`w-full text-left p-3 transition-all cursor-pointer ${
                        isSelected ? 'bg-blue-50/90 border-l-4 border-l-blue-600' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                            isSelected ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-700'
                          }`}>
                            {idx + 1}
                          </span>
                          <span className="font-black text-slate-900 text-xs truncate">{l.nom || 'Client'}</span>
                        </div>
                        <span className="font-black text-slate-800 text-xs shrink-0">{l.prix || 0} DH</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 truncate">
                        <strong>{l.produit}</strong> {l.variante ? `• ${l.variante}` : ''} • {l.ville}
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-bold">
                          {l.confirmation || 'Nouveau'}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                          l._inStock
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-700'
                        }`}>
                          {l._inStock ? `📦 Stock: ${l._stockRestant}` : '⚠️ Hors stock'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* CENTER COLUMN (6 cols): Active Lead Call & Confirmation Cockpit */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            {!currentLead ? (
              <div className="p-14 text-center space-y-2">
                <Headphones className="w-12 h-12 text-slate-300 mx-auto" />
                <h3 className="font-black text-slate-800 text-base">Aucun lead sélectionné</h3>
                <p className="text-xs text-slate-500">
                  Choisissez un filtre à gauche (En Stock, Réserve, Pas de réponse) pour commencer la confirmation.
                </p>
              </div>
            ) : (
              <div className="p-5 space-y-4">
                {/* Top Prev/Next Navigation */}
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-blue-700">
                      ⚡ Lead en cours {currentIndex + 1} / {queueLeads.length}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                      {currentLead.confirmation || 'Nouveau'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentIndex <= 0}
                      onClick={() => setSelectedLeadId(queueLeads[currentIndex - 1]?.id)}
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      title="Lead précédent"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={currentIndex >= queueLeads.length - 1}
                      onClick={() => setSelectedLeadId(queueLeads[currentIndex + 1]?.id)}
                      className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                      title="Lead suivant"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Client Card */}
                <div className="p-4 rounded-2xl border border-slate-200/80 bg-slate-50/40 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-black text-base flex items-center justify-center shrink-0 shadow-xs">
                        {(currentLead.nom || 'CL').substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <h3 className="text-lg font-black text-slate-900 leading-tight">{currentLead.nom || 'Client'}</h3>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono font-bold text-slate-600 text-xs">{currentLead.telephone}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyPhone(currentLead.telephone)}
                            className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                            title="Copier le numéro"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setEditingLead(currentLead)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Modifier détails</span>
                    </button>
                  </div>

                  {/* 4 Key Info Boxes */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                    <div className="p-2.5 rounded-xl bg-white border border-slate-200/70">
                      <div className="text-[10px] font-bold text-slate-400">Ville</div>
                      <div className="font-black text-slate-900 text-xs mt-0.5 truncate">{currentLead.ville || '—'}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-slate-200/70">
                      <div className="text-[10px] font-bold text-slate-400">Produit</div>
                      <div className="font-black text-slate-900 text-xs mt-0.5 truncate">{currentLead.produit || '—'}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-white border border-slate-200/70">
                      <div className="text-[10px] font-bold text-slate-400">Variante</div>
                      <div className="font-black text-blue-700 text-xs mt-0.5 truncate">{currentLead.variante || 'Standard'}</div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                      <div className="text-[10px] font-bold text-amber-700">Montant COD</div>
                      <div className="font-black text-amber-900 text-sm mt-0.5">{currentLead.prix || 0} DH</div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs text-slate-600 bg-white px-3 py-2 rounded-xl border border-slate-200/60">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span className="truncate font-semibold">{currentLead.adresse || currentLead.ville || 'Aucune adresse'}</span>
                    </div>
                    <select
                      value={currentLead.transporteur || 'maberr'}
                      onChange={e => onUpdateLead(currentLead.id, { transporteur: e.target.value })}
                      className={`text-[11px] font-black px-2 py-0.5 rounded-lg border cursor-pointer ${
                        currentLead.transporteur === 'forcelog'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      <option value="maberr">🔴 Maberr</option>
                      <option value="forcelog">🔵 Forcelog</option>
                    </select>
                  </div>
                </div>

                {/* BIG CALL BUTTON + WHATSAPP + SMS (Exact Lead2Door Style!) */}
                <div className="space-y-2">
                  <a
                    href={`tel:${currentLead.telephone}`}
                    className="w-full py-3.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 transition-all"
                  >
                    <Phone className="w-4 h-4" />
                    <span>Appeler {currentLead.nom || currentLead.telephone}</span>
                  </a>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => openWhatsApp(currentLead)}
                      className="py-2.5 rounded-xl bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
                    >
                      <MessageCircle className="w-4 h-4 text-emerald-600" />
                      <span>WhatsApp</span>
                    </button>
                    <a
                      href={`sms:${currentLead.telephone}`}
                      className="py-2.5 rounded-xl bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 transition-all"
                    >
                      <MessageSquare className="w-4 h-4 text-blue-600" />
                      <span>SMS</span>
                    </a>
                  </div>
                </div>

                {/* BIG COLORFUL 1-CLICK CONFIRMATION STATUS BUTTONS */}
                <div className="p-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/30 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Mettre à jour la confirmation (passe au lead suivant)
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleApplyStatus('Valider')}
                      className="col-span-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>✅ Valider & Envoyer en Livraison</span>
                    </button>

                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleApplyStatus('Réserve')}
                      className="py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                    >
                      📌 Réserve
                    </button>
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleApplyStatus('Att de répondre')}
                      className="py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                    >
                      ⏳ Att. de répondre
                    </button>

                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleApplyStatus('Pas de reponse 1')}
                      className="py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                    >
                      📵 Pas rép. 1
                    </button>
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleApplyStatus('Pas de reponse 2')}
                      className="py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                    >
                      📵 Pas rép. 2
                    </button>
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleApplyStatus('Pas de reponse 3')}
                      className="py-2 rounded-xl bg-orange-700 hover:bg-orange-800 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                    >
                      📵 Pas rép. 3
                    </button>
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleApplyStatus('Annuler')}
                      className="py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs cursor-pointer disabled:opacity-50"
                    >
                      ❌ Annuler
                    </button>
                  </div>
                </div>

                {/* Quick Call Note */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-700">Ajouter une note sur l'appel</label>
                    <button
                      type="button"
                      disabled={savingNote}
                      onClick={handleSaveQuickNote}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                    >
                      <Save className="w-3 h-3" />
                      <span>{savingNote ? 'Sauvegarde...' : 'Enregistrer note'}</span>
                    </button>
                  </div>
                  <textarea
                    rows="2"
                    value={quickNote}
                    onChange={e => setQuickNote(e.target.value)}
                    placeholder="Note rapide sur l'appel (horaire souhaité, pointure confirmée...)..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN (3 cols): Détails du Lead & Live Variant Stock */}
          <div className="lg:col-span-3 space-y-4">
            {currentLead ? (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-4">
                <div>
                  <h4 className="font-black text-slate-900 text-sm">Détails du lead</h4>
                  <p className="text-xs text-slate-400">{currentLead.nom}</p>
                </div>

                {/* Live Stock Status Box for this Variant */}
                <div className={`p-3.5 rounded-2xl border ${
                  currentLead._inStock
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-rose-50/70 border-rose-200'
                }`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase text-slate-500">Stock Inventaire</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      currentLead._inStock ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
                    }`}>
                      {currentLead._inStock ? '✅ EN STOCK' : '⚠️ RUPTURE'}
                    </span>
                  </div>
                  <div className="font-black text-slate-900 text-sm mt-1">
                    {currentLead.produit} — {currentLead.variante || 'Standard'}
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2.5 text-center">
                    <div className="bg-white/90 rounded-xl p-2 border border-slate-200/60">
                      <div className="text-[10px] font-bold text-slate-400">Stock Restant</div>
                      <div className="text-lg font-black text-slate-900">{currentLead._stockRestant}</div>
                    </div>
                    <div className="bg-white/90 rounded-xl p-2 border border-slate-200/60">
                      <div className="text-[10px] font-bold text-slate-400">Disponible</div>
                      <div className={`text-lg font-black ${
                        currentLead._stockDispo > 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}>
                        {currentLead._stockDispo}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Client History Alert (if repeat or risky client) */}
                {clientHist && (
                  <div className={`p-3 rounded-xl border text-xs font-bold ${
                    clientHist.returned > 0
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}>
                    {clientHist.returned > 0
                      ? `⚠️ Client a déjà ${clientHist.returned} retour(s) (${clientHist.delivered} livrée(s))`
                      : `⭐ Client fidèle : ${clientHist.delivered} commande(s) livrée(s)`}
                  </div>
                )}

                {/* General Metadata */}
                <div className="space-y-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Date réception</div>
                    <div className="font-bold text-slate-800 mt-0.5">{formatDateFR(currentLead.date || currentLead.createdAt)}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Quantité</div>
                    <div className="font-black text-slate-900 mt-0.5">{currentLead.quantite || 1}</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Source</div>
                    <div className="font-bold text-slate-800 mt-0.5">{currentLead.source || 'WhatsApp Groupe'}</div>
                  </div>
                </div>

                {/* Mini Agent Activity Today */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-center">
                    <div className="text-lg font-black text-emerald-600">{kpis.confirmedToday}</div>
                    <div className="text-[10px] text-slate-500 font-bold">confirmés auj.</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-center">
                    <div className="text-lg font-black text-blue-600">{kpis.inStockReady}</div>
                    <div className="text-[10px] text-slate-500 font-bold">en stock prêts</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-6 text-center text-xs text-slate-400">
                Sélectionnez un lead pour voir son stock et ses détails.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Lead Modal */}
      <EditLeadModal
        lead={editingLead}
        onClose={() => setEditingLead(null)}
        onSave={onUpdateLead}
        inventory={inventory}
        cities={cities}
        team={team}
      />
    </div>
  );
}
export default AgentDashboardTab;

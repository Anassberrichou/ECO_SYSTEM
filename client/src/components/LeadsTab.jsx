import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  UserPlus,
  Phone,
  MessageCircle,
  CheckCircle2,
  Trash2,
  Send,
  AlertCircle,
  ExternalLink,
  Bot,
  Calendar,
  Download,
  Users,
  Clock,
  Sparkles,
  ArrowRight,
  TrendingUp,
  XCircle,
  Edit3,
  RotateCcw,
  RefreshCw,
  X,
  Boxes,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { ConfirmationBadge } from './StatusBadge';
import { EditLeadModal } from './EditLeadModal';
import { exportToCSV } from '../utils/exportUtils';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, getLeadCandidateDates, formatDateFR, parseDateOrCreatedAtToTime } from '../utils/dateUtils';
import * as api from '../api';

export function LeadsTab({
  leads,
  orders = [],
  inventory = [],
  cities = [],
  team = [],
  onUpdateLead,
  onDeleteLead,
  onConvertLead,
  onOpenNewLeadModal,
  onOpenWhatsAppModal,
  onSmartRelanceSuccess,
  currentUser
}) {
  const [editingLead, setEditingLead] = useState(null);
  const [relanceTarget, setRelanceTarget] = useState(null); // { lead, order }
  const [relanceForm, setRelanceForm] = useState({ nom: '', telephone: '', adresse: '', ville: '', prix: '', commentaire: '' });
  const [executingRelance, setExecutingRelance] = useState(false);
  const [relanceError, setRelanceError] = useState('');
  const [showStockCockpit, setShowStockCockpit] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterAgent, setFilterAgent] = useState('ALL');
  const [filterSource, setFilterSource] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Normalize phone for return alert lookup
  const normPhone = (p) => {
    let d = String(p || '').replace(/\D/g, '');
    if (d.startsWith('00212')) d = d.slice(5);
    else if (d.startsWith('212') && d.length >= 12) d = d.slice(3);
    if (d.length === 9 && /^[5-7]/.test(d)) d = '0' + d;
    return d;
  };

  // Map of phone -> previous returned/refused orders (Alerte Retour)
  const returnsByPhone = useMemo(() => {
    const map = {};
    for (const o of orders || []) {
      const st = `${o.statut || ''} ${o.statutLabel || ''}`.toLowerCase();
      if (st.includes('return') || st.includes('retour') || st.includes('refus') || st.includes('reçu par client')) {
        const p = normPhone(o.telephone);
        if (!p) continue;
        if (!map[p]) map[p] = [];
        map[p].push(o);
      }
    }
    return map;
  }, [orders]);

  // Live stock vendable calculation helper (normalized matching)
  const getStockInfo = (produit, variante) => {
    if (!inventory || inventory.length === 0) return null;
    const normT = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const normV = (s) => normT(s).replace(/[^a-z0-9]/g, '');
    const cleanP = normT(produit);
    const cleanV = normV(variante);
    const item = inventory.find(i => {
      const ip = normT(i.produit);
      if (!ip || !cleanP) return false;
      const pMatch = ip === cleanP || cleanP.includes(ip) || ip.includes(cleanP);
      const iv = normV(i.variante);
      const vMatch = !cleanV || !iv || iv === cleanV || cleanV.includes(iv) || iv.includes(cleanV);
      return pMatch && vMatch;
    });
    if (!item) return null;
    return item.stockDisponible !== undefined ? item.stockDisponible : (item.stockVendable !== undefined ? item.stockVendable : item.stockRestant);
  };

  // ♻️ SMART RELANCE: Eligible parcels sitting at carrier agency (refused / cancelled / return requested / no answer)
  const normText = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const normCompact = (s) => normText(s).replace(/[^a-z0-9]/g, '');

  const eligibleAgencyParcels = useMemo(() => {
    const eligibleKeywords = [
      'refus', 'annul', 'cancel', 'return_requested', 'demande de retour',
      'recu_par_agence', 'reçu par agence', 'noanswer', 'pas de reponse', 'pas de réponse',
      'deux', 'trois', 'unreachable', 'injoignable', 'postponed', 'report', 'boite vocale', 'hors-zone'
    ];
    return (orders || []).filter(o => {
      if (!o || o.importedFromSheet || !o.codeSuivi || !o.maberrSent) return false;
      if (Array.isArray(o.trackingHistory) && o.trackingHistory.some(h => h && h.locked === true)) return false;
      const st = normText(`${o.statut || ''} ${o.statutLabel || ''}`);
      if (st.includes('delivered') || st.includes('livre') || st.includes('recu par client') || st.includes('recu_par_client')) return false;
      return eligibleKeywords.some(k => st.includes(normText(k)));
    });
  }, [orders]);

  // Match each active lead -> best eligible agency parcel (Same City + Same Product + Same Variant)
  const smartRelanceByLeadId = useMemo(() => {
    const map = {};
    if (eligibleAgencyParcels.length === 0) return map;

    for (const lead of leads || []) {
      if (lead.confirmation === 'Valider' || lead.confirmation === 'Converti' || lead.convertedOrderId) continue;
      const lCity = normText(lead.ville);
      const lProd = normText(lead.produit);
      const lVar = normCompact(lead.variante);
      if (!lCity || !lProd) continue;

      const matches = eligibleAgencyParcels.filter(o => {
        const oCity = normText(o.ville);
        const oProd = normText(o.marchandise);
        const oVar = normCompact(o.variante);
        const cityMatch = oCity && (oCity === lCity || oCity.includes(lCity) || lCity.includes(oCity));
        if (!cityMatch) return false;
        const prodMatch = oProd && (oProd === lProd || oProd.includes(lProd) || lProd.includes(oProd));
        if (!prodMatch) return false;
        // Variant match: exact normalized match if both have variants
        if (lVar && oVar) {
          return oVar === lVar || oVar.includes(lVar) || lVar.includes(oVar);
        }
        return true;
      });

      if (matches.length > 0) {
        map[lead.id] = matches;
      }
    }
    return map;
  }, [leads, eligibleAgencyParcels]);

  const smartRelanceCount = Object.keys(smartRelanceByLeadId).length;

  const openRelanceModal = (lead, order) => {
    setRelanceTarget({ lead, order });
    setRelanceError('');
    setRelanceForm({
      nom: lead.nom || '',
      telephone: lead.telephone || '',
      adresse: lead.adresse || lead.ville || '',
      ville: lead.ville || order.ville || '',
      prix: lead.prix || order.prix || '',
      commentaire: lead.commentaire || ''
    });
  };

  const handleConfirmSmartRelance = async () => {
    if (!relanceTarget) return;
    setExecutingRelance(true);
    setRelanceError('');
    try {
      const res = await api.executeSmartRelance({
        leadId: relanceTarget.lead.id,
        orderId: relanceTarget.order.id,
        ...relanceForm
      });
      if (res.success) {
        setRelanceTarget(null);
        if (onSmartRelanceSuccess) onSmartRelanceSuccess(res);
      } else {
        setRelanceError(res.message || 'Erreur lors de la relance.');
      }
    } catch (e) {
      setRelanceError(e.message || 'Erreur réseau');
    } finally {
      setExecutingRelance(false);
    }
  };

  // Filter logic (hide validated/converted leads — they live in Commandes)
  const statusAndSearchFiltered = useMemo(() => {
    return leads.filter((lead) => {
      if (lead.confirmation === 'Valider' || lead.confirmation === 'Converti' || lead.convertedOrderId) {
        return false;
      }

      const term = searchTerm.toLowerCase();
      const matchesSearch =
        lead.nom?.toLowerCase().includes(term) ||
        lead.telephone?.includes(term) ||
        lead.produit?.toLowerCase().includes(term) ||
        lead.variante?.toLowerCase().includes(term) ||
        lead.ville?.toLowerCase().includes(term) ||
        lead.adresse?.toLowerCase().includes(term);

      const matchesStatus =
        filterStatus === 'ALL'
          ? true
          : filterStatus === 'RAPPEL'
          ? lead.confirmation?.startsWith('Pas de reponse') || lead.confirmation === 'Att de répondre'
          : filterStatus === 'NO_ANSWER'
          ? lead.confirmation?.startsWith('Pas de reponse')
          : filterStatus === 'ATTENTE'
          ? !lead.confirmation || lead.confirmation === 'Nouveau' || lead.confirmation === 'Att de répondre'
          : filterStatus === 'RESERVE'
          ? lead.confirmation === 'Réserve'
          : filterStatus === 'ANNULER'
          ? lead.confirmation === 'Annuler'
          : filterStatus === 'SMART_RELANCE'
          ? Boolean(smartRelanceByLeadId[lead.id]?.length)
          : true;

      const matchesAgent = filterAgent === 'ALL' || lead.agent === filterAgent;
      const matchesSource = filterSource === 'ALL' || lead.source === filterSource;

      return matchesSearch && matchesStatus && matchesAgent && matchesSource;
    });
  }, [leads, searchTerm, filterStatus, filterAgent, filterSource, smartRelanceByLeadId]);

  const filteredLeads = useMemo(() => {
    return filterByDate(
      statusAndSearchFiltered,
      dateFilter,
      exactDate,
      customStart,
      customEnd,
      getLeadCandidateDates
    ).sort((a, b) => parseDateOrCreatedAtToTime(b) - parseDateOrCreatedAtToTime(a));
  }, [statusAndSearchFiltered, dateFilter, exactDate, customStart, customEnd]);

  // Lead KPI calculations (computed across ALL active leads in date range so clicking a card never zeroes others)
  const activeLeadsInDateRange = useMemo(() => {
    const active = (leads || []).filter(
      l => l.confirmation !== 'Valider' && l.confirmation !== 'Converti' && !l.convertedOrderId
    );
    return filterByDate(active, dateFilter, exactDate, customStart, customEnd, getLeadCandidateDates);
  }, [leads, dateFilter, exactDate, customStart, customEnd]);

  const leadStats = useMemo(() => {
    let reserve = 0;
    let noAnswer1 = 0;
    let noAnswer2 = 0;
    let noAnswer3 = 0;
    let attente = 0;
    let canceled = 0;
    let totalPotentialValue = 0;

    activeLeadsInDateRange.forEach((l) => {
      const conf = String(l.confirmation || '');
      const price = parseFloat(l.prix) || 0;
      totalPotentialValue += price;

      if (conf === 'Réserve') {
        reserve++;
      } else if (conf === 'Pas de reponse 1') {
        noAnswer1++;
      } else if (conf === 'Pas de reponse 2') {
        noAnswer2++;
      } else if (conf.startsWith('Pas de reponse')) {
        noAnswer3++;
      } else if (conf === 'Annuler') {
        canceled++;
      } else {
        attente++;
      }
    });

    return {
      total: activeLeadsInDateRange.length,
      reserve,
      noAnswer: noAnswer1 + noAnswer2 + noAnswer3,
      noAnswer1,
      noAnswer2,
      noAnswer3,
      attente,
      canceled,
      totalPotentialValue
    };
  }, [activeLeadsInDateRange]);

  // 📦 Live Stock vs Pending Leads per Variant (helps agent see exact stock capacity before confirming!)
  const stockVsLeadsSummary = useMemo(() => {
    if (!inventory || inventory.length === 0) return [];
    const normT = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const normV = (s) => normT(s).replace(/[^a-z0-9]/g, '');

    return inventory
      .map(item => {
        const ip = normT(item.produit);
        const iv = normV(item.variante);
        let reserveCount = 0;
        let pendingCount = 0;

        for (const l of activeLeadsInDateRange) {
          if (l.confirmation === 'Annuler') continue;
          const lp = normT(l.produit);
          const lv = normV(l.variante);
          if (!lp || !ip) continue;
          const pMatch = ip === lp || lp.includes(ip) || ip.includes(lp);
          if (!pMatch) continue;
          const vMatch = (!iv && !lv) || (iv && lv && (iv === lv || lv.includes(iv) || iv.includes(lv)));
          if (!vMatch) continue;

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
          restant,
          dispo,
          reserveCount,
          pendingCount,
          totalDemand: reserveCount + pendingCount
        };
      })
      .filter(x => x.totalDemand > 0 || x.restant > 0)
      .sort((a, b) => b.totalDemand - a.totalDemand || a.dispo - b.dispo);
  }, [inventory, activeLeadsInDateRange]);

  const exportLeadsToCSV = () => {
    exportToCSV(filteredLeads, 'leads_cod', [
      { key: 'nom', label: 'Nom Client' },
      { key: 'telephone', label: 'Téléphone' },
      { key: 'ville', label: 'Ville' },
      { key: 'produit', label: 'Produit' },
      { key: 'prix', label: 'Prix (DH)' },
      { key: 'source', label: 'Source' },
      { key: 'agent', label: 'Agent' },
      { key: 'confirmation', label: 'Statut Confirmation' },
      { key: 'date', label: 'Date' }
    ]);
  };

  // Extract unique agents and sources for filter dropdowns
  const agents = useMemo(() => [...new Set(leads.map((l) => l.agent).filter(Boolean))], [leads]);
  const sources = useMemo(() => [...new Set(leads.map((l) => l.source).filter(Boolean))], [leads]);

  // Quick WhatsApp message in Darija
  const openDirectWhatsApp = (lead) => {
    const phone = String(lead.telephone || '').replace(/\D/g, '').replace(/^0/, '212');
    const msg = `Salam ${lead.nom || ''}, m3ak le service client concernant votre commande (${lead.produit || 'produit'}). Wach momkin n2akdo m3ak l'adresse w l'horaire dyal livraison f ${lead.ville || ''} ? Chokran!`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* ♻️ SMART RELANCE ALERT BANNER */}
      {smartRelanceCount > 0 && (
        <div className="bg-gradient-to-r from-teal-600 via-emerald-600 to-teal-700 text-white p-4 rounded-2xl shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-black text-sm flex items-center gap-2 flex-wrap">
                <span>♻️ Smart Relance : {smartRelanceCount} lead(s) récupérables depuis l'agence !</span>
                <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-black">
                  {eligibleAgencyParcels.length} colis en agence
                </span>
              </div>
              <p className="text-xs text-emerald-100 mt-0.5">
                Même ville + même produit & variante déjà chez Maberr/Forcelog — relancez en 1 clic sans frais de retour ni double déduction de stock !
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setFilterStatus(filterStatus === 'SMART_RELANCE' ? 'ALL' : 'SMART_RELANCE')}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer shrink-0 transition-all ${
              filterStatus === 'SMART_RELANCE'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-teal-800 hover:bg-emerald-50 shadow-xs'
            }`}
          >
            {filterStatus === 'SMART_RELANCE' ? '✕ Voir tous les leads' : `♻️ Filtrer (${smartRelanceCount})`}
          </button>
        </div>
      )}

      {/* Top Clickable Status KPI Ribbon for Agents & Confirmation */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setFilterStatus('ALL')}
          className={`text-left bg-white p-4 rounded-2xl border shadow-xs transition-all cursor-pointer ${
            filterStatus === 'ALL' ? 'border-slate-900 ring-2 ring-slate-900/10' : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Total À Traiter</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1">{leadStats.total}</p>
          <span className="text-[10px] text-slate-400 font-semibold">
            {leadStats.totalPotentialValue.toLocaleString()} DH potentiel
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus(filterStatus === 'RESERVE' ? 'ALL' : 'RESERVE')}
          className={`text-left bg-white p-4 rounded-2xl border shadow-xs transition-all cursor-pointer ${
            filterStatus === 'RESERVE' ? 'border-blue-600 ring-2 ring-blue-500/20 bg-blue-50/30' : 'border-blue-200/70 hover:border-blue-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-blue-700">
            <span>📌 En Réserve</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-black text-blue-700 mt-1">{leadStats.reserve}</p>
          <span className="text-[10px] text-blue-600/80 font-semibold">bloque le stock dispo</span>
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus(filterStatus === 'NO_ANSWER' ? 'ALL' : 'NO_ANSWER')}
          className={`text-left bg-white p-4 rounded-2xl border shadow-xs transition-all cursor-pointer ${
            filterStatus === 'NO_ANSWER' ? 'border-amber-500 ring-2 ring-amber-500/20 bg-amber-50/30' : 'border-amber-200/70 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-amber-700">
            <span>📵 Pas de Réponse</span>
            <AlertCircle className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600 mt-1">{leadStats.noAnswer}</p>
          <span className="text-[10px] text-amber-700/80 font-bold">
            1x: {leadStats.noAnswer1} • 2x: {leadStats.noAnswer2} • 3x: {leadStats.noAnswer3}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus(filterStatus === 'ATTENTE' ? 'ALL' : 'ATTENTE')}
          className={`text-left bg-white p-4 rounded-2xl border shadow-xs transition-all cursor-pointer ${
            filterStatus === 'ATTENTE' ? 'border-purple-600 ring-2 ring-purple-500/20 bg-purple-50/30' : 'border-purple-200/70 hover:border-purple-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-purple-700">
            <span>⏳ Att. / Nouveau</span>
            <Clock className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-black text-purple-700 mt-1">{leadStats.attente}</p>
          <span className="text-[10px] text-purple-600/80 font-semibold">à appeler en priorité</span>
        </button>

        <button
          type="button"
          onClick={() => setFilterStatus(filterStatus === 'ANNULER' ? 'ALL' : 'ANNULER')}
          className={`text-left bg-white p-4 rounded-2xl border shadow-xs col-span-2 sm:col-span-1 transition-all cursor-pointer ${
            filterStatus === 'ANNULER' ? 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/30' : 'border-rose-200/70 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-bold text-rose-600">
            <span>❌ Annulés</span>
            <XCircle className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-black text-rose-600 mt-1">{leadStats.canceled}</p>
          <span className="text-[10px] text-rose-500/80 font-semibold">leads annulés</span>
        </button>
      </div>

      {/* 📦 AGENT STOCK COCKPIT: Stock Disponible vs Réserve / En attente par Variante */}
      {stockVsLeadsSummary.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <button
            type="button"
            onClick={() => setShowStockCockpit(!showStockCockpit)}
            className="w-full px-4 py-3 flex items-center justify-between bg-slate-50/80 hover:bg-slate-100/70 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 flex-wrap">
              <Boxes className="w-4 h-4 text-amber-600" />
              <span className="font-black text-slate-900 text-xs">
                📦 Aperçu Stock Disponible vs Demandes en cours ({stockVsLeadsSummary.length} variantes)
              </span>
              <span className="text-[10px] text-slate-500 font-semibold">
                Pour savoir exactement combien confirmer selon le stock restant
              </span>
            </div>
            {showStockCockpit ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
          </button>

          {showStockCockpit && (
            <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-2.5 max-h-56 overflow-y-auto">
              {stockVsLeadsSummary.map(s => {
                const isNeg = s.dispo < 0;
                const isZero = s.dispo === 0;
                return (
                  <div
                    key={s.id}
                    onClick={() => setSearchTerm(s.variante === 'Standard' ? s.produit : s.variante)}
                    title="Cliquez pour filtrer les leads de cette variante"
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all hover:shadow-xs ${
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
                        isNeg
                          ? 'bg-rose-600 text-white'
                          : isZero
                          ? 'bg-amber-500 text-white'
                          : 'bg-emerald-600 text-white'
                      }`}>
                        {s.dispo > 0 ? `+${s.dispo}` : s.dispo} dispo
                      </span>
                    </div>
                    <div className="font-black text-slate-900 text-xs mt-0.5 truncate">{s.variante}</div>
                    <div className="flex items-center justify-between text-[10px] text-slate-600 font-bold mt-1.5 pt-1 border-t border-slate-200/60">
                      <span>Stock: {s.restant}</span>
                      <span className="text-blue-700">Rés: {s.reserveCount}</span>
                      {s.pendingCount > 0 && <span className="text-amber-700">Att: {s.pendingCount}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Centre de Confirmation des Leads
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-purple-100 text-purple-800">
              {filteredLeads.length} lead{filteredLeads.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Confirmez vos commandes, envoyez des relances WhatsApp en Darija et convertissez en 1 clic vers Maberr.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={exportLeadsToCSV}
            title="Exporter les leads en CSV"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={onOpenNewLeadModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs shadow-md shadow-purple-600/20 transition-all cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Nouveau Lead</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        {/* Date Filter Bar */}
        <DateFilterBar
          dateFilter={dateFilter}
          setDateFilter={setDateFilter}
          exactDate={exactDate}
          setExactDate={setExactDate}
          customStart={customStart}
          setCustomStart={setCustomStart}
          customEnd={customEnd}
          setCustomEnd={setCustomEnd}
          activeCount={filteredLeads.length}
          label="Filtrer les leads par date :"
        />

        {/* Quick status tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
          {[
            { id: 'ALL', label: 'Tous les leads' },
            { id: 'RAPPEL', label: '📵 À Rappeler (Pas de réponse)' },
            { id: 'RESERVE', label: '⏳ En Réserve' },
            { id: 'ANNULER', label: '❌ Annulés' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                filterStatus === tab.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Rechercher nom, téléphone, ville, produit..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
            />
          </div>

          {/* Filter Agent */}
          <select
            value={filterAgent}
            onChange={(e) => setFilterAgent(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
          >
            <option value="ALL">Tous les agents</option>
            {agents.map((a) => (
              <option key={a} value={a}>
                Agent: {a}
              </option>
            ))}
          </select>

          {/* Filter Source */}
          <select
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
          >
            <option value="ALL">Toutes les sources</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                Source: {s}
              </option>
            ))}
          </select>

          {/* Reset Filters */}
          {(searchTerm || filterStatus !== 'ALL' || filterAgent !== 'ALL' || filterSource !== 'ALL') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setFilterStatus('ALL');
                setFilterAgent('ALL');
                setFilterSource('ALL');
              }}
              className="px-3 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-all cursor-pointer text-center"
            >
              Effacer les filtres
            </button>
          )}
        </div>
      </div>

      {/* Leads Table (Desktop) & Cards (Mobile) */}
      <div className="md:bg-white md:rounded-2xl md:border md:border-slate-200/80 md:shadow-xs overflow-hidden">
        {/* Mobile Card View (Compact Maberr Style) */}
        <div className="md:hidden bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {filteredLeads.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs">
              <Users className="w-7 h-7 text-slate-300 mx-auto mb-1.5 opacity-60" />
              Aucun lead ne correspond aux critères sélectionnés.
            </div>
          ) : (
            filteredLeads.map((lead) => (
              <div key={lead.id} className="p-3.5 space-y-1.5">
                {/* Row 1: Source badge + Date + Edit/Delete */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 uppercase">
                      {lead.source || 'Manuel'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {formatDateFR(lead.date || lead.createdAt)}
                    </span>
                    {lead.isDuplicate && (
                      <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                        ⚠️ Doublon
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setEditingLead(lead)}
                      title="Modifier"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-purple-600 hover:bg-purple-50 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => onDeleteLead(lead.id)}
                      title="Supprimer"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Row 2-4: Name, Phone, Ville - Adresse, Product */}
                <button
                  type="button"
                  onClick={() => setEditingLead(lead)}
                  className="block font-extrabold text-slate-900 text-xs text-left cursor-pointer"
                >
                  {lead.nom || 'Sans nom'}
                </button>
                {(() => {
                  const rets = returnsByPhone[normPhone(lead.telephone)];
                  if (!rets || rets.length === 0) return null;
                  const last = rets[0];
                  return (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                      ↩️ Déjà en retour ({rets.length}x){last?.marchandise ? ` • ${last.marchandise}` : ''}
                    </span>
                  );
                })()}
                <p className="text-xs text-slate-600 font-medium">{lead.telephone}</p>
                <p className="text-xs text-slate-700">
                  <span className="font-semibold">{lead.ville || '—'}</span>
                  {lead.adresse ? <span className="text-slate-500"> — {lead.adresse}</span> : null}
                </p>
                <p className="text-xs font-semibold text-slate-800 flex flex-wrap items-center gap-1.5">
                  <span>
                    {lead.produit || 'Produit non défini'}
                    {lead.variante ? <span className="font-normal text-slate-500"> • {lead.variante}</span> : null}
                    <span className="font-normal text-slate-500"> • x{lead.quantite || 1}</span>
                  </span>
                  {(() => {
                    const st = getStockInfo(lead.produit, lead.variante);
                    if (st === null) return null;
                    return (
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                        st <= 0 ? 'bg-rose-100 text-rose-700' : st <= 5 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                      }`}>
                        {st <= 0 ? `🔴 Dispo: ${st}` : st <= 5 ? `🟡 Dispo: ${st}` : `🟢 Dispo: ${st}`}
                      </span>
                    );
                  })()}
                </p>
                {lead.commentaire && (
                  <p className="text-[11px] text-amber-700 font-medium">💬 {lead.commentaire}</p>
                )}

                {/* Row 5: Price pill + Confirmation + Round Call/WA buttons */}
                <div className="flex items-center justify-between gap-2 pt-1.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full border border-slate-800 text-[11px] font-extrabold text-slate-900">
                      {lead.prix} DH
                    </span>
                    <a
                      href={`tel:${lead.telephone}`}
                      className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center"
                      title="Appeler"
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                    <button
                      onClick={() => openDirectWhatsApp(lead)}
                      className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
                      title="WhatsApp"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </button>
                    {smartRelanceByLeadId[lead.id]?.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openRelanceModal(lead, smartRelanceByLeadId[lead.id][0])}
                        className="px-2 py-1 rounded-lg bg-teal-600 text-white text-[10px] font-black cursor-pointer"
                      >
                        ♻️ Relancer
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={lead.transporteur || 'maberr'}
                      onChange={(e) => onUpdateLead(lead.id, { transporteur: e.target.value })}
                      className={`text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer outline-none ${
                        lead.transporteur === 'forcelog'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      <option value="maberr">Maberr</option>
                      <option value="forcelog">Forcelog</option>
                    </select>
                    <ConfirmationBadge
                      status={lead.confirmation}
                      onChange={(newStatus) => onUpdateLead(lead.id, { confirmation: newStatus })}
                    />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4">Ville</th>
                <th className="py-3 px-4">Adresse</th>
                <th className="py-3 px-4">Commentaire</th>
                <th className="py-3 px-4">Téléphone / Contact</th>
                <th className="py-3 px-4">Produit & Variantes</th>
                <th className="py-3 px-4">Prix (DH)</th>
                <th className="py-3 px-4">Source / Agent</th>
                <th className="py-3 px-4">Statut Confirmation</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan="11" className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 text-slate-300 mx-auto mb-2 opacity-60" />
                    Aucun lead ne correspond aux critères sélectionnés.
                  </td>
                </tr>
              ) : (
                filteredLeads.map((lead) => {
                  const isConverted = lead.confirmation === 'Converti';
                  const isAnnule = lead.confirmation === 'Annuler';

                  return (
                    <tr
                      key={lead.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isAnnule ? 'bg-rose-50/20' : isConverted ? 'bg-emerald-50/20' : ''
                      }`}
                    >
                      {/* Date */}
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap font-mono text-[11px]">
                        {formatDateFR(lead.date || lead.createdAt)}
                      </td>

                      {/* Client */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setEditingLead(lead)}
                            className="font-extrabold text-slate-900 hover:text-purple-700 text-xs text-left cursor-pointer transition-colors"
                            title="Modifier la fiche du lead"
                          >
                            {lead.nom || 'Sans nom'}
                          </button>
                          {lead.isDuplicate && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[9px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded shadow-2xs cursor-help"
                              title={lead.duplicateReason || "Doublon détecté sous 48h"}
                            >
                              ⚠️ Doublon 48h
                            </span>
                          )}
                          {(() => {
                            const rets = returnsByPhone[normPhone(lead.telephone)];
                            if (!rets || rets.length === 0) return null;
                            const last = rets[0];
                            return (
                              <span
                                className="inline-flex items-center gap-0.5 text-[9px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded shadow-2xs cursor-help"
                                title={`Client déjà en retour (${rets.length}x) — dernier: ${last?.date || ''} (${last?.marchandise || ''} ${last?.variante || ''})`}
                              >
                                ↩️ Retour ({rets.length}x)
                              </span>
                            );
                          })()}
                        </div>
                      </td>

                      {/* Ville */}
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-xs font-medium">
                          📍 {lead.ville || '—'}
                        </span>
                      </td>

                      {/* Adresse */}
                      <td className="py-3 px-4 text-slate-500 max-w-[180px]">
                        <p className="text-[11px] truncate" title={lead.adresse || ''}>
                          {lead.adresse || '—'}
                        </p>
                      </td>

                      {/* Commentaire */}
                      <td className="py-3 px-4 text-amber-700 max-w-[180px]">
                        <p className="text-[11px] truncate font-medium" title={lead.commentaire || ''}>
                          {lead.commentaire ? `💬 ${lead.commentaire}` : '—'}
                        </p>
                      </td>

                      {/* Phone & Direct Contact */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="font-mono font-bold text-slate-800 text-xs">
                            {lead.telephone}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {/* Direct Phone Call */}
                            <a
                              href={`tel:${lead.telephone}`}
                              title="Appeler directement"
                              className="w-6 h-6 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 flex items-center justify-center transition-colors"
                            >
                              <Phone className="w-3 h-3" />
                            </a>
                            {/* Direct WhatsApp Message */}
                            <button
                              onClick={() => openDirectWhatsApp(lead)}
                              title="Envoyer message WhatsApp en Darija"
                              className="w-6 h-6 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3" />
                            </button>
                            {/* Green API Auto Bot Modal */}
                            <button
                              onClick={() => onOpenWhatsAppModal(lead)}
                              title="Envoyer un rappel automatique Green API"
                              className="w-6 h-6 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-600 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Bot className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Product */}
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{lead.produit || 'Produit non défini'}</p>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                          {lead.variante && (
                            <span className="bg-slate-100 px-1.5 py-0.2 rounded font-medium text-slate-700">
                              {lead.variante}
                            </span>
                          )}
                          <span className="font-bold text-slate-700">x{lead.quantite || 1}</span>
                        </div>
                        {/* Live Stock Vendable Badge */}
                        {(() => {
                          const stock = getStockInfo(lead.produit, lead.variante);
                          if (stock === null) return null;
                          if (stock <= 0) {
                            return (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded-md mt-1">
                                🔴 Rupture (0 dispo)
                              </span>
                            );
                          }
                          if (stock <= 5) {
                            return (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md mt-1">
                                🟡 Stock Faible ({stock} dispo)
                              </span>
                            );
                          }
                          return (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md mt-1">
                              🟢 En Stock ({stock} dispo)
                            </span>
                          );
                        })()}
                      </td>

                      {/* Price */}
                      <td className="py-3 px-4 font-black text-slate-900 text-sm whitespace-nowrap">
                        {lead.prix} <span className="text-xs font-normal text-slate-500">DH</span>
                      </td>

                      {/* Source & Agent & Transporteur */}
                      <td className="py-3 px-4 whitespace-nowrap space-y-1">
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {lead.source || 'WhatsApp'}
                        </span>
                        <div>
                          <select
                            value={lead.transporteur || 'maberr'}
                            onChange={(e) => onUpdateLead(lead.id, { transporteur: e.target.value })}
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border cursor-pointer outline-none ${
                              lead.transporteur === 'forcelog'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            <option value="maberr">🔴 Maberr</option>
                            <option value="forcelog">🔵 Forcelog</option>
                          </select>
                        </div>
                      </td>

                      {/* Confirmation Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <ConfirmationBadge
                          status={lead.confirmation}
                          onChange={(newStatus) => onUpdateLead(lead.id, { confirmation: newStatus })}
                        />
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* ♻️ Smart Relance 1-Click Button */}
                          {smartRelanceByLeadId[lead.id]?.length > 0 && (
                            <button
                              type="button"
                              onClick={() => openRelanceModal(lead, smartRelanceByLeadId[lead.id][0])}
                              title={`Colis ${smartRelanceByLeadId[lead.id][0].codeSuivi} déjà en agence à ${smartRelanceByLeadId[lead.id][0].ville} (${smartRelanceByLeadId[lead.id][0].statutLabel})`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[10px] font-black shadow-xs cursor-pointer transition-colors"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Relancer {smartRelanceByLeadId[lead.id][0].codeSuivi}</span>
                            </button>
                          )}

                          {/* Edit Lead Form Button */}
                          <button
                            onClick={() => setEditingLead(lead)}
                            title="Ouvrir / Modifier la fiche lead"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete Button */}
                          <button
                            onClick={() => onDeleteLead(lead.id)}
                            title="Supprimer ce lead"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Lead Form Modal */}
      <EditLeadModal
        lead={editingLead}
        onClose={() => setEditingLead(null)}
        onSave={onUpdateLead}
        inventory={inventory}
        cities={cities}
        team={team}
      />

      {/* ♻️ SMART RELANCE CONFIRMATION MODAL */}
      {relanceTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-5 bg-gradient-to-r from-teal-600 to-emerald-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <RotateCcw className="w-5 h-5" />
                <div>
                  <h3 className="font-black text-base">♻️ Smart Relance — Réaffecter Colis en Agence</h3>
                  <p className="text-[11px] text-emerald-100">Économisez les frais de retour • 0 stock redéduit</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRelanceTarget(null)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* Matched Agency Parcel Box */}
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-teal-900 text-sm font-mono">
                    📦 {relanceTarget.order.codeSuivi}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                    relanceTarget.order.transporteur === 'forcelog'
                      ? 'bg-indigo-100 text-indigo-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}>
                    {relanceTarget.order.transporteur === 'forcelog' ? '🔵 Forcelog' : '🔴 Maberr'}
                  </span>
                </div>
                <div className="text-slate-700 font-semibold">
                  {relanceTarget.order.marchandise} • <strong>{relanceTarget.order.variante || 'Standard'}</strong> • 📍 {relanceTarget.order.ville}
                </div>
                <div className="text-[11px] text-slate-500">
                  Statut actuel : <strong>{relanceTarget.order.statutLabel || relanceTarget.order.statut}</strong> • Ancien client : {relanceTarget.order.destinataire}
                </div>
                {smartRelanceByLeadId[relanceTarget.lead.id]?.length > 1 && (
                  <div className="pt-1.5">
                    <label className="text-[10px] font-bold text-teal-800 block mb-1">Choisir un autre colis disponible ({smartRelanceByLeadId[relanceTarget.lead.id].length}) :</label>
                    <select
                      value={relanceTarget.order.id}
                      onChange={e => {
                        const found = smartRelanceByLeadId[relanceTarget.lead.id].find(o => o.id === e.target.value);
                        if (found) setRelanceTarget({ lead: relanceTarget.lead, order: found });
                      }}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-teal-300 bg-white text-xs font-bold"
                    >
                      {smartRelanceByLeadId[relanceTarget.lead.id].map(o => (
                        <option key={o.id} value={o.id}>
                          {o.codeSuivi} ({o.transporteur === 'forcelog' ? 'Forcelog' : 'Maberr'}) — {o.statutLabel || o.statut}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* New Client Details */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nouveau Client</label>
                  <input
                    type="text"
                    value={relanceForm.nom}
                    onChange={e => setRelanceForm({ ...relanceForm, nom: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Téléphone</label>
                  <input
                    type="text"
                    value={relanceForm.telephone}
                    onChange={e => setRelanceForm({ ...relanceForm, telephone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Ville</label>
                  <input
                    type="text"
                    value={relanceForm.ville}
                    onChange={e => setRelanceForm({ ...relanceForm, ville: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Prix COD (DH)</label>
                  <input
                    type="number"
                    value={relanceForm.prix}
                    onChange={e => setRelanceForm({ ...relanceForm, prix: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-black text-emerald-700"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Nouvelle Adresse</label>
                  <input
                    type="text"
                    value={relanceForm.adresse}
                    onChange={e => setRelanceForm({ ...relanceForm, adresse: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold"
                  />
                </div>
              </div>

              {relanceError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-bold">
                  {relanceError}
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRelanceTarget(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer hover:bg-slate-100"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={executingRelance}
                onClick={handleConfirmSmartRelance}
                className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs shadow-sm cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${executingRelance ? 'animate-spin' : ''}`} />
                <span>{executingRelance ? 'Relance en cours...' : '✅ Confirmer la Smart Relance'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default LeadsTab;

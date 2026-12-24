import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  Search,
  Phone,
  MessageCircle,
  Eye,
  Crown,
  Star,
  Sparkles,
  TrendingUp,
  ShoppingBag,
  Calendar,
  Download,
  X,
  ShieldAlert,
  ShieldCheck,
  UserX,
  AlertTriangle
} from 'lucide-react';
import { exportClientsToCSV } from '../utils/exportUtils';
import { ScoreBadge } from './ScoreBadge';
import { BlacklistModal } from './BlacklistModal';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, getOrderCandidateDates } from '../utils/dateUtils';
import * as api from '../api';

export function CrmTab({ orders = [], onOpenWhatsApp }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [historyClient, setHistoryClient] = useState(null);
  const [sortBy, setSortBy] = useState('orders');
  const [segment, setSegment] = useState('all');
  const [blacklist, setBlacklist] = useState([]);
  const [isBlacklistModalOpen, setIsBlacklistModalOpen] = useState(false);

  const loadBlacklist = async () => {
    try {
      const res = await api.fetchBlacklist();
      if (res.success) setBlacklist(res.data || []);
    } catch (e) {
      console.error('Error loading blacklist:', e);
    }
  };

  useEffect(() => {
    loadBlacklist();
  }, []);

  const handleAddBlacklist = async (entry) => {
    try {
      const res = await api.addToBlacklist(entry);
      if (res.success) {
        setBlacklist(prev => [res.data, ...prev]);
      }
    } catch (e) {
      console.error('Error adding blacklist:', e);
    }
  };

  const handleDeleteBlacklist = async (id) => {
    try {
      const res = await api.deleteFromBlacklist(id);
      if (res.success) {
        setBlacklist(prev => prev.filter(b => b.id !== id && b.telephone !== id));
      }
    } catch (e) {
      console.error('Error deleting blacklist:', e);
    }
  };

  const handleBlockClient = async (client) => {
    const motif = prompt(`Bloquer ${client.nom} (${client.telephone}) dans la Blacklist ? Motif :`, 'Refus systématique ou faux numéro');
    if (motif !== null) {
      await handleAddBlacklist({
        nom: client.nom,
        telephone: client.telephone,
        motif: motif || 'Client bloqué manuellement'
      });
    }
  };

  // ── Helpers: phone normalization & order classification ──
  const normPhone = (p) => {
    let d = String(p || '').replace(/\D/g, '');
    if (d.startsWith('00212')) d = d.slice(5);
    else if (d.startsWith('212') && d.length >= 12) d = d.slice(3);
    if (d.length === 9 && /^[5-7]/.test(d)) d = '0' + d;
    return d;
  };

  const classifyOrder = (o) => {
    const s = `${o.statut || ''} ${o.statutLabel || ''}`.toLowerCase();
    if (s.includes('delivered') || s.includes('livré') || s.includes('livre')) return 'delivered';
    if (s.includes('return') || s.includes('retour') || s.includes('recu_par_client') || s.includes('reçu par client') || s.includes('refus')) return 'returned';
    if (s.includes('cancel') || s.includes('annul') || String(o.confirmation || '').toLowerCase().includes('annul')) return 'canceled';
    return 'pending';
  };

  const orderTime = (o) => {
    const d = String(o.date || '');
    const m = d.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
    const iso = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : d.slice(0, 10);
    const t = new Date(iso || o.createdAt).getTime();
    return isNaN(t) ? new Date(o.createdAt || 0).getTime() : t;
  };

  const buildProfile = (base, clientOrders, blEntry) => {
    let delivered = 0, returned = 0, canceled = 0, pending = 0, totalValue = 0, deliveredValue = 0, last = 0;
    clientOrders.forEach(o => {
      const k = classifyOrder(o);
      const v = Number(o.montantCOD || o.prix) || 0;
      totalValue += v;
      if (k === 'delivered') { delivered++; deliveredValue += v; }
      else if (k === 'returned') returned++;
      else if (k === 'canceled') canceled++;
      else pending++;
      const t = orderTime(o);
      if (t > last) last = t;
    });
    const nb = clientOrders.length;
    const finished = delivered + returned;
    const deliveryRate = finished > 0 ? Math.round((delivered / finished) * 100) : null;

    let score, level, scoreLabel;
    if (blEntry) {
      score = 0; level = 'BLACKLIST'; scoreLabel = '⛔ Blacklisté';
    } else if (delivered >= 2 && returned === 0) {
      score = 98; level = 'VIP_SAFE'; scoreLabel = `🏆 VIP Fiable (${delivered} livrées)`;
    } else if (finished > 0) {
      score = Math.round(15 + (delivered / finished) * 80);
      if (delivered === 0) { level = 'HIGH_RISK'; scoreLabel = `🚫 N'a jamais récupéré (${returned} retour${returned > 1 ? 's' : ''})`; }
      else if (deliveryRate >= 80) { level = 'SAFE'; scoreLabel = `🟢 Fiable (${delivered}/${finished} livrées)`; }
      else if (deliveryRate >= 50) { level = 'MEDIUM_RISK'; scoreLabel = `🟡 Moyen (${delivered}/${finished} livrées)`; }
      else { level = 'HIGH_RISK'; scoreLabel = `⚠️ Risque élevé (${returned} retours)`; }
    } else if (canceled >= 2) {
      score = 40; level = 'MEDIUM_RISK'; scoreLabel = `🟡 Attention (${canceled} annulations)`;
    } else {
      score = 70; level = 'NEW'; scoreLabel = '🆕 Nouveau / en cours';
    }

    return {
      ...base,
      orders: [...clientOrders].sort((a, b) => orderTime(b) - orderTime(a)),
      nbCommandes: nb,
      totalValue,
      deliveredValue,
      deliveredCount: delivered,
      returnedCount: returned,
      canceledCount: canceled,
      pendingCount: pending,
      deliveryRate,
      lastOrderTime: last,
      lastOrderDate: last ? new Date(last).toISOString().slice(0, 10) : null,
      panierMoyen: nb > 0 ? Math.round(totalValue / nb) : 0,
      statut: nb >= 4 ? 'VIP' : nb >= 2 ? 'Régulier' : 'Nouveau',
      scoreData: {
        score,
        level,
        label: scoreLabel,
        isBlacklisted: Boolean(blEntry),
        motif: blEntry?.motif || '',
        stats: { total: nb, delivered, returned, canceled }
      }
    };
  };

  const blacklistSet = useMemo(() => {
    const m = {};
    blacklist.forEach(b => { m[normPhone(b.telephone)] = b; });
    return m;
  }, [blacklist]);

  // Group orders by client (normalized phone)
  const clientGroups = useMemo(() => {
    const map = {};
    orders.forEach(order => {
      const phone = normPhone(order.telephone);
      if (!phone) return;
      if (!map[phone]) {
        map[phone] = { id: phone, nom: order.destinataire || 'Inconnu', telephone: phone, ville: order.ville || '', orders: [] };
      }
      map[phone].orders.push(order);
    });
    return Object.values(map);
  }, [orders]);

  const clients = useMemo(
    () => clientGroups.map(c => buildProfile(c, c.orders, blacklistSet[c.telephone])),
    [clientGroups, blacklistSet]
  );

  // Date filter (recompute stats on filtered orders)
  const dateFilteredClients = useMemo(() => {
    if (dateFilter === 'all' && !exactDate && !customStart) return clients;
    return clientGroups.map(c => {
      const filteredOrders = filterByDate(c.orders, dateFilter, exactDate, customStart, customEnd, getOrderCandidateDates);
      if (filteredOrders.length === 0) return null;
      return buildProfile(c, filteredOrders, blacklistSet[c.telephone]);
    }).filter(Boolean);
  }, [clients, clientGroups, blacklistSet, dateFilter, exactDate, customStart, customEnd]);

  // Segments
  const SEGMENTS = [
    { id: 'all', label: 'Tous', test: () => true },
    { id: 'repeat', label: '🔁 2+ commandes', test: c => c.nbCommandes >= 2 },
    { id: 'loyal', label: '🏆 Fidèles (2+ livrées)', test: c => c.deliveredCount >= 2 },
    { id: 'repeat_never', label: "🚫 2+ cmd & jamais récupéré", test: c => c.nbCommandes >= 2 && c.deliveredCount === 0 && c.returnedCount >= 1 },
    { id: 'returned', label: "↩️ N'a pas récupéré (≥1 retour)", test: c => c.returnedCount >= 1 },
    { id: 'delivered', label: '✅ A récupéré (≥1 livrée)', test: c => c.deliveredCount >= 1 },
    { id: 'single', label: '1️⃣ 1 seule commande', test: c => c.nbCommandes === 1 },
    { id: 'risk', label: '⚠️ Risque / Blacklist', test: c => c.scoreData.isBlacklisted || c.scoreData.level === 'HIGH_RISK' },
  ];

  const segmentCounts = useMemo(() => {
    const counts = {};
    SEGMENTS.forEach(s => { counts[s.id] = dateFilteredClients.filter(s.test).length; });
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilteredClients]);

  // Search + Segment + Sort
  const filteredClients = useMemo(() => {
    const seg = SEGMENTS.find(s => s.id === segment) || SEGMENTS[0];
    let result = dateFilteredClients.filter(seg.test);
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      result = result.filter(c =>
        String(c.nom).toLowerCase().includes(q) ||
        c.telephone.includes(q.replace(/\D/g, '') || q) ||
        String(c.ville).toLowerCase().includes(q)
      );
    }
    result = [...result];
    if (sortBy === 'orders') result.sort((a, b) => b.nbCommandes - a.nbCommandes || b.deliveredCount - a.deliveredCount);
    else if (sortBy === 'delivered') result.sort((a, b) => b.deliveredCount - a.deliveredCount);
    else if (sortBy === 'returned') result.sort((a, b) => b.returnedCount - a.returnedCount);
    else if (sortBy === 'value') result.sort((a, b) => b.totalValue - a.totalValue);
    else if (sortBy === 'risk') result.sort((a, b) => a.scoreData.score - b.scoreData.score);
    else if (sortBy === 'score') result.sort((a, b) => b.scoreData.score - a.scoreData.score);
    else if (sortBy === 'recent') result.sort((a, b) => b.lastOrderTime - a.lastOrderTime);
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilteredClients, searchTerm, sortBy, segment]);

  // KPIs
  const totalClients = filteredClients.length;
  const avgOrders = totalClients > 0 ? (filteredClients.reduce((s, c) => s + c.nbCommandes, 0) / totalClients).toFixed(1) : '0';
  const avgBasket = totalClients > 0 ? Math.round(filteredClients.reduce((s, c) => s + c.panierMoyen, 0) / totalClients) : 0;
  const highRiskCount = filteredClients.filter(c => c.scoreData?.isBlacklisted || c.scoreData?.level === 'HIGH_RISK').length;
  const fidelityRate = totalClients > 0 ? Math.round((filteredClients.filter(c => c.nbCommandes >= 2).length / totalClients) * 100) : 0;

  const statusBadge = (statut) => {
    if (statut === 'VIP') return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">
        <Crown className="w-3 h-3" /> VIP
      </span>
    );
    if (statut === 'Régulier') return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200">
        <Star className="w-3 h-3" /> Régulier
      </span>
    );
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
        <Sparkles className="w-3 h-3" /> Nouveau
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-violet-600" />
            CRM Clients & Anti-Fraude
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-violet-100 text-violet-800">
              {totalClients} client{totalClients > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Historique achats, score de confiance client & protection contre les faux numéros / retours
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsBlacklistModalOpen(true)}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4 text-rose-600" />
            <span>🛡️ Gérer Blacklist ({blacklist.length})</span>
          </button>

          <button
            onClick={() => exportClientsToCSV(orders)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export Clients CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Clients</span>
          <p className="text-2xl font-black text-slate-900 mt-1">{totalClients}</p>
          <span className="text-[11px] text-slate-500">{filteredClients.filter(c => c.statut === 'VIP').length} VIP</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Cmd / Client</span>
          <p className="text-2xl font-black text-blue-600 mt-1">{avgOrders}</p>
          <span className="text-[11px] text-slate-500">Moyenne commandes</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Panier Moyen</span>
          <p className="text-2xl font-black text-emerald-600 mt-1">{avgBasket} DH</p>
          <span className="text-[11px] text-slate-500">Par commande</span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-500" /> Risque / Bloqués
          </span>
          <p className="text-2xl font-black text-rose-600 mt-1">{highRiskCount}</p>
          <span className="text-[11px] text-rose-500 font-medium">{blacklist.length} dans Blacklist</span>
        </div>
      </div>

      {/* Date Filter + Search + Sort */}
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
          activeCount={filteredClients.length}
          label="Filtrer les clients par date :"
        />

        {/* Search + Sort */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Rechercher client par nom, téléphone ou ville..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
            />
          </div>
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white text-slate-700 cursor-pointer"
          >
            <option value="orders">Trier: Plus de commandes</option>
            <option value="delivered">Trier: Plus de livrées</option>
            <option value="returned">Trier: Plus de retours</option>
            <option value="score">Trier: Meilleur score</option>
            <option value="value">Trier: Plus grande valeur</option>
            <option value="risk">Trier: Plus risqué (Anti-fraude)</option>
            <option value="recent">Trier: Plus récent</option>
          </select>
        </div>

        {/* Segment chips */}
        <div className="flex flex-wrap gap-2">
          {SEGMENTS.map(s => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSegment(s.id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                segment === s.id
                  ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {s.label} <span className={segment === s.id ? 'text-violet-100' : 'text-slate-400'}>({segmentCounts[s.id] || 0})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Clients Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4">Score Confiance</th>
                <th className="py-3 px-4">Ville</th>
                <th className="py-3 px-4 text-center">Commandes</th>
                <th className="py-3 px-4 text-center">Livrées</th>
                <th className="py-3 px-4 text-center">Retours</th>
                <th className="py-3 px-4 text-center">Taux</th>
                <th className="py-3 px-4">Valeur Totale</th>
                <th className="py-3 px-4">Dernière Cmd</th>
                <th className="py-3 px-4">Fidélité</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-8 text-center text-slate-400">
                    Aucun client trouvé.
                  </td>
                </tr>
              ) : (
                filteredClients.map(client => (
                  <tr key={client.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* Client Name & Phone */}
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-900">{client.nom}</p>
                      <p className="text-[11px] text-slate-500 font-mono">{client.telephone}</p>
                    </td>

                    {/* Trust Score & Anti-Fraud */}
                    <td className="py-3 px-4">
                      <ScoreBadge scoreData={client.scoreData} />
                    </td>

                    {/* Ville */}
                    <td className="py-3 px-4">
                      <span className="text-slate-700">📍 {client.ville || '—'}</span>
                    </td>

                    {/* Nb Commandes */}
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <span className={`font-mono font-extrabold text-sm px-2.5 py-1 rounded-lg ${
                          client.nbCommandes >= 4 ? 'bg-amber-100 text-amber-800'
                          : client.nbCommandes >= 2 ? 'bg-blue-50 text-blue-700'
                          : 'bg-slate-100 text-slate-700'
                        }`}>
                          {client.nbCommandes}
                        </span>
                      </div>
                    </td>

                    {/* Livrées */}
                    <td className="py-3 px-4 text-center">
                      <span className={`font-mono font-bold px-2 py-1 rounded-lg ${client.deliveredCount > 0 ? 'bg-emerald-50 text-emerald-700' : 'text-slate-300'}`}>
                        {client.deliveredCount}
                      </span>
                    </td>

                    {/* Retours */}
                    <td className="py-3 px-4 text-center">
                      <span className={`font-mono font-bold px-2 py-1 rounded-lg ${client.returnedCount > 0 ? 'bg-rose-50 text-rose-700' : 'text-slate-300'}`}>
                        {client.returnedCount}
                      </span>
                    </td>

                    {/* Taux de livraison */}
                    <td className="py-3 px-4 text-center">
                      {client.deliveryRate === null ? (
                        <span className="text-slate-300">—</span>
                      ) : (
                        <span className={`font-bold ${client.deliveryRate >= 80 ? 'text-emerald-600' : client.deliveryRate >= 50 ? 'text-amber-600' : 'text-rose-600'}`}>
                          {client.deliveryRate}%
                        </span>
                      )}
                    </td>

                    {/* Valeur Totale */}
                    <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                      {client.totalValue.toLocaleString()} <span className="text-xs font-normal text-slate-500">DH</span>
                    </td>

                    {/* Dernière commande */}
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap font-mono text-[11px]">
                      {client.lastOrderDate ? client.lastOrderDate.split('-').reverse().join('/') : '—'}
                    </td>

                    {/* Fidélité Badge */}
                    <td className="py-3 px-4">{statusBadge(client.statut)}</td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={`https://wa.me/212${String(client.telephone).replace(/^0/, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="WhatsApp"
                          className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={`tel:${client.telephone}`}
                          title="Appeler"
                          className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 cursor-pointer"
                        >
                          <Phone className="w-3.5 h-3.5" />
                        </a>
                        <button
                          onClick={() => setHistoryClient(client)}
                          title="Voir historique commandes"
                          className="p-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-600 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleBlockClient(client)}
                          title={client.scoreData?.isBlacklisted ? 'Déjà dans la Blacklist' : 'Ajouter à la Blacklist'}
                          className={`p-1.5 rounded-lg cursor-pointer ${
                            client.scoreData?.isBlacklisted
                              ? 'bg-rose-100 text-rose-800'
                              : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                          }`}
                        >
                          <UserX className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* History Modal */}
      {historyClient && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4 text-violet-600" />
                  Historique — {historyClient.nom}
                </h3>
                <p className="text-xs text-slate-500">
                  {historyClient.telephone} • {historyClient.ville} • {historyClient.nbCommandes} commande{historyClient.nbCommandes > 1 ? 's' : ''}
                </p>
              </div>
              <button
                onClick={() => setHistoryClient(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                {statusBadge(historyClient.statut)}
                <ScoreBadge scoreData={historyClient.scoreData} />
              </div>
              <span className="font-bold text-slate-700">
                Total: {historyClient.totalValue.toLocaleString()} DH
              </span>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-2">
              {historyClient.orders.map((order, idx) => {
                const kind = classifyOrder(order);
                const isDelivered = kind === 'delivered';
                const isReturned = kind === 'returned';
                return (
                  <div key={idx} className={`p-3 rounded-xl border text-xs ${
                    isDelivered ? 'bg-emerald-50/40 border-emerald-200'
                    : isReturned ? 'bg-rose-50/40 border-rose-200'
                    : 'bg-slate-50 border-slate-200'
                  }`}>
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-bold text-slate-900">{order.marchandise}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {order.codeSuivi || '—'} • {order.date || order.createdAt?.split('T')[0] || '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-black text-slate-900">{order.prix || order.montantCOD} DH</p>
                        <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          isDelivered ? 'bg-emerald-100 text-emerald-800'
                          : isReturned ? 'bg-rose-100 text-rose-800'
                          : 'bg-blue-50 text-blue-700'
                        }`}>
                          {order.statutLabel || order.confirmation || 'En cours'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              onClick={() => setHistoryClient(null)}
              className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Blacklist Management Modal */}
      <BlacklistModal
        isOpen={isBlacklistModalOpen}
        onClose={() => setIsBlacklistModalOpen(false)}
        blacklist={blacklist}
        onAdd={handleAddBlacklist}
        onDelete={handleDeleteBlacklist}
      />
    </div>
  );
}

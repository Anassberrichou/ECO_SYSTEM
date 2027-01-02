import React, { useState, useMemo } from 'react';
import {
  Search,
  Send,
  RefreshCw,
  Plus,
  Phone,
  MessageCircle,
  Truck,
  Package,
  Trash2,
  ExternalLink,
  History,
  Copy,
  Check,
  Download,
  Printer,
  Calendar,
  CheckCircle2,
  Clock,
  RotateCcw,
  DollarSign,
  CheckSquare,
  Square,
  Sparkles,
  ChevronRight
} from 'lucide-react';
import { exportOrdersToCSV } from '../utils/exportUtils';
import { StatusBadge, ConfirmationBadge } from './StatusBadge';
import { DeliverySlipModal } from './DeliverySlipModal';
import { DateFilterBar } from './DateFilterBar';
import { createForcelogPickup, createMaberrDeliveryNote } from '../api';
import { filterByDate, getOrderCandidateDates, formatDateFR, parseDateOrCreatedAtToTime } from '../utils/dateUtils';

function formatDateTimeDisplay(dateVal) {
  if (!dateVal) return '-';
  const str = String(dateVal).trim();
  const d = new Date(str);
  if (isNaN(d.getTime())) return str;
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss}`;
}

function getOrderTrackingSteps(order) {
  if (!order) return [];
  if (Array.isArray(order.trackingHistory) && order.trackingHistory.length > 0) {
    return order.trackingHistory;
  }
  return [
    {
      status: order.statut || 'NEW_PARCEL',
      label: order.statutLabel || 'En Attente',
      date: order.date || order.createdAt || new Date().toISOString(),
      info: order.commentaire || ''
    }
  ];
}

export function OrdersTab({
  orders,
  onUpdateOrder,
  onDeleteOrder,
  onSendToMaberr,
  onSyncOrder,
  onBulkSendMaberr,
  onSyncAll,
  onOpenNewOrderModal,
  sendingMaberr,
  syncing,
  currentUser,
  onShowToast,
  onRefreshData
}) {
  const [creatingBon, setCreatingBon] = useState(null); // 'maberr' | 'forcelog' | null
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterCarrier, setFilterCarrier] = useState('ALL');
  const [copiedCode, setCopiedCode] = useState(null);
  const [selectedOrderHistory, setSelectedOrderHistory] = useState(null);
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [slipOrder, setSlipOrder] = useState(null);

  // Multi-selection state
  const [selectedOrderIds, setSelectedOrderIds] = useState(new Set());

  // Copy tracking code helper
  const handleCopy = (code) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1500);
  };

  // Filter orders
  const statusAndSearchFiltered = useMemo(() => {
    return orders.filter((order) => {
      const term = searchTerm.toLowerCase();
      const matchesSearch =
        order.codeSuivi?.toLowerCase().includes(term) ||
        order.destinataire?.toLowerCase().includes(term) ||
        order.telephone?.includes(term) ||
        order.marchandise?.toLowerCase().includes(term) ||
        order.ville?.toLowerCase().includes(term);

      const status = String(order.statut || '');
      const label = String(order.statutLabel || '');

      const matchesStatus =
        filterStatus === 'ALL'
          ? true
          : filterStatus === 'WAITING'
          ? status === 'NEW_PARCEL' || label.includes('En Attente')
          : filterStatus === 'TRANSIT'
          ? (status.includes('DISTRIBUTION') || status.includes('SENT') || status.includes('PICKED_UP') || label.includes('transit') || label.includes('livraison')) && !label.includes('Livré')
          : filterStatus === 'NOANSWER'
          ? status === 'NOANSWER' || status === 'DEUX' || status === 'TROIS' || status.includes('SJ') || status.includes('SMMPDR') || label.toLowerCase().includes('réponse') || label.toLowerCase().includes('reponse')
          : filterStatus === 'POSTPONED'
          ? status === 'POSTPONED' || status === 'SMMR' || label.toLowerCase().includes('report')
          : filterStatus === 'INTERESTED'
          ? status === 'CLIENT_INTERESE' || status === 'SMMCI' || label.toLowerCase().includes('interes')
          : filterStatus === 'DELIVERED'
          ? status.includes('DELIVERED') || label.includes('Livré')
          : filterStatus === 'RETURNED'
          ? status.includes('RETURNED') || label.includes('Retourné')
          : filterStatus === 'CANCELED'
          ? status.includes('CANCELED') || label.includes('Annulé')
          : filterStatus === 'EXCHANGE'
          ? Boolean(order.echange)
          : true;

      const matchesCarrier =
        filterCarrier === 'ALL'
          ? true
          : (order.transporteur || 'maberr') === filterCarrier;

      return matchesSearch && matchesStatus && matchesCarrier;
    });
  }, [orders, searchTerm, filterStatus, filterCarrier]);

  const filteredOrders = useMemo(() => {
    return filterByDate(
      statusAndSearchFiltered,
      dateFilter,
      exactDate,
      customStart,
      customEnd,
      (o) => getOrderCandidateDates(o, filterStatus)
    ).sort((a, b) => parseDateOrCreatedAtToTime(b) - parseDateOrCreatedAtToTime(a));
  }, [statusAndSearchFiltered, dateFilter, exactDate, customStart, customEnd, filterStatus]);

  // Order Metrics for Moroccan COD Sellers
  const orderMetrics = useMemo(() => {
    const total = filteredOrders.length;
    let delivered = 0;
    let transit = 0;
    let waiting = 0;
    let returned = 0;
    let totalRevenue = 0;

    filteredOrders.forEach((o) => {
      const status = String(o.statut || '');
      const label = String(o.statutLabel || '');
      const price = parseFloat(o.prix) || 0;

      if (status.includes('DELIVERED') || label.includes('Livré')) {
        delivered++;
        totalRevenue += price;
      } else if (status.includes('RETURNED') || label.includes('Retourné')) {
        returned++;
      } else if (
        status.includes('DISTRIBUTION') ||
        status.includes('SENT') ||
        status.includes('PICKED_UP') ||
        label.includes('transit') ||
        label.includes('livraison')
      ) {
        transit++;
      } else {
        waiting++;
      }
    });

    const deliveryRate = total > 0 ? Math.round((delivered / total) * 100) : 0;
    const returnRate = total > 0 ? Math.round((returned / total) * 100) : 0;

    return {
      total,
      delivered,
      transit,
      waiting,
      returned,
      totalRevenue,
      deliveryRate,
      returnRate
    };
  }, [filteredOrders]);

  const unsentCount = orders.filter((o) => o.confirmation === 'Valider' && !o.maberrSent).length;
  const isWaitingNewParcel = (o) => {
    const st = String(o.statut || '').toUpperCase();
    const lbl = String(o.statutLabel || '');
    return o.maberrSent && o.codeSuivi && !o.importedFromSheet && (st === 'NEW_PARCEL' || lbl.includes('En Attente'));
  };
  const maberrBonCount = orders.filter((o) => (o.transporteur || 'maberr') !== 'forcelog' && isWaitingNewParcel(o)).length;
  const forcelogBonCount = orders.filter((o) => o.transporteur === 'forcelog' && isWaitingNewParcel(o)).length;

  // Toggle selection
  const handleToggleSelectAll = () => {
    if (selectedOrderIds.size === filteredOrders.length && filteredOrders.length > 0) {
      setSelectedOrderIds(new Set());
    } else {
      setSelectedOrderIds(new Set(filteredOrders.map((o) => o.id)));
    }
  };

  const handleToggleSelectOrder = (id) => {
    setSelectedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // WhatsApp quick text builder
  const openWhatsAppCustomer = (order, type = 'tracking') => {
    const phone = String(order.telephone || '').replace(/\D/g, '').replace(/^0/, '212');
    let msg = '';
    if (type === 'tracking') {
      msg = `Salam ${order.destinataire || ''}, votre commande (${order.marchandise || 'colis'}) a été expédiée via ${order.transporteur === 'forcelog' ? 'Forcelog' : 'Maberr Express'}. Votre code de suivi est: ${order.codeSuivi || ''}. Merci pour votre confiance !`;
    } else {
      msg = `Salam ${order.destinataire || ''}, nous confirmons votre commande de ${order.marchandise || ''} pour un montant de ${order.prix || 0} DH à ${order.ville || ''}. La livraison aura lieu sous 24-48h.`;
    }
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* COD Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-slate-300 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Total Expéditions</span>
            <Truck className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1">{orderMetrics.total}</p>
          <span className="text-[10px] text-slate-400 font-medium">colis dans la sélection</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-emerald-200 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Colis Livrés</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-emerald-600">{orderMetrics.delivered}</span>
            <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              {orderMetrics.deliveryRate}%
            </span>
          </div>
          <span className="text-[10px] text-emerald-600/70 font-medium">taux de livraison réussi</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-blue-200 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>En Cours / Transit</span>
            <Clock className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-black text-blue-600 mt-1">{orderMetrics.transit}</p>
          <span className="text-[10px] text-blue-600/70 font-medium">entre les mains du livreur</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-amber-200 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>À Expédier</span>
            <Send className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600 mt-1">{orderMetrics.waiting}</p>
          <span className="text-[10px] text-amber-600/70 font-medium">en attente de départ</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs col-span-2 sm:col-span-1 hover:border-rose-200 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Montant Encaissé</span>
            <DollarSign className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1">
            {orderMetrics.totalRevenue.toLocaleString()}{' '}
            <span className="text-xs font-normal text-slate-500">DH</span>
          </p>
          <span className="text-[10px] text-slate-400 font-medium">chiffre d'affaires livré</span>
        </div>
      </div>

      {/* Header & Bulk Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Gestion des Expéditions & Livraisons
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-rose-100 text-rose-800">
              {filteredOrders.length} commande{filteredOrders.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Suivi temps réel des colis (Maberr & Forcelog), synchronisation et gestion des bordereaux.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Export CSV */}
          <button
            onClick={() => exportOrdersToCSV(filteredOrders)}
            title="Exporter la liste filtrée en fichier CSV / Excel"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          {/* Bulk send to Maberr */}
          <button
            onClick={onBulkSendMaberr}
            disabled={sendingMaberr || unsentCount === 0}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-rose-600/20 transition-all cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Envoyer validées ({unsentCount})</span>
          </button>

          {/* Create Maberr Delivery Note */}
          <button
            onClick={async () => {
              if (!window.confirm(`Créer un Bon de Livraison officiel Maberr pour les ${maberrBonCount} colis "En Attente (NEW_PARCEL)" ?`)) return;
              setCreatingBon('maberr');
              try {
                const res = await createMaberrDeliveryNote();
                onShowToast?.(res.success ? 'success' : 'error', res.message || 'Erreur Bon Maberr');
                if (res.success) onRefreshData?.();
              } finally {
                setCreatingBon(null);
              }
            }}
            disabled={creatingBon === 'maberr' || maberrBonCount === 0}
            title="Regrouper tous les colis NEW_PARCEL Maberr dans un Bon de Livraison officiel"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-xs transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Package className="w-3.5 h-3.5" />
            <span>{creatingBon === 'maberr' ? '...' : `📦 Bon Maberr (${maberrBonCount})`}</span>
          </button>

          {/* Create Forcelog Pickup Note */}
          <button
            onClick={async () => {
              if (!window.confirm(`Créer un Bon de Ramassage officiel Forcelog pour les ${forcelogBonCount} colis Forcelog "En Attente (NEW_PARCEL)" ?`)) return;
              setCreatingBon('forcelog');
              try {
                const res = await createForcelogPickup();
                onShowToast?.(res.success ? 'success' : 'error', res.message || 'Erreur Bon Forcelog');
                if (res.success) onRefreshData?.();
              } finally {
                setCreatingBon(null);
              }
            }}
            disabled={creatingBon === 'forcelog' || forcelogBonCount === 0}
            title="Créer un Bon de Ramassage officiel Forcelog pour tous les colis NEW_PARCEL"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 font-bold text-xs transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Package className="w-3.5 h-3.5" />
            <span>{creatingBon === 'forcelog' ? '...' : `📦 Bon Forcelog (${forcelogBonCount})`}</span>
          </button>

          {/* Sync all */}
          <button
            onClick={onSyncAll}
            disabled={syncing}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-bold text-xs transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-rose-600' : ''}`} />
            <span>Sync Livraison</span>
          </button>

          {/* Add Order */}
          <button
            onClick={onOpenNewOrderModal}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nouvelle Commande</span>
          </button>
        </div>
      </div>

      {/* Filters and Search Toolbar */}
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
          activeCount={filteredOrders.length}
          label="Filtrer les commandes par date :"
        />

        {/* Quick status + carrier tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'ALL', label: 'Toutes' },
              { id: 'WAITING', label: '🆕 En Attente' },
              { id: 'TRANSIT', label: '🚚 En Cours / Distribution' },
              { id: 'NOANSWER', label: '📵 Pas de réponse (J1/J2/J3)' },
              { id: 'POSTPONED', label: '📅 Reporté' },
              { id: 'INTERESTED', label: '👍 Client intéressé' },
              { id: 'DELIVERED', label: '✅ Livrées' },
              { id: 'RETURNED', label: '↩️ Retours' },
              { id: 'CANCELED', label: '❌ Annulées' },
              { id: 'EXCHANGE', label: `🔄 Échanges (${orders.filter(o => o.echange).length})` }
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

          <div className="flex items-center gap-1.5">
            {[
              { id: 'ALL', label: 'Tous transporteurs' },
              { id: 'maberr', label: '🔴 Maberr' },
              { id: 'forcelog', label: '🔵 Forcelog' }
            ].map((c) => (
              <button
                key={c.id}
                onClick={() => setFilterCarrier(c.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                  filterCarrier === c.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Rechercher code de suivi, destinataire, téléphone, ville, produit..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 font-medium"
          />
        </div>
      </div>

      {/* Floating Selection Action Bar (when rows are selected) */}
      {selectedOrderIds.size > 0 && (
        <div className="bg-slate-900 text-white p-3 px-5 rounded-2xl shadow-xl flex items-center justify-between gap-4 animate-in slide-in-from-bottom-2 duration-200">
          <div className="flex items-center gap-2 text-xs font-bold">
            <span className="w-6 h-6 rounded-lg bg-rose-600 flex items-center justify-center text-xs">
              {selectedOrderIds.size}
            </span>
            <span>commande{selectedOrderIds.size > 1 ? 's' : ''} sélectionnée{selectedOrderIds.size > 1 ? 's' : ''}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const selectedList = filteredOrders.filter((o) => selectedOrderIds.has(o.id));
                exportOrdersToCSV(selectedList);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exporter sélection</span>
            </button>

            <button
              onClick={() => setSelectedOrderIds(new Set())}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              Désélectionner
            </button>
          </div>
        </div>
      )}

      {/* Orders Table (Desktop) & Cards (Mobile) */}
      <div className="md:bg-white md:rounded-2xl md:border md:border-slate-200/80 md:shadow-xs overflow-hidden">
        {/* Mobile Card View (Compact Maberr Style) */}
        <div className="md:hidden bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {filteredOrders.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs">
              <Package className="w-7 h-7 text-slate-300 mx-auto mb-1.5 opacity-60" />
              Aucune commande trouvée.
            </div>
          ) : (
            filteredOrders.map((order) => (
              <div key={order.id} className="p-3.5 space-y-1.5">
                {/* Row 1: Code + Date + History/Sync/Maberr */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-bold text-[11px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                      {order.codeSuivi || 'En attente'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {formatDateFR(order.date || order.createdAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setSelectedOrderHistory(order)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Historique de suivi"
                    >
                      <History className="w-3.5 h-3.5" />
                    </button>
                    {order.maberrSent && (
                      <button
                        onClick={() => onSyncOrder(order.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                        title="Sync Livraison"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Row 2-4: Name, Phone, Ville - Adresse, Product */}
                <p className="font-extrabold text-slate-900 text-xs">{order.destinataire}</p>
                <p className="text-xs text-slate-600 font-medium">{order.telephone}</p>
                <p className="text-xs text-slate-700">
                  <span className="font-semibold">{order.ville || '—'}</span>
                  {order.adresse ? <span className="text-slate-500"> — {order.adresse}</span> : null}
                </p>
                <p className="text-xs font-semibold text-slate-800">
                  {order.marchandise}
                  {order.variante ? <span className="font-normal text-slate-500"> • {order.variante}</span> : null}
                  <span className="font-normal text-slate-500"> • x{order.quantite || 1}</span>
                </p>
                {order.commentaire && (
                  <p className="text-[11px] text-amber-700 font-medium">💬 {order.commentaire}</p>
                )}

                {/* Row 5: Price pill + Maberr Status + Round Call/WA + Confirmation */}
                <div className="flex items-center justify-between gap-2 pt-1.5 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full border border-slate-800 text-[11px] font-extrabold text-slate-900">
                      {order.prix} DH
                    </span>
                    <StatusBadge status={order.statut} label={order.statutLabel} />
                    <a
                      href={`tel:${order.telephone}`}
                      className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center"
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                    <button
                      onClick={() => openWhatsAppCustomer(order, 'tracking')}
                      className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!order.maberrSent ? (
                      <select
                        value={order.transporteur || 'maberr'}
                        onChange={(e) => onUpdateOrder(order.id, { transporteur: e.target.value })}
                        className={`text-[11px] font-bold px-2 py-1 rounded-full border cursor-pointer outline-none ${
                          order.transporteur === 'forcelog'
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        <option value="maberr">Maberr</option>
                        <option value="forcelog">Forcelog</option>
                      </select>
                    ) : (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          order.transporteur === 'forcelog'
                            ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {order.transporteur === 'forcelog' ? 'Forcelog' : 'Maberr'}
                      </span>
                    )}
                    {!order.maberrSent && order.confirmation === 'Valider' && (
                      <button
                        onClick={() => onSendToMaberr(order.id)}
                        className={`px-2.5 py-1 rounded-full text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer ${
                          order.transporteur === 'forcelog' ? 'bg-indigo-600' : 'bg-rose-600'
                        }`}
                      >
                        <Truck className="w-3 h-3" />
                        <span>{order.transporteur === 'forcelog' ? 'Forcelog' : 'Maberr'}</span>
                      </button>
                    )}
                    <ConfirmationBadge
                      status={order.confirmation}
                      onChange={(newStatus) => onUpdateOrder(order.id, { confirmation: newStatus })}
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
                <th className="py-3 px-3 w-8">
                  <button
                    onClick={handleToggleSelectAll}
                    title="Tout sélectionner"
                    className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                  >
                    {selectedOrderIds.size === filteredOrders.length && filteredOrders.length > 0 ? (
                      <CheckSquare className="w-4 h-4 text-rose-600" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>
                </th>
                <th className="py-3 px-4">Code Suivi</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Destinataire & Adresse</th>
                <th className="py-3 px-4">Téléphone / WhatsApp</th>
                <th className="py-3 px-4">Marchandise</th>
                <th className="py-3 px-4">Prix (DH)</th>
                <th className="py-3 px-4">Statut Livraison</th>
                <th className="py-3 px-4">Confirmation</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-slate-400">
                    <Truck className="w-8 h-8 text-slate-300 mx-auto mb-2 opacity-60" />
                    Aucune commande trouvée avec les filtres sélectionnés.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => {
                  const isDelivered =
                    order.statut?.includes('DELIVERED') || order.statutLabel?.includes('Livré');
                  const isReturned =
                    order.statut?.includes('RETURNED') || order.statutLabel?.includes('Retourné');
                  const isSelected = selectedOrderIds.has(order.id);

                  return (
                    <tr
                      key={order.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isSelected
                          ? 'bg-rose-50/40'
                          : isDelivered
                          ? 'bg-emerald-50/20'
                          : isReturned
                          ? 'bg-rose-50/20'
                          : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-3">
                        <button
                          onClick={() => handleToggleSelectOrder(order.id)}
                          className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-rose-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>

                      {/* Tracking Code */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-black text-slate-900 bg-slate-100 px-2 py-0.5 rounded text-xs border border-slate-200">
                            {order.codeSuivi || '---'}
                          </span>
                          {order.codeSuivi && (
                            <button
                              onClick={() => handleCopy(order.codeSuivi)}
                              title="Copier le code de suivi"
                              className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer p-0.5"
                            >
                              {copiedCode === order.codeSuivi ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Date */}
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap font-mono text-[11px]">
                        {formatDateFR(order.date || order.createdAt)}
                      </td>

                      {/* Destinataire & City & Address */}
                      <td className="py-3 px-4">
                        <p className="font-extrabold text-slate-900">{order.destinataire}</p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1 font-medium mt-0.5">
                          📍 {order.ville}
                        </p>
                        {order.adresse && (
                          <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px]" title={order.adresse}>
                            {order.adresse}
                          </p>
                        )}
                      </td>

                      {/* Phone & Quick WhatsApp */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-slate-800">{order.telephone}</span>
                          <a
                            href={`tel:${order.telephone}`}
                            title="Appeler le client"
                            className="w-6 h-6 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 flex items-center justify-center transition-colors"
                          >
                            <Phone className="w-3 h-3" />
                          </a>
                          <button
                            onClick={() => openWhatsAppCustomer(order, 'tracking')}
                            title="Envoyer message suivi WhatsApp"
                            className="w-6 h-6 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <MessageCircle className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      {/* Product */}
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{order.marchandise}</p>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                          {order.variante && (
                            <span className="bg-slate-100 px-1.5 py-0.2 rounded font-medium text-slate-700">
                              {order.variante}
                            </span>
                          )}
                          <span className="font-bold text-slate-700">x{order.quantite || 1}</span>
                        </div>
                        {order.commentaire && (
                          <p className="text-[11px] text-amber-700 font-medium mt-0.5 truncate max-w-[180px]" title={order.commentaire}>
                            💬 {order.commentaire}
                          </p>
                        )}
                      </td>

                      {/* Price */}
                      <td className="py-3 px-4 font-black text-slate-900 text-sm whitespace-nowrap">
                        {order.prix} <span className="text-xs font-normal text-slate-500">DH</span>
                      </td>

                      {/* Maberr Delivery Status Badge */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <StatusBadge
                            status={order.statut}
                            label={order.statutLabel}
                          />
                          <button
                            onClick={() => setSelectedOrderHistory(order)}
                            title="Détails du suivi & historique"
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <History className="w-4 h-4" />
                          </button>
                        </div>
                      </td>

                      {/* Confirmation Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <ConfirmationBadge
                          status={order.confirmation}
                          onChange={(newStatus) => onUpdateOrder(order.id, { confirmation: newStatus })}
                        />
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Carrier selector / badge */}
                          {!order.maberrSent ? (
                            <select
                              value={order.transporteur || 'maberr'}
                              onChange={(e) => onUpdateOrder(order.id, { transporteur: e.target.value })}
                              title="Choisir la société de livraison"
                              className={`text-[11px] font-bold px-2 py-1 rounded-lg border cursor-pointer outline-none ${
                                order.transporteur === 'forcelog'
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              <option value="maberr">🔴 Maberr</option>
                              <option value="forcelog">🔵 Forcelog</option>
                            </select>
                          ) : (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                order.transporteur === 'forcelog'
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {order.transporteur === 'forcelog' ? '🔵 Forcelog' : '🔴 Maberr'}
                            </span>
                          )}

                          {/* Send to Carrier button if not yet sent */}
                          {!order.maberrSent && order.confirmation === 'Valider' && (
                            <button
                              onClick={() => onSendToMaberr(order.id)}
                              title={`Expédier ce colis vers ${order.transporteur === 'forcelog' ? 'Forcelog' : 'Maberr'} API`}
                              className={`px-2.5 py-1.5 rounded-lg text-white font-bold text-xs flex items-center gap-1 shadow-xs transition-colors cursor-pointer ${
                                order.transporteur === 'forcelog'
                                  ? 'bg-indigo-600 hover:bg-indigo-500'
                                  : 'bg-rose-600 hover:bg-rose-500'
                              }`}
                            >
                              <Truck className="w-3.5 h-3.5" />
                              <span>{order.transporteur === 'forcelog' ? 'Forcelog' : 'Maberr'}</span>
                            </button>
                          )}

                          {/* Sync this order button */}
                          {order.maberrSent && (
                            <button
                              onClick={() => onSyncOrder(order.id)}
                              title="Actualiser le statut de livraison"
                              className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Print official Forcelog 100x100 PDF sticker OR standard delivery slip */}
                          {order.transporteur === 'forcelog' && order.maberrSent && order.codeSuivi ? (
                            <a
                              href={`/api/forcelog/label/${encodeURIComponent(order.codeSuivi)}?token=${encodeURIComponent(localStorage.getItem('maberr_token') || '')}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Imprimer Étiquette Officielle Forcelog (PDF 100×100 avec QR)"
                              className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <button
                              onClick={() => setSlipOrder(order)}
                              title="Imprimer le Bon de Livraison"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Delete order */}
                          <button
                            onClick={() => onDeleteOrder(order.id)}
                            title="Supprimer la commande"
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

      {/* Delivery Slip Modal (Print-ready) */}
      {slipOrder && <DeliverySlipModal order={slipOrder} onClose={() => setSlipOrder(null)} />}

      {/* Tracking History Modal (Matching Maberr Official Layout) */}
      {selectedOrderHistory && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-500 to-amber-500 text-white flex items-center justify-center font-bold text-lg shadow-md shadow-rose-500/20">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    Historique de Suivi Colis
                    <span className="text-xs font-mono font-bold text-rose-600 bg-rose-50 px-2.5 py-0.5 rounded-lg border border-rose-200">
                      {selectedOrderHistory.codeSuivi}
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Destinataire : <span className="font-bold text-slate-800">{selectedOrderHistory.destinataire}</span> • 📍 {selectedOrderHistory.ville}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedOrderHistory(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer transition-colors"
              >
                ✕
              </button>
            </div>

            {/* Table layout matching Maberr screenshot */}
            <div className="overflow-x-auto rounded-xl border border-slate-200/80 bg-white max-h-96">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/90 sticky top-0 border-b border-slate-200 text-[11px] font-extrabold text-slate-500 uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4">Date & Heure</th>
                    <th className="py-3 px-4">Informations Transporteur</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {getOrderTrackingSteps(selectedOrderHistory).map((step, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={step.status} label={step.label || step.status} />
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-slate-700 whitespace-nowrap">
                        {formatDateTimeDisplay(step.date)}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {step.info || step.commentaire ? (
                          <span className="font-extrabold text-slate-900">
                            {step.info || step.commentaire}
                          </span>
                        ) : (
                          <span className="text-slate-400 font-normal">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-between items-center pt-2">
              <button
                onClick={() => handleCopy(selectedOrderHistory.codeSuivi)}
                className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copier le code de suivi</span>
              </button>

              <button
                onClick={() => setSelectedOrderHistory(null)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default OrdersTab;

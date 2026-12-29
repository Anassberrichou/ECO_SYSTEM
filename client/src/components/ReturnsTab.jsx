import React, { useState, useMemo } from 'react';
import {
  RotateCcw,
  Search,
  Phone,
  MessageCircle,
  CheckCircle2,
  Lock,
  AlertTriangle,
  Truck,
  PackageCheck,
  ShieldAlert,
  RefreshCw,
  Calendar,
  Filter,
  Camera,
  History,
  Undo2
} from 'lucide-react';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, formatDateFR, parseDateOrCreatedAtToTime } from '../utils/dateUtils';
import { StatusBadge } from './StatusBadge';
import { ReturnScannerModal } from './ReturnScannerModal';

// Classify whether a status/label belongs to return flow
function normStr(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function isDemandeRetourStep(status, label) {
  const s = `${status || ''} ${label || ''}`;
  const n = normStr(s);
  return (
    n.includes('return_requested') ||
    n.includes('demande de retour') ||
    String(status || '').toUpperCase() === 'CLSMM'
  );
}

function isRecuClientDateTrigger(status, label) {
  const n = normStr(`${status || ''} ${label || ''}`);
  const code = String(status || '').toUpperCase();
  return (
    code === 'EXPEDIER_VERS_CLIENT' ||
    code === 'RECU_PAR_AGENCE' ||
    code === 'RECU_PAR_CLIENT' ||
    n.includes('expedier vers client') ||
    n.includes('expedie vers client') ||
    n.includes('recu par agence') ||
    n.includes('recu par client')
  );
}

function normPhoneNum(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('00212')) d = d.slice(5);
  else if (d.startsWith('212') && d.length >= 12) d = d.slice(3);
  if (d.length === 9 && /^[5-7]/.test(d)) d = '0' + d;
  return d;
}

function isDeliveredStatus(order) {
  const code = String(order?.statut || '').toUpperCase();
  const n = normStr(`${order?.statut || ''} ${order?.statutLabel || ''}`);
  return code === 'DELIVERED' || n.includes('livre');
}

function isExchangeReceived(order) {
  const hist = Array.isArray(order?.trackingHistory) ? order.trackingHistory : [];
  return hist.some(h => h && h.source === 'exchange_received');
}

function isDeliveredExchange(order) {
  return Boolean(order?.echange) && (isDeliveredStatus(order) || isExchangeReceived(order));
}

function isPhysicallyConfirmedReturn(order) {
  const hist = Array.isArray(order?.trackingHistory) ? order.trackingHistory : [];
  return hist.some(
    h => h && (h.locked === true || h.stockRestored === true || h.source === 'return_scan' || h.source === 'manual_confirm' || h.source === 'exchange_received')
  );
}

function isCarrierRecuNotScanned(order) {
  if (!order || order.importedFromSheet || isDeliveredExchange(order)) return false;
  const code = String(order.statut || '').toUpperCase();
  const n = normStr(`${order.statut || ''} ${order.statutLabel || ''}`);
  const carrierSaysRecu = code === 'RECU_PAR_CLIENT' || n.includes('recu par client');
  return carrierSaysRecu && !isPhysicallyConfirmedReturn(order);
}

function isFinalRecuParClient(order) {
  if (isDeliveredExchange(order)) return isExchangeReceived(order);
  if (!order.importedFromSheet) {
    // Live orders ONLY count as finally received in stock when scanned or manually confirmed!
    return isPhysicallyConfirmedReturn(order);
  }
  const code = String(order.statut || '').toUpperCase();
  const n = normStr(`${order.statut || ''} ${order.statutLabel || ''}`);
  return code === 'RECU_PAR_CLIENT' || n.includes('recu par client');
}

function isExpedierVersClient(order) {
  const code = String(order.statut || '').toUpperCase();
  const n = normStr(`${order.statut || ''} ${order.statutLabel || ''}`);
  return code === 'EXPEDIER_VERS_CLIENT' || n.includes('expedier vers client') || n.includes('expedie vers client');
}

function isReturnOrder(order) {
  if (!order) return false;
  if (isDeliveredExchange(order)) return true;
  const code = String(order.statut || '').toUpperCase();
  const n = normStr(`${order.statut || ''} ${order.statutLabel || ''}`);
  const returnCodes = new Set([
    'RETURN_REQUESTED',
    'CLSMM',
    'EN_COURS_RETOUR',
    'RECU_PAR_AGENCE',
    'EXPEDIER_VERS_CLIENT',
    'RECU_PAR_CLIENT',
    'RETURNED',
    'RETURN_BY_AMANA',
    'CANCELED',
    'ASMM',
    'CANCELED_BY_VENDEUR',
    'REFUSE',
    'WAIT_RELANCE',
    'RELENCE_NEW_CLIENT'
  ]);
  if (returnCodes.has(code)) return true;
  if (
    n.includes('retour') ||
    n.includes('return') ||
    n.includes('recu par client') ||
    n.includes('recu par agence') ||
    n.includes('expedier vers client') ||
    n.includes('expedie vers client') ||
    n.includes('refus') ||
    n.includes('annul') ||
    n.includes('relanc')
  ) {
    return true;
  }
  const hist = Array.isArray(order.trackingHistory) ? order.trackingHistory : [];
  return hist.some(h => isDemandeRetourStep(h.status, h.label) || isRecuClientDateTrigger(h.status, h.label));
}

function extractReturnDates(order) {
  const hist = Array.isArray(order.trackingHistory) ? order.trackingHistory : [];
  let dateDemandeRetour = null;
  let dateRecuClient = null;
  let recuTriggerLabel = '';
  let isLocked = false;

  for (const step of hist) {
    if (!step) continue;
    if (step.locked === true) isLocked = true;
    const stepDate = step.date || step.timestamp || null;
    if (!dateDemandeRetour && isDemandeRetourStep(step.status, step.label) && stepDate) {
      dateDemandeRetour = stepDate;
    }
    if (!dateRecuClient && isRecuClientDateTrigger(step.status, step.label) && stepDate) {
      dateRecuClient = stepDate;
      recuTriggerLabel = step.label || step.status || '';
    }
  }

  // Fallback to current status if no history entry captured it yet
  if (!dateDemandeRetour && isDemandeRetourStep(order.statut, order.statutLabel)) {
    dateDemandeRetour = order.lastSync || order.date || order.createdAt || null;
  }
  if (!dateRecuClient && isRecuClientDateTrigger(order.statut, order.statutLabel)) {
    dateRecuClient = order.lastSync || order.date || order.createdAt || null;
    recuTriggerLabel = order.statutLabel || order.statut || '';
  }

  const refDate = dateDemandeRetour || order.date || order.createdAt;
  let daysWaiting = 0;
  if (refDate && !isFinalRecuParClient(order)) {
    const t = new Date(refDate).getTime();
    if (!isNaN(t)) {
      daysWaiting = Math.max(0, Math.floor((Date.now() - t) / (1000 * 60 * 60 * 24)));
    }
  }

  return { dateDemandeRetour, dateRecuClient, recuTriggerLabel, isLocked, daysWaiting };
}

export function ReturnsTab({
  orders = [],
  onConfirmReturnReceived,
  onConfirmExchangeReceived,
  onUndoReturnScan,
  onRefreshData,
  onSyncOrder,
  onAddBlacklist,
  onShowToast
}) {
  const [activeView, setActiveView] = useState('list'); // 'list' | 'scans'
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [carrierFilter, setCarrierFilter] = useState('ALL');
  const [productFilter, setProductFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [confirmingId, setConfirmingId] = useState(null);

  // Enrich all return & delivered-exchange orders with dates, lock state & phone-matched original order
  const returnOrders = useMemo(() => {
    const findOriginalDelivered = (exOrder) => {
      const phone = normPhoneNum(exOrder.telephone);
      if (!phone) return null;
      const exTime = parseDateOrCreatedAtToTime(exOrder);
      const matches = orders.filter(
        o => o.id !== exOrder.id && !o.echange && normPhoneNum(o.telephone) === phone && isDeliveredStatus(o)
      );
      if (matches.length === 0) return null;
      matches.sort((a, b) => parseDateOrCreatedAtToTime(b) - parseDateOrCreatedAtToTime(a));
      return matches.find(m => parseDateOrCreatedAtToTime(m) <= exTime) || matches[0];
    };

    return orders
      .filter(isReturnOrder)
      .map(o => {
        const ret = extractReturnDates(o);
        const isReq = isDemandeRetourStep(o.statut, o.statutLabel);
        const isEx = isDeliveredExchange(o);
        const exOrig = isEx ? findOriginalDelivered(o) : null;
        const carrierUnscanned = isCarrierRecuNotScanned(o);
        return {
          ...o,
          _ret: ret,
          _isExchange: isEx,
          _exchangeOrig: exOrig,
          _isCarrierUnscanned: carrierUnscanned,
          _isFinalRecu: isFinalRecuParClient(o),
          _isExpedierClient: isExpedierVersClient(o),
          _isStuckRequested3d: isReq && !isFinalRecuParClient(o) && ret.daysWaiting >= 3
        };
      })
      .sort((a, b) => parseDateOrCreatedAtToTime(b) - parseDateOrCreatedAtToTime(a));
  }, [orders]);

  const uniqueProducts = useMemo(() => {
    const map = {};
    for (const o of returnOrders) {
      const raw = (o.marchandise || '').trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      if (!map[key]) map[key] = raw.toUpperCase();
    }
    return Object.values(map);
  }, [returnOrders]);

  // Persistent Daily Scan History (grouped by YYYY-MM-DD from Supabase trackingHistory)
  const dailyScanHistory = useMemo(() => {
    const byDay = {};
    for (const o of orders || []) {
      const hist = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
      const scanStep = [...hist].reverse().find(
        h => h && (h.source === 'return_scan' || h.source === 'manual_confirm' || h.source === 'exchange_received')
      );
      if (!scanStep) continue;
      const rawDate = scanStep.date || o.lastSync || o.date || o.createdAt;
      const dayKey = rawDate ? new Date(rawDate).toISOString().slice(0, 10) : 'Inconnu';
      const timeStr = rawDate
        ? new Date(rawDate).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        : '';

      if (!byDay[dayKey]) {
        byDay[dayKey] = {
          dayKey,
          totalParcels: 0,
          totalPieces: 0,
          variants: {},
          items: []
        };
      }
      const isExStep = scanStep.source === 'exchange_received';
      const qty = Math.max(1, Number(isExStep ? scanStep.restoredQty : o.quantite) || 1);
      const prod = String((isExStep ? scanStep.restoredProduit : o.marchandise) || 'Produit').trim().toUpperCase();
      const rawVar = String((isExStep ? scanStep.restoredVariante : o.variante) || 'Standard').trim();
      byDay[dayKey].totalParcels += 1;
      byDay[dayKey].totalPieces += qty;

      // Split multi-variant orders cleanly (e.g. "Rouge/41, Noir/41")
      const varTokens = rawVar.split(/[,;\n+]+/).map(v => v.trim()).filter(Boolean);
      if (varTokens.length > 1) {
        varTokens.forEach(vt => {
          const vk = `${prod} • ${vt}`;
          byDay[dayKey].variants[vk] = (byDay[dayKey].variants[vk] || 0) + 1;
        });
      } else {
        const vk = `${prod} • ${rawVar}`;
        byDay[dayKey].variants[vk] = (byDay[dayKey].variants[vk] || 0) + qty;
      }

      byDay[dayKey].items.push({
        orderId: o.id,
        codeSuivi: o.codeSuivi,
        destinataire: o.destinataire,
        telephone: o.telephone,
        produit: prod,
        variante: rawVar,
        qty,
        time: timeStr,
        ts: rawDate ? new Date(rawDate).getTime() : 0,
        by: scanStep.by || 'admin',
        source: scanStep.source
      });
    }

    return Object.values(byDay)
      .sort((a, b) => b.dayKey.localeCompare(a.dayKey))
      .map(d => ({
        ...d,
        items: d.items.sort((a, b) => b.ts - a.ts),
        variantList: Object.entries(d.variants)
          .map(([label, qty]) => ({ label, qty }))
          .sort((a, b) => b.qty - a.qty)
      }));
  }, [orders]);

  const totalScannedParcels = useMemo(
    () => dailyScanHistory.reduce((s, d) => s + d.totalParcels, 0),
    [dailyScanHistory]
  );

  // Global KPIs
  const kpis = useMemo(() => {
    const totalAllOrders = orders.length;
    const totalReturns = returnOrders.length;
    const receivedCount = returnOrders.filter(o => o._isFinalRecu).length;
    const pendingReceiveCount = totalReturns - receivedCount;
    const expedierClientCount = returnOrders.filter(o => o._isExpedierClient && !o._isFinalRecu).length;
    const exchangesPendingCount = returnOrders.filter(o => o._isExchange && !o._isFinalRecu).length;
    const exchangesDoneCount = returnOrders.filter(o => o._isExchange && o._isFinalRecu).length;
    const carrierUnscannedCount = returnOrders.filter(o => o._isCarrierUnscanned).length;
    const stuckRequested3dCount = returnOrders.filter(o => o._isStuckRequested3d).length;
    const delayedCount = returnOrders.filter(o => !o._isFinalRecu && o._ret.daysWaiting >= 5).length;
    const totalAmount = returnOrders.reduce((s, o) => s + (Number(o.prix) || 0), 0);
    const returnRate = totalAllOrders > 0 ? Math.round((totalReturns / totalAllOrders) * 100) : 0;

    // Breakdown by product (return rate %, case-insensitive so "asics" === "ASICS")
    const prodMap = {};
    for (const o of orders) {
      const raw = (o.marchandise || 'Autre').trim();
      const key = raw.toLowerCase();
      if (!prodMap[key]) prodMap[key] = { name: raw.toUpperCase(), total: 0, returns: 0 };
      prodMap[key].total++;
      if (isReturnOrder(o)) prodMap[key].returns++;
    }
    const byProduct = Object.values(prodMap)
      .filter(p => p.returns > 0)
      .map(p => ({ ...p, rate: p.total > 0 ? Math.round((p.returns / p.total) * 100) : 0 }))
      .sort((a, b) => b.returns - a.returns)
      .slice(0, 6);

    // Breakdown by carrier
    const maberrRet = returnOrders.filter(o => (o.transporteur || 'maberr') !== 'forcelog').length;
    const forcelogRet = returnOrders.filter(o => o.transporteur === 'forcelog').length;

    return {
      totalReturns,
      receivedCount,
      pendingReceiveCount,
      expedierClientCount,
      exchangesPendingCount,
      exchangesDoneCount,
      carrierUnscannedCount,
      stuckRequested3dCount,
      delayedCount,
      totalAmount,
      returnRate,
      byProduct,
      maberrRet,
      forcelogRet
    };
  }, [orders, returnOrders]);

  // Filtered list
  const filteredReturns = useMemo(() => {
    const base = returnOrders.filter(o => {
      if (carrierFilter !== 'ALL' && (o.transporteur || 'maberr') !== carrierFilter) return false;
      if (productFilter !== 'ALL' && (o.marchandise || '').trim().toLowerCase() !== productFilter.toLowerCase()) return false;

      const code = String(o.statut || '').toUpperCase();
      const lbl = normStr(`${o.statut || ''} ${o.statutLabel || ''}`);

      if (statusFilter === 'PENDING' && o._isFinalRecu) return false;
      if (statusFilter === 'CARRIER_UNSCANNED' && !o._isCarrierUnscanned) return false;
      if (statusFilter === 'EXCHANGE_PENDING' && !(o._isExchange && !o._isFinalRecu)) return false;
      if (statusFilter === 'EXCHANGE_DONE' && !(o._isExchange && o._isFinalRecu)) return false;
      if (statusFilter === 'STUCK_REQ_3D' && !o._isStuckRequested3d) return false;
      if (statusFilter === 'EXPEDIER_CLIENT' && !o._isExpedierClient) return false;
      if (statusFilter === 'DEMANDE' && !isDemandeRetourStep(o.statut, o.statutLabel)) return false;
      if (statusFilter === 'EN_COURS' && !(code === 'EN_COURS_RETOUR' || lbl.includes('en cours de retour'))) return false;
      if (statusFilter === 'AGENCE' && !(code === 'RECU_PAR_AGENCE' || lbl.includes('recu par agence'))) return false;
      if (statusFilter === 'RECU' && !o._isFinalRecu) return false;
      if (statusFilter === 'DELAYED' && (o._isFinalRecu || o._ret.daysWaiting < 5)) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hit =
          (o.codeSuivi || '').toLowerCase().includes(q) ||
          (o.destinataire || '').toLowerCase().includes(q) ||
          (o.telephone || '').includes(q) ||
          (o.ville || '').toLowerCase().includes(q) ||
          (o.marchandise || '').toLowerCase().includes(q) ||
          (o.variante || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    return filterByDate(
      base,
      dateFilter,
      exactDate,
      customStart,
      customEnd,
      (o) => [o._ret.dateDemandeRetour, o._ret.dateRecuClient, o.date, o.createdAt].filter(Boolean)
    );
  }, [returnOrders, carrierFilter, productFilter, statusFilter, searchTerm, dateFilter, exactDate, customStart, customEnd]);

  const handleConfirm = async (order) => {
    if (order._isExchange) {
      const defProd = order._exchangeOrig?.marchandise || order.marchandise || '';
      const defVar = order._exchangeOrig?.variante || order.variante || '';
      const inputVar = window.prompt(
        `🔄 ÉCHANGE ${order.codeSuivi} (${order.destinataire})\n\nConfirmez l'ANCIENNE variante retournée par le client (qui va entrer dans Stock Restant) :\nProduit : ${defProd}${order._exchangeOrig ? ` (détecté depuis ${order._exchangeOrig.codeSuivi})` : ''}`,
        defVar
      );
      if (inputVar === null) return;
      setConfirmingId(order.id);
      try {
        await onConfirmExchangeReceived?.(order.id, {
          produit: defProd,
          variante: inputVar.trim() || defVar,
          quantite: Number(order._exchangeOrig?.quantite || order.quantite) || 1
        });
      } finally {
        setConfirmingId(null);
      }
      return;
    }

    const msg = `Confirmer la réception physique du colis ${order.codeSuivi || ''} (${order.marchandise || ''} ${order.variante || ''}) ?\n\n• Le statut passera à "Reçu par client"\n• La pièce retournera automatiquement dans Stock Restant\n• Le statut sera VERROUILLÉ 🔒 (ne changera plus même si le transporteur renvoie une mise à jour).`;
    if (!window.confirm(msg)) return;
    setConfirmingId(order.id);
    try {
      await onConfirmReturnReceived?.(order.id);
    } finally {
      setConfirmingId(null);
    }
  };

  const handleBlacklist = (order) => {
    const motif = prompt(`Bloquer ${order.destinataire} (${order.telephone}) dans la Blacklist ?`, 'Retour / Refus colis');
    if (motif !== null && onAddBlacklist) {
      onAddBlacklist({
        nom: order.destinataire || 'Client',
        telephone: order.telephone || '',
        motif: motif || 'Retour colis'
      });
      onShowToast?.('success', `⛔ ${order.destinataire} ajouté à la Blacklist`);
    }
  };

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setCarrierFilter('ALL');
    setProductFilter('ALL');
    setDateFilter('all');
    setExactDate('');
    setCustomStart('');
    setCustomEnd('');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <RotateCcw className="w-5 h-5 text-rose-600" />
            Gestion des Retours
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-rose-100 text-rose-800">
              {filteredReturns.length} colis
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Suivi complet des retours (Maberr & Forcelog), dates automatiques, confirmation de réception & verrouillage 🔒.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span>📷 Scanner Retours</span>
          </button>

          {kpis.expedierClientCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveView('list');
                setStatusFilter('EXPEDIER_CLIENT');
              }}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-md shadow-amber-500/20 cursor-pointer"
            >
              <PackageCheck className="w-4 h-4" />
              <span>{kpis.expedierClientCount} à confirmer</span>
            </button>
          )}
        </div>
      </div>

      {/* View Switcher: Liste Retours vs Historique Scans par Jour */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveView('list')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeView === 'list'
              ? 'bg-slate-900 text-white shadow-sm'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Liste des Retours ({returnOrders.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('scans')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeView === 'scans'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Historique des Scans par Jour ({totalScannedParcels})</span>
        </button>
      </div>

      {/* SUB-VIEW 2: DAILY SCAN HISTORY */}
      {activeView === 'scans' && (
        <div className="space-y-4">
          {dailyScanHistory.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-3">
              <Camera className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-600">Aucun retour scanné pour le moment.</p>
              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                📷 Ouvrir le Scanner Retours
              </button>
            </div>
          ) : (
            dailyScanHistory.map((day) => (
              <div key={day.dayKey} className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                {/* Day Header */}
                <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 text-emerald-400" />
                    <span className="font-black text-sm">{formatDateFR(day.dayKey)}</span>
                    <span className="text-[11px] bg-white/15 px-2.5 py-0.5 rounded-full font-bold">
                      {day.totalParcels} colis scanné{day.totalParcels > 1 ? 's' : ''}
                    </span>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-emerald-500 text-white text-xs font-black">
                    +{day.totalPieces} pièce{day.totalPieces > 1 ? 's' : ''} entrée{day.totalPieces > 1 ? 's' : ''} en stock
                  </span>
                </div>

                {/* Variants Summary Pills for that Day */}
                <div className="px-5 py-3 bg-emerald-50/60 border-b border-emerald-100 flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black text-emerald-900 uppercase">Variantes rentrées :</span>
                  {day.variantList.map(v => (
                    <span
                      key={v.label}
                      className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-xs font-bold text-slate-800"
                    >
                      {v.label} <strong className="text-emerald-700 font-mono">+{v.qty}</strong>
                    </span>
                  ))}
                </div>

                {/* Scanned Parcels List */}
                <div className="divide-y divide-slate-100">
                  {day.items.map(it => (
                    <div key={it.orderId} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/80">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-[11px] text-slate-400">{it.time || '—'}</span>
                        <span className="font-mono font-black text-slate-900">{it.codeSuivi}</span>
                        <span className="font-bold text-slate-800">{it.produit}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                          {it.variante}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono font-black">
                          +{it.qty}
                        </span>
                        <span className="text-slate-500">• {it.destinataire}</span>
                        <span className="text-[10px] text-slate-400">
                          ({it.source === 'exchange_received' ? '🔄 Échange' : it.source === 'return_scan' ? '📷 Scan' : '✅ Manuel'} par {it.by})
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Annuler ce scan pour ${it.codeSuivi} (${it.produit} ${it.variante}) et retirer +${it.qty} du stock ?`)) {
                            onUndoReturnScan?.(it.orderId);
                          }
                        }}
                        title="Annuler en cas d'erreur"
                        className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] cursor-pointer"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>Annuler</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeView === 'list' && <>

      {/* Urgent Warning Banner: Carrier marked "Reçu par client" but NOT scanned/confirmed by user */}
      {kpis.carrierUnscannedCount > 0 && (
        <div className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 animate-pulse">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-amber-950">
                ⚠️ ATTENTION : {kpis.carrierUnscannedCount} colis marqué{kpis.carrierUnscannedCount > 1 ? 's' : ''} "Reçu par client" par le transporteur mais NON SCANNÉ{kpis.carrierUnscannedCount > 1 ? 'S' : ''} par vous !
              </h3>
              <p className="text-xs text-amber-800 mt-0.5">
                Ces pièces ne sont PAS encore entrées dans votre Stock Restant. Scannez-les dès réception physique ou contactez le livreur.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setStatusFilter('CARRIER_UNSCANNED')}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-sm cursor-pointer"
            >
              Voir ({kpis.carrierUnscannedCount})
            </button>
            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm cursor-pointer"
            >
              📷 Scanner
            </button>
          </div>
        </div>
      )}

      {/* Urgent Alert Banner: RETURN_REQUESTED > 3 days */}
      {kpis.stuckRequested3dCount > 0 && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 animate-pulse">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-black text-rose-900">
                🚨 ALERTE : {kpis.stuckRequested3dCount} colis bloqué{kpis.stuckRequested3dCount > 1 ? 's' : ''} en RETURN_REQUESTED depuis plus de 3 jours !
              </h3>
              <p className="text-xs text-rose-700 mt-0.5">
                Vérifiez avec la société de livraison (Maberr / Forcelog) pour éviter la perte de ces colis.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('STUCK_REQ_3D')}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shrink-0 shadow-sm cursor-pointer"
          >
            Voir les {kpis.stuckRequested3dCount} colis bloqués
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Total Retours</span>
          <p className="text-2xl font-black text-slate-900 mt-1">{kpis.totalReturns}</p>
          <span className="text-[11px] text-rose-600 font-bold">Taux global: {kpis.returnRate}%</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase">À recevoir (Dehors)</span>
          <p className="text-2xl font-black text-amber-600 mt-1">{kpis.pendingReceiveCount}</p>
          <span className="text-[11px] text-amber-700 font-semibold">
            {kpis.delayedCount > 0 ? `⚠️ ${kpis.delayedCount} en retard (+5j)` : 'Aucun retard'}
          </span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Reçus en Stock</span>
          <p className="text-2xl font-black text-emerald-600 mt-1">{kpis.receivedCount}</p>
          <span className="text-[11px] text-slate-500">Statut Reçu par client</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Montant Retours</span>
          <p className="text-2xl font-black text-rose-600 mt-1">{kpis.totalAmount.toLocaleString()} <span className="text-xs font-bold">DH</span></p>
          <span className="text-[11px] text-slate-500">Valeur COD non livrée</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs col-span-2 lg:col-span-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Par Transporteur</span>
          <div className="flex items-center gap-3 mt-1.5 text-xs font-bold">
            <span className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700">🔴 Maberr: {kpis.maberrRet}</span>
            <span className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700">🔵 Forcelog: {kpis.forcelogRet}</span>
          </div>
        </div>
      </div>

      {/* Product Return Rate Breakdown */}
      {kpis.byProduct.length > 0 && (
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2.5">
            Taux de retour par Produit
          </p>
          <div className="flex flex-wrap gap-2">
            {kpis.byProduct.map(p => (
              <button
                key={p.name}
                type="button"
                onClick={() => setProductFilter(productFilter === p.name ? 'ALL' : p.name)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center gap-2 ${
                  productFilter === p.name
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{p.name}</span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                  p.rate >= 40 ? 'bg-rose-100 text-rose-700' : p.rate >= 25 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                }`}>
                  {p.returns} ({p.rate}%)
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <DateFilterBar
          dateFilter={dateFilter}
          setDateFilter={setDateFilter}
          exactDate={exactDate}
          setExactDate={setExactDate}
          customStart={customStart}
          setCustomStart={setCustomStart}
          customEnd={customEnd}
          setCustomEnd={setCustomEnd}
          activeCount={filteredReturns.length}
          label="Filtrer retours par date :"
        />

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Rechercher par code suivi, client, téléphone, ville, produit..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>

          <select
            value={carrierFilter}
            onChange={(e) => setCarrierFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white text-slate-700 cursor-pointer"
          >
            <option value="ALL">Tous transporteurs</option>
            <option value="maberr">🔴 Maberr</option>
            <option value="forcelog">🔵 Forcelog</option>
          </select>

          <select
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-white text-slate-700 cursor-pointer"
          >
            <option value="ALL">Tous les produits</option>
            {uniqueProducts.map(p => <option key={p} value={p}>{p}</option>)}
          </select>

          <button
            type="button"
            onClick={resetFilters}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
          >
            Effacer filtres
          </button>
        </div>

        {/* Status Quick Pills */}
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ALL', label: `Tous (${returnOrders.length})` },
            { id: 'PENDING', label: `⏳ À recevoir (${kpis.pendingReceiveCount})` },
            { id: 'CARRIER_UNSCANNED', label: `⚠️ Non scannés (${kpis.carrierUnscannedCount})` },
            { id: 'EXCHANGE_PENDING', label: `🔄 Échanges à récupérer (${kpis.exchangesPendingCount})` },
            { id: 'EXCHANGE_DONE', label: `✅ Échanges récupérés (${kpis.exchangesDoneCount})` },
            { id: 'STUCK_REQ_3D', label: `🚨 RETURN_REQUESTED +3j (${kpis.stuckRequested3dCount})` },
            { id: 'EXPEDIER_CLIENT', label: `📤 Expédier vers client (${kpis.expedierClientCount})` },
            { id: 'DEMANDE', label: '🔄 Demande de retour' },
            { id: 'EN_COURS', label: '🚚 En cours de retour' },
            { id: 'AGENCE', label: '🏢 Reçu par agence' },
            { id: 'RECU', label: `📦 Reçu par client (${kpis.receivedCount})` },
            { id: 'DELAYED', label: `⚠️ Retard +5j (${kpis.delayedCount})` },
          ].map(pill => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                statusFilter === pill.id
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-3">Code / Transporteur</th>
                <th className="py-3 px-3">Client & Ville</th>
                <th className="py-3 px-3">Produit & Variante</th>
                <th className="py-3 px-3">Statut Livraison</th>
                <th className="py-3 px-3">Date Demande Retour</th>
                <th className="py-3 px-3">Date Reçu par client</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReturns.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-10 text-center text-slate-400">
                    Aucun retour trouvé pour ces critères.
                  </td>
                </tr>
              ) : (
                filteredReturns.map(order => {
                  const { dateDemandeRetour, dateRecuClient, isLocked, daysWaiting } = order._ret;
                  const canConfirmReceipt = !order._isFinalRecu;

                  return (
                    <tr
                      key={order.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        order._isCarrierUnscanned
                          ? 'bg-amber-50/80'
                          : order._isStuckRequested3d
                          ? 'bg-rose-50/70'
                          : order._isExpedierClient && !order._isFinalRecu
                          ? 'bg-amber-50/40'
                          : ''
                      }`}
                    >
                      {/* Code + Carrier */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className="font-mono font-black text-slate-900">{order.codeSuivi || '—'}</p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            order.transporteur === 'forcelog' ? 'bg-indigo-50 text-indigo-700' : 'bg-rose-50 text-rose-700'
                          }`}>
                            {order.transporteur === 'forcelog' ? '🔵 Forcelog' : '🔴 Maberr'}
                          </span>
                          <span className="text-[10px] text-slate-400">{formatDateFR(order.date)}</span>
                        </div>
                      </td>

                      {/* Client + Ville */}
                      <td className="py-3 px-3">
                        <p className="font-bold text-slate-900">{order.destinataire}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{order.telephone}</p>
                        <p className="text-[10px] text-slate-500">📍 {order.ville || '—'}</p>
                      </td>

                      {/* Product + Price + Exchange Old Piece */}
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-slate-800">{order.marchandise || '—'}</p>
                          {order._isExchange && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[9px] font-black uppercase">
                              🔄 Échange
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {order._isExchange ? 'Envoyée: ' : ''}{order.variante || 'Standard'} • x{order.quantite || 1} • <strong className="text-slate-800">{order.prix} DH</strong>
                        </p>
                        {order._isExchange && (
                          <p className="text-[10px] font-bold text-violet-700 mt-0.5">
                            ↩️ À récupérer : {order._exchangeOrig ? `${order._exchangeOrig.marchandise} (${order._exchangeOrig.variante || 'Standard'}) [${order._exchangeOrig.codeSuivi}]` : 'Ancienne pièce client'}
                          </p>
                        )}
                      </td>

                      {/* Status + Lock + Delay */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex flex-col gap-1 items-start">
                          <StatusBadge status={order.statut} label={order.statutLabel} />
                          <div className="flex items-center gap-1">
                            {isLocked && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black">
                                <Lock className="w-2.5 h-2.5" /> Verrouillé
                              </span>
                            )}
                            {order._isCarrierUnscanned && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[9px] font-black animate-pulse">
                                <AlertTriangle className="w-2.5 h-2.5" /> Non scanné par vous !
                              </span>
                            )}
                            {order._isStuckRequested3d && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black animate-pulse">
                                <AlertTriangle className="w-2.5 h-2.5" /> Bloqué {daysWaiting}j (+3j)
                              </span>
                            )}
                            {!order._isStuckRequested3d && !order._isFinalRecu && daysWaiting >= 5 && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-black">
                                <AlertTriangle className="w-2.5 h-2.5" /> {daysWaiting}j dehors
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Date Demande de Retour */}
                      <td className="py-3 px-3 whitespace-nowrap font-mono text-[11px] text-slate-700">
                        {dateDemandeRetour ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-bold">
                            <Calendar className="w-3 h-3" />
                            {formatDateFR(dateDemandeRetour)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Date Reçu par client */}
                      <td className="py-3 px-3 whitespace-nowrap font-mono text-[11px] text-slate-700">
                        {dateRecuClient ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold">
                            <Calendar className="w-3 h-3" />
                            {formatDateFR(dateRecuClient)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {canConfirmReceipt && (
                            <button
                              type="button"
                              disabled={confirmingId === order.id}
                              onClick={() => handleConfirm(order)}
                              title="Confirmer réception physique (Reçu par client ➜ Stock Restant & Verrouiller 🔒)"
                              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white shadow-xs cursor-pointer disabled:opacity-50 ${
                                order._isExpedierClient
                                  ? 'bg-emerald-600 hover:bg-emerald-500 ring-2 ring-emerald-300'
                                  : 'bg-slate-800 hover:bg-emerald-600'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{confirmingId === order.id ? '...' : (order._isExchange ? 'Échange reçu' : 'Reçu par client')}</span>
                            </button>
                          )}

                          {!isLocked && order.maberrSent && onSyncOrder && (
                            <button
                              type="button"
                              onClick={() => onSyncOrder(order.id)}
                              title="Synchroniser statut"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-600 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <a
                            href={`tel:${order.telephone}`}
                            title="Appeler"
                            className="p-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          <a
                            href={`https://wa.me/212${String(order.telephone || '').replace(/\D/g, '').replace(/^0/, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="WhatsApp"
                            className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleBlacklist(order)}
                            title="Ajouter à la Blacklist"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <ShieldAlert className="w-3.5 h-3.5" />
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

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {filteredReturns.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center text-xs text-slate-400 border border-slate-200/80">
            Aucun retour trouvé.
          </div>
        ) : (
          filteredReturns.map(order => {
            const { dateDemandeRetour, dateRecuClient, isLocked, daysWaiting } = order._ret;
            return (
              <div
                key={order.id}
                className={`bg-white rounded-2xl border p-3.5 shadow-xs space-y-2 ${
                  order._isExpedierClient && !order._isFinalRecu ? 'border-amber-300 bg-amber-50/20' : 'border-slate-200/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-black text-xs text-slate-900">{order.codeSuivi || '—'}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                      order.transporteur === 'forcelog' ? 'bg-indigo-50 text-indigo-700' : 'bg-rose-50 text-rose-700'
                    }`}>
                      {order.transporteur === 'forcelog' ? 'Forcelog' : 'Maberr'}
                    </span>
                  </div>
                  <StatusBadge status={order.statut} label={order.statutLabel} />
                </div>

                <div className="text-xs">
                  <p className="font-bold text-slate-900">{order.destinataire} <span className="font-mono font-normal text-slate-500">• {order.telephone}</span></p>
                  <p className="text-slate-600">{order.marchandise} {order.variante ? `(${order.variante})` : ''} • <strong>{order.prix} DH</strong> • 📍 {order.ville}</p>
                </div>

                <div className="flex flex-wrap gap-2 text-[10px] font-mono">
                  {dateDemandeRetour && (
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold">
                      Demande: {formatDateFR(dateDemandeRetour)}
                    </span>
                  )}
                  {dateRecuClient && (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                      Reçu: {formatDateFR(dateRecuClient)}
                    </span>
                  )}
                  {isLocked && (
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-black">
                      🔒 Verrouillé
                    </span>
                  )}
                  {!order._isFinalRecu && daysWaiting >= 5 && (
                    <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-black">
                      ⚠️ {daysWaiting}j
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2">
                  <div className="flex items-center gap-1.5">
                    <a href={`tel:${order.telephone}`} className="w-7 h-7 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`https://wa.me/212${String(order.telephone || '').replace(/\D/g, '').replace(/^0/, '')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-7 h-7 rounded-full bg-emerald-500 text-white flex items-center justify-center"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  {!order._isFinalRecu && (
                    <button
                      type="button"
                      disabled={confirmingId === order.id}
                      onClick={() => handleConfirm(order)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{order._isExchange ? 'Échange reçu 🔒' : 'Reçu par client 🔒'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
      </>}

      {/* Camera / Barcode Scanner Modal */}
      <ReturnScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScanSuccess={() => onRefreshData?.()}
      />
    </div>
  );
}

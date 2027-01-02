import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  PackageCheck,
  CheckCircle2,
  Truck,
  RotateCcw,
  AlertTriangle,
  ArrowUpRight,
  DollarSign,
  Users,
  Clock,
  Send,
  RefreshCw,
  Bot
} from 'lucide-react';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, getOrderCandidateDates, getLeadCandidateDates } from '../utils/dateUtils';

function normStatus(o) {
  const code = String(o?.statut || '').toUpperCase();
  const label = String(o?.statutLabel || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (code.includes('DELIVERED') || code === 'PAID' || label.includes('livre') || label.includes('paye')) {
    return 'delivered';
  }
  if (
    code.includes('RETURN') ||
    code === 'RECU_PAR_CLIENT' ||
    code === 'CLSMM' ||
    code.includes('REFUS') ||
    label.includes('retour') ||
    label.includes('refus') ||
    label.includes('recu par client')
  ) {
    return 'returned';
  }
  if (code.includes('CANCEL') || label.includes('annul') || o?.confirmation === 'Annuler') {
    return 'canceled';
  }
  return 'in_progress';
}

export function DashboardTab({
  stats,
  orders = [],
  leads = [],
  onNavigate,
  onBulkSendMaberr,
  onSyncAll,
  sendingMaberr,
  syncing
}) {
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const serverKpis = stats?.kpis || {};
  const lowStock = stats?.lowStockItems || [];
  const agents = stats?.agentPerformance || [];
  const logs = stats?.recentLogs || [];

  const filteredOrders = useMemo(
    () => filterByDate(orders, dateFilter, exactDate, customStart, customEnd, getOrderCandidateDates),
    [orders, dateFilter, exactDate, customStart, customEnd]
  );

  const filteredLeads = useMemo(
    () => filterByDate(leads, dateFilter, exactDate, customStart, customEnd, getLeadCandidateDates),
    [leads, dateFilter, exactDate, customStart, customEnd]
  );

  const isDateFiltered = dateFilter !== 'all' || Boolean(exactDate) || Boolean(customStart);

  // Accurate KPIs both globally and when date-filtered
  const kpis = useMemo(() => {
    let deliveredCount = 0;
    let returnedCount = 0;
    let canceledCount = 0;
    let inProgressCount = 0;
    let deliveredRevenue = 0;
    let projectedRevenue = 0;

    for (const o of filteredOrders) {
      const price = Number(o.prix || o.montantCOD) || 0;
      const st = normStatus(o);
      if (st === 'delivered') {
        deliveredCount++;
        deliveredRevenue += price;
        projectedRevenue += price;
      } else if (st === 'returned') {
        returnedCount++;
      } else if (st === 'canceled') {
        canceledCount++;
      } else {
        inProgressCount++;
        projectedRevenue += price;
      }
    }

    const totalOrders = filteredOrders.length;
    const totalLeads = filteredLeads.length;
    const convertedLeads = filteredLeads.filter((l) => {
      const c = String(l.confirmation || '').toLowerCase();
      return c === 'valider' || c === 'commande validee' || c === 'confirmé' || c === 'confirme';
    }).length;
    const closedOrders = deliveredCount + returnedCount;
    const deliveryRate = closedOrders > 0 ? Math.round((deliveredCount / closedOrders) * 100) : 0;
    const returnRate = closedOrders > 0 ? Math.round((returnedCount / closedOrders) * 100) : 0;
    const conversionRate = totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;

    if (!isDateFiltered && serverKpis.totalOrders !== undefined) {
      return {
        ...serverKpis,
        returnRate: serverKpis.returnRate ?? returnRate,
        inProgressOrders: serverKpis.inProgressOrders ?? inProgressCount,
        projectedRevenue: serverKpis.projectedRevenue ?? projectedRevenue,
        convertedLeads: serverKpis.convertedLeads ?? convertedLeads,
        conversionRate: serverKpis.conversionRate ?? conversionRate
      };
    }

    return {
      totalOrders,
      totalLeads,
      convertedLeads,
      conversionRate,
      deliveredOrders: deliveredCount,
      returnedOrders: returnedCount,
      canceledOrders: canceledCount,
      inProgressOrders: inProgressCount,
      totalRevenue: deliveredRevenue,
      projectedRevenue,
      deliveryRate,
      returnRate
    };
  }, [isDateFiltered, serverKpis, filteredOrders, filteredLeads]);

  // Top 5 Products & Carrier comparison for active period
  const { topProducts, carriers } = useMemo(() => {
    const prodMap = {};
    const carr = {
      maberr: { name: 'Maberr', total: 0, delivered: 0, returned: 0 },
      forcelog: { name: 'Forcelog', total: 0, delivered: 0, returned: 0 }
    };

    for (const o of filteredOrders) {
      const st = normStatus(o);
      const price = Number(o.prix || o.montantCOD) || 0;
      const rawProd = String(o.produit || o.marchandise || 'Autre').split(/\s+[-–]\s+/)[0].trim() || 'Autre';
      const pKey = rawProd.toLowerCase();
      if (!prodMap[pKey]) {
        prodMap[pKey] = { name: rawProd, total: 0, delivered: 0, returned: 0, ca: 0 };
      }
      prodMap[pKey].total++;
      if (st === 'delivered') {
        prodMap[pKey].delivered++;
        prodMap[pKey].ca += price;
      } else if (st === 'returned') {
        prodMap[pKey].returned++;
      }

      const cKey = String(o.transporteur || 'maberr').toLowerCase().includes('forcelog') ? 'forcelog' : 'maberr';
      carr[cKey].total++;
      if (st === 'delivered') carr[cKey].delivered++;
      else if (st === 'returned') carr[cKey].returned++;
    }

    const topProductsList = Object.values(prodMap)
      .map((p) => {
        const closed = p.delivered + p.returned;
        return { ...p, rate: closed > 0 ? Math.round((p.delivered / closed) * 100) : 0 };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    const carrierList = Object.values(carr).map((c) => {
      const closed = c.delivered + c.returned;
      return {
        ...c,
        rate: closed > 0 ? Math.round((c.delivered / closed) * 100) : 0,
        returnRate: closed > 0 ? Math.round((c.returned / closed) * 100) : 0
      };
    });

    return { topProducts: topProductsList, carriers: carrierList };
  }, [filteredOrders]);

  const outOfStockCount = useMemo(
    () => lowStock.filter((i) => Number(i.stockRestant ?? i.stockActuel ?? 0) <= 0).length,
    [lowStock]
  );
  const lowOnlyCount = Math.max(0, lowStock.length - outOfStockCount);

  return (
    <div className="space-y-5 pb-8">
      {/* Compact Operations Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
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
            label="Période :"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => onNavigate('ai_advisor')}
            className="btn-secondary"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>AI Advisor</span>
          </button>

          <button
            onClick={onBulkSendMaberr}
            disabled={sendingMaberr}
            className="btn-primary disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sendingMaberr ? 'Envoi...' : 'Expédier'}</span>
          </button>

          <button
            onClick={onSyncAll}
            disabled={syncing}
            className="btn-secondary disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {/* 4 Core KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-premium p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Commandes</span>
            <PackageCheck className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">{kpis.totalOrders || 0}</span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {kpis.inProgressOrders || 0} en cours
            </span>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs tabular-nums">
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> {kpis.deliveredOrders || 0} livrées
            </span>
            <span className="inline-flex items-center gap-1 text-rose-600 font-semibold">
              <RotateCcw className="w-3.5 h-3.5" /> {kpis.returnedOrders || 0} retours
            </span>
          </div>
        </div>

        <div className="card-premium p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Taux de livraison</span>
            <TrendingUp className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">{kpis.deliveryRate || 0}%</span>
            <span className="text-[11px] font-medium text-rose-600 tabular-nums">
              {kpis.returnRate || 0}% retour
            </span>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100">
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-slate-900 rounded-full transition-all duration-500"
                style={{ width: `${Math.min(kpis.deliveryRate || 0, 100)}%` }}
              />
            </div>
          </div>
        </div>

        <div className="card-premium p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">CA encaissé (livré)</span>
            <DollarSign className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {(kpis.totalRevenue || 0).toLocaleString()}
            </span>
            <span className="text-xs font-semibold text-slate-400">DH</span>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs tabular-nums">
            <span className="text-slate-500">CA projeté</span>
            <span className="font-semibold text-slate-800">{(kpis.projectedRevenue || 0).toLocaleString()} DH</span>
          </div>
        </div>

        <div className="card-premium p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Leads & confirmation</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">{kpis.conversionRate || 0}%</span>
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              {kpis.convertedLeads || 0} / {kpis.totalLeads || 0}
            </span>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">Total leads</span>
            <button
              onClick={() => onNavigate('leads')}
              className="font-semibold text-slate-900 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              Ouvrir <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Grouped Stock Alert Strip (1 compact line instead of 15 cards) */}
      {lowStock.length > 0 && (
        <div className="bg-white border border-slate-200/90 border-l-4 border-l-amber-500 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-xs font-bold text-slate-900">Stock à surveiller</span>
            {outOfStockCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold">
                {outOfStockCount} rupture{outOfStockCount > 1 ? 's' : ''}
              </span>
            )}
            {lowOnlyCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold">
                {lowOnlyCount} stock bas
              </span>
            )}
            <span className="text-[11px] text-slate-500 truncate max-w-md">
              {lowStock.slice(0, 3).map((i) => `${i.produit}${i.variante ? ` (${i.variante})` : ''}`).join(', ')}
              {lowStock.length > 3 ? ` +${lowStock.length - 3}` : ''}
            </span>
          </div>
          <button
            onClick={() => onNavigate('inventory')}
            className="text-xs font-semibold text-slate-900 hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            Inventaire <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Middle Grid: Top Produits & Transporteurs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Top Products (2 cols) */}
        <div className="card-premium p-4 lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Top Produits</h3>
            <button
              onClick={() => onNavigate('products')}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
            >
              Catalogue <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {topProducts.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">Aucune commande sur cette période</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 font-semibold text-[11px]">
                    <th className="text-left pb-2">Produit</th>
                    <th className="text-right pb-2">Cmds</th>
                    <th className="text-right pb-2">Livrées</th>
                    <th className="text-right pb-2">Taux</th>
                    <th className="text-right pb-2">CA Livré</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {topProducts.map((p) => (
                    <tr key={p.name} className="hover:bg-slate-50/70">
                      <td className="py-2.5 font-semibold text-slate-900">{p.name}</td>
                      <td className="py-2.5 text-right text-slate-600">{p.total}</td>
                      <td className="py-2.5 text-right text-emerald-700 font-semibold">{p.delivered}</td>
                      <td className="py-2.5 text-right">
                        <span className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                          p.rate >= 65 ? 'bg-emerald-50 text-emerald-700' : p.rate >= 45 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                        }`}>
                          {p.rate}%
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-bold text-slate-900">{p.ca.toLocaleString()} DH</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Carriers Comparison (1 col) */}
        <div className="card-premium p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900">Transporteurs</h3>
              <Truck className="w-4 h-4 text-slate-400" />
            </div>
            <div className="space-y-3">
              {carriers.map((c) => (
                <div key={c.name} className="p-3 rounded-lg bg-slate-50/80 border border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900">{c.name}</span>
                    <span className="font-bold text-slate-900 tabular-nums">{c.rate}% livré</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-slate-900 rounded-full"
                      style={{ width: `${Math.min(c.rate, 100)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>{c.total} colis</span>
                    <span className="text-emerald-700 font-medium">{c.delivered} livrées</span>
                    <span className="text-rose-600 font-medium">{c.returned} retours</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <button
            onClick={() => onNavigate('orders')}
            className="mt-3 text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 self-end cursor-pointer"
          >
            Voir expéditions <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom Grid: Agents & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card-premium p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Performance Équipe</h3>
            <button
              onClick={() => onNavigate('team')}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
            >
              Détails <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {agents.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">Aucun agent enregistré</p>
            ) : (
              agents.map((agent, i) => (
                <div key={agent.name} className="py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-md bg-slate-100 text-slate-600 font-bold text-[11px] flex items-center justify-center shrink-0 tabular-nums">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-xs text-slate-900 truncate">{agent.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {agent.converted} / {agent.assigned} confirmés
                      </p>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <span className="font-bold text-xs text-emerald-700">{agent.rate}%</span>
                    <p className="text-[11px] text-slate-500">{(agent.revenue || 0).toLocaleString()} DH</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card-premium p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">Activité récente</h3>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>

          <div className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">Aucune activité récente</p>
            ) : (
              logs.slice(0, 6).map((log) => (
                <div key={log.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                      String(log.type || '').includes('ERROR')
                        ? 'bg-rose-500'
                        : String(log.type || '').includes('SENT') || String(log.type || '').includes('CONVERTED')
                        ? 'bg-emerald-500'
                        : 'bg-slate-400'
                    }`} />
                    <p className="text-slate-700 truncate">{log.message}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono shrink-0 tabular-nums">
                    {new Date(log.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

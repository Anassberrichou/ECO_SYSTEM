import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  PackageCheck,
  CheckCircle2,
  XCircle,
  Truck,
  RotateCcw,
  AlertTriangle,
  ArrowUpRight,
  DollarSign,
  Users,
  Clock,
  Send,
  RefreshCw,
  ShoppingBag,
  Activity,
  Zap,
  Target
} from 'lucide-react';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, getOrderCandidateDates, getLeadCandidateDates } from '../utils/dateUtils';

export function DashboardTab({
  stats,
  orders = [],
  leads = [],
  onNavigate,
  onBulkSendMaberr,
  onSyncAll,
  sendingMaberr,
  syncing,
  onOpenImportModal
}) {
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const serverKpis = stats?.kpis || {};
  const lowStock = stats?.lowStockItems || [];
  const agents = stats?.agentPerformance || [];
  const logs = stats?.recentLogs || [];

  // Date-filtered orders & leads
  const filteredOrders = useMemo(() => {
    return filterByDate(
      orders,
      dateFilter,
      exactDate,
      customStart,
      customEnd,
      getOrderCandidateDates
    );
  }, [orders, dateFilter, exactDate, customStart, customEnd]);

  const filteredLeads = useMemo(() => {
    return filterByDate(
      leads,
      dateFilter,
      exactDate,
      customStart,
      customEnd,
      getLeadCandidateDates
    );
  }, [leads, dateFilter, exactDate, customStart, customEnd]);

  // Compute KPIs dynamically when filtering by date
  const isDateFiltered = dateFilter !== 'all' || !!exactDate || !!customStart;

  const kpis = useMemo(() => {
    if (!isDateFiltered) return serverKpis;

    let deliveredCount = 0;
    let returnedCount = 0;
    let canceledCount = 0;
    let inProgressCount = 0;
    let deliveredRevenue = 0;

    filteredOrders.forEach(o => {
      const price = Number(o.prix || o.montantCOD) || 0;
      const status = String(o.statut || '').toUpperCase();
      const label = String(o.statutLabel || '').toLowerCase();

      if (status.includes("DELIVERED") || label.includes("livré")) {
        deliveredCount++;
        deliveredRevenue += price;
      } else if (status.includes("RETURN") || label.includes("retour")) {
        returnedCount++;
      } else if (status.includes("CANCEL") || label.includes("annul") || o.confirmation === "Annuler") {
        canceledCount++;
      } else {
        inProgressCount++;
      }
    });

    const totalOrders = filteredOrders.length;
    const totalLeads = filteredLeads.length;
    const deliveryRate = totalOrders > 0 ? Math.round((deliveredCount / totalOrders) * 100) : 0;

    return {
      totalOrders,
      totalLeads,
      deliveredOrders: deliveredCount,
      returnedOrders: returnedCount,
      canceledOrders: canceledCount,
      inProgressOrders: inProgressCount,
      totalRevenue: deliveredRevenue,
      deliveryRate
    };
  }, [isDateFiltered, serverKpis, filteredOrders, filteredLeads]);

  return (
    <div className="space-y-6">
      {/* Top Banner / Welcome */}
      <div className="relative bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-2xl p-6 sm:p-8 text-white shadow-xl overflow-hidden animate-fade-in-up">
        {/* Decorative background elements */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-rose-500/10 rounded-full blur-[80px] -translate-y-1/2 translate-x-1/4 pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-amber-500/8 rounded-full blur-[60px] translate-y-1/3 -translate-x-1/4 pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-400/20 backdrop-blur-sm">
                <Activity className="w-3 h-3" />
                Système COD Maroc
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                En direct
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black mt-2 tracking-tight">
              Tableau de Bord & Performance
            </h1>
            <p className="text-sm text-slate-400 mt-1.5 max-w-xl">
              Vue globale de vos leads, confirmations, expéditions Maberr et stocks en temps réel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={onBulkSendMaberr}
              disabled={sendingMaberr}
              className="btn-primary text-xs disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingMaberr ? 'Envoi...' : 'Envoyer → Maberr'}</span>
            </button>

            <button
              onClick={onSyncAll}
              disabled={syncing}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-white font-semibold text-xs border border-white/10 transition-all cursor-pointer active-scale disabled:opacity-50 backdrop-blur-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>
      </div>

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
        label="Filtrer les performances par date :"
      />

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* Total Orders */}
        <div className="card-premium kpi-card blue relative p-5 animate-fade-in-up stagger-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Commandes</span>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <PackageCheck className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="kpi-number animate-counter-up">{kpis.totalOrders || 0}</span>
            <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
              {kpis.inProgressOrders || 0} en transit
            </span>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-emerald-600 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> {kpis.deliveredOrders || 0} Livrées
            </span>
            <span className="flex items-center gap-1.5 text-rose-600 font-semibold">
              <RotateCcw className="w-3.5 h-3.5" /> {kpis.returnedOrders || 0} Retours
            </span>
          </div>
        </div>

        {/* Delivery Rate */}
        <div className="card-premium kpi-card green relative p-5 animate-fade-in-up stagger-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Taux de Livraison</span>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="kpi-number animate-counter-up">{kpis.deliveryRate || 0}%</span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
              <Target className="w-3 h-3" /> 85%
            </span>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100">
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-emerald-400 rounded-full transition-all duration-1000 ease-out relative"
                style={{ width: `${Math.min(kpis.deliveryRate || 0, 100)}%` }}
              >
                <div className="absolute inset-0 bg-white/20 animate-shimmer" />
              </div>
            </div>
          </div>
        </div>

        {/* Revenue */}
        <div className="card-premium kpi-card amber relative p-5 animate-fade-in-up stagger-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">CA Encaissé (Livré)</span>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="kpi-number animate-counter-up">
              {(kpis.totalRevenue || 0).toLocaleString()}
            </span>
            <span className="text-base font-bold text-slate-400">DH</span>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>CA Projeté:</span>
            <span className="font-bold text-slate-800">{(kpis.projectedRevenue || 0).toLocaleString()} DH</span>
          </div>
        </div>

        {/* Leads & Conversion */}
        <div className="card-premium kpi-card purple relative p-5 animate-fade-in-up stagger-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Leads & Conversion</span>
            <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline justify-between">
            <span className="kpi-number animate-counter-up">{kpis.conversionRate || 0}%</span>
            <span className="text-[11px] font-medium text-slate-500">
              {kpis.convertedLeads || 0} / {kpis.totalLeads || 0}
            </span>
          </div>
          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">Taux confirmation</span>
            <span className="font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full">{kpis.conversionRate || 0}%</span>
          </div>
        </div>
      </div>

      {/* Low Stock Alert Section */}
      {lowStock.length > 0 && (
        <div className="bg-amber-50/80 border border-amber-200/80 rounded-2xl p-5 shadow-xs animate-fade-in-up">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center animate-pulse">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-amber-900 text-sm">
                  Alerte Stock Faible
                </h3>
                <p className="text-[11px] text-amber-700/70">
                  {lowStock.length} produit{lowStock.length > 1 ? 's' : ''} en stock critique
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('inventory')}
              className="text-xs font-bold text-amber-800 hover:text-amber-950 flex items-center gap-1 cursor-pointer hover:bg-amber-100 px-3 py-1.5 rounded-lg transition-colors"
            >
              Gérer <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {lowStock.map((item) => (
              <div key={item.id} className="bg-white p-3 rounded-xl border border-amber-100 shadow-xs flex items-center justify-between hover:shadow-md transition-shadow">
                <div>
                  <p className="font-bold text-xs text-slate-900">{item.produit}</p>
                  <p className="text-[11px] text-slate-500">{item.variante || 'Sans variante'}</p>
                </div>
                <div className="text-right">
                  <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-bold ${
                    item.stockRestant <= 0 ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {item.stockRestant <= 0 ? 'Rupture' : `${item.stockRestant} restants`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Two Column Layout: Agent Leaderboard & Activity Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Agent Leaderboard */}
        <div className="card-premium p-5 animate-fade-in-up stagger-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <h3 className="font-black text-slate-900 tracking-tight">Performance des Agents</h3>
            </div>
            <button
              onClick={() => onNavigate('team')}
              className="text-xs font-semibold text-rose-600 hover:text-rose-800 flex items-center gap-1 cursor-pointer hover:bg-rose-50 px-2.5 py-1.5 rounded-lg transition-colors"
            >
              Voir tout <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {agents.length === 0 ? (
              <div className="text-center py-8">
                <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-400 font-medium">Aucun agent enregistré</p>
              </div>
            ) : (
              agents.map((agent, i) => (
                <div key={agent.name} className="py-3 flex items-center justify-between hover:bg-slate-50/50 -mx-2 px-2 rounded-lg transition-colors">
                  <div className="flex items-center gap-3">
                    <span className={`w-7 h-7 rounded-lg font-bold text-xs flex items-center justify-center ${
                      i === 0 ? 'bg-amber-100 text-amber-700' :
                      i === 1 ? 'bg-slate-100 text-slate-600' :
                      i === 2 ? 'bg-amber-50 text-amber-600' :
                      'bg-slate-50 text-slate-500'
                    }`}>
                      {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}
                    </span>
                    <div>
                      <p className="font-bold text-sm text-slate-900">{agent.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {agent.converted} convertis sur {agent.assigned} assignés
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-sm text-emerald-600">
                      {agent.rate}%
                    </span>
                    <p className="text-[11px] text-slate-500 font-medium">
                      {(agent.revenue || 0).toLocaleString()} DH
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Activity Feed */}
        <div className="card-premium p-5 animate-fade-in-up stagger-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
              <h3 className="font-black text-slate-900 tracking-tight">Journal des Activités</h3>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Temps réel
            </span>
          </div>

          <div className="space-y-2.5">
            {logs.length === 0 ? (
              <div className="text-center py-8">
                <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs text-slate-400 font-medium">Aucune activité récente</p>
              </div>
            ) : (
              logs.slice(0, 6).map((log) => (
                <div key={log.id} className="flex items-start gap-3 p-3 rounded-xl bg-slate-50/80 border border-slate-100 text-xs hover:bg-slate-100/60 transition-colors">
                  <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                    log.type.includes('ERROR') ? 'bg-rose-500 shadow-sm shadow-rose-500/50' :
                    log.type.includes('SENT') || log.type.includes('CONVERTED') ? 'bg-emerald-500 shadow-sm shadow-emerald-500/50' : 'bg-blue-500 shadow-sm shadow-blue-500/50'
                  }`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-slate-800 font-medium leading-relaxed">{log.message}</p>
                    <p className="text-[10px] text-slate-400 mt-1 font-mono">
                      {new Date(log.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} — {log.type}
                    </p>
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

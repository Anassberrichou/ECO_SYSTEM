import React, { useState, useMemo, useEffect } from 'react';
import {
  TrendingUp,
  DollarSign,
  Truck,
  RotateCcw,
  Package,
  BarChart3,
  Calendar,
  Download,
  Plus,
  Trash2,
  Megaphone,
  Box,
  Briefcase,
  Sliders,
  ArrowUpRight,
  ArrowDownRight,
  Wallet,
  Users,
  Coffee,
  Smartphone,
  Wrench,
  CreditCard,
  Target,
  FileSpreadsheet
} from 'lucide-react';
import { exportFinanceToCSV } from '../utils/exportUtils';
import { NewExpenseModal } from './NewExpenseModal';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, getOrderCandidateDates, formatDateFR } from '../utils/dateUtils';
import * as api from '../api';

export function FinanceTab({ orders = [], inventory = [], stats, settings = {}, onSaveSettings }) {
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [flowFilter, setFlowFilter] = useState('ALL'); // ALL | INCOME | EXPENSE
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expenses, setExpenses] = useState([]);
  const [advancedFinance, setAdvancedFinance] = useState(null);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);

  // Configurable delivery & packaging fees
  const [fraisLivre, setFraisLivre] = useState(settings.fraisLivraisonLivre || 38);
  const [fraisRetour, setFraisRetour] = useState(settings.fraisLivraisonRetour || 15);
  const [coutEmballage, setCoutEmballage] = useState(settings.coutEmballage || 5);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [expRes, advRes] = await Promise.all([
        api.fetchExpenses(),
        api.fetchAdvancedFinance()
      ]);
      if (expRes.success) setExpenses(expRes.data || []);
      if (advRes.success) setAdvancedFinance(advRes.data || null);
    } catch (e) {
      console.error('Error fetching finance data:', e);
    }
  };

  const handleAddExpense = async (newExpense) => {
    try {
      const res = await api.createExpense(newExpense);
      if (res.success) {
        setExpenses(prev => [res.data, ...prev]);
        loadData();
      }
    } catch (e) {
      console.error('Error adding transaction:', e);
    }
  };

  const handleDeleteExpense = async (id) => {
    if (confirm('Voulez-vous supprimer cette transaction ?')) {
      try {
        const res = await api.deleteExpense(id);
        if (res.success) {
          setExpenses(prev => prev.filter(e => e.id !== id));
          loadData();
        }
      } catch (e) {
        console.error('Error deleting transaction:', e);
      }
    }
  };

  // Date-filter orders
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

  // Date-filter expenses/transactions
  const dateFilteredExpenses = useMemo(() => {
    return filterByDate(
      expenses,
      dateFilter,
      exactDate,
      customStart,
      customEnd,
      e => [e.date, e.createdAt]
    );
  }, [expenses, dateFilter, exactDate, customStart, customEnd]);

  const filteredExpenses = useMemo(() => {
    return dateFilteredExpenses.filter(e => {
      // Flow filter
      const flow = e.flowType || (['ASICS', 'XGUIN', 'AIR', 'CREDIT'].includes(e.category || e.type) ? 'INCOME' : 'EXPENSE');
      if (flowFilter !== 'ALL' && flow !== flowFilter) return false;

      // Category filter
      const cat = e.category || e.type || 'AUTRE';
      if (selectedCategory !== 'ALL' && cat !== selectedCategory) return false;

      // Search query
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matchCat = cat.toLowerCase().includes(q);
        const matchSource = (e.source || '').toLowerCase().includes(q);
        const matchDesc = (e.description || '').toLowerCase().includes(q);
        if (!matchCat && !matchSource && !matchDesc) return false;
      }

      return true;
    });
  }, [dateFilteredExpenses, flowFilter, selectedCategory, searchQuery]);

  // Categorize orders
  const delivered = useMemo(() => filteredOrders.filter(o =>
    o.statut?.includes('DELIVERED') || o.statutLabel?.toLowerCase().includes('livré')
  ), [filteredOrders]);

  const inTransit = useMemo(() => filteredOrders.filter(o => {
    const s = (o.statut || '').toUpperCase();
    const l = (o.statutLabel || '').toLowerCase();
    return (s.includes('DISTRIBUTION') || s.includes('SENT') || s.includes('PICKED_UP') ||
      l.includes('transit') || l.includes('en cours') || l.includes('livraison')) &&
      !l.includes('livré') && !s.includes('DELIVERED') && !s.includes('RETURN');
  }), [filteredOrders]);

  const returned = useMemo(() => filteredOrders.filter(o =>
    o.statut?.includes('RETURN') || o.statutLabel?.toLowerCase().includes('retour')
  ), [filteredOrders]);

  // Cost map
  const costMap = useMemo(() => {
    const m = {};
    inventory.forEach(i => {
      if (!m[i.produit]) m[i.produit] = { coutAchat: Number(i.coutAchat) || 0, prixVente: Number(i.prixVente) || 0 };
    });
    return m;
  }, [inventory]);

  // Orders P&L
  const grossDeliveredRevenue = delivered.reduce((s, o) => s + (Number(o.montantCOD || o.prix) || 0), 0);
  const totalCogs = delivered.reduce((s, o) => {
    const qty = Number(o.quantite) || 1;
    const itemCost = costMap[o.marchandise]?.coutAchat || 0;
    return s + itemCost * qty;
  }, 0);

  const totalMaberrFees = (delivered.length * Number(fraisLivre)) + (returned.length * Number(fraisRetour));
  const totalPackagingFees = (delivered.length + returned.length + inTransit.length) * Number(coutEmballage);

  // Sheet Financial Ledger Calculations
  const { sheetIncome, sheetExpense, categorySums } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    const catSums = {};

    filteredExpenses.forEach(e => {
      const amt = Number(e.montant) || 0;
      const cat = e.category || e.type || 'AUTRE';
      const flow = e.flowType || (['ASICS', 'XGUIN', 'AIR', 'CREDIT'].includes(cat) ? 'INCOME' : 'EXPENSE');

      if (!catSums[cat]) catSums[cat] = { flowType: flow, total: 0, count: 0 };
      catSums[cat].total += amt;
      catSums[cat].count++;

      if (flow === 'INCOME') inc += amt;
      else exp += amt;
    });

    return { sheetIncome: inc, sheetExpense: exp, categorySums: catSums };
  }, [filteredExpenses]);

  const adsSpend = categorySums['ADS spent']?.total || 0;
  const supplierSpend = categorySums['SL3A']?.total || 0;
  const teamSpend = categorySums['Team payment']?.total || 0;

  const orderNetProfit = grossDeliveredRevenue - totalCogs - totalMaberrFees - totalPackagingFees - adsSpend;
  const sheetNetBalance = sheetIncome - sheetExpense;

  // Product breakdown
  const productFinance = useMemo(() => {
    const map = {};
    delivered.forEach(o => {
      const prod = o.marchandise || 'Autre';
      if (!map[prod]) map[prod] = { produit: prod, qteVendue: 0, chiffreAffaires: 0, coutAchat: 0 };
      const qty = Number(o.quantite) || 1;
      map[prod].qteVendue += qty;
      map[prod].chiffreAffaires += Number(o.montantCOD || o.prix) || 0;
      map[prod].coutAchat += (costMap[prod]?.coutAchat || 0) * qty;
    });
    return Object.values(map).map(p => ({
      ...p,
      margeBrute: p.chiffreAffaires - p.coutAchat,
      margePct: p.chiffreAffaires > 0 ? Math.round(((p.chiffreAffaires - p.coutAchat) / p.chiffreAffaires) * 100) : 0,
    })).sort((a, b) => b.chiffreAffaires - a.chiffreAffaires);
  }, [delivered, costMap]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-emerald-600" />
            Gestion Financière & Bilan VIPER (Google Sheet Synced)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Suivi complet des Revenus (ASICS, AIR...), Dépenses (SL3A Stock, Ads, Équipe...) et Bénéfice Net Réel
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsExpenseModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>➕ Transaction (Revenu/Dépense)</span>
          </button>

          <button
            onClick={() => exportFinanceToCSV(productFinance)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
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
        activeCount={filteredExpenses.length}
        label="Filtrer la comptabilité par date :"
      />

      {/* VIPER Sheet Bilan Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Total Income Card */}
        <div className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 text-white p-5 rounded-2xl shadow-md space-y-2 border border-emerald-700/50">
          <div className="flex justify-between items-center">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              <ArrowUpRight className="w-4 h-4 text-emerald-400" />
              Total Revenus Enregistrés
            </span>
            <span className="text-xs bg-emerald-950/80 px-2 py-0.5 rounded-full text-emerald-300 font-bold border border-emerald-700">
              Sheet VIPER
            </span>
          </div>
          <div className="text-3xl font-black text-white">{sheetIncome.toLocaleString()} DH</div>
          <p className="text-[11px] text-emerald-200/80">
            ASICS, AIR, XGUIN & Crédits encaissés
          </p>
        </div>

        {/* Total Expense Card */}
        <div className="bg-gradient-to-br from-rose-900 via-rose-800 to-slate-900 text-white p-5 rounded-2xl shadow-md space-y-2 border border-rose-700/50">
          <div className="flex justify-between items-center">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
              <ArrowDownRight className="w-4 h-4 text-rose-400" />
              Total Dépenses Enregistrées
            </span>
            <span className="text-xs bg-rose-950/80 px-2 py-0.5 rounded-full text-rose-300 font-bold border border-rose-700">
              SL3A + Ads + Team
            </span>
          </div>
          <div className="text-3xl font-black text-white">{sheetExpense.toLocaleString()} DH</div>
          <p className="text-[11px] text-rose-200/80">
            Achat Stock ({supplierSpend.toLocaleString()} DH) + Ads ({adsSpend.toLocaleString()} DH)
          </p>
        </div>

        {/* Net Profit Cash Balance Card */}
        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white p-5 rounded-2xl shadow-md space-y-2 border border-slate-700">
          <div className="flex justify-between items-center">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-amber-400" />
              Solde Net Trésorerie
            </span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-bold border ${
              sheetNetBalance >= 0 ? 'bg-emerald-950 text-emerald-400 border-emerald-800' : 'bg-rose-950 text-rose-400 border-rose-800'
            }`}>
              {sheetNetBalance >= 0 ? '+ Bénéficiaire' : '- Déficitaire'}
            </span>
          </div>
          <div className={`text-3xl font-black ${sheetNetBalance >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
            {sheetNetBalance >= 0 ? '+' : ''}{sheetNetBalance.toLocaleString()} DH
          </div>
          <p className="text-[11px] text-slate-400">
            Cashflow réel disponible en trésorerie
          </p>
        </div>
      </div>

      {/* Category Breakdown Cards */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-4">
        <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-emerald-600" />
          Répartition par Catégorie VIPER
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {[
            { cat: 'SL3A', label: '📦 Stock SL3A', icon: Package, color: 'text-amber-600 bg-amber-50 border-amber-200' },
            { cat: 'ADS spent', label: '📢 Pub Ads', icon: Megaphone, color: 'text-purple-600 bg-purple-50 border-purple-200' },
            { cat: 'Team payment', label: '👥 Équipe', icon: Users, color: 'text-blue-600 bg-blue-50 border-blue-200' },
            { cat: 'Deplacements', label: '🚗 Transport', icon: Truck, color: 'text-cyan-600 bg-cyan-50 border-cyan-200' },
            { cat: '9hwa & Makla', label: '☕ Café/Repas', icon: Coffee, color: 'text-orange-600 bg-orange-50 border-orange-200' },
            { cat: 'Recharge', label: '📱 Recharge', icon: Smartphone, color: 'text-indigo-600 bg-indigo-50 border-indigo-200' },
            { cat: 'Fullfilement', label: '📦 Logistics', icon: Box, color: 'text-teal-600 bg-teal-50 border-teal-200' },
            { cat: 'tools', label: '🛠️ Outils', icon: Wrench, color: 'text-slate-700 bg-slate-100 border-slate-200' },
            { cat: 'CREDI', label: '💳 Crédits', icon: CreditCard, color: 'text-rose-600 bg-rose-50 border-rose-200' },
            { cat: 'ASICS', label: '👟 ASICS (Revenu)', icon: Target, color: 'text-emerald-700 bg-emerald-50 border-emerald-200' }
          ].map(c => {
            const data = categorySums[c.cat] || { total: 0, count: 0 };
            return (
              <div
                key={c.cat}
                onClick={() => setSelectedCategory(selectedCategory === c.cat ? 'ALL' : c.cat)}
                className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                  selectedCategory === c.cat ? 'ring-2 ring-emerald-500 shadow-sm' : ''
                } ${c.color}`}
              >
                <div className="flex justify-between items-center text-[11px] font-bold">
                  <span>{c.label}</span>
                  <span className="text-[10px] opacity-75">{data.count} tx</span>
                </div>
                <div className="text-base font-black mt-1">
                  {data.total.toLocaleString()} DH
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Transactions Table & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden space-y-4 p-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            <h3 className="font-black text-slate-900 text-sm">
              Registre des Transactions ({filteredExpenses.length})
            </h3>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <input
              type="text"
              placeholder="Rechercher..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
            />

            {/* Flow Filter */}
            <div className="flex items-center bg-slate-100 p-1 rounded-lg text-xs font-bold">
              {[
                { id: 'ALL', label: 'Tous' },
                { id: 'INCOME', label: '🟢 Revenus' },
                { id: 'EXPENSE', label: '🔴 Dépenses' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setFlowFilter(f.id)}
                  className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                    flowFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Catégorie</th>
                <th className="py-3 px-4">Source / Origine</th>
                <th className="py-3 px-4">Description / Remarque</th>
                <th className="py-3 px-4 text-right">Montant</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-8 text-center text-slate-400">
                    Aucune transaction trouvée.
                  </td>
                </tr>
              ) : (
                filteredExpenses.slice(0, 100).map(e => {
                  const flow = e.flowType || (['ASICS', 'XGUIN', 'AIR', 'CREDIT'].includes(e.category || e.type) ? 'INCOME' : 'EXPENSE');
                  const isIncome = flow === 'INCOME';

                  return (
                    <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap font-mono font-medium">
                        {formatDateFR(e.date || e.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          isIncome ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                        }`}>
                          {isIncome ? '🟢 ENTRÉE' : '🔴 SORTIE'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">{e.category || e.type}</td>
                      <td className="py-3 px-4 text-slate-600">
                        <span className="inline-flex items-center gap-1">
                          {e.source?.includes('VIPER') && (
                            <span className="bg-amber-100 text-amber-800 text-[9px] px-1.5 py-0.2 font-bold rounded">
                              VIPER Sheet
                            </span>
                          )}
                          {e.source || '—'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500">{e.description || '—'}</td>
                      <td className={`py-3 px-4 text-right font-black whitespace-nowrap ${
                        isIncome ? 'text-emerald-600' : 'text-rose-600'
                      }`}>
                        {isIncome ? '+' : '-'}{Number(e.montant).toLocaleString()} DH
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleDeleteExpense(e.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Transaction Modal */}
      <NewExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
        onSave={handleAddExpense}
        inventory={inventory}
      />
    </div>
  );
}

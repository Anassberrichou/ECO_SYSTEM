import React, { useState, useMemo } from 'react';
import {
  Boxes,
  Plus,
  Trash2,
  Edit2,
  Search,
  Download,
  PackagePlus,
  X,
  AlertTriangle,
  TrendingUp
} from 'lucide-react';
import { exportInventoryToCSV } from '../utils/exportUtils';

// Color helper matching the user's sneaker color conventions
function getColorBadgeStyle(variante) {
  const v = String(variante || '').toLowerCase();
  if (v.includes('rouge') || v.includes('red') || v.includes('bordeaux')) {
    return { pill: 'bg-rose-600 text-white', rowBg: 'bg-rose-50/30', dot: 'bg-rose-600', colorName: 'ROUGE' };
  }
  if (v.includes('noir') || v.includes('black')) {
    return { pill: 'bg-slate-900 text-white', rowBg: 'bg-slate-100/50', dot: 'bg-slate-900', colorName: 'NOIR' };
  }
  if (v.includes('safra') || v.includes('jaune') || v.includes('yellow') || v.includes('gold')) {
    return { pill: 'bg-amber-400 text-slate-900', rowBg: 'bg-amber-50/40', dot: 'bg-amber-400', colorName: 'SAFRA' };
  }
  if (v.includes('bleu') || v.includes('blue') || v.includes('navy')) {
    return { pill: 'bg-blue-600 text-white', rowBg: 'bg-blue-50/30', dot: 'bg-blue-600', colorName: 'BLEU' };
  }
  if (v.includes('orange')) {
    return { pill: 'bg-orange-500 text-white', rowBg: 'bg-orange-50/30', dot: 'bg-orange-500', colorName: 'ORANGE' };
  }
  if (v.includes('vert') || v.includes('green')) {
    return { pill: 'bg-emerald-600 text-white', rowBg: 'bg-emerald-50/30', dot: 'bg-emerald-600', colorName: 'VERT' };
  }
  if (v.includes('gris') || v.includes('grey') || v.includes('gray')) {
    return { pill: 'bg-slate-500 text-white', rowBg: 'bg-slate-50/60', dot: 'bg-slate-500', colorName: 'GRIS' };
  }
  if (v.includes('blanc') || v.includes('white')) {
    return { pill: 'bg-white text-slate-800 border border-slate-300', rowBg: '', dot: 'bg-slate-200 border border-slate-400', colorName: 'BLANC' };
  }
  if (v.includes('caramel') || v.includes('marron') || v.includes('beige') || v.includes('brown')) {
    return { pill: 'bg-amber-700 text-white', rowBg: 'bg-amber-50/30', dot: 'bg-amber-700', colorName: 'CARAMEL' };
  }
  const colorPart = String(variante || '').split('/')[0]?.trim().toUpperCase();
  return {
    pill: 'bg-slate-200 text-slate-800',
    rowBg: '',
    dot: 'bg-slate-400',
    colorName: colorPart || 'STANDARD'
  };
}

export function InventoryTab({
  inventory = [],
  settings = {},
  onSaveProductCode,
  onUpdateProduct,
  onDeleteProduct,
  onOpenNewProductModal,
  currentUser
}) {
  const isAdmin = currentUser?.role === 'admin';
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'RUPTURE' | 'LOW' | 'OK' | 'RESERVE'
  const [productFilter, setProductFilter] = useState('ALL');
  const [editingItem, setEditingItem] = useState(null);
  const [restockItem, setRestockItem] = useState(null);
  const [restockQty, setRestockQty] = useState(5);
  const [editingCodeProd, setEditingCodeProd] = useState(null);
  const [codeDraft, setCodeDraft] = useState('');

  const productCodePrefixes = settings?.productCodePrefixes || {};

  const uniqueProducts = useMemo(() => {
    const map = {};
    for (const i of inventory) {
      const raw = (i.produit || '').trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      if (!map[key]) map[key] = raw.toUpperCase();
    }
    return Object.values(map);
  }, [inventory]);

  // Global KPIs
  const kpis = useMemo(() => {
    let stockInitial = 0, sortie = 0, vendu = 0, restant = 0, disponible = 0, reserves = 0;
    let valeurStock = 0, valeurSortie = 0, valeurVendu = 0, ruptureCount = 0, lowCount = 0;
    for (const i of inventory) {
      const init = Number(i.stockInitial) || 0;
      const s = Number(i.commandeSortie) || 0;
      const v = Number(i.vendu) || 0;
      const r = Number(i.stockRestant) ?? (init - s - v);
      const res = Number(i.leadsReserve) || 0;
      const d = i.stockDisponible !== undefined ? Number(i.stockDisponible) : (r - res);
      const pv = Number(i.prixVente) || 0;

      stockInitial += init;
      sortie += s;
      vendu += v;
      restant += r;
      reserves += res;
      disponible += d;
      valeurStock += Math.max(0, r) * pv;
      valeurSortie += s * pv;
      valeurVendu += v * pv;
      if (r <= 0) ruptureCount++;
      else if (r <= 5) lowCount++;
    }
    return { stockInitial, sortie, vendu, restant, disponible, reserves, valeurStock, valeurSortie, valeurVendu, ruptureCount, lowCount };
  }, [inventory]);

  // Filtered list
  const filteredInventory = useMemo(() => {
    return inventory.filter((item) => {
      if (productFilter !== 'ALL' && (item.produit || '').trim().toLowerCase() !== productFilter.toLowerCase()) return false;

      const r = Number(item.stockRestant) || 0;
      const res = Number(item.leadsReserve) || 0;
      if (statusFilter === 'RUPTURE' && r > 0) return false;
      if (statusFilter === 'LOW' && (r <= 0 || r > 5)) return false;
      if (statusFilter === 'OK' && r <= 5) return false;
      if (statusFilter === 'RESERVE' && res <= 0) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hit =
          (item.produit || '').toLowerCase().includes(q) ||
          (item.variante || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [inventory, productFilter, statusFilter, searchTerm]);

  // Group filtered items by product name (case-insensitive: "asics" === "ASICS")
  const groupedProducts = useMemo(() => {
    const groups = {};
    for (const item of filteredInventory) {
      const raw = (item.produit || 'Sans nom').trim();
      const key = raw.toLowerCase();
      if (!groups[key]) groups[key] = { displayName: raw.toUpperCase(), items: [] };
      groups[key].items.push(item);
    }

    return Object.values(groups).map(({ displayName: productName, items }) => {
      // Sort variants by color then numeric size
      const sortedItems = [...items].sort((a, b) => {
        const [ca = '', sa = ''] = String(a.variante || '').split('/');
        const [cb = '', sb = ''] = String(b.variante || '').split('/');
        const cCmp = ca.localeCompare(cb);
        if (cCmp !== 0) return cCmp;
        return (parseFloat(sa) || 0) - (parseFloat(sb) || 0);
      });

      let buyQty = 0, buyCost = 0, soldQty = 0, soldRev = 0;
      let restQty = 0, restVal = 0, sortieQty = 0, sortieVal = 0;
      const byColor = {};

      for (const it of sortedItems) {
        const init = Number(it.stockInitial) || 0;
        const s = Number(it.commandeSortie) || 0;
        const v = Number(it.vendu) || 0;
        const r = Number(it.stockRestant) || 0;
        const pv = Number(it.prixVente) || 0;
        const ca = Number(it.coutAchat) || 0;
        const unitVal = ca > 0 ? ca : pv;

        buyQty += init;
        buyCost += init * ca;
        soldQty += v;
        soldRev += v * pv;
        restQty += Math.max(0, r);
        restVal += Math.max(0, r) * unitVal;
        sortieQty += s;
        sortieVal += s * unitVal;

        const style = getColorBadgeStyle(it.variante);
        if (!byColor[style.colorName]) {
          byColor[style.colorName] = { name: style.colorName, pill: style.pill, rest: 0, sortie: 0 };
        }
        byColor[style.colorName].rest += Math.max(0, r);
        byColor[style.colorName].sortie += s;
      }

      return {
        productName,
        items: sortedItems,
        summary: {
          buyQty,
          buyCost,
          soldQty,
          soldRev,
          restQty,
          restVal,
          sortieQty,
          sortieVal,
          combinedQty: restQty + sortieQty,
          combinedVal: restVal + sortieVal,
          hasCoutAchat: buyCost > 0,
          colors: Object.values(byColor)
        }
      };
    });
  }, [filteredInventory]);

  const handleEditSubmit = (e) => {
    e.preventDefault();
    if (!editingItem) return;
    onUpdateProduct(editingItem.id, {
      produit: editingItem.produit.trim(),
      variante: (editingItem.variante || '').trim(),
      stockInitial: Math.max(0, Number(editingItem.stockBase ?? editingItem.stockInitial) || 0),
      prixVente: Math.max(0, Number(editingItem.prixVente) || 0),
      coutAchat: Math.max(0, Number(editingItem.coutAchat) || 0),
    });
    setEditingItem(null);
  };

  const handleRestockSubmit = (e) => {
    e.preventDefault();
    if (!restockItem) return;
    const add = parseInt(restockQty, 10) || 0;
    if (add <= 0) return;
    const currentBase = Number(restockItem.stockBase ?? restockItem.stockInitial) || 0;
    onUpdateProduct(restockItem.id, {
      stockInitial: currentBase + add
    });
    setRestockItem(null);
    setRestockQty(5);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Boxes className="w-5 h-5 text-amber-600" />
            Gestion des Stocks & Inventaire
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
              {inventory.length} variante{inventory.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Base de stock en direct : Sorties (en livraison), Vendus (Livrés), Retours (Reçu par client ➜ retour au stock), Réserves Leads.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={() => exportInventoryToCSV(filteredInventory)}
            className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-sm cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          {isAdmin && (
            <button
              onClick={onOpenNewProductModal}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-md shadow-amber-600/20 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Ajouter Produit / Pointures</span>
            </button>
          )}
        </div>
      </div>

      {/* Global KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Stock Initial</span>
          <p className="text-2xl font-black text-slate-900 mt-1">{kpis.stockInitial}</p>
          <span className="text-[11px] text-slate-500">Total entré en stock</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Cmd Sortie</span>
          <p className="text-2xl font-black text-blue-600 mt-1">{kpis.sortie}</p>
          <span className="text-[11px] text-blue-600 font-semibold">{kpis.valeurSortie.toLocaleString()} DH dehors</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Vendu (Livré)</span>
          <p className="text-2xl font-black text-emerald-600 mt-1">{kpis.vendu}</p>
          <span className="text-[11px] text-emerald-600 font-semibold">{kpis.valeurVendu.toLocaleString()} DH CA</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Stock Restant</span>
          <p className="text-2xl font-black text-amber-600 mt-1">{kpis.restant}</p>
          <span className="text-[11px] text-slate-500 font-semibold">{kpis.valeurStock.toLocaleString()} DH entrepôt</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs col-span-2 lg:col-span-1">
          <span className="text-[11px] font-bold text-slate-400 uppercase">Stock Disponible</span>
          <p className={`text-2xl font-black mt-1 ${kpis.disponible <= 0 ? 'text-rose-600' : 'text-teal-600'}`}>
            {kpis.disponible}
          </p>
          <span className="text-[11px] text-slate-500">
            {kpis.reserves > 0 ? `-${kpis.reserves} en Réserve Leads` : 'Aucune réserve en cours'}
          </span>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Rechercher produit, couleur ou pointure..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'ALL', label: `Tous (${inventory.length})` },
              { id: 'RUPTURE', label: `🔴 Rupture (${kpis.ruptureCount})` },
              { id: 'LOW', label: `🟡 À surveiller (${kpis.lowCount})` },
              { id: 'OK', label: '🟢 En stock (>5)' },
              { id: 'RESERVE', label: '⏳ Avec Réserves' },
            ].map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Product tabs */}
        {uniqueProducts.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold text-slate-400 mr-1">Modèles :</span>
            <button
              type="button"
              onClick={() => setProductFilter('ALL')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                productFilter === 'ALL' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Tous les modèles
            </button>
            {uniqueProducts.map(p => (
              <button
                key={p}
                type="button"
                onClick={() => setProductFilter(p)}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  productFilter === p ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Empty State */}
      {groupedProducts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center space-y-3">
          <Boxes className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-600">Aucun produit trouvé dans l'inventaire.</p>
          {isAdmin && (
            <button
              onClick={onOpenNewProductModal}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer"
            >
              + Ajouter votre premier produit
            </button>
          )}
        </div>
      ) : (
        /* Grouped Product Blocks (Table + Right Summary Sidebar like Google Sheet) */
        <div className="space-y-6">
          {groupedProducts.map(({ productName, items, summary }) => (
            <div key={productName} className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
              {/* Left: Product Variants Table (Desktop) + Cards (Mobile) */}
              <div className="xl:col-span-9 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-sm tracking-wide uppercase">{productName}</span>
                    <span className="text-[11px] bg-white/15 px-2 py-0.5 rounded-full font-semibold">
                      {items.length} variante{items.length > 1 ? 's' : ''}
                    </span>

                    {/* Per-product Order Code Prefix (Admin only edit) */}
                    {isAdmin && editingCodeProd === productName ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          onSaveProductCode?.(productName, codeDraft);
                          setEditingCodeProd(null);
                        }}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          placeholder="Ex: ASI1"
                          value={codeDraft}
                          onChange={(e) => setCodeDraft(e.target.value.toUpperCase())}
                          className="w-24 px-2 py-0.5 rounded-md bg-white text-slate-900 font-mono font-bold text-[11px] uppercase focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="px-2 py-0.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-white text-[10px] font-bold cursor-pointer"
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCodeProd(null)}
                          className="px-1.5 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white text-[10px] cursor-pointer"
                        >
                          ✕
                        </button>
                      </form>
                    ) : isAdmin ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCodeProd(productName);
                          setCodeDraft(productCodePrefixes[productName] || '');
                        }}
                        title="Définir le préfixe de code commande pour ce produit (ex: ASI1 ➜ ASI2, ASI3...)"
                        className={`text-[11px] px-2.5 py-0.5 rounded-full font-mono font-bold transition-colors cursor-pointer ${
                          productCodePrefixes[productName]
                            ? 'bg-amber-400 text-slate-900 hover:bg-amber-300'
                            : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                      >
                        {productCodePrefixes[productName]
                          ? `🏷️ Code: ${productCodePrefixes[productName]}`
                          : '🏷️ + Code (ex: ASI1)'}
                      </button>
                    ) : productCodePrefixes[productName] ? (
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full font-mono font-bold bg-amber-400/90 text-slate-900">
                        🏷️ Code: {productCodePrefixes[productName]}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-xs font-bold text-amber-300">
                    Restant: {summary.restQty} • Sortie: {summary.sortieQty}
                  </span>
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Variante</th>
                        <th className="py-2.5 px-2 text-center">Initial</th>
                        <th className="py-2.5 px-2 text-center">Sortie</th>
                        <th className="py-2.5 px-2 text-center">Vendu</th>
                        <th className="py-2.5 px-2 text-center">Restant</th>
                        <th className="py-2.5 px-2 text-center">Prix</th>
                        <th className="py-2.5 px-2">Alerte Stock</th>
                        <th className="py-2.5 px-2 text-center">Disponible</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {items.map(item => {
                        const style = getColorBadgeStyle(item.variante);
                        const restant = Number(item.stockRestant) || 0;
                        const dispo = item.stockDisponible !== undefined ? Number(item.stockDisponible) : restant;
                        const isRupture = restant <= 0;
                        const isLow = restant > 0 && restant <= 5;

                        return (
                          <tr key={item.id} className={`hover:bg-slate-50/90 transition-colors ${style.rowBg}`}>
                            <td className="py-2 px-3">
                              <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${style.pill}`}>
                                {item.variante || 'Standard'}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-center font-mono font-bold text-slate-700">
                              {item.stockInitial}
                            </td>
                            <td className="py-2 px-2 text-center">
                              <span className={`font-mono font-bold px-2 py-0.5 rounded-full ${item.commandeSortie > 0 ? 'bg-blue-100 text-blue-700' : 'text-slate-400'}`}>
                                {item.commandeSortie || 0}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-center">
                              <span className={`font-mono font-bold px-2 py-0.5 rounded-full ${item.vendu > 0 ? 'bg-emerald-100 text-emerald-700' : 'text-slate-400'}`}>
                                {item.vendu || 0}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-center">
                              <span className={`font-mono font-black text-sm px-2 py-0.5 rounded-lg ${
                                isRupture ? 'bg-rose-100 text-rose-800' : isLow ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                              }`}>
                                {restant}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-center font-bold text-slate-800 whitespace-nowrap">
                              {item.prixVente} DH
                            </td>
                            <td className="py-2 px-2 whitespace-nowrap">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                isRupture
                                  ? 'bg-rose-100 text-rose-800'
                                  : isLow
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}>
                                {item.alerte || (isRupture ? '🔴 Rupture de stock' : isLow ? '🟡 À surveiller' : '🟢 En stock')}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-center">
                              <span
                                title={`Stock restant (${restant}) - Leads en Réserve (${item.leadsReserve || 0})`}
                                className={`font-mono font-black text-xs px-2 py-0.5 rounded-md ${
                                  dispo < 0
                                    ? 'bg-rose-600 text-white'
                                    : dispo === 0
                                    ? 'bg-slate-100 text-rose-600'
                                    : 'bg-teal-50 text-teal-700 border border-teal-200'
                                }`}
                              >
                                {dispo}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right whitespace-nowrap">
                              {isAdmin ? (
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    onClick={() => { setRestockItem(item); setRestockQty(5); }}
                                    title="Réapprovisionner (+ stock)"
                                    className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                                  >
                                    <PackagePlus className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => setEditingItem({ ...item })}
                                    title="Modifier"
                                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-amber-100 text-slate-600 hover:text-amber-700 cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => onDeleteProduct(item.id)}
                                    title="Supprimer"
                                    className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[10px] font-bold text-slate-400">Lecture seule</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Compact Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {items.map(item => {
                    const style = getColorBadgeStyle(item.variante);
                    const restant = Number(item.stockRestant) || 0;
                    const dispo = item.stockDisponible !== undefined ? Number(item.stockDisponible) : restant;
                    const isRupture = restant <= 0;
                    const isLow = restant > 0 && restant <= 5;
                    return (
                      <div key={item.id} className="p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${style.pill}`}>
                              {item.variante || 'Standard'}
                            </span>
                            <span className="text-xs font-bold text-slate-700">{item.prixVente} DH</span>
                          </div>
                          {isAdmin && (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => { setRestockItem(item); setRestockQty(5); }}
                                className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700"
                              >
                                <PackagePlus className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setEditingItem({ ...item })}
                                className="p-1.5 rounded-lg bg-slate-100 text-slate-600"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => onDeleteProduct(item.id)}
                                className="p-1.5 rounded-lg bg-rose-50 text-rose-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="grid grid-cols-5 gap-1 text-center text-[10px]">
                          <div className="bg-slate-50 rounded-lg py-1">
                            <span className="text-slate-400 block">Init</span>
                            <span className="font-mono font-bold text-slate-800">{item.stockInitial}</span>
                          </div>
                          <div className="bg-blue-50 rounded-lg py-1">
                            <span className="text-blue-500 block">Sortie</span>
                            <span className="font-mono font-bold text-blue-700">{item.commandeSortie || 0}</span>
                          </div>
                          <div className="bg-emerald-50 rounded-lg py-1">
                            <span className="text-emerald-500 block">Vendu</span>
                            <span className="font-mono font-bold text-emerald-700">{item.vendu || 0}</span>
                          </div>
                          <div className={`rounded-lg py-1 ${isRupture ? 'bg-rose-100' : isLow ? 'bg-amber-100' : 'bg-emerald-100'}`}>
                            <span className="text-slate-600 block">Restant</span>
                            <span className="font-mono font-black text-slate-900">{restant}</span>
                          </div>
                          <div className={`rounded-lg py-1 ${dispo < 0 ? 'bg-rose-600 text-white' : 'bg-teal-50 text-teal-800'}`}>
                            <span className="opacity-80 block">Dispo</span>
                            <span className="font-mono font-black">{dispo}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right: Per-Product Financial & Color Breakdown Summary (like Sheet cols J-L) */}
              <div className="xl:col-span-3 space-y-3">
                {/* Financial Box */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden text-xs">
                  <div className="px-3.5 py-2.5 bg-slate-100 border-b border-slate-200 font-black text-slate-800 uppercase flex items-center gap-1.5">
                    <TrendingUp className="w-3.5 h-3.5 text-amber-600" />
                    <span>Résumé {productName}</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="font-bold text-rose-600">BUY (Achats)</span>
                      <div className="text-right font-mono">
                        <span className="font-black text-slate-900 mr-2">{summary.buyQty}</span>
                        {summary.hasCoutAchat && (
                          <span className="text-[11px] text-slate-500">{summary.buyCost.toLocaleString()} DH</span>
                        )}
                      </div>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="font-bold text-emerald-600">SOLD (Vendu)</span>
                      <div className="text-right font-mono">
                        <span className="font-black text-slate-900 mr-2">{summary.soldQty}</span>
                        <span className="text-[11px] text-emerald-700 font-bold">{summary.soldRev.toLocaleString()} DH</span>
                      </div>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="font-bold text-amber-600">STOCK (Entrepôt)</span>
                      <div className="text-right font-mono">
                        <span className="font-black text-slate-900 mr-2">{summary.restQty}</span>
                        <span className="text-[11px] text-slate-600">{summary.restVal.toLocaleString()} DH</span>
                      </div>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="font-bold text-blue-600">SORTIE (Dehors)</span>
                      <div className="text-right font-mono">
                        <span className="font-black text-slate-900 mr-2">{summary.sortieQty}</span>
                        <span className="text-[11px] text-slate-600">{summary.sortieVal.toLocaleString()} DH</span>
                      </div>
                    </div>
                    <div className="px-3.5 py-2.5 flex justify-between items-center bg-slate-50 font-black">
                      <span className="text-slate-800">SORTIE + STOCK</span>
                      <div className="text-right font-mono">
                        <span className="text-slate-900 mr-2">{summary.combinedQty}</span>
                        <span className="text-amber-700">{summary.combinedVal.toLocaleString()} DH</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Color Breakdown Box (REST STOCK / SORTIE) */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden text-xs">
                  <div className="grid grid-cols-3 px-3 py-2 bg-slate-100 border-b border-slate-200 font-black text-[10px] text-slate-600 uppercase">
                    <span>Couleur</span>
                    <span className="text-center">Rest Stock</span>
                    <span className="text-center">Sortie</span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {summary.colors.map(col => (
                      <div key={col.name} className="grid grid-cols-3 items-center px-3 py-1.5">
                        <span className={`inline-block w-fit px-2 py-0.5 rounded text-[10px] font-bold ${col.pill}`}>
                          {col.name}
                        </span>
                        <span className="text-center font-mono font-bold text-slate-900">{col.rest}</span>
                        <span className="text-center font-mono font-bold text-blue-700">{col.sortie}</span>
                      </div>
                    ))}
                    <div className="grid grid-cols-3 items-center px-3 py-2 bg-slate-50 font-black text-slate-900">
                      <span className="text-[10px] uppercase">TOTAL</span>
                      <span className="text-center font-mono">{summary.restQty}</span>
                      <span className="text-center font-mono text-blue-700">{summary.sortieQty}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-black text-slate-900 text-base">Modifier l'article</h3>
              <button
                onClick={() => setEditingItem(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Produit</label>
                <input
                  type="text"
                  required
                  value={editingItem.produit}
                  onChange={(e) => setEditingItem({ ...editingItem, produit: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Variante</label>
                <input
                  type="text"
                  value={editingItem.variante || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, variante: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Stock Entrepôt (Base)</label>
                  <input
                    type="number"
                    min="0"
                    value={editingItem.stockBase ?? editingItem.stockInitial}
                    onChange={(e) => setEditingItem({ ...editingItem, stockBase: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Prix Vente</label>
                  <input
                    type="number"
                    min="0"
                    value={editingItem.prixVente}
                    onChange={(e) => setEditingItem({ ...editingItem, prixVente: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Coût Achat</label>
                  <input
                    type="number"
                    min="0"
                    value={editingItem.coutAchat || 0}
                    onChange={(e) => setEditingItem({ ...editingItem, coutAchat: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Restock Modal (+ Réapprovisionnement) */}
      {restockItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <PackagePlus className="w-4 h-4 text-emerald-600" />
                  Réapprovisionner
                </h3>
                <p className="text-xs text-slate-500">
                  {restockItem.produit} — {restockItem.variante || 'Standard'}
                </p>
              </div>
              <button
                onClick={() => setRestockItem(null)}
                className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRestockSubmit} className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl flex justify-between">
                <span className="text-slate-600">Stock Restant actuel :</span>
                <span className="font-mono font-black text-slate-900">{restockItem.stockRestant}</span>
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Quantité à ajouter (+)</label>
                <div className="flex gap-2 mb-2">
                  {[1, 5, 10, 20].map(n => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRestockQty(n)}
                      className={`flex-1 py-1.5 rounded-lg font-bold border cursor-pointer ${
                        Number(restockQty) === n ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      +{n}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min="1"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-black text-center text-sm"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRestockItem(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  Ajouter +{restockQty || 0}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

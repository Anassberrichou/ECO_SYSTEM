import React, { useState } from 'react';
import {
  Boxes,
  Plus,
  AlertTriangle,
  CheckCircle,
  PackageMinus,
  TrendingDown,
  Trash2,
  Edit2,
  DollarSign,
  Search,
  Download
} from 'lucide-react';
import { exportInventoryToCSV } from '../utils/exportUtils';

export function InventoryTab({
  inventory,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onOpenNewProductModal
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [editingItem, setEditingItem] = useState(null);

  // Filter inventory
  const filteredInventory = inventory.filter((item) => {
    const term = searchTerm.toLowerCase();
    return (
      item.produit?.toLowerCase().includes(term) ||
      item.variante?.toLowerCase().includes(term)
    );
  });

  // Calculate totals
  const totalStockInitial = inventory.reduce((sum, i) => sum + (Number(i.stockInitial) || 0), 0);
  const totalSortie = inventory.reduce((sum, i) => sum + (Number(i.commandeSortie) || 0), 0);
  const totalVendu = inventory.reduce((sum, i) => sum + (Number(i.vendu) || 0), 0);
  const totalRestant = inventory.reduce((sum, i) => sum + (Number(i.stockRestant) || 0), 0);
  const totalStockValue = inventory.reduce(
    (sum, i) => sum + (Number(i.stockRestant) || 0) * (Number(i.prixVente) || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Gestion des Stocks & Inventaire
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800">
              {inventory.length} référence{inventory.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Calcul automatique des commandes sorties (en transit) et des ventes (livrées Maberr).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => exportInventoryToCSV(filteredInventory)}
            title="Exporter l'inventaire en CSV"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={onOpenNewProductModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-sm shadow-md shadow-amber-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter Produit / Variante</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Stock Initial</span>
          <p className="text-2xl font-black text-slate-900 mt-1">{totalStockInitial}</p>
          <span className="text-[11px] text-slate-500">Achats totaux</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">En Sortie</span>
          <p className="text-2xl font-black text-blue-600 mt-1">{totalSortie}</p>
          <span className="text-[11px] text-slate-500">En cours de livraison</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Vendus (Livrées)</span>
          <p className="text-2xl font-black text-emerald-600 mt-1">{totalVendu}</p>
          <span className="text-[11px] text-slate-500">Colis confirmés livrés</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Stock Restant</span>
          <p className="text-2xl font-black text-amber-600 mt-1">{totalRestant}</p>
          <span className="text-[11px] text-slate-500 font-semibold">{totalStockValue.toLocaleString()} DH de valeur</span>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center justify-between">
        <div className="relative max-w-sm w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Rechercher produit ou variante..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500"
          />
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> OK (&gt; 5)</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> À surveiller (1-5)</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span> Rupture (&le; 0)</span>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Produit</th>
                <th className="py-3 px-4">Variante</th>
                <th className="py-3 px-4 text-center">Stock Initial</th>
                <th className="py-3 px-4 text-center">En Sortie</th>
                <th className="py-3 px-4 text-center">Vendu</th>
                <th className="py-3 px-4 text-center">Stock Restant</th>
                <th className="py-3 px-4 text-center">Stock Disponible</th>
                <th className="py-3 px-4">Prix Vente</th>
                <th className="py-3 px-4">Alerte Stock</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInventory.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-8 text-center text-slate-400">
                    Aucun produit dans l'inventaire.
                  </td>
                </tr>
              ) : (
                filteredInventory.map((item) => {
                  const isRupture = item.stockRestant <= 0;
                  const isLow = item.stockRestant > 0 && item.stockRestant <= 5;
                  const dispo = item.stockDisponible !== undefined ? item.stockDisponible : (item.stockRestant - (item.leadsReserve || 0));

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isRupture ? 'bg-rose-50/20' : isLow ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      {/* Product Name */}
                      <td className="py-3 px-4 font-bold text-slate-900 text-sm">{item.produit}</td>

                      {/* Variant */}
                      <td className="py-3 px-4">
                        <span className="inline-block bg-slate-100 px-2 py-0.5 rounded-md font-medium text-slate-700">
                          {item.variante || 'Standard'}
                        </span>
                      </td>

                      {/* Stock Initial */}
                      <td className="py-3 px-4 text-center">
                        <span className="font-mono font-semibold text-slate-700">{item.stockInitial}</span>
                      </td>

                      {/* Commande Sortie */}
                      <td className="py-3 px-4 text-center">
                        <span className="font-mono font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full" title="Commandes en cours d'expédition">
                          {item.commandeSortie || 0}
                        </span>
                      </td>

                      {/* Vendu */}
                      <td className="py-3 px-4 text-center">
                        <span className="font-mono font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full" title="Commandes livrées confirmées">
                          {item.vendu || 0}
                        </span>
                      </td>

                      {/* Stock Restant */}
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`font-mono font-extrabold text-sm px-2.5 py-1 rounded-lg ${
                            isRupture
                              ? 'bg-rose-100 text-rose-800'
                              : isLow
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {item.stockRestant}
                        </span>
                      </td>

                      {/* Stock Disponible (Restant - Réserve) */}
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`font-mono font-bold text-xs px-2 py-0.5 rounded-md ${
                            dispo <= 0
                              ? 'bg-slate-100 text-rose-600'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          }`}
                          title={`Stock restant (${item.stockRestant}) - Leads en réserve (${item.leadsReserve || 0})`}
                        >
                          {dispo}
                        </span>
                      </td>

                      {/* Price */}
                      <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                        {item.prixVente} <span className="text-xs font-normal text-slate-500">DH</span>
                      </td>

                      {/* Alerte */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold ${
                            isRupture
                              ? 'bg-rose-100 text-rose-800 border border-rose-200'
                              : isLow
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          }`}
                        >
                          {item.alerte}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Edit stock initial */}
                          <button
                            onClick={() => {
                              const newStock = prompt(
                                `Modifier le stock initial pour ${item.produit} (${item.variante}):`,
                                item.stockInitial
                              );
                              if (newStock !== null && !isNaN(newStock)) {
                                onUpdateProduct(item.id, { stockInitial: Number(newStock) });
                              }
                            }}
                            title="Modifier le stock initial"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete */}
                          <button
                            onClick={() => onDeleteProduct(item.id)}
                            title="Supprimer ce produit"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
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
    </div>
  );
}

import React, { useState, useMemo, useEffect } from 'react';
import {
  Tag,
  Plus,
  Search,
  Filter,
  Eye,
  Edit,
  Trash2,
  Power,
  Layers,
  Package,
  CheckCircle2,
  XCircle,
  TrendingUp,
  Boxes,
  Sparkles,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { ProductFormModal } from './ProductFormModal';
import { ProductViewModal } from './ProductViewModal';
import * as api from '../api';

export function ProductsTab({ showToast, onProductSaved, currentUser }) {
  const isAdmin = currentUser?.role === 'admin';
  const [products, setProducts] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  // Modals
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);

  useEffect(() => {
    loadProducts();
  }, []);

  const loadProducts = async () => {
    setLoading(true);
    try {
      const res = await api.fetchProducts();
      if (res.success) {
        setProducts(res.data || []);
        setStats(res.stats || null);
      }
    } catch (err) {
      console.error('Error fetching products:', err);
      if (showToast) showToast('error', 'Erreur lors du chargement des produits');
    } finally {
      setLoading(false);
    }
  };

  // List of unique categories and brands for filter dropdowns
  const categoriesList = useMemo(() => {
    return ['ALL', ...new Set(products.map(p => p.categorie).filter(Boolean))];
  }, [products]);

  const brandsList = useMemo(() => {
    return ['ALL', ...new Set(products.map(p => p.marque).filter(Boolean))];
  }, [products]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      // Search
      if (searchQuery) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = (p.nom || '').toLowerCase().includes(q);
        const matchSku = (p.sku || '').toLowerCase().includes(q);
        const matchCat = (p.categorie || '').toLowerCase().includes(q);
        const matchBrand = (p.marque || '').toLowerCase().includes(q);
        if (!matchName && !matchSku && !matchCat && !matchBrand) return false;
      }

      // Category filter
      if (categoryFilter !== 'ALL' && p.categorie !== categoryFilter) return false;

      // Brand filter
      if (brandFilter !== 'ALL' && p.marque !== brandFilter) return false;

      // Status filter
      if (statusFilter !== 'ALL' && p.statut !== statusFilter) return false;

      return true;
    });
  }, [products, searchQuery, categoryFilter, brandFilter, statusFilter]);

  // Pagination slice
  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage) || 1;
  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredProducts.slice(start, start + itemsPerPage);
  }, [filteredProducts, currentPage, itemsPerPage]);

  // Handlers
  const handleCreateProduct = () => {
    setSelectedProduct(null);
    setIsFormModalOpen(true);
  };

  const handleEditProduct = (prod) => {
    setSelectedProduct(prod);
    setIsFormModalOpen(true);
  };

  const handleViewProduct = (prod) => {
    setSelectedProduct(prod);
    setIsViewModalOpen(true);
  };

  const handleSaveProduct = async (productData) => {
    try {
      if (selectedProduct?.id) {
        // Edit existing product
        const res = await api.updateProduct(selectedProduct.id, productData);
        if (res.success) {
          if (showToast) showToast('success', `Produit "${res.data.nom}" mis à jour avec succès !`);
          loadProducts();
          if (onProductSaved) onProductSaved();
        }
      } else {
        // Create new product
        const res = await api.createProduct(productData);
        if (res.success) {
          if (showToast) showToast('success', `Produit "${res.data.nom}" créé avec succès !`);
          loadProducts();
          if (onProductSaved) onProductSaved();
        }
      }
    } catch (err) {
      console.error('Error saving product:', err);
      if (showToast) showToast('error', 'Échec de l\'enregistrement du produit');
    }
  };

  const handleToggleStatus = async (id, currentNom) => {
    try {
      const res = await api.toggleProductStatus(id);
      if (res.success) {
        if (showToast) showToast('success', `Statut du produit "${res.data.nom}" mis à jour : ${res.data.statut}`);
        loadProducts();
        if (onProductSaved) onProductSaved();
      }
    } catch (err) {
      console.error('Error toggling product status:', err);
      if (showToast) showToast('error', 'Erreur de changement de statut');
    }
  };

  const handleDeleteProduct = async (id, nom) => {
    if (confirm(`Êtes-vous sûr de vouloir supprimer le produit "${nom}" ?`)) {
      try {
        const res = await api.deleteProduct(id);
        if (res.success) {
          if (showToast) showToast('success', `Produit "${nom}" supprimé avec succès.`);
          loadProducts();
          if (onProductSaved) onProductSaved();
        }
      } catch (err) {
        console.error('Error deleting product:', err);
        if (showToast) showToast('error', 'Erreur de suppression du produit');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Tag className="w-5 h-5 text-rose-600" />
            Gestion des Produits (Catalogue Sneakers)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Interface complète pour gérer vos articles, tarifs, couleurs, pointures et variantes de stock
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={handleCreateProduct}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold text-xs shadow-md shadow-rose-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter un produit</span>
          </button>
        )}
      </div>

      {/* Top Dashboard Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex justify-between items-center text-slate-500 text-xs font-bold">
            <span>Total Produits</span>
            <Tag className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {stats?.totalProduits ?? products.length}
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5">articles au catalogue</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex justify-between items-center text-slate-500 text-xs font-bold">
            <span>Produits Actifs</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-emerald-600 mt-1">
            {stats?.produitsActifs ?? products.filter(p => p.statut === 'Actif').length}
          </div>
          <span className="text-[10px] text-emerald-600/70 block mt-0.5">visibles en vente</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex justify-between items-center text-slate-500 text-xs font-bold">
            <span>Produits Inactifs</span>
            <XCircle className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-black text-slate-600 mt-1">
            {stats?.produitsInactifs ?? products.filter(p => p.statut === 'Inactif').length}
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5">masqués ou archivés</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex justify-between items-center text-slate-500 text-xs font-bold">
            <span>Total Variantes</span>
            <Layers className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-rose-600 mt-1">
            {stats?.totalVariantes ?? products.reduce((s, p) => s + (p.totalVariantes || 0), 0)}
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5">combinaisons couleur+taille</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs col-span-2 sm:col-span-1">
          <div className="flex justify-between items-center text-slate-500 text-xs font-bold">
            <span>Stock Total</span>
            <Boxes className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600 mt-1">
            {stats?.stockTotal ?? products.reduce((s, p) => s + (p.stockTotal || 0), 0)}
          </div>
          <span className="text-[10px] text-slate-400 block mt-0.5">unités physiques en stock</span>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Rechercher par nom, SKU, marque, catégorie..."
            value={searchQuery}
            onChange={e => { setSearchQuery(e.target.value); setCurrentPage(1); }}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-medium text-xs"
          />
        </div>

        {/* Dropdown Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Filter */}
          <div className="flex items-center gap-1 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200">
            <span className="text-slate-500 font-bold">Catégorie:</span>
            <select
              value={categoryFilter}
              onChange={e => { setCategoryFilter(e.target.value); setCurrentPage(1); }}
              className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="ALL">Toutes</option>
              {categoriesList.filter(c => c !== 'ALL').map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Brand Filter */}
          <div className="flex items-center gap-1 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200">
            <span className="text-slate-500 font-bold">Marque:</span>
            <select
              value={brandFilter}
              onChange={e => { setBrandFilter(e.target.value); setCurrentPage(1); }}
              className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="ALL">Toutes</option>
              {brandsList.filter(b => b !== 'ALL').map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          {/* Status Filter */}
          <div className="flex items-center gap-1 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200">
            <span className="text-slate-500 font-bold">Statut:</span>
            <select
              value={statusFilter}
              onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}
              className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer"
            >
              <option value="ALL">Tous</option>
              <option value="Actif">🟢 Actif</option>
              <option value="Inactif">⚪ Inactif</option>
            </select>
          </div>
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3.5 px-4">Image</th>
                <th className="py-3.5 px-4">Produit & SKU</th>
                <th className="py-3.5 px-4">Catégorie / Marque</th>
                <th className="py-3.5 px-4">Prix d'achat</th>
                <th className="py-3.5 px-4">Prix de vente</th>
                <th className="py-3.5 px-4 text-center">Stock Total</th>
                <th className="py-3.5 px-4 text-center">Variantes</th>
                <th className="py-3.5 px-4">Statut</th>
                <th className="py-3.5 px-4">Date de création</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {paginatedProducts.length === 0 ? (
                <tr>
                  <td colSpan="10" className="py-12 text-center text-slate-400">
                    <Tag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    Aucun produit ne correspond à votre recherche.
                  </td>
                </tr>
              ) : (
                paginatedProducts.map(p => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    {/* Thumbnail Image */}
                    <td className="py-3 px-4">
                      <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 p-1 flex items-center justify-center overflow-hidden">
                        <img
                          src={p.imagePrincipale}
                          alt={p.nom}
                          className="w-full h-full object-contain rounded-lg"
                          onError={e => { e.target.src = 'https://via.placeholder.com/100?text=No+Img'; }}
                        />
                      </div>
                    </td>

                    {/* Nom & SKU */}
                    <td className="py-3 px-4">
                      <span className="font-extrabold text-slate-900 block text-xs">{p.nom}</span>
                      <span className="font-mono text-[10px] text-slate-400 block">{p.sku}</span>
                    </td>

                    {/* Catégorie & Marque */}
                    <td className="py-3 px-4">
                      <span className="font-bold text-slate-800 block text-xs">{p.categorie}</span>
                      <span className="text-[10px] text-slate-400 block">{p.marque}</span>
                    </td>

                    {/* Prix d'achat */}
                    <td className="py-3 px-4 font-bold text-slate-600 whitespace-nowrap">
                      {Number(p.prixAchat).toLocaleString()} DH
                    </td>

                    {/* Prix de vente */}
                    <td className="py-3 px-4 font-black text-emerald-600 whitespace-nowrap">
                      {Number(p.prixVente).toLocaleString()} DH
                    </td>

                    {/* Stock Total */}
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                        p.stockTotal > 10
                          ? 'bg-emerald-100 text-emerald-800'
                          : p.stockTotal > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}>
                        {p.stockTotal || 0} u
                      </span>
                    </td>

                    {/* Nombre de variantes */}
                    <td className="py-3 px-4 text-center font-bold text-slate-700">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                        {p.totalVariantes || 0} var
                      </span>
                    </td>

                    {/* Statut */}
                    <td className="py-3 px-4">
                      <button
                        onClick={() => handleToggleStatus(p.id, p.nom)}
                        title="Cliquer pour changer le statut"
                        className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold cursor-pointer border transition-all ${
                          p.statut === 'Actif'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {p.statut === 'Actif' ? '🟢 Actif' : '⚪ Inactif'}
                      </button>
                    </td>

                    {/* Date de création */}
                    <td className="py-3 px-4 text-slate-400 whitespace-nowrap text-[11px]">
                      {p.createdAt ? new Date(p.createdAt).toLocaleDateString('fr-FR') : '—'}
                    </td>

                    {/* Actions */}
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleViewProduct(p)}
                          title="Consulter le produit"
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer transition-all"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {isAdmin && (
                          <>
                            <button
                              onClick={() => handleEditProduct(p)}
                              title="Modifier"
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-all"
                            >
                              <Edit className="w-4 h-4" />
                            </button>

                            <button
                              onClick={() => handleToggleStatus(p.id, p.nom)}
                              title={p.statut === 'Actif' ? 'Désactiver' : 'Activer'}
                              className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg cursor-pointer transition-all"
                            >
                              <Power className="w-4 h-4" />
                            </button>

                            <button
                              onClick={() => handleDeleteProduct(p.id, p.nom)}
                              title="Supprimer"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-all"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 flex justify-between items-center text-xs text-slate-500">
            <span>
              Affichage de {paginatedProducts.length} sur {filteredProducts.length} produits
            </span>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <span className="font-bold text-slate-800">
                Page {currentPage} sur {totalPages}
              </span>

              <button
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Product Form Modal (Add / Edit) */}
      <ProductFormModal
        isOpen={isFormModalOpen}
        onClose={() => setIsFormModalOpen(false)}
        onSave={handleSaveProduct}
        product={selectedProduct}
      />

      {/* Product View Modal (Consulter) */}
      <ProductViewModal
        isOpen={isViewModalOpen}
        onClose={() => setIsViewModalOpen(false)}
        product={selectedProduct}
        onEdit={isAdmin ? handleEditProduct : null}
      />
    </div>
  );
}

import React, { useState } from 'react';
import {
  X,
  Tag,
  DollarSign,
  Package,
  Layers,
  Calendar,
  CheckCircle2,
  XCircle,
  Edit,
  ArrowUpRight
} from 'lucide-react';

export function ProductViewModal({ isOpen, onClose, product, onEdit }) {
  if (!isOpen || !product) return null;

  const [selectedImage, setSelectedImage] = useState(product.imagePrincipale || '');
  const allImages = [product.imagePrincipale, ...(product.images || [])].filter(Boolean);

  const cost = parseFloat(product.prixAchat) || 0;
  const price = parseFloat(product.prixVente) || 0;
  const grossMargin = price - cost;
  const marginPct = price > 0 ? Math.round((grossMargin / price) * 100) : 0;

  // Group variants by color for clean display
  const colorGroups = {};
  (product.variantes || []).forEach(v => {
    const c = v.couleur || 'Non spécifiée';
    if (!colorGroups[c]) colorGroups[c] = [];
    colorGroups[c].push(v);
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex justify-between items-start border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-slate-900 text-white flex items-center justify-center font-bold">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-slate-900 text-lg tracking-tight">{product.nom}</h3>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                  product.statut === 'Actif' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                }`}>
                  {product.statut === 'Actif' ? '🟢 Actif' : '⚪ Inactif'}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono">
                SKU: {product.sku} • Marque: {product.marque} • Catégorie: {product.categorie}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onEdit && (
              <button
                onClick={() => { onClose(); onEdit(product); }}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 rounded-xl text-xs font-bold cursor-pointer"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>Modifier</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Gallery & Quick Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Main Image View */}
          <div className="space-y-2">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-2 flex items-center justify-center h-52">
              <img
                src={selectedImage || product.imagePrincipale}
                alt={product.nom}
                className="max-h-full max-w-full object-contain rounded-xl"
                onError={e => { e.target.src = 'https://via.placeholder.com/300?text=Pas+d+image'; }}
              />
            </div>
            {/* Thumbnails */}
            {allImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {allImages.map((img, idx) => (
                  <img
                    key={idx}
                    src={img}
                    alt={`Vue ${idx + 1}`}
                    onClick={() => setSelectedImage(img)}
                    className={`w-12 h-12 object-cover rounded-lg border-2 cursor-pointer transition-all ${
                      selectedImage === img ? 'border-rose-600 scale-105' : 'border-slate-200 opacity-70 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Pricing & Stock Card */}
          <div className="space-y-3">
            <div className="bg-slate-900 text-white p-4 rounded-2xl space-y-3">
              <div className="flex justify-between items-center border-b border-slate-700 pb-2">
                <span className="text-xs text-slate-400 font-bold">Prix de Vente Client</span>
                <span className="text-xl font-black text-emerald-400">{price.toLocaleString()} DH</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-slate-400">Prix d'Achat Fournisseur</span>
                <span className="font-bold text-slate-200">{cost.toLocaleString()} DH</span>
              </div>
              <div className="flex justify-between items-center text-xs pt-1 border-t border-slate-800">
                <span className="text-slate-400">Marge Brute / Unité</span>
                <span className="font-bold text-emerald-400">+{grossMargin.toFixed(2)} DH ({marginPct}%)</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 text-center">
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Stock Total Cumulé</span>
                <span className="text-xl font-black text-slate-900">{product.stockTotal || 0}</span>
                <span className="text-[10px] text-slate-400 block mt-0.5">unités en magasin</span>
              </div>

              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 text-center">
                <span className="text-slate-500 font-bold block text-[10px] uppercase">Total Variantes</span>
                <span className="text-xl font-black text-rose-600">{product.totalVariantes || 0}</span>
                <span className="text-[10px] text-slate-400 block mt-0.5">combinaisons taille/couleur</span>
              </div>
            </div>

            {product.description && (
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 text-xs">
                <span className="font-bold text-slate-700 block mb-0.5">Description:</span>
                <p className="text-slate-600 leading-relaxed">{product.description}</p>
              </div>
            )}
          </div>
        </div>

        {/* Variant Stock Breakdown by Color */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
            <Layers className="w-4 h-4 text-rose-600" />
            Détail du Stock par Couleur et Taille
          </h4>

          {Object.keys(colorGroups).length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">Aucune variante configurée pour ce produit.</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(colorGroups).map(([colorName, vars]) => (
                <div key={colorName} className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-800"></span>
                      Couleur : {colorName}
                    </span>
                    <span className="text-slate-500 font-semibold">
                      Stock Couleur : {vars.reduce((s, v) => s + (Number(v.stock) || 0), 0)} u
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {vars.map((v, idx) => (
                      <div key={idx} className="bg-white p-2 rounded-xl border border-slate-200 text-center text-xs">
                        <span className="text-slate-500 text-[10px] block font-bold">Taille {v.taille}</span>
                        <span className={`text-sm font-black ${
                          v.stock > 3 ? 'text-emerald-700' : v.stock > 0 ? 'text-amber-600' : 'text-rose-600'
                        }`}>
                          {v.stock} u
                        </span>
                        {v.sku && <span className="text-[9px] text-slate-400 font-mono block truncate">{v.sku}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dates footer */}
        <div className="flex justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100">
          <span>Créé le : {product.createdAt ? new Date(product.createdAt).toLocaleDateString('fr-FR') : '—'}</span>
          <span>Dernière modif : {product.updatedAt ? new Date(product.updatedAt).toLocaleDateString('fr-FR') : '—'}</span>
        </div>
      </div>
    </div>
  );
}

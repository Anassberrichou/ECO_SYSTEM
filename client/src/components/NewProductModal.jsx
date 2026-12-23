import React, { useState } from 'react';
import { X, Boxes, Layers, Plus } from 'lucide-react';

const DEFAULT_POINTURES = ['39', '40', '41', '42', '43', '44', '45'];
const COMMON_COLORS = ['Rouge', 'Noir', 'Blanc', 'Safra', 'Bleu', 'Orange', 'Gris', 'Vert', 'Beige', 'Caramel'];

export function NewProductModal({ isOpen, onClose, onSave, onSaveBatch, onSaveProductCode, existingProducts = [] }) {
  if (!isOpen) return null;

  const [mode, setMode] = useState('bulk'); // 'bulk' | 'single'
  const [produit, setProduit] = useState('');
  const [codePrefix, setCodePrefix] = useState('');
  const [variante, setVariante] = useState('');
  const [stockInitial, setStockInitial] = useState(10);
  const [prixVente, setPrixVente] = useState('');
  const [coutAchat, setCoutAchat] = useState('');

  // Bulk mode states
  const [couleur, setCouleur] = useState('Rouge');
  const [pointureQtys, setPointureQtys] = useState(() =>
    DEFAULT_POINTURES.reduce((acc, p) => ({ ...acc, [p]: 0 }), {})
  );
  const [customPointure, setCustomPointure] = useState('');

  const handleAddCustomPointure = () => {
    const val = customPointure.trim();
    if (!val || pointureQtys[val] !== undefined) return;
    setPointureQtys(prev => ({ ...prev, [val]: 1 }));
    setCustomPointure('');
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!produit.trim() || !prixVente) {
      alert('Veuillez renseigner le nom du produit et le prix de vente.');
      return;
    }

    const pv = Math.max(0, parseFloat(prixVente) || 0);
    const ca = Math.max(0, parseFloat(coutAchat) || 0);

    if (mode === 'single') {
      onSave({
        produit: produit.trim(),
        variante: variante.trim(),
        stockInitial: Math.max(0, parseInt(stockInitial, 10) || 0),
        prixVente: pv,
        coutAchat: ca,
      });
    } else {
      const col = couleur.trim();
      const entries = Object.entries(pointureQtys).filter(([, qty]) => Number(qty) >= 0 && qty !== '');
      // Include all pointures where user entered > 0, or if all are 0, include all listed pointures as 0
      const positiveEntries = entries.filter(([, qty]) => Number(qty) > 0);
      const targetEntries = positiveEntries.length > 0 ? positiveEntries : entries;

      if (targetEntries.length === 0) {
        alert('Veuillez renseigner au moins une pointure.');
        return;
      }

      const items = targetEntries.map(([pt, qty]) => ({
        produit: produit.trim(),
        variante: col ? `${col}/${pt}` : pt,
        stockInitial: Math.max(0, parseInt(qty, 10) || 0),
        prixVente: pv,
        coutAchat: ca,
      }));

      if (onSaveBatch) {
        onSaveBatch(items);
      } else {
        items.forEach(it => onSave(it));
      }
    }

    if (codePrefix.trim() && onSaveProductCode) {
      onSaveProductCode(produit.trim(), codePrefix.trim());
    }

    // Reset
    setProduit('');
    setCodePrefix('');
    setVariante('');
    setStockInitial(10);
    setPrixVente('');
    setCoutAchat('');
    setPointureQtys(DEFAULT_POINTURES.reduce((acc, p) => ({ ...acc, [p]: 0 }), {}));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">Ajouter au Stock (Inventaire)</h3>
              <p className="text-[11px] text-slate-500">Saisie manuelle rapide par pointures ou variante unique</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setMode('bulk')}
            className={`flex-1 py-2 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              mode === 'bulk' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-amber-600" />
            <span>Série de Pointures (39→45)</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`flex-1 py-2 rounded-lg transition-all cursor-pointer ${
              mode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            1 Variante Unique
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* Produit & Code Commande */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Nom du Produit *</label>
              <input
                type="text"
                required
                list="existing-inv-products"
                placeholder="Ex: ASICS, GEL, RMAX..."
                value={produit}
                onChange={(e) => setProduit(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 font-bold"
              />
              {existingProducts.length > 0 && (
                <datalist id="existing-inv-products">
                  {existingProducts.map(p => <option key={p} value={p} />)}
                </datalist>
              )}
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Code Commande (ex: ASI1)</label>
              <input
                type="text"
                placeholder="Ex: ASI1 ➜ ASI2, ASI3..."
                value={codePrefix}
                onChange={(e) => setCodePrefix(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 font-mono font-bold uppercase"
              />
            </div>
          </div>

          {/* Prix Vente & Cout Achat */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Prix de Vente (DH) *</label>
              <input
                type="number"
                required
                min="0"
                placeholder="380"
                value={prixVente}
                onChange={(e) => setPrixVente(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 font-bold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Coût d'Achat / unité (DH)</label>
              <input
                type="number"
                min="0"
                placeholder="240"
                value={coutAchat}
                onChange={(e) => setCoutAchat(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
          </div>

          {mode === 'single' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Variante (Couleur/Pointure)</label>
                <input
                  type="text"
                  placeholder="Ex: Rouge/42"
                  value={variante}
                  onChange={(e) => setVariante(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Stock Initial *</label>
                <input
                  type="number"
                  required
                  min="0"
                  value={stockInitial}
                  onChange={(e) => setStockInitial(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 font-bold"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
              {/* Couleur */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Couleur</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {COMMON_COLORS.map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCouleur(c)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        couleur === c
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  placeholder="Autre couleur (ex: Bordeaux, Marron)..."
                  value={couleur}
                  onChange={(e) => setCouleur(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>

              {/* Pointures Grid */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-bold text-slate-700">Quantité par Pointure ({couleur || 'Standard'}/...)</label>
                  <span className="text-[10px] text-slate-500">Seules les pointures &gt; 0 sont ajoutées</span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {Object.entries(pointureQtys).map(([pt, qty]) => (
                    <div key={pt} className="bg-white rounded-xl border border-slate-200 p-1.5 text-center">
                      <span className="block text-[10px] font-black text-slate-500 mb-1">{pt}</span>
                      <input
                        type="number"
                        min="0"
                        value={qty}
                        onChange={(e) =>
                          setPointureQtys(prev => ({ ...prev, [pt]: e.target.value }))
                        }
                        className="w-full text-center font-mono font-bold text-xs py-1 rounded-lg border border-slate-200 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  ))}
                </div>

                {/* Add extra size (e.g. 38, 46, 41.5) */}
                <div className="flex items-center gap-2 mt-2.5">
                  <input
                    type="text"
                    placeholder="Autre taille (ex: 38, 46, 41.5)"
                    value={customPointure}
                    onChange={(e) => setCustomPointure(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomPointure}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Taille
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold shadow-md shadow-amber-600/20 cursor-pointer"
            >
              {mode === 'bulk' ? 'Ajouter la Série au Stock' : 'Ajouter au Stock'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { X, Boxes } from 'lucide-react';

export function NewProductModal({ isOpen, onClose, onSave }) {
  if (!isOpen) return null;

  const [produit, setProduit] = useState('');
  const [variante, setVariante] = useState('');
  const [stockInitial, setStockInitial] = useState(20);
  const [prixVente, setPrixVente] = useState('');
  const [coutAchat, setCoutAchat] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!produit.trim() || !prixVente) {
      alert('Veuillez renseigner le nom du produit et le prix de vente.');
      return;
    }

    onSave({
      produit: produit.trim(),
      variante: variante.trim(),
      stockInitial: Math.max(0, parseInt(stockInitial, 10) || 0),
      prixVente: Math.max(0, parseFloat(prixVente) || 0),
      coutAchat: Math.max(0, parseFloat(coutAchat) || 0),
    });

    // Reset form
    setProduit('');
    setVariante('');
    setStockInitial(20);
    setPrixVente('');
    setCoutAchat('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Boxes className="w-4 h-4" />
            </div>
            <h3 className="font-black text-slate-900 text-lg">Nouveau Produit / Variante</h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-bold text-slate-700 mb-1">Nom du Produit *</label>
            <input
              type="text"
              required
              placeholder="Ex: Asics Gel Kayano 14"
              value={produit}
              onChange={(e) => setProduit(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Variante (Taille, Couleur)</label>
            <input
              type="text"
              placeholder="Ex: Noir 42, Blanc L..."
              value={variante}
              onChange={(e) => setVariante(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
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

            <div>
              <label className="block font-bold text-slate-700 mb-1">Prix de Vente (DH) *</label>
              <input
                type="number"
                required
                placeholder="450"
                value={prixVente}
                onChange={(e) => setPrixVente(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Coût d'Achat (DH) (optionnel)</label>
            <input
              type="number"
              placeholder="220"
              value={coutAchat}
              onChange={(e) => setCoutAchat(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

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
              Ajouter au Stock
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

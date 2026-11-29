import React, { useState } from 'react';
import { X, DollarSign, Megaphone, Box, Briefcase, Plus, ArrowUpRight, ArrowDownRight } from 'lucide-react';

const INCOME_CATEGORIES = ['ASICS', 'XGUIN', 'AIR', 'CREDIT', 'AUTRE_REVENU'];
const EXPENSE_CATEGORIES = [
  'SL3A',
  'ADS spent',
  'Team payment',
  'Deplacements',
  '9hwa & Makla',
  'Recharge',
  'Fullfilement',
  'tools',
  'CREDI',
  'Marketing',
  'AUTRE_DEPENSE'
];

export function NewExpenseModal({ isOpen, onClose, onSave, inventory = [] }) {
  if (!isOpen) return null;

  const [flowType, setFlowType] = useState('EXPENSE'); // INCOME | EXPENSE
  const [category, setCategory] = useState('ADS spent');
  const [source, setSource] = useState('Facebook Ads');
  const [montant, setMontant] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [description, setDescription] = useState('');
  const [produit, setProduit] = useState('Tous');

  const uniqueProducts = ['Tous', ...new Set(inventory.map(i => i.produit))];

  const handleFlowTypeChange = (type) => {
    setFlowType(type);
    if (type === 'INCOME') {
      setCategory('ASICS');
      setSource('Vente Produit');
    } else {
      setCategory('ADS spent');
      setSource('Facebook Ads');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!montant || Number(montant) <= 0) {
      alert('Veuillez saisir un montant valide.');
      return;
    }

    onSave({
      flowType,
      category,
      type: category,
      source,
      montant: Number(montant),
      date,
      description,
      produit
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
              flowType === 'INCOME' ? 'bg-emerald-100 text-emerald-600' : 'bg-rose-100 text-rose-600'
            }`}>
              <DollarSign className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">
                {flowType === 'INCOME' ? 'Ajouter un Revenu (Entrée)' : 'Ajouter une Dépense (Sortie)'}
              </h3>
              <p className="text-[11px] text-slate-500">Maberr & VIPER Financial Ledger</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* Flow Type Switch (Income vs Expense) */}
          <div>
            <label className="block font-bold text-slate-700 mb-1">Type de Transaction</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleFlowTypeChange('EXPENSE')}
                className={`py-2 px-3 rounded-xl border text-center font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  flowType === 'EXPENSE'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <ArrowDownRight className="w-4 h-4" />
                <span>Sortie / Dépense</span>
              </button>

              <button
                type="button"
                onClick={() => handleFlowTypeChange('INCOME')}
                className={`py-2 px-3 rounded-xl border text-center font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                  flowType === 'INCOME'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>Entrée / Revenu</span>
              </button>
            </div>
          </div>

          {/* Category Dropdown */}
          <div>
            <label className="block font-bold text-slate-700 mb-1">Catégorie VIPER</label>
            <select
              value={category}
              onChange={e => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            >
              {(flowType === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map(cat => (
                <option key={cat} value={cat}>
                  {cat === 'SL3A' ? '📦 SL3A (Stock Fournisseur)' : cat === 'ADS spent' ? '📢 ADS spent (Pub Facebook/TikTok)' : cat === 'Team payment' ? '👥 Team payment (Salaires Équipe)' : cat === '9hwa & Makla' ? '☕ 9hwa & Makla (Repas)' : cat}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Source / Platform */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Source / Note</label>
              <input
                type="text"
                required
                placeholder="Ex: Meta Ads, Casa, Abdelah..."
                value={source}
                onChange={e => setSource(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            {/* Amount */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Montant (DH)</label>
              <input
                type="number"
                step="0.01"
                required
                placeholder="Ex: 500"
                value={montant}
                onChange={e => setMontant(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Date */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              />
            </div>

            {/* Product link */}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Produit concerné</label>
              <select
                value={produit}
                onChange={e => setProduit(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
              >
                {uniqueProducts.map(p => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block font-bold text-slate-700 mb-1">Description / Remarque</label>
            <input
              type="text"
              placeholder="Ex: 83 PIECES ASICS XGUIN..."
              value={description}
              onChange={e => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>

          {/* Buttons */}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className={`px-4 py-2 rounded-xl text-white font-bold cursor-pointer shadow-md transition-all ${
                flowType === 'INCOME' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { X, ShieldAlert, Trash2, UserPlus, Phone, AlertTriangle } from 'lucide-react';

export function BlacklistModal({ isOpen, onClose, blacklist = [], onAdd, onDelete }) {
  if (!isOpen) return null;

  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [motif, setMotif] = useState('Refus systématique à la livraison');
  const [isAdding, setIsAdding] = useState(false);

  const handlePhoneChange = (val) => {
    let clean = val.replace(/\D/g, '');
    if (clean.length === 9 && (clean.startsWith('6') || clean.startsWith('7'))) {
      clean = '0' + clean;
    }
    setTelephone(clean);
  };

  const handleAddSubmit = (e) => {
    e.preventDefault();
    if (!telephone) {
      alert('Veuillez saisir un numéro de téléphone.');
      return;
    }
    onAdd({
      nom: nom || 'Client Inconnu',
      telephone,
      motif,
      date: new Date().toISOString().split('T')[0]
    });
    setNom('');
    setTelephone('');
    setIsAdding(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">Liste Noire & Anti-Fraude (Blacklist)</h3>
              <p className="text-[11px] text-slate-500">{blacklist.length} numéro{blacklist.length > 1 ? 's' : ''} bloqué{blacklist.length > 1 ? 's' : ''}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Add */}
        {!isAdding ? (
          <button
            onClick={() => setIsAdding(true)}
            className="w-full py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
          >
            <UserPlus className="w-4 h-4" />
            <span>Ajouter un numéro à la Blacklist</span>
          </button>
        ) : (
          <form onSubmit={handleAddSubmit} className="p-4 bg-rose-50/60 border border-rose-200 rounded-2xl space-y-3 text-xs">
            <p className="font-bold text-rose-900">Bloquer un nouveau numéro :</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Nom du client"
                value={nom}
                onChange={e => setNom(e.target.value)}
                className="px-3 py-2 bg-white rounded-xl border border-slate-200"
              />
              <input
                type="tel"
                required
                placeholder="Téléphone (06XXXXXXXX)"
                value={telephone}
                onChange={e => handlePhoneChange(e.target.value)}
                className="px-3 py-2 bg-white rounded-xl border border-slate-200 font-mono font-bold"
              />
            </div>
            <input
              type="text"
              required
              placeholder="Motif (ex: Refus colis, Faux numéro...)"
              value={motif}
              onChange={e => setMotif(e.target.value)}
              className="w-full px-3 py-2 bg-white rounded-xl border border-slate-200"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="px-3 py-1.5 bg-slate-200 text-slate-700 font-semibold rounded-lg"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-rose-600 text-white font-bold rounded-lg shadow-sm"
              >
                Bloquer
              </button>
            </div>
          </form>
        )}

        {/* Blacklist Items List */}
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {blacklist.length === 0 ? (
            <p className="text-center text-slate-400 py-6 text-xs">Aucun numéro dans la liste noire.</p>
          ) : (
            blacklist.map(b => (
              <div key={b.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs hover:bg-rose-50/30 transition-colors">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded">
                      {b.telephone}
                    </span>
                    <span className="font-bold text-slate-900">{b.nom}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">⚠️ {b.motif} • {b.date}</p>
                </div>
                <button
                  onClick={() => onDelete(b.id)}
                  title="Débloquer ce numéro"
                  className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>

        <button
          onClick={onClose}
          className="w-full py-2.5 bg-slate-900 text-white rounded-xl font-bold text-xs"
        >
          Fermer
        </button>
      </div>
    </div>
  );
}

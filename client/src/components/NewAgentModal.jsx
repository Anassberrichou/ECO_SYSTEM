import React, { useState } from 'react';
import { X, UserPlus, KeyRound, ShieldCheck } from 'lucide-react';

export function NewAgentModal({ isOpen, onClose, onSave }) {
  if (!isOpen) return null;

  const [nom, setNom] = useState('');
  const [role, setRole] = useState('Confirmation');
  const [telephone, setTelephone] = useState('');
  const [createLogin, setCreateLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('agent123');
  const [accountRole, setAccountRole] = useState('agent');

  const handleNameChange = (val) => {
    setNom(val);
    if (!username || username === nom.toLowerCase().replace(/\s+/g, '')) {
      setUsername(val.toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!nom.trim()) {
      alert("Veuillez renseigner le nom de l'agent.");
      return;
    }

    onSave({
      nom: nom.trim(),
      role,
      telephone: telephone.trim(),
      statut: 'Actif',
      createLogin,
      username: username.trim().toLowerCase(),
      password,
      accountRole
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-lg">Ajouter un Membre d'Équipe</h3>
              <p className="text-xs text-slate-500">Profil agent et compte d'accès</p>
            </div>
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
            <label className="block font-bold text-slate-700 mb-1">Nom complet *</label>
            <input
              type="text"
              required
              placeholder="Ex: Sara Mansouri"
              value={nom}
              onChange={(e) => handleNameChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-slate-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Fonction métier *</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-slate-800"
              >
                <option value="Confirmation">Confirmation</option>
                <option value="Livraison">Livraison</option>
                <option value="Gestionnaire">Gestionnaire</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Téléphone</label>
              <input
                type="tel"
                placeholder="06XXXXXXXX"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono text-slate-800"
              />
            </div>
          </div>

          {/* Section Compte Connexion */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3 mt-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createLogin}
                  onChange={(e) => setCreateLogin(e.target.checked)}
                  className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                />
                <span className="flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-blue-600" />
                  Créer un compte de connexion (Login)
                </span>
              </label>
            </div>

            {createLogin && (
              <div className="space-y-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Nom d'utilisateur (Username) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="ex: sara"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono text-slate-800"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Mot de passe *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="agent123"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Rôle Système *
                    </label>
                    <select
                      value={accountRole}
                      onChange={(e) => setAccountRole(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-slate-800 font-semibold"
                    >
                      <option value="agent">🎧 Agent Call Center</option>
                      <option value="admin">👑 Administrateur</option>
                    </select>
                  </div>
                </div>

                <p className="text-[10px] text-slate-500 italic">
                  {accountRole === 'agent'
                    ? "L'agent aura accès aux Leads, Commandes et Inventaire sans voir les finances ni les paramètres API."
                    : "L'administrateur aura accès à tout le système (Finances, Paramètres, Équipe)."}
                </p>
              </div>
            )}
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
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/20 cursor-pointer"
            >
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

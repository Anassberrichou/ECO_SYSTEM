import React, { useState } from 'react';
import { X, UserPlus, KeyRound, Eye, EyeOff, RefreshCw } from 'lucide-react';

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let pw = '';
  for (let i = 0; i < 8; i++) {
    pw += chars[Math.floor(Math.random() * chars.length)];
  }
  return pw;
}

export function NewAgentModal({ isOpen, onClose, onSave }) {
  if (!isOpen) return null;

  const [nom, setNom] = useState('');
  const [teamRole, setTeamRole] = useState('Confirmation');
  const [telephone, setTelephone] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState(() => generatePassword());
  const [showPassword, setShowPassword] = useState(true);
  const [accountRole, setAccountRole] = useState('agent');
  const [submitting, setSubmitting] = useState(false);

  const handleNameChange = (val) => {
    const prevAuto = nom.toLowerCase().trim().replace(/[^a-z0-9]/g, '');
    setNom(val);
    if (!username || username === prevAuto) {
      setUsername(val.toLowerCase().trim().replace(/[^a-z0-9]/g, ''));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!nom.trim()) return;
    if (username.trim().length < 3) {
      alert("Le nom d'utilisateur doit contenir au moins 3 caractères.");
      return;
    }
    if (password.trim().length < 4) {
      alert('Le mot de passe doit contenir au moins 4 caractères.');
      return;
    }

    setSubmitting(true);
    try {
      const ok = await onSave({
        nom: nom.trim(),
        teamRole,
        role: accountRole,
        telephone: telephone.trim(),
        username: username.trim().toLowerCase().replace(/\s+/g, ''),
        password: password.trim(),
        statut: 'Actif'
      });
      if (ok !== false) {
        setNom('');
        setTelephone('');
        setUsername('');
        setPassword(generatePassword());
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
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
              <h3 className="font-black text-slate-900 text-base">Ajouter un Agent & Compte Sécurisé</h3>
              <p className="text-[11px] text-slate-500">Enregistré dans la base de données (mot de passe chiffré)</p>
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
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-slate-800 font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Fonction métier</label>
              <select
                value={teamRole}
                onChange={(e) => setTeamRole(e.target.value)}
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

          {/* Credentials */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              <KeyRound className="w-3.5 h-3.5 text-blue-600" />
              <span>Identifiants de connexion (Login & Code)</span>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Nom d'utilisateur (Login) *
              </label>
              <input
                type="text"
                required
                minLength={3}
                placeholder="ex: sara"
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono font-bold text-slate-800"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-bold text-slate-600">Mot de passe / Code *</label>
                <button
                  type="button"
                  onClick={() => setPassword(generatePassword())}
                  className="text-[10px] font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" /> Générer
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={4}
                  placeholder="Min. 4 caractères"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono font-bold text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(s => !s)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Rôle Système *</label>
              <select
                value={accountRole}
                onChange={(e) => setAccountRole(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 text-slate-800 font-semibold"
              >
                <option value="agent">🎧 Agent Confirmation (Leads, Commandes, Stock)</option>
                <option value="admin">👑 Administrateur (Accès complet)</option>
              </select>
            </div>

            <p className="text-[10px] text-slate-500 italic">
              {accountRole === 'agent'
                ? "🔒 L'agent accède uniquement aux Leads, Commandes, CRM et Stock (sans Finances, Paramètres ni Gestion d'Équipe)."
                : "👑 L'administrateur a un accès complet à tout le système."}
            </p>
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
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/20 cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Création...' : 'Créer le compte'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

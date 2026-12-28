import React, { useState, useEffect } from 'react';
import {
  UserPlus,
  Trash2,
  Award,
  ShieldCheck,
  Crown,
  Headphones,
  Lock,
  Check,
  Power,
  Copy,
  RefreshCw,
  Eye,
  EyeOff
} from 'lucide-react';
import * as api from '../api';

export function TeamTab({ team = [], stats, onDeleteMember, onOpenNewAgentModal, currentUser, onShowToast }) {
  const agentPerformance = stats?.agentPerformance || [];
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [editingUserId, setEditingUserId] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [revealedIds, setRevealedIds] = useState({});

  const toggleReveal = (id) => {
    setRevealedIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    if (isAdmin) {
      loadUsers();
    }
  }, [isAdmin, team.length]);

  const loadUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await api.fetchUsers();
      if (res.success) {
        setUsers(res.data || []);
      }
    } catch (err) {
      console.error('Error loading users:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleUpdatePassword = async (userId) => {
    if (newPassword.trim().length < 4) {
      onShowToast?.('error', 'Le mot de passe doit contenir au moins 4 caractères.');
      return;
    }

    try {
      const res = await api.updateUser(userId, { password: newPassword.trim() });
      if (res.success) {
        onShowToast?.('success', '🔒 Mot de passe mis à jour (sessions précédentes déconnectées).');
        setEditingUserId(null);
        setNewPassword('');
        loadUsers();
      } else {
        onShowToast?.('error', res.message || 'Échec de la mise à jour.');
      }
    } catch (err) {
      onShowToast?.('error', 'Erreur lors de la mise à jour du mot de passe.');
    }
  };

  const handleToggleStatus = async (u) => {
    if (u.username === 'admin') return;
    const nextStatut = u.statut === 'Inactif' ? 'Actif' : 'Inactif';
    try {
      const res = await api.updateUser(u.id, { statut: nextStatut });
      if (res.success) {
        onShowToast?.(
          'success',
          nextStatut === 'Inactif'
            ? `🚫 Accès suspendu pour ${u.username} (déconnecté immédiatement).`
            : `✅ Accès réactivé pour ${u.username}.`
        );
        loadUsers();
      } else {
        onShowToast?.('error', res.message || 'Échec de la mise à jour.');
      }
    } catch (err) {
      onShowToast?.('error', 'Erreur lors du changement de statut.');
    }
  };

  const handleDeleteUser = async (userId, username) => {
    if (username === 'admin') {
      onShowToast?.('error', 'Impossible de supprimer le compte admin principal.');
      return;
    }
    if (!window.confirm(`Confirmez-vous la suppression définitive du compte "${username}" ?`)) {
      return;
    }

    try {
      const res = await api.deleteUser(userId);
      if (res.success) {
        onShowToast?.('success', `Compte "${username}" supprimé.`);
        loadUsers();
        onDeleteMember?.(userId, true);
      } else {
        onShowToast?.('error', res.message || 'Échec de la suppression.');
      }
    } catch (err) {
      onShowToast?.('error', 'Erreur lors de la suppression.');
    }
  };

  const handleCopyAccess = (u) => {
    const url = `${window.location.origin}/login`;
    const codeLine = u.adminVisibleCode ? `\nCode: ${u.adminVisibleCode}` : '';
    const text = `Accès Système COD:\nLien: ${url}\nLogin: ${u.username}${codeLine}`;
    navigator.clipboard.writeText(text);
    onShowToast?.('success', `📋 Lien + Login${u.adminVisibleCode ? ' + Code' : ''} copiés pour "${u.username}" !`);
  };

  const displayedMembers = users.length > 0 ? users : team;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Gestion de l'Équipe & Accès COD
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
              {displayedMembers.length} compte{displayedMembers.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Base de données sécurisée (mots de passe chiffrés, révocation instantanée). Seul l'Administrateur peut ajouter ou gérer les agents.
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={onOpenNewAgentModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md shadow-blue-600/20 transition-all cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Ajouter un Agent & Login</span>
          </button>
        )}
      </div>

      {/* Agents Performance Cards Grid */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <Award className="w-5 h-5 text-amber-500" />
          <h3 className="font-extrabold text-slate-800 text-sm">
            Performances Opérationnelles des Agents
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {displayedMembers.map((member) => {
            const perf = agentPerformance.find(
              (p) => p.name === member.nom || p.name === member.username
            ) || { assigned: 0, converted: 0, revenue: 0, rate: 0 };
            const isInactive = member.statut === 'Inactif';

            return (
              <div
                key={member.id}
                className={`bg-white rounded-2xl border p-4 shadow-xs transition-all ${
                  isInactive ? 'border-rose-200 opacity-70' : 'border-slate-200/80 hover:shadow-md'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`w-11 h-11 rounded-2xl text-white font-black text-base flex items-center justify-center shadow-sm ${
                      member.role === 'admin' || member.accountRole === 'admin'
                        ? 'bg-gradient-to-tr from-amber-500 to-orange-500'
                        : 'bg-gradient-to-tr from-blue-600 to-indigo-500'
                    }`}>
                      {(member.nom || member.username || 'AG').substring(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-bold text-slate-900 text-sm">{member.nom}</h3>
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                          isInactive ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {isInactive ? 'Suspendu' : 'Actif'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          {member.teamRole || member.role || 'Confirmation'}
                        </span>
                        {member.username && (
                          <span className="text-[11px] text-slate-500 font-mono">@{member.username}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Performance Stats */}
                <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                  <div className="bg-slate-50 p-2 rounded-xl">
                    <span className="text-[10px] font-bold text-slate-400 uppercase">Leads</span>
                    <p className="font-black text-slate-900 text-sm mt-0.5">{perf.assigned}</p>
                  </div>
                  <div className="bg-emerald-50 p-2 rounded-xl">
                    <span className="text-[10px] font-bold text-emerald-600 uppercase">Taux</span>
                    <p className="font-black text-emerald-700 text-sm mt-0.5">{perf.rate}%</p>
                  </div>
                  <div className="bg-amber-50 p-2 rounded-xl">
                    <span className="text-[10px] font-bold text-amber-600 uppercase">CA Livré</span>
                    <p className="font-black text-amber-700 text-sm mt-0.5">{perf.revenue} DH</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Admin Only: Comptes Utilisateurs (Logins / Passwords / Activation) */}
      {isAdmin && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 text-sm">
                  Comptes de Connexion & Sécurité (Base de données)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Mots de passe chiffrés (scrypt) • Désactiver un compte déconnecte l'agent immédiatement.
                </p>
              </div>
            </div>

            <button
              onClick={loadUsers}
              disabled={loadingUsers}
              className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 uppercase tracking-wider font-extrabold text-[10px]">
                  <th className="pb-3 pl-3">Login</th>
                  <th className="pb-3">Code Actuel</th>
                  <th className="pb-3">Nom</th>
                  <th className="pb-3">Rôle Système</th>
                  <th className="pb-3">Statut</th>
                  <th className="pb-3">Téléphone</th>
                  <th className="pb-3 text-right pr-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {users.map((u) => {
                  const isPrimaryAdmin = u.username === 'admin';
                  const isEditing = editingUserId === u.id;
                  const isInactive = u.statut === 'Inactif';

                  return (
                    <tr key={u.id} className={`hover:bg-slate-50/70 transition-colors ${isInactive ? 'bg-rose-50/30' : ''}`}>
                      <td className="py-3 pl-3">
                        <div className="flex items-center gap-2">
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                            u.role === 'admin' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {u.role === 'admin' ? <Crown className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
                          </div>
                          <span className="font-mono font-bold text-slate-900">{u.username}</span>
                        </div>
                      </td>
                      <td className="py-3">
                        {u.adminVisibleCode ? (
                          <div className="inline-flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded-lg">
                            <span className="font-mono font-bold text-slate-800">
                              {revealedIds[u.id] ? u.adminVisibleCode : '••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleReveal(u.id)}
                              title={revealedIds[u.id] ? 'Masquer le code' : 'Afficher le code'}
                              className="text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              {revealedIds[u.id] ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">Cliquez "Code" pour définir</span>
                        )}
                      </td>
                      <td className="py-3 font-bold text-slate-800">{u.nom}</td>
                      <td className="py-3">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                          u.role === 'admin'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}>
                          {u.role === 'admin' ? '👑 Admin' : '🎧 Agent'}
                        </span>
                      </td>
                      <td className="py-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isInactive ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {isInactive ? '🚫 Suspendu' : '✅ Actif'}
                        </span>
                      </td>
                      <td className="py-3 font-mono text-slate-500">{u.telephone || '—'}</td>
                      <td className="py-3 text-right pr-3">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleCopyAccess(u)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-500 hover:text-blue-600 cursor-pointer"
                            title="Copier le lien et le login"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>

                          {isEditing ? (
                            <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-300 shadow-xs">
                              <input
                                type="text"
                                placeholder="Nouveau code (min 4)"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="px-2 py-1 text-xs font-mono border-0 focus:outline-none w-36"
                                autoFocus
                              />
                              <button
                                onClick={() => handleUpdatePassword(u.id)}
                                className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                                title="Enregistrer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => { setEditingUserId(null); setNewPassword(''); }}
                                className="p-1 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
                                title="Annuler"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => { setEditingUserId(u.id); setNewPassword(''); }}
                              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                              title="Changer le mot de passe"
                            >
                              <Lock className="w-3 h-3" />
                              <span>Code</span>
                            </button>
                          )}

                          {!isPrimaryAdmin && (
                            <>
                              <button
                                onClick={() => handleToggleStatus(u)}
                                className={`p-1.5 rounded-lg cursor-pointer ${
                                  isInactive
                                    ? 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                                    : 'bg-amber-50 text-amber-600 hover:bg-amber-100'
                                }`}
                                title={isInactive ? 'Réactiver le compte' : 'Suspendre (bloquer accès)'}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => handleDeleteUser(u.id, u.username)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Supprimer définitivement"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState, useEffect } from 'react';
import {
  UserCheck,
  UserPlus,
  Phone,
  Trash2,
  Award,
  TrendingUp,
  ShieldCheck,
  KeyRound,
  Crown,
  Headphones,
  Lock,
  Check,
  Edit2
} from 'lucide-react';
import * as api from '../api';

export function TeamTab({ team, stats, onAddMember, onDeleteMember, onOpenNewAgentModal, currentUser, onShowToast }) {
  const agentPerformance = stats?.agentPerformance || [];
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [editingUserId, setEditingUserId] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    if (isAdmin) {
      loadUsers();
    }
  }, [isAdmin]);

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
    if (!newPassword.trim()) {
      alert('Veuillez entrer un nouveau mot de passe.');
      return;
    }

    try {
      const res = await api.updateUser(userId, { password: newPassword.trim() });
      if (res.success) {
        onShowToast?.('success', 'Mot de passe mis à jour avec succès.');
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

  const handleDeleteUser = async (userId, username) => {
    if (username === 'admin') {
      alert('Impossible de supprimer le compte admin principal.');
      return;
    }
    if (!window.confirm(`Confirmez-vous la suppression du compte de connexion "${username}" ?`)) {
      return;
    }

    try {
      const res = await api.deleteUser(userId);
      if (res.success) {
        onShowToast?.('success', `Compte ${username} supprimé.`);
        loadUsers();
      } else {
        onShowToast?.('error', res.message || 'Échec de la suppression.');
      }
    } catch (err) {
      onShowToast?.('error', 'Erreur lors de la suppression.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Gestion de l'Équipe & Accès COD
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
              {team.length} agent{team.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Suivez les performances des agents et configurez leurs identifiants de connexion.
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={onOpenNewAgentModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm shadow-md shadow-blue-600/20 transition-all cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Ajouter un Agent & Login</span>
          </button>
        )}
      </div>

      {/* Agents Cards Grid */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Award className="w-5 h-5 text-amber-500" />
          <h3 className="font-extrabold text-slate-800 text-base">
            Performances Opérationnelles des Agents
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {team.map((member) => {
            const perf = agentPerformance.find((p) => p.name === member.nom) || {
              assigned: 0,
              converted: 0,
              revenue: 0,
              rate: 0,
            };

            return (
              <div
                key={member.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md transition-shadow relative overflow-hidden"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 text-white font-black text-lg flex items-center justify-center shadow-md shadow-blue-500/20">
                      {member.nom.substring(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base">{member.nom}</h3>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                          {member.role || 'Confirmation'}
                        </span>
                        <span className="text-xs text-slate-500 font-mono">{member.telephone}</span>
                      </div>
                    </div>
                  </div>

                  {isAdmin && (
                    <button
                      onClick={() => onDeleteMember(member.id)}
                      title="Supprimer cet agent"
                      className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Performance Stats */}
                <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-3 gap-2 text-center">
                  <div className="bg-slate-50 p-2.5 rounded-xl">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Leads</span>
                    <p className="font-black text-slate-900 text-base mt-0.5">{perf.assigned}</p>
                  </div>

                  <div className="bg-emerald-50 p-2.5 rounded-xl">
                    <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Taux</span>
                    <p className="font-black text-emerald-700 text-base mt-0.5">{perf.rate}%</p>
                  </div>

                  <div className="bg-amber-50 p-2.5 rounded-xl">
                    <span className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">CA Livré</span>
                    <p className="font-black text-amber-700 text-base mt-0.5">{perf.revenue} DH</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Admin Only: Comptes Utilisateurs (Logins / Passwords) */}
      {isAdmin && (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-slate-900 text-base">
                  Comptes de Connexion & Droits d'Accès (Logins)
                </h3>
                <p className="text-xs text-slate-500">
                  Gérez les identifiants d'accès, mots de passe et rôles (Admin vs Agent).
                </p>
              </div>
            </div>

            <button
              onClick={loadUsers}
              className="text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-all cursor-pointer"
            >
              Actualiser
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 uppercase tracking-wider font-extrabold text-[10px]">
                  <th className="pb-3 pl-3">Utilisateur</th>
                  <th className="pb-3">Nom</th>
                  <th className="pb-3">Rôle Système</th>
                  <th className="pb-3">Téléphone</th>
                  <th className="pb-3 text-right pr-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {users.map((u) => {
                  const isCurrentAdmin = u.username === 'admin';
                  const isEditing = editingUserId === u.id;

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 pl-3">
                        <div className="flex items-center gap-2">
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                            u.role === 'admin'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {u.role === 'admin' ? <Crown className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
                          </div>
                          <span className="font-mono font-bold text-slate-900">{u.username}</span>
                        </div>
                      </td>
                      <td className="py-3.5 font-bold text-slate-800">{u.nom}</td>
                      <td className="py-3.5">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                          u.role === 'admin'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}>
                          {u.role === 'admin' ? '👑 Administrateur' : '🎧 Agent Confirmation'}
                        </span>
                      </td>
                      <td className="py-3.5 font-mono text-slate-500">{u.telephone || '-'}</td>
                      <td className="py-3.5 text-right pr-3">
                        <div className="flex items-center justify-end gap-2">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-300 shadow-xs">
                              <input
                                type="text"
                                placeholder="Nouveau mot de passe"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="px-2 py-1 text-xs font-mono border-0 focus:outline-none w-36"
                                autoFocus
                              />
                              <button
                                onClick={() => handleUpdatePassword(u.id)}
                                className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                                title="Sauvegarder mot de passe"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => {
                                  setEditingUserId(null);
                                  setNewPassword('');
                                }}
                                className="p-1 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
                                title="Annuler"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setEditingUserId(u.id);
                                setNewPassword('');
                              }}
                              className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-all cursor-pointer"
                              title="Changer le mot de passe"
                            >
                              <Lock className="w-3 h-3 text-slate-500" />
                              <span>Modifier Mot de passe</span>
                            </button>
                          )}

                          {!isCurrentAdmin && (
                            <button
                              onClick={() => handleDeleteUser(u.id, u.username)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Supprimer ce compte"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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

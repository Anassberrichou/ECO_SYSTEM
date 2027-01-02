import React, { useState, useEffect, useMemo } from 'react';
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
  EyeOff,
  Inbox,
  PhoneCall,
  CheckCircle2,
  Target,
  Truck,
  Clock,
  Bell,
  PhoneMissed,
  AlertTriangle,
  X,
  TrendingUp,
  Package
} from 'lucide-react';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, getLeadCandidateDates, getOrderCandidateDates } from '../utils/dateUtils';
import * as api from '../api';

function normAgent(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function CircularRing({ percent = 0, color = '#10b981', size = 56, stroke = 5 }) {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e2e8f0" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-[11px] font-black text-slate-800">{pct}%</span>
    </div>
  );
}

export function TeamTab({
  team = [],
  leads = [],
  orders = [],
  inventory = [],
  stats,
  onDeleteMember,
  onOpenNewAgentModal,
  currentUser,
  onShowToast
}) {
  const [users, setUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [editingUserId, setEditingUserId] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [editingPhoneUserId, setEditingPhoneUserId] = useState(null);
  const [newPhone, setNewPhone] = useState('');
  const [editingProductsUser, setEditingProductsUser] = useState(null);
  const [selectedProductsDraft, setSelectedProductsDraft] = useState([]);
  const [savingProducts, setSavingProducts] = useState(false);
  const [revealedIds, setRevealedIds] = useState({});
  const [selectedAgentModal, setSelectedAgentModal] = useState(null);

  // All unique products in catalog (case-insensitive canonical names)
  const catalogProducts = useMemo(() => {
    const map = new Map();
    inventory.forEach(i => {
      const n = String(i.produit || '').trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    orders.forEach(o => {
      const n = String(o.marchandise || '').trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    leads.forEach(l => {
      const n = String(l.produit || '').trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [inventory, orders, leads]);

  // Date filter for real agent performance
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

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

  const handleUpdatePhone = async (userId) => {
    try {
      const res = await api.updateUser(userId, { telephone: newPhone.trim() });
      if (res.success) {
        onShowToast?.('success', '📱 Numéro WhatsApp de l’agent enregistré (détection auto activée) !');
        setEditingPhoneUserId(null);
        setNewPhone('');
        loadUsers();
      } else {
        onShowToast?.('error', res.message || 'Échec de la mise à jour.');
      }
    } catch (err) {
      onShowToast?.('error', 'Erreur lors de la mise à jour du téléphone.');
    }
  };

  const openProductPermissionsModal = (u) => {
    setEditingProductsUser(u);
    setSelectedProductsDraft(Array.isArray(u.allowedProducts) ? [...u.allowedProducts] : []);
  };

  const toggleDraftProduct = (prod) => {
    setSelectedProductsDraft(prev =>
      prev.includes(prod) ? prev.filter(p => p !== prod) : [...prev, prod]
    );
  };

  const handleSaveProductPermissions = async () => {
    if (!editingProductsUser) return;
    setSavingProducts(true);
    try {
      const res = await api.updateUser(editingProductsUser.id, {
        allowedProducts: selectedProductsDraft
      });
      if (res.success) {
        onShowToast?.(
          'success',
          selectedProductsDraft.length > 0
            ? `📦 Accès limité à [${selectedProductsDraft.join(', ')}] pour ${editingProductsUser.nom} !`
            : `🌐 Accès à tous les produits réactivé pour ${editingProductsUser.nom} !`
        );
        setEditingProductsUser(null);
        loadUsers();
      } else {
        onShowToast?.('error', res.message || 'Échec de la mise à jour.');
      }
    } catch (err) {
      onShowToast?.('error', 'Erreur mise à jour permissions produits.');
    } finally {
      setSavingProducts(false);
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

  // Date-filtered Leads & Orders
  const filteredLeads = useMemo(() => {
    return filterByDate(leads, dateFilter, exactDate, customStart, customEnd, getLeadCandidateDates);
  }, [leads, dateFilter, exactDate, customStart, customEnd]);

  const filteredOrders = useMemo(() => {
    return filterByDate(orders, dateFilter, exactDate, customStart, customEnd, getOrderCandidateDates);
  }, [orders, dateFilter, exactDate, customStart, customEnd]);

  // Compute real-time detailed performance per member (Lead2Door-inspired analytics)
  const memberMetricsMap = useMemo(() => {
    const matchesMember = (agentField, member) => {
      const a = normAgent(agentField);
      if (!a) return false;
      const mNom = normAgent(member.nom);
      const mUser = normAgent(member.username);
      const mFirst = mNom.split(' ')[0];
      if (a === mNom || a === mUser) return true;
      if (mFirst && mFirst.length >= 3 && a === mFirst) return true;
      return false;
    };

    const map = {};
    for (const member of displayedMembers) {
      const mLeads = filteredLeads.filter(l => matchesMember(l.agent, member));
      const mOrders = filteredOrders.filter(o => matchesMember(o.agent, member));

      const assigned = mLeads.length;
      let contacted = 0;
      let confirmedFromLeads = 0;
      let rappels = 0;
      let sansReponse = 0;
      let annulesLeads = 0;

      for (const l of mLeads) {
        const c = normAgent(l.confirmation);
        if (c && c !== 'nouveau' && c !== 'en attente') contacted++;
        if (c === 'valider' || c === 'converti' || l.convertedOrderId) {
          confirmedFromLeads++;
        } else if (c.includes('pas de reponse') || c.includes('injoignable')) {
          sansReponse++;
        } else if (c.includes('att de repondre') || c.includes('reserve') || c.includes('rappel') || c.includes('report')) {
          rappels++;
        } else if (c.includes('annul')) {
          annulesLeads++;
        }
      }

      let livrees = 0;
      let enCours = 0;
      let retours = 0;
      let caLivre = 0;
      const byProduct = {};

      for (const o of mOrders) {
        const st = normAgent(`${o.statut || ''} ${o.statutLabel || ''}`);
        const isDelivered = st.includes('delivered') || st.includes('livre');
        const isReturned = !isDelivered && (
          st.includes('return') || st.includes('retour') || st.includes('refus') ||
          st.includes('annul') || st.includes('cancel') || st.includes('recu par client') || st.includes('recu_par_client')
        );
        const prod = (o.marchandise || 'Autre').trim() || 'Autre';
        if (!byProduct[prod]) byProduct[prod] = { produit: prod, total: 0, livrees: 0, retours: 0, ca: 0 };
        byProduct[prod].total++;

        if (isDelivered) {
          livrees++;
          const amt = Number(o.montantCOD || o.prix) || 0;
          caLivre += amt;
          byProduct[prod].livrees++;
          byProduct[prod].ca += amt;
        } else if (isReturned) {
          retours++;
          byProduct[prod].retours++;
        } else {
          enCours++;
        }
      }

      // Total confirmed = max(confirmed leads, orders attributed to agent) so historical/direct orders count too
      const confirmes = Math.max(confirmedFromLeads, mOrders.length);
      const totalHandledBase = Math.max(assigned, confirmes);
      const convDenominator = contacted > 0 ? Math.max(contacted, confirmes) : totalHandledBase;
      const tauxConv = convDenominator > 0 ? Math.round((confirmes / convDenominator) * 100) : 0;

      const resolvedOrders = livrees + retours;
      const tauxLivraison = resolvedOrders > 0
        ? Math.round((livrees / resolvedOrders) * 100)
        : (mOrders.length > 0 ? Math.round((livrees / mOrders.length) * 100) : 0);

      const aRevoir = retours + annulesLeads;

      // Performance Verdict Badge
      let verdict = { label: '⚪ En attente', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
      if (confirmes >= 3 || resolvedOrders >= 3) {
        if (tauxConv >= 45 && tauxLivraison >= 65) {
          verdict = { label: '🌟 Top Agent', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
        } else if (tauxConv >= 25 && tauxLivraison >= 50) {
          verdict = { label: '✅ Bonne Perf', cls: 'bg-blue-100 text-blue-800 border-blue-200' };
        } else {
          verdict = { label: '⚠️ À coacher', cls: 'bg-amber-100 text-amber-800 border-amber-200' };
        }
      }

      map[member.id] = {
        assigned: totalHandledBase,
        contacted: Math.max(contacted, confirmes),
        confirmes,
        tauxConv,
        totalOrders: mOrders.length,
        livrees,
        tauxLivraison,
        resolvedOrders,
        enCours,
        rappels,
        sansReponse,
        retours,
        annulesLeads,
        aRevoir,
        caLivre: Math.round(caLivre),
        verdict,
        products: Object.values(byProduct).sort((a, b) => b.livrees - a.livrees)
      };
    }
    return map;
  }, [displayedMembers, filteredLeads, filteredOrders]);

  const activeModalData = selectedAgentModal
    ? { member: selectedAgentModal, m: memberMetricsMap[selectedAgentModal.id] || {} }
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Gestion de l'Équipe & Performance Agents
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-blue-100 text-blue-800">
              {displayedMembers.length} compte{displayedMembers.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Suivi réel par agent : Leads assignés, Taux de confirmation, Taux de livraison, Retours et CA encaissé.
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

      {/* Date Filter Bar for Live Performance */}
      <DateFilterBar
        dateFilter={dateFilter}
        setDateFilter={setDateFilter}
        exactDate={exactDate}
        setExactDate={setExactDate}
        customStart={customStart}
        setCustomStart={setCustomStart}
        customEnd={customEnd}
        setCustomEnd={setCustomEnd}
        activeCount={filteredLeads.length + filteredOrders.length}
        label="Analyser les performances des agents sur la période :"
      />

      {/* PRO AGENT PERFORMANCE CARDS GRID (Lead2Door-Inspired) */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-500" />
            <h3 className="font-extrabold text-slate-800 text-sm">
              Tableau de Performance Réelle par Agent
            </h3>
          </div>
          <span className="text-[11px] text-slate-400 font-semibold">
            Cliquez sur une carte pour ouvrir la fiche complète
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {displayedMembers.map((member) => {
            const m = memberMetricsMap[member.id] || {};
            const isInactive = member.statut === 'Inactif';

            return (
              <div
                key={member.id}
                onClick={() => setSelectedAgentModal(member)}
                className={`bg-white rounded-2xl border p-5 shadow-xs transition-all cursor-pointer group ${
                  isInactive
                    ? 'border-rose-200 opacity-75'
                    : 'border-slate-200/80 hover:border-blue-300 hover:shadow-md'
                }`}
              >
                {/* Card Top: Avatar + Name + Verdict */}
                <div className="flex items-start justify-between gap-2 mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`relative w-11 h-11 rounded-full text-white font-black text-sm flex items-center justify-center shadow-xs shrink-0 ${
                      member.role === 'admin' || member.accountRole === 'admin'
                        ? 'bg-gradient-to-tr from-amber-500 to-orange-500'
                        : 'bg-slate-800'
                    }`}>
                      {(member.nom || member.username || 'AG').substring(0, 2).toUpperCase()}
                      <span className={`w-3 h-3 rounded-full border-2 border-white absolute -bottom-0.5 -right-0.5 ${
                        isInactive ? 'bg-rose-500' : 'bg-emerald-500'
                      }`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="font-black text-slate-900 text-sm truncate">{member.nom}</h3>
                        <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-black ${
                          isInactive ? 'bg-rose-100 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                        }`}>
                          {isInactive ? '● Suspendu' : '● Actif'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono truncate">
                        @{member.username || 'agent'} • {member.teamRole || member.role || 'Confirmation'}
                      </div>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${m.verdict?.cls || ''}`}>
                    {m.verdict?.label}
                  </span>
                </div>

                {/* 2 Main KPI Boxes (Taux Conv Ring + Taux Livraison Mint Box) */}
                <div className="grid grid-cols-2 gap-3 mb-3.5">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-3 flex items-center gap-2.5">
                    <CircularRing
                      percent={m.tauxConv || 0}
                      color={(m.tauxConv || 0) >= 45 ? '#10b981' : (m.tauxConv || 0) >= 25 ? '#3b82f6' : '#f59e0b'}
                      size={48}
                      stroke={4.5}
                    />
                    <div className="min-w-0">
                      <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Taux Conv.</div>
                      <div className="text-lg font-black text-slate-900 leading-tight">{m.tauxConv || 0}%</div>
                      <div className="text-[10px] text-emerald-700 font-bold truncate">
                        {m.confirmes || 0} / {m.assigned || 0}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3 flex items-center gap-2.5">
                    <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Truck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700">Taux Livraison</div>
                      <div className="text-lg font-black text-slate-900 leading-tight">{m.tauxLivraison || 0}%</div>
                      <div className="text-[10px] text-emerald-700 font-bold truncate">
                        {m.livrees || 0} / {m.resolvedOrders || m.totalOrders || 0} liv.
                      </div>
                    </div>
                  </div>
                </div>

                {/* 6 Pastel Mini Metric Tiles */}
                <div className="grid grid-cols-3 gap-2 mb-3.5">
                  <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="flex items-center gap-1 text-slate-500 text-[10px] font-bold">
                      <Inbox className="w-3 h-3" /> Assignés
                    </div>
                    <div className="text-sm font-black text-slate-900 mt-0.5">{m.assigned || 0}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-emerald-50/60 border border-emerald-100">
                    <div className="flex items-center gap-1 text-emerald-700 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> Confirmés
                    </div>
                    <div className="text-sm font-black text-emerald-700 mt-0.5">{m.confirmes || 0}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-teal-50/60 border border-teal-100">
                    <div className="flex items-center gap-1 text-teal-700 text-[10px] font-bold">
                      <Truck className="w-3 h-3" /> Livrées
                    </div>
                    <div className="text-sm font-black text-teal-800 mt-0.5">{m.livrees || 0}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-amber-50/60 border border-amber-100">
                    <div className="flex items-center gap-1 text-amber-700 text-[10px] font-bold">
                      <Clock className="w-3 h-3" /> En cours
                    </div>
                    <div className="text-sm font-black text-amber-700 mt-0.5">{m.enCours || 0}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-rose-50/60 border border-rose-100">
                    <div className="flex items-center gap-1 text-rose-600 text-[10px] font-bold">
                      <PhoneMissed className="w-3 h-3" /> Sans rép.
                    </div>
                    <div className="text-sm font-black text-rose-700 mt-0.5">{m.sansReponse || 0}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-orange-50/70 border border-orange-100">
                    <div className="flex items-center gap-1 text-orange-700 text-[10px] font-bold">
                      <AlertTriangle className="w-3 h-3" /> À revoir
                    </div>
                    <div className="text-sm font-black text-orange-700 mt-0.5">{m.aRevoir || 0}</div>
                  </div>
                </div>

                {/* Footer: CA Livré + Open Detail */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">CA Livré</span>
                    <span className="font-black text-slate-900">{(m.caLivre || 0).toLocaleString()} DH</span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 group-hover:bg-blue-600 group-hover:text-white text-slate-700 text-[11px] font-bold transition-colors">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Voir détails</span>
                  </span>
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
                  <th className="pb-3">📦 Produits Autorisés</th>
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
                      <td className="py-3">
                        {u.role === 'admin' ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            👑 Accès total
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openProductPermissionsModal(u)}
                            className="flex items-center gap-1 flex-wrap text-left cursor-pointer group"
                            title="Cliquez pour choisir les produits que cet agent peut voir (Inventaire, Leads, Commandes)"
                          >
                            {Array.isArray(u.allowedProducts) && u.allowedProducts.length > 0 ? (
                              u.allowedProducts.map(p => (
                                <span key={p} className="px-2 py-0.5 rounded-md text-[10px] font-black bg-blue-50 text-blue-800 border border-blue-200 group-hover:bg-blue-100">
                                  📦 {p}
                                </span>
                              ))
                            ) : (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 group-hover:bg-blue-50 group-hover:text-blue-700">
                                🌐 Tous (Choisir)
                              </span>
                            )}
                          </button>
                        )}
                      </td>
                      <td className="py-3 font-mono text-slate-500">
                        {editingPhoneUserId === u.id ? (
                          <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-300 shadow-xs w-fit">
                            <input
                              type="text"
                              placeholder="06XXXXXXXX"
                              value={newPhone}
                              onChange={(e) => setNewPhone(e.target.value)}
                              className="px-2 py-0.5 text-xs font-mono border-0 focus:outline-none w-28"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdatePhone(u.id)}
                              className="p-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer"
                              title="Enregistrer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => { setEditingPhoneUserId(null); setNewPhone(''); }}
                              className="p-1 rounded-lg bg-slate-200 text-slate-700 cursor-pointer"
                              title="Annuler"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => { setEditingPhoneUserId(u.id); setNewPhone(u.telephone || ''); }}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer transition-colors"
                            title="Modifier le numéro WhatsApp (utilisé pour attribuer automatiquement les leads du groupe)"
                          >
                            <span>{u.telephone || '➕ Ajouter WhatsApp'}</span>
                          </button>
                        )}
                      </td>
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

      {/* PER-AGENT PRODUCT PERMISSIONS MODAL */}
      {editingProductsUser && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditingProductsUser(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={e => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-blue-50/60">
              <div className="flex items-center gap-2">
                <Package className="w-5 h-5 text-blue-600" />
                <div>
                  <h3 className="font-black text-slate-900 text-sm">
                    Produits autorisés — {editingProductsUser.nom}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Cet agent ne verra que l'Inventaire, les Leads et les Commandes des produits cochés.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingProductsUser(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 max-h-[60vh] overflow-y-auto">
              <button
                type="button"
                onClick={() => setSelectedProductsDraft([])}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                  selectedProductsDraft.length === 0
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span>🌐 Tous les produits (aucune restriction)</span>
                {selectedProductsDraft.length === 0 && <Check className="w-4 h-4 text-emerald-600" />}
              </button>

              <div className="text-[10px] font-black uppercase text-slate-400 pt-1">
                Ou sélectionner des produits spécifiques :
              </div>

              {catalogProducts.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-4">
                  Aucun produit trouvé dans l'inventaire.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {catalogProducts.map(prod => {
                    const checked = selectedProductsDraft.includes(prod);
                    return (
                      <button
                        key={prod}
                        type="button"
                        onClick={() => toggleDraftProduct(prod)}
                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-xs font-black cursor-pointer transition-all ${
                          checked
                            ? 'bg-blue-50 border-blue-400 text-blue-900 shadow-xs'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <span>📦 {prod}</span>
                        <span className={`w-5 h-5 rounded-md flex items-center justify-center border ${
                          checked ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 bg-white'
                        }`}>
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProductsUser(null)}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={savingProducts}
                onClick={handleSaveProductPermissions}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-black text-xs cursor-pointer shadow-xs disabled:opacity-50"
              >
                {savingProducts ? 'Enregistrement...' : '✅ Enregistrer les accès'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LEAD2DOOR-STYLE AGENT PERFORMANCE DETAIL MODAL */}
      {activeModalData && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedAgentModal(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={e => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-800 font-black text-base flex items-center justify-center border border-slate-200">
                  {(activeModalData.member.nom || activeModalData.member.username || 'AG').substring(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-black text-slate-900">{activeModalData.member.nom}</h3>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${activeModalData.m.verdict?.cls || ''}`}>
                      {activeModalData.m.verdict?.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-mono">
                    @{activeModalData.member.username || 'agent'} • {activeModalData.member.teamRole || activeModalData.member.role || 'Confirmation'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAgentModal(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-5">
              {/* Top 2 Big KPI Highlight Cards (Exact Lead2Door Style) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex items-center gap-4">
                  <CircularRing
                    percent={activeModalData.m.tauxConv || 0}
                    color={(activeModalData.m.tauxConv || 0) >= 45 ? '#10b981' : (activeModalData.m.tauxConv || 0) >= 25 ? '#3b82f6' : '#f59e0b'}
                    size={68}
                    stroke={6}
                  />
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Taux Conv.</div>
                    <div className="text-3xl font-black text-slate-900">{activeModalData.m.tauxConv || 0}%</div>
                    <div className="text-xs font-bold text-emerald-700 mt-0.5">
                      {activeModalData.m.confirmes || 0} / {activeModalData.m.assigned || 0} confirmés
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-100/90 text-emerald-700 flex items-center justify-center shrink-0">
                    <Truck className="w-8 h-8" />
                  </div>
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">Taux Livraison</div>
                    <div className="text-3xl font-black text-slate-900">{activeModalData.m.tauxLivraison || 0}%</div>
                    <div className="text-xs font-bold text-emerald-700 mt-0.5">
                      {activeModalData.m.livrees || 0} / {activeModalData.m.resolvedOrders || activeModalData.m.totalOrders || 0} livrées
                    </div>
                  </div>
                </div>
              </div>

              {/* 10 Pastel Metric Tiles (4-col Grid) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                  <div className="flex items-center gap-1.5 text-slate-700">
                    <Inbox className="w-4 h-4 text-slate-500" />
                    <span className="text-xl font-black">{activeModalData.m.assigned || 0}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Assignés</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-100">
                  <div className="flex items-center gap-1.5 text-sky-700">
                    <PhoneCall className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.contacted || 0}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Contactés</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-100">
                  <div className="flex items-center gap-1.5 text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.confirmes || 0}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Confirmés</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-violet-50/70 border border-violet-100">
                  <div className="flex items-center gap-1.5 text-violet-700">
                    <Target className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.tauxConv || 0}%</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Taux conv.</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-teal-50/70 border border-teal-100">
                  <div className="flex items-center gap-1.5 text-teal-700">
                    <Truck className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.livrees || 0}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Livrées</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-100">
                  <div className="flex items-center gap-1.5 text-blue-700">
                    <Truck className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.tauxLivraison || 0}%</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Taux livraison</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-100">
                  <div className="flex items-center gap-1.5 text-amber-700">
                    <Clock className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.enCours || 0}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">En cours</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-100">
                  <div className="flex items-center gap-1.5 text-purple-700">
                    <Bell className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.rappels || 0}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Rappels / Réserve</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-100">
                  <div className="flex items-center gap-1.5 text-rose-600">
                    <PhoneMissed className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.sansReponse || 0}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Sans réponse</div>
                </div>

                <div className="p-3.5 rounded-2xl bg-orange-50/70 border border-orange-100">
                  <div className="flex items-center gap-1.5 text-orange-700">
                    <AlertTriangle className="w-4 h-4" />
                    <span className="text-xl font-black">{activeModalData.m.aRevoir || 0}</span>
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 mt-1">Retours / Annulés</div>
                </div>

                <div className="col-span-2 p-3.5 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 text-white flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-amber-400">CA Total Livré</div>
                    <div className="text-2xl font-black mt-0.5">{(activeModalData.m.caLivre || 0).toLocaleString()} DH</div>
                  </div>
                  <Award className="w-8 h-8 text-amber-400/80" />
                </div>
              </div>

              {/* Per-Product Breakdown for this Agent */}
              {activeModalData.m.products?.length > 0 && (
                <div className="rounded-2xl border border-slate-200/80 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-blue-600" />
                    Performance par Produit ({activeModalData.m.products.length})
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/50 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-100">
                      <tr>
                        <th className="py-2 px-4">Produit</th>
                        <th className="py-2 px-3 text-center">Commandes</th>
                        <th className="py-2 px-3 text-center">Livrées</th>
                        <th className="py-2 px-3 text-center">Retours</th>
                        <th className="py-2 px-4 text-right">CA Livré</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-semibold">
                      {activeModalData.m.products.map(pr => (
                        <tr key={pr.produit}>
                          <td className="py-2 px-4 font-black text-slate-900">{pr.produit}</td>
                          <td className="py-2 px-3 text-center text-slate-700">{pr.total}</td>
                          <td className="py-2 px-3 text-center text-emerald-700 font-bold">{pr.livrees}</td>
                          <td className="py-2 px-3 text-center text-rose-600 font-bold">{pr.retours}</td>
                          <td className="py-2 px-4 text-right font-black text-slate-900">{Math.round(pr.ca).toLocaleString()} DH</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/60 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedAgentModal(null)}
                className="px-5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-bold text-xs cursor-pointer shadow-xs"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default TeamTab;

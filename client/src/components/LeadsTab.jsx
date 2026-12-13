import React, { useState, useMemo } from 'react';
import {
  Search,
  Filter,
  UserPlus,
  Phone,
  MessageCircle,
  CheckCircle2,
  Trash2,
  Send,
  AlertCircle,
  ExternalLink,
  Bot,
  Calendar,
  Download,
  Users,
  Clock,
  Sparkles,
  ArrowRight,
  TrendingUp,
  XCircle,
  Edit3
} from 'lucide-react';
import { ConfirmationBadge } from './StatusBadge';
import { EditLeadModal } from './EditLeadModal';
import { exportToCSV } from '../utils/exportUtils';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, getLeadCandidateDates, formatDateFR, parseDateOrCreatedAtToTime } from '../utils/dateUtils';

export function LeadsTab({
  leads,
  inventory = [],
  cities = [],
  team = [],
  onUpdateLead,
  onDeleteLead,
  onConvertLead,
  onOpenNewLeadModal,
  onOpenWhatsAppModal,
  currentUser
}) {
  const [editingLead, setEditingLead] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterAgent, setFilterAgent] = useState('ALL');
  const [filterSource, setFilterSource] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  // Live stock vendable calculation helper
  const getStockInfo = (produit, variante) => {
    if (!inventory || inventory.length === 0) return null;
    const cleanP = String(produit || '').trim().toLowerCase();
    const cleanV = String(variante || '').trim().toLowerCase();
    const item = inventory.find(i => {
      const pMatch = String(i.produit || '').trim().toLowerCase() === cleanP || cleanP.includes(String(i.produit || '').trim().toLowerCase());
      const vMatch = !cleanV || !i.variante || String(i.variante || '').toLowerCase().includes(cleanV) || cleanV.includes(String(i.variante || '').toLowerCase());
      return pMatch && vMatch;
    });
    if (!item) return null;
    return item.stockVendable !== undefined ? item.stockVendable : (item.stockDisponible !== undefined ? item.stockDisponible : item.stockRestant);
  };

  // Filter logic (hide validated/converted leads — they live in Commandes)
  const statusAndSearchFiltered = useMemo(() => {
    return leads.filter((lead) => {
      if (lead.confirmation === 'Valider' || lead.confirmation === 'Converti' || lead.convertedOrderId) {
        return false;
      }

      const term = searchTerm.toLowerCase();
      const matchesSearch =
        lead.nom?.toLowerCase().includes(term) ||
        lead.telephone?.includes(term) ||
        lead.produit?.toLowerCase().includes(term) ||
        lead.ville?.toLowerCase().includes(term) ||
        lead.adresse?.toLowerCase().includes(term);

      const matchesStatus =
        filterStatus === 'ALL'
          ? true
          : filterStatus === 'RAPPEL'
          ? lead.confirmation?.startsWith('Pas de reponse') || lead.confirmation === 'Att de répondre'
          : filterStatus === 'RESERVE'
          ? lead.confirmation === 'Réserve'
          : filterStatus === 'ANNULER'
          ? lead.confirmation === 'Annuler'
          : true;

      const matchesAgent = filterAgent === 'ALL' || lead.agent === filterAgent;
      const matchesSource = filterSource === 'ALL' || lead.source === filterSource;

      return matchesSearch && matchesStatus && matchesAgent && matchesSource;
    });
  }, [leads, searchTerm, filterStatus, filterAgent, filterSource]);

  const filteredLeads = useMemo(() => {
    return filterByDate(
      statusAndSearchFiltered,
      dateFilter,
      exactDate,
      customStart,
      customEnd,
      getLeadCandidateDates
    ).sort((a, b) => parseDateOrCreatedAtToTime(b) - parseDateOrCreatedAtToTime(a));
  }, [statusAndSearchFiltered, dateFilter, exactDate, customStart, customEnd]);

  // Lead KPI calculations
  const leadStats = useMemo(() => {
    const total = filteredLeads.length;
    let converted = 0;
    let pending = 0;
    let noAnswer = 0;
    let canceled = 0;
    let totalPotentialValue = 0;

    filteredLeads.forEach((l) => {
      const conf = String(l.confirmation || '');
      const price = parseFloat(l.prix) || 0;
      totalPotentialValue += price;

      if (conf === 'Converti' || conf === 'Valider') {
        converted++;
      } else if (conf.startsWith('Pas de reponse')) {
        noAnswer++;
      } else if (conf === 'Annuler') {
        canceled++;
      } else {
        pending++;
      }
    });

    const conversionRate = total > 0 ? Math.round((converted / total) * 100) : 0;

    return {
      total,
      converted,
      pending,
      noAnswer,
      canceled,
      conversionRate,
      totalPotentialValue
    };
  }, [filteredLeads]);

  const exportLeadsToCSV = () => {
    exportToCSV(filteredLeads, 'leads_cod', [
      { key: 'nom', label: 'Nom Client' },
      { key: 'telephone', label: 'Téléphone' },
      { key: 'ville', label: 'Ville' },
      { key: 'produit', label: 'Produit' },
      { key: 'prix', label: 'Prix (DH)' },
      { key: 'source', label: 'Source' },
      { key: 'agent', label: 'Agent' },
      { key: 'confirmation', label: 'Statut Confirmation' },
      { key: 'date', label: 'Date' }
    ]);
  };

  // Extract unique agents and sources for filter dropdowns
  const agents = useMemo(() => [...new Set(leads.map((l) => l.agent).filter(Boolean))], [leads]);
  const sources = useMemo(() => [...new Set(leads.map((l) => l.source).filter(Boolean))], [leads]);

  // Quick WhatsApp message in Darija
  const openDirectWhatsApp = (lead) => {
    const phone = String(lead.telephone || '').replace(/\D/g, '').replace(/^0/, '212');
    const msg = `Salam ${lead.nom || ''}, m3ak le service client concernant votre commande (${lead.produit || 'produit'}). Wach momkin n2akdo m3ak l'adresse w l'horaire dyal livraison f ${lead.ville || ''} ? Chokran!`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-300">
      {/* Top KPI Ribbon for Call Center / Confirmation */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-slate-300 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Total Leads</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1">{leadStats.total}</p>
          <span className="text-[10px] text-slate-400 font-medium">prospects enregistrés</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-emerald-200 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Leads Convertis</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-black text-emerald-600">{leadStats.converted}</span>
            <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              {leadStats.conversionRate}%
            </span>
          </div>
          <span className="text-[10px] text-emerald-600/70 font-medium">taux de confirmation</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-purple-200 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>À Confirmer</span>
            <Clock className="w-4 h-4 text-purple-500" />
          </div>
          <p className="text-2xl font-black text-purple-600 mt-1">{leadStats.pending}</p>
          <span className="text-[10px] text-purple-600/70 font-medium">appels en attente</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-amber-200 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Pas de Réponse</span>
            <AlertCircle className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-black text-amber-600 mt-1">{leadStats.noAnswer}</p>
          <span className="text-[10px] text-amber-600/70 font-medium">relance WhatsApp requise</span>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs col-span-2 sm:col-span-1 hover:border-rose-200 transition-all">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>Valeur Potentielle</span>
            <TrendingUp className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 mt-1">
            {leadStats.totalPotentialValue.toLocaleString()}{' '}
            <span className="text-xs font-normal text-slate-500">DH</span>
          </p>
          <span className="text-[10px] text-slate-400 font-medium">panier total des prospects</span>
        </div>
      </div>

      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Centre de Confirmation des Leads
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-purple-100 text-purple-800">
              {filteredLeads.length} lead{filteredLeads.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Confirmez vos commandes, envoyez des relances WhatsApp en Darija et convertissez en 1 clic vers Maberr.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={exportLeadsToCSV}
            title="Exporter les leads en CSV"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={onOpenNewLeadModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs shadow-md shadow-purple-600/20 transition-all cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Nouveau Lead</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        {/* Date Filter Bar */}
        <DateFilterBar
          dateFilter={dateFilter}
          setDateFilter={setDateFilter}
          exactDate={exactDate}
          setExactDate={setExactDate}
          customStart={customStart}
          setCustomStart={setCustomStart}
          customEnd={customEnd}
          setCustomEnd={setCustomEnd}
          activeCount={filteredLeads.length}
          label="Filtrer les leads par date :"
        />

        {/* Quick status tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-3">
          {[
            { id: 'ALL', label: 'Tous les leads' },
            { id: 'RAPPEL', label: '📵 À Rappeler (Pas de réponse)' },
            { id: 'RESERVE', label: '⏳ En Réserve' },
            { id: 'ANNULER', label: '❌ Annulés' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilterStatus(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                filterStatus === tab.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Rechercher nom, téléphone, ville, produit..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
            />
          </div>

          {/* Filter Agent */}
          <select
            value={filterAgent}
            onChange={(e) => setFilterAgent(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
          >
            <option value="ALL">Tous les agents</option>
            {agents.map((a) => (
              <option key={a} value={a}>
                Agent: {a}
              </option>
            ))}
          </select>

          {/* Filter Source */}
          <select
            value={filterSource}
            onChange={(e) => setFilterSource(e.target.value)}
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
          >
            <option value="ALL">Toutes les sources</option>
            {sources.map((s) => (
              <option key={s} value={s}>
                Source: {s}
              </option>
            ))}
          </select>

          {/* Reset Filters */}
          {(searchTerm || filterStatus !== 'ALL' || filterAgent !== 'ALL' || filterSource !== 'ALL') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setFilterStatus('ALL');
                setFilterAgent('ALL');
                setFilterSource('ALL');
              }}
              className="px-3 py-2 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-all cursor-pointer text-center"
            >
              Effacer les filtres
            </button>
          )}
        </div>
      </div>

      {/* Leads Table (Desktop) & Cards (Mobile) */}
      <div className="md:bg-white md:rounded-2xl md:border md:border-slate-200/80 md:shadow-xs overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden space-y-3">
          {filteredLeads.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 py-12 text-center text-slate-400 text-xs">
              <Users className="w-8 h-8 text-slate-300 mx-auto mb-2 opacity-60" />
              Aucun lead ne correspond aux critères sélectionnés.
            </div>
          ) : (
            filteredLeads.map((lead) => (
              <div
                key={lead.id}
                className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3"
              >
                {/* Header: Name + Source/Date + Edit/Delete */}
                <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-slate-100">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setEditingLead(lead)}
                        className="font-extrabold text-slate-900 hover:text-purple-700 text-base leading-snug text-left cursor-pointer"
                      >
                        {lead.nom || 'Sans nom'}
                      </button>
                      {lead.isDuplicate && (
                        <span className="text-[10px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded">
                          ⚠️ Doublon 48h
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                        {lead.source || 'Manuel'}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatDateFR(lead.date || lead.createdAt)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => setEditingLead(lead)}
                      title="Modifier"
                      className="p-2 rounded-xl bg-purple-50 text-purple-600 hover:bg-purple-100 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => onDeleteLead(lead.id)}
                      title="Supprimer"
                      className="p-2 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-100 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Clear 2-column Grid: Ville & Téléphone */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 rounded-xl p-2.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                      Ville
                    </span>
                    <span className="font-bold text-slate-800">
                      📍 {lead.ville || '—'}
                    </span>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-2.5">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                      Téléphone
                    </span>
                    <span className="font-bold text-slate-900 tracking-wide">
                      {lead.telephone}
                    </span>
                  </div>
                </div>

                {/* Adresse */}
                <div className="bg-slate-50 rounded-xl px-3 py-2 text-xs">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                    Adresse
                  </span>
                  <p className="text-slate-700 font-medium leading-relaxed">
                    {lead.adresse || '—'}
                  </p>
                </div>

                {/* Product + Variante + Prix */}
                <div className="bg-indigo-50/50 border border-indigo-100 rounded-xl px-3 py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-extrabold text-slate-900 text-sm truncate">
                      {lead.produit || 'Produit non défini'}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {lead.variante ? `${lead.variante} • ` : ''}Qté: <span className="font-bold">{lead.quantite || 1}</span>
                    </p>
                  </div>
                  <p className="font-black text-indigo-700 text-lg shrink-0">
                    {lead.prix} <span className="text-xs font-semibold">DH</span>
                  </p>
                </div>

                {/* Commentaire (if present) */}
                {lead.commentaire && (
                  <div className="bg-amber-50 border border-amber-200/70 rounded-xl px-3 py-2 text-xs text-amber-800 font-medium">
                    💬 {lead.commentaire}
                  </div>
                )}

                {/* Footer: Call / WhatsApp + Confirmation */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <a
                      href={`tel:${lead.telephone}`}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 text-blue-700 font-bold text-xs"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Appeler</span>
                    </a>
                    <button
                      onClick={() => openDirectWhatsApp(lead)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 font-bold text-xs cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </button>
                  </div>

                  <ConfirmationBadge
                    status={lead.confirmation}
                    onChange={(newStatus) => onUpdateLead(lead.id, { confirmation: newStatus })}
                  />
                </div>
              </div>
            ))
          )}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/90 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4">Ville</th>
                <th className="py-3 px-4">Adresse</th>
                <th className="py-3 px-4">Commentaire</th>
                <th className="py-3 px-4">Téléphone / Contact</th>
                <th className="py-3 px-4">Produit & Variantes</th>
                <th className="py-3 px-4">Prix (DH)</th>
                <th className="py-3 px-4">Source / Agent</th>
                <th className="py-3 px-4">Statut Confirmation</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan="11" className="py-12 text-center text-slate-400">
                    <Users className="w-8 h-8 text-slate-300 mx-auto mb-2 opacity-60" />
                    Aucun lead ne correspond aux critères sélectionnés.
                  </td>
                </tr>
              ) : (
                filteredLeads.map((lead) => {
                  const isConverted = lead.confirmation === 'Converti';
                  const isAnnule = lead.confirmation === 'Annuler';

                  return (
                    <tr
                      key={lead.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isAnnule ? 'bg-rose-50/20' : isConverted ? 'bg-emerald-50/20' : ''
                      }`}
                    >
                      {/* Date */}
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap font-mono text-[11px]">
                        {formatDateFR(lead.date || lead.createdAt)}
                      </td>

                      {/* Client */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setEditingLead(lead)}
                            className="font-extrabold text-slate-900 hover:text-purple-700 text-xs text-left cursor-pointer transition-colors"
                            title="Modifier la fiche du lead"
                          >
                            {lead.nom || 'Sans nom'}
                          </button>
                          {lead.isDuplicate && (
                            <span
                              className="inline-flex items-center gap-0.5 text-[9px] font-black text-amber-800 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded shadow-2xs cursor-help"
                              title={lead.duplicateReason || "Doublon détecté sous 48h"}
                            >
                              ⚠️ Doublon 48h
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Ville */}
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-xs font-medium">
                          📍 {lead.ville || '—'}
                        </span>
                      </td>

                      {/* Adresse */}
                      <td className="py-3 px-4 text-slate-500 max-w-[180px]">
                        <p className="text-[11px] truncate" title={lead.adresse || ''}>
                          {lead.adresse || '—'}
                        </p>
                      </td>

                      {/* Commentaire */}
                      <td className="py-3 px-4 text-amber-700 max-w-[180px]">
                        <p className="text-[11px] truncate font-medium" title={lead.commentaire || ''}>
                          {lead.commentaire ? `💬 ${lead.commentaire}` : '—'}
                        </p>
                      </td>

                      {/* Phone & Direct Contact */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="font-mono font-bold text-slate-800 text-xs">
                            {lead.telephone}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {/* Direct Phone Call */}
                            <a
                              href={`tel:${lead.telephone}`}
                              title="Appeler directement"
                              className="w-6 h-6 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 flex items-center justify-center transition-colors"
                            >
                              <Phone className="w-3 h-3" />
                            </a>
                            {/* Direct WhatsApp Message */}
                            <button
                              onClick={() => openDirectWhatsApp(lead)}
                              title="Envoyer message WhatsApp en Darija"
                              className="w-6 h-6 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <MessageCircle className="w-3 h-3" />
                            </button>
                            {/* Green API Auto Bot Modal */}
                            <button
                              onClick={() => onOpenWhatsAppModal(lead)}
                              title="Envoyer un rappel automatique Green API"
                              className="w-6 h-6 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-600 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Bot className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </td>

                      {/* Product */}
                      <td className="py-3 px-4">
                        <p className="font-bold text-slate-900">{lead.produit || 'Produit non défini'}</p>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                          {lead.variante && (
                            <span className="bg-slate-100 px-1.5 py-0.2 rounded font-medium text-slate-700">
                              {lead.variante}
                            </span>
                          )}
                          <span className="font-bold text-slate-700">x{lead.quantite || 1}</span>
                        </div>
                        {/* Live Stock Vendable Badge */}
                        {(() => {
                          const stock = getStockInfo(lead.produit, lead.variante);
                          if (stock === null) return null;
                          if (stock <= 0) {
                            return (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded-md mt-1">
                                🔴 Rupture (0 dispo)
                              </span>
                            );
                          }
                          if (stock <= 5) {
                            return (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md mt-1">
                                🟡 Stock Faible ({stock} dispo)
                              </span>
                            );
                          }
                          return (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md mt-1">
                              🟢 En Stock ({stock} dispo)
                            </span>
                          );
                        })()}
                      </td>

                      {/* Price */}
                      <td className="py-3 px-4 font-black text-slate-900 text-sm whitespace-nowrap">
                        {lead.prix} <span className="text-xs font-normal text-slate-500">DH</span>
                      </td>

                      {/* Source & Agent */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {lead.source || 'WhatsApp'}
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5 font-medium">{lead.agent || 'Non assigné'}</p>
                      </td>

                      {/* Confirmation Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <ConfirmationBadge
                          status={lead.confirmation}
                          onChange={(newStatus) => onUpdateLead(lead.id, { confirmation: newStatus })}
                        />
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Edit Lead Form Button */}
                          <button
                            onClick={() => setEditingLead(lead)}
                            title="Ouvrir / Modifier la fiche lead"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-purple-600 hover:bg-purple-50 transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete Button */}
                          <button
                            onClick={() => onDeleteLead(lead.id)}
                            title="Supprimer ce lead"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Lead Form Modal */}
      <EditLeadModal
        lead={editingLead}
        onClose={() => setEditingLead(null)}
        onSave={onUpdateLead}
        inventory={inventory}
        cities={cities}
        team={team}
      />
    </div>
  );
}
export default LeadsTab;

import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Plus,
  Search,
  RefreshCw,
  Eye,
  X,
  Printer,
  Truck,
  CheckCircle2,
  Package,
  Trash2
} from 'lucide-react';
import { fetchDeliveryNotes, deleteDeliveryNote, createMaberrDeliveryNote, createForcelogPickup } from '../api';
import { StatusBadge } from './StatusBadge';

export function DeliveryNotesTab({ orders = [], onShowToast, onRefreshData }) {
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [carrierFilter, setCarrierFilter] = useState('ALL'); // 'ALL' | 'maberr' | 'forcelog'
  const [searchTerm, setSearchTerm] = useState('');
  const [creatingBon, setCreatingBon] = useState(null); // 'maberr' | 'forcelog' | null
  const [selectedNote, setSelectedNote] = useState(null);

  const loadNotes = async () => {
    setLoading(true);
    try {
      const res = await fetchDeliveryNotes();
      if (res.success) {
        setNotes(res.data || []);
      }
    } catch (e) {
      console.error('Error loading delivery notes:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotes();
  }, [orders]);

  // Count ready NEW_PARCEL orders per carrier
  const isReadyNewParcel = (o) => {
    const st = String(o.statut || '').toUpperCase();
    const lbl = String(o.statutLabel || '');
    return o.maberrSent && o.codeSuivi && !o.importedFromSheet && (st === 'NEW_PARCEL' || lbl.includes('En Attente'));
  };

  const maberrReadyCount = useMemo(
    () => orders.filter(o => (o.transporteur || 'maberr') !== 'forcelog' && isReadyNewParcel(o)).length,
    [orders]
  );

  const forcelogReadyCount = useMemo(
    () => orders.filter(o => o.transporteur === 'forcelog' && isReadyNewParcel(o)).length,
    [orders]
  );

  const maberrNotesCount = useMemo(() => notes.filter(n => n.carrier !== 'forcelog').length, [notes]);
  const forcelogNotesCount = useMemo(() => notes.filter(n => n.carrier === 'forcelog').length, [notes]);

  const filteredNotes = useMemo(() => {
    return notes.filter(n => {
      if (carrierFilter !== 'ALL' && n.carrier !== carrierFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const refMatch = String(n.ref || '').toLowerCase().includes(q);
        const codeMatch = (n.parcelCodes || []).some(c => String(c).toLowerCase().includes(q));
        if (!refMatch && !codeMatch) return false;
      }
      return true;
    });
  }, [notes, carrierFilter, searchTerm]);

  const handleCreateMaberr = async () => {
    if (maberrReadyCount === 0) return;
    if (!window.confirm(`Créer un Bon de Livraison Maberr avec les ${maberrReadyCount} colis en attente ?`)) return;
    setCreatingBon('maberr');
    try {
      const res = await createMaberrDeliveryNote();
      onShowToast?.(res.success ? 'success' : 'error', res.message || 'Erreur Bon Maberr');
      if (res.success) {
        await loadNotes();
        onRefreshData?.();
      }
    } finally {
      setCreatingBon(null);
    }
  };

  const handleCreateForcelog = async () => {
    if (forcelogReadyCount === 0) return;
    if (!window.confirm(`Créer un Bon de Ramassage Forcelog avec les ${forcelogReadyCount} colis en attente ?`)) return;
    setCreatingBon('forcelog');
    try {
      const res = await createForcelogPickup();
      onShowToast?.(res.success ? 'success' : 'error', res.message || 'Erreur Bon Forcelog');
      if (res.success) {
        await loadNotes();
        onRefreshData?.();
      }
    } finally {
      setCreatingBon(null);
    }
  };

  const handleDeleteNote = async (note) => {
    if (!window.confirm(`Supprimer le bon "${note.ref}" de la liste ? (Les commandes elles-mêmes ne seront pas supprimées)`)) return;
    try {
      const res = await deleteDeliveryNote(note.id);
      if (res.success) {
        setNotes(prev => prev.filter(n => n.id !== note.id));
        onShowToast?.('success', `Bon ${note.ref} supprimé.`);
      } else {
        onShowToast?.('error', res.message || 'Erreur suppression');
      }
    } catch {
      onShowToast?.('error', 'Erreur connexion serveur');
    }
  };

  const formatDateTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString('fr-FR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="space-y-5">
      {/* Header + Create Bon Buttons */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <FileText className="w-5 h-5 text-rose-600" />
            Gestion des Bons de Livraison
            <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-slate-100 text-slate-700">
              {filteredNotes.length} bon{filteredNotes.length > 1 ? 's' : ''}
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Suivez chaque bon envoyé à Maberr et Forcelog : total colis envoyés vs colis livrés en temps réel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={handleCreateMaberr}
            disabled={creatingBon === 'maberr' || maberrReadyCount === 0}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-black text-xs shadow-md shadow-rose-600/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{creatingBon === 'maberr' ? 'Création...' : `CRÉER BON MABERR (${maberrReadyCount})`}</span>
          </button>

          <button
            type="button"
            onClick={handleCreateForcelog}
            disabled={creatingBon === 'forcelog' || forcelogReadyCount === 0}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-black text-xs shadow-md shadow-indigo-600/20 cursor-pointer transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{creatingBon === 'forcelog' ? 'Création...' : `CRÉER BON FORCELOG (${forcelogReadyCount})`}</span>
          </button>
        </div>
      </div>

      {/* Carrier Tabs & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: `Tous (${notes.length})`, active: 'bg-slate-900 text-white border-slate-900' },
            { id: 'maberr', label: `🔴 Maberr (${maberrNotesCount})`, active: 'bg-rose-600 text-white border-rose-600' },
            { id: 'forcelog', label: `🔵 Forcelog (${forcelogNotesCount})`, active: 'bg-indigo-600 text-white border-indigo-600' },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCarrierFilter(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                carrierFilter === tab.id ? tab.active : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Rechercher référence ou code colis..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
          <button
            type="button"
            onClick={loadNotes}
            disabled={loading}
            title="Actualiser"
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 px-1 text-[11px] text-slate-500 font-semibold">
        <span className="flex items-center gap-1.5">
          <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 font-black text-[10px] inline-flex items-center justify-center">4</span>
          Total colis envoyés dans le bon
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-5 h-5 rounded-full bg-emerald-500 text-white font-black text-[10px] inline-flex items-center justify-center">1</span>
          Colis livrés dans ce bon
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-5 h-5 rounded-full bg-rose-100 text-rose-700 font-black text-[10px] inline-flex items-center justify-center">1</span>
          Colis retournés
        </span>
      </div>

      {/* Desktop Table (Maberr-inspired clean layout) */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3.5 px-4">Référence</th>
                <th className="py-3.5 px-4">Société</th>
                <th className="py-3.5 px-4">Date de création</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-center">Colis (Envoyés / Livrés)</th>
                <th className="py-3.5 px-4">Valeur COD</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredNotes.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    Aucun bon de livraison créé pour le moment. Cliquez sur "+ CRÉER BON" en haut dès que vous avez des colis en attente.
                  </td>
                </tr>
              ) : (
                filteredNotes.map((note) => (
                  <tr key={note.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-black text-slate-900">
                      {note.ref}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                        note.carrier === 'forcelog'
                          ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}>
                        {note.carrier === 'forcelog' ? '🔵 Forcelog' : '🔴 Maberr'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-slate-600">
                      {formatDateTime(note.createdAt)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                        note.bonStatus === 'REÇU'
                          ? 'bg-emerald-500 text-white'
                          : 'bg-sky-50 text-sky-600 border border-sky-200'
                      }`}>
                        {note.bonStatus}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-center gap-1.5">
                        <span
                          title={`${note.totalCount} colis envoyés dans ce bon`}
                          className={`min-w-[26px] h-6 px-1.5 rounded-full font-mono font-black text-[11px] inline-flex items-center justify-center ${
                            note.bonStatus === 'REÇU'
                              ? 'bg-emerald-500 text-white'
                              : 'bg-blue-100 text-blue-700'
                          }`}
                        >
                          {note.totalCount}
                        </span>
                        <span
                          title={`${note.deliveredCount} colis livrés sur ${note.totalCount}`}
                          className="min-w-[26px] h-6 px-1.5 rounded-full bg-emerald-600 text-white font-mono font-black text-[11px] inline-flex items-center justify-center"
                        >
                          {note.deliveredCount}
                        </span>
                        {note.returnedCount > 0 && (
                          <span
                            title={`${note.returnedCount} colis retournés`}
                            className="min-w-[26px] h-6 px-1.5 rounded-full bg-rose-100 text-rose-700 font-mono font-black text-[11px] inline-flex items-center justify-center"
                          >
                            ↩{note.returnedCount}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                      {(note.totalCOD || 0).toLocaleString()} DH
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedNote(note)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Voir colis</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(note)}
                          title="Supprimer ce bon"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-2.5">
        {filteredNotes.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center text-xs text-slate-400 border border-slate-200/80">
            Aucun bon de livraison créé.
          </div>
        ) : (
          filteredNotes.map(note => (
            <div key={note.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-black text-xs text-slate-900">{note.ref}</span>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                  note.bonStatus === 'REÇU' ? 'bg-emerald-500 text-white' : 'bg-sky-50 text-sky-600 border border-sky-200'
                }`}>
                  {note.bonStatus}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  note.carrier === 'forcelog' ? 'bg-indigo-50 text-indigo-700' : 'bg-rose-50 text-rose-700'
                }`}>
                  {note.carrier === 'forcelog' ? '🔵 Forcelog' : '🔴 Maberr'}
                </span>
                <span className="font-mono text-[11px]">{formatDateTime(note.createdAt)}</span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-mono font-black text-xs">
                    {note.totalCount} envoyés
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white font-mono font-black text-xs">
                    {note.deliveredCount} livrés
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedNote(note)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Détails</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteNote(note)}
                    title="Supprimer ce bon"
                    className="p-1.5 rounded-lg bg-rose-50 text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bon Details Modal */}
      {selectedNote && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-black text-sm sm:text-base flex items-center gap-2">
                  <Package className="w-4 h-4 text-amber-400" />
                  {selectedNote.ref}
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {selectedNote.carrier === 'forcelog' ? '🔵 Forcelog' : '🔴 Maberr'} • {formatDateTime(selectedNote.createdAt)} • {selectedNote.totalCount} colis ({selectedNote.deliveredCount} livrés)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNote(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-2.5 flex-1">
              {(selectedNote.parcels || []).map((p, idx) => (
                <div key={p.codeSuivi || idx} className="p-3 rounded-xl border border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-mono font-black text-slate-900">
                      {p.codeSuivi}{' '}
                      <span className="font-sans font-bold text-slate-700">• {p.destinataire}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {p.marchandise || '—'} {p.variante ? `(${p.variante})` : ''} • 📍 {p.ville || '—'} • <strong className="text-slate-800">{p.prix} DH</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={p.statut} label={p.statutLabel} />
                    {selectedNote.carrier === 'forcelog' && p.codeSuivi && (
                      <a
                        href={`/api/forcelog/label/${encodeURIComponent(p.codeSuivi)}?token=${encodeURIComponent(localStorage.getItem('maberr_token') || '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Imprimer Étiquette Forcelog 100×100"
                        className="p-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState } from 'react';
import { FileSpreadsheet, Download, Upload, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { importHistoricalOrders } from '../api';

export function HistoricalImportSection({ onShowToast, onImportSuccess }) {
  const [sheetUrl, setSheetUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const runImport = async (payload) => {
    setLoading(true);
    setResult(null);
    setError('');
    try {
      const res = await importHistoricalOrders(payload);
      if (res.success) {
        setResult(res.results);
        onShowToast?.('success', `✅ ${res.results.added} commandes importées (${res.results.clients} clients)`);
        onImportSuccess?.();
      } else {
        setError(res.message || "Échec de l'importation");
        onShowToast?.('error', res.message || "Échec de l'importation");
      }
    } catch (e) {
      setError(e.message);
      onShowToast?.('error', 'Erreur de connexion au serveur');
    } finally {
      setLoading(false);
    }
  };

  const handleUrlSubmit = (e) => {
    e.preventDefault();
    if (!sheetUrl.trim()) return;
    runImport({ sheetUrl: sheetUrl.trim() });
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      onShowToast?.('error', 'Format accepté : .csv (Fichier ➜ Télécharger ➜ CSV)');
      return;
    }
    const text = await file.text();
    runImport({ csvText: text });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4 max-w-3xl">
      <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
        <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
          <FileSpreadsheet className="w-4 h-4" />
        </div>
        <div>
          <h3 className="font-bold text-slate-900 text-sm">Importer l'historique des commandes (Google Sheet)</h3>
          <p className="text-[11px] text-slate-500">
            Toutes vos anciennes commandes ➜ Commandes (triées par date) + Clients CRM (score automatique)
          </p>
        </div>
      </div>

      <div className="p-3.5 bg-blue-50 border border-blue-200/60 rounded-xl text-[11px] text-blue-900 space-y-1">
        <p className="font-bold flex items-center gap-1.5"><Info className="w-3.5 h-3.5" /> Comment faire :</p>
        <ol className="list-decimal list-inside space-y-0.5">
          <li>Dans Google Sheet : <strong>Partager</strong> ➜ <strong>"Tous les utilisateurs disposant du lien"</strong> (Lecteur).</li>
          <li>Ouvrez l'onglet des commandes, copiez le lien (avec <code>#gid=...</code>) et collez-le ici.</li>
          <li>Colonnes reconnues : Date, Code Suivi, Destinataire, Téléphone, Produit, Quantité, Prix, Ville, Adresse, Commentaire, Variante, Confirmation, Statut Livraison.</li>
        </ol>
        <p className="pt-1 text-blue-700">
          🛡️ Les commandes importées n'impactent pas votre stock actuel et ne sont pas renvoyées à la société de livraison. Les doublons (même code + téléphone) sont ignorés : vous pouvez réimporter sans risque.
        </p>
      </div>

      <form onSubmit={handleUrlSubmit} className="space-y-2">
        <label className="block text-xs font-bold text-slate-700">Lien Google Sheet</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            required
            placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0"
            value={sheetUrl}
            onChange={(e) => setSheetUrl(e.target.value)}
            className="flex-1 px-3 py-2.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-mono"
          />
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
          >
            <Download className={`w-4 h-4 ${loading ? 'animate-bounce' : ''}`} />
            <span>{loading ? 'Importation...' : 'Importer'}</span>
          </button>
        </div>
      </form>

      <div className="flex items-center gap-3 text-[11px] text-slate-400">
        <div className="h-px flex-1 bg-slate-200" /> ou <div className="h-px flex-1 bg-slate-200" />
      </div>

      <label className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/40 text-xs font-bold text-slate-600 cursor-pointer ${loading ? 'opacity-50 pointer-events-none' : ''}`}>
        <Upload className="w-4 h-4" />
        <span>Choisir un fichier CSV (Google Sheet ➜ Fichier ➜ Télécharger ➜ .csv)</span>
        <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFile} />
      </label>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
          <div className="flex items-center gap-2 text-emerald-800 font-bold text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Importation terminée !</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              ['Lignes lues', result.total],
              ['Ajoutées', result.added],
              ['Déjà existantes', result.skipped],
              ['Clients', result.clients],
            ].map(([label, val]) => (
              <div key={label} className="bg-white p-2 rounded-lg">
                <span className="text-[10px] text-slate-500">{label}</span>
                <p className="font-black text-slate-900 text-sm">{val}</p>
              </div>
            ))}
          </div>
          {result.invalid > 0 && (
            <p className="text-[11px] text-amber-700">⚠️ {result.invalid} lignes ignorées (téléphone manquant ou invalide).</p>
          )}
        </div>
      )}
    </div>
  );
}

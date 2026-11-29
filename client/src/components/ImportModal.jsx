import React, { useState, useEffect } from 'react';
import {
  X,
  FileSpreadsheet,
  Download,
  Upload,
  Code2,
  Copy,
  Check,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Sparkles,
  RefreshCw
} from 'lucide-react';
import { importGoogleSheetUrl, fetchAppsScriptCode } from '../api';

export function ImportModal({ isOpen, onClose, onImportSuccess, onShowToast }) {
  if (!isOpen) return null;

  const [activeTab, setActiveTab] = useState('url'); // 'url' | 'script'
  const [sheetUrl, setSheetUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [scriptCode, setScriptCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [importResult, setImportResult] = useState(null);

  useEffect(() => {
    fetchAppsScriptCode().then((res) => {
      if (res.success) setScriptCode(res.code);
    });
  }, []);

  const handleImportUrl = async (e) => {
    e.preventDefault();
    if (!sheetUrl) return;

    setLoading(true);
    setImportResult(null);

    try {
      const res = await importGoogleSheetUrl(sheetUrl);
      if (res.success) {
        setImportResult(res.results);
        onShowToast(
          'success',
          `✅ ${res.results.commandesCount} commandes, ${res.results.leadsCount} leads et ${res.results.inventoryCount} articles importés !`
        );
        onImportSuccess();
      } else {
        onShowToast('error', res.message || "Échec de l'importation");
      }
    } catch (err) {
      onShowToast('error', 'Erreur lors de la connexion à Google Sheet');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(scriptCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    onShowToast('success', 'Code Apps Script copié dans le presse-papier !');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-lg">
                Importer vos Vraies Données
              </h3>
              <p className="text-xs text-slate-500">
                Google Sheet ➜ MaberrCOD Pro (Commandes, Leads, Inventaire)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
          <button
            onClick={() => setActiveTab('url')}
            className={`flex-1 py-2 rounded-lg transition-all cursor-pointer ${
              activeTab === 'url'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            🔗 Méthode 1 : Lien Google Sheet (Direct)
          </button>
          <button
            onClick={() => setActiveTab('script')}
            className={`flex-1 py-2 rounded-lg transition-all cursor-pointer ${
              activeTab === 'script'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            💻 Méthode 2 : Script Apps Script (1-Clic)
          </button>
        </div>

        {/* Tab 1: Google Sheet URL */}
        {activeTab === 'url' && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 bg-blue-50 border border-blue-200/60 rounded-2xl text-blue-900 space-y-1.5">
              <p className="font-bold flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-600" />
                Comment importer en 2 clics :
              </p>
              <ol className="list-decimal list-inside space-y-1 text-blue-800 text-[11px]">
                <li>Dans votre Google Sheet, cliquez sur <strong>Partager</strong> en haut à droite.</li>
                <li>Choisissez <strong>"Tous les utilisateurs disposant du lien"</strong> (Accès lecteur).</li>
                <li>Copiez le lien et collez-le ci-dessous.</li>
              </ol>
            </div>

            <form onSubmit={handleImportUrl} className="space-y-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Lien de votre Google Sheet
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-mono text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50 transition-all"
              >
                <Download className={`w-4 h-4 ${loading ? 'animate-bounce' : ''}`} />
                <span>{loading ? 'Importation et synchronisation Maberr...' : 'Importer toutes mes données maintenant'}</span>
              </button>
            </form>

            {importResult && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 font-bold">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>Importation terminée avec succès !</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs mt-2">
                  <div className="bg-white p-2 rounded-xl">
                    <span className="text-[10px] text-slate-500">Commandes</span>
                    <p className="font-black text-slate-900">{importResult.commandesCount}</p>
                  </div>
                  <div className="bg-white p-2 rounded-xl">
                    <span className="text-[10px] text-slate-500">Leads</span>
                    <p className="font-black text-slate-900">{importResult.leadsCount}</p>
                  </div>
                  <div className="bg-white p-2 rounded-xl">
                    <span className="text-[10px] text-slate-500">Inventaire</span>
                    <p className="font-black text-slate-900">{importResult.inventoryCount}</p>
                  </div>
                </div>
                <p className="text-[11px] text-emerald-700">
                  🚚 Tous les codes de suivi ont été automatiquement synchronisés avec l'API Maberr !
                </p>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Apps Script Code */}
        {activeTab === 'script' && (
          <div className="space-y-3.5 text-xs">
            <p className="text-slate-600">
              Si votre Google Sheet est strictement privé, vous pouvez exporter vos données directement en ajoutant cette fonction dans votre <strong>Apps Script</strong> :
            </p>

            <ol className="list-decimal list-inside space-y-1 text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 text-[11px]">
              <li>Ouvrez votre Google Sheet ➜ <strong>Extensions</strong> ➜ <strong>Apps Script</strong>.</li>
              <li>Collez ce script tout en bas.</li>
              <li>Sélectionnez la fonction <code className="bg-slate-200 px-1 rounded font-bold">exporterVersApplicationWeb</code> et cliquez sur <strong>Exécuter</strong>.</li>
            </ol>

            <div className="relative">
              <pre className="bg-slate-900 text-slate-100 p-4 rounded-2xl overflow-x-auto text-[11px] font-mono max-h-56">
                {scriptCode}
              </pre>
              <button
                type="button"
                onClick={handleCopyCode}
                className="absolute top-2 right-2 flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs backdrop-blur-xs cursor-pointer transition-all"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copié !' : 'Copier le code'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Maberr note */}
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 flex items-start gap-2">
          <RefreshCw className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>
            <strong>Synchronisation Maberr :</strong> Dès que vos commandes sont importées (avec leurs codes de suivi colis), l'application interroge immédiatement l'API officielle Maberr pour récupérer les statuts exacts en direct.
          </span>
        </div>
      </div>
    </div>
  );
}

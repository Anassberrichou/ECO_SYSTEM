import React, { useState, useEffect, useMemo } from 'react';
import {
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  Info,
  HardDrive,
  Calendar,
  Package,
  Users,
  Boxes,
  Wallet,
  Heart,
  Archive
} from 'lucide-react';
import { importHistoricalOrders, fetchFullBackup } from '../api';
import {
  exportOrdersToCSV,
  exportLeadsCompleteToCSV,
  exportInventoryToCSV,
  exportExpensesCompleteToCSV,
  exportClientsToCSV,
  exportFullBackupXLSX
} from '../utils/exportUtils';

function extractYearMonth(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  const ymd = s.match(/^(\d{4})-(\d{2})/);
  if (ymd) return `${ymd[1]}-${ymd[2]}`;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}`;
  const d = new Date(s);
  if (!isNaN(d.getTime())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  return '';
}

export function HistoricalImportSection({ onShowToast, onImportSuccess }) {
  const [sheetUrl, setSheetUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  // Backup & Complete Export states
  const [backupData, setBackupData] = useState(null);
  const [loadingBackup, setLoadingBackup] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState('ALL'); // 'ALL' or 'YYYY-MM'

  const loadBackupData = async () => {
    setLoadingBackup(true);
    try {
      const res = await fetchFullBackup();
      if (res.success) setBackupData(res);
    } catch (e) {
      console.error('Error loading backup:', e);
    } finally {
      setLoadingBackup(false);
    }
  };

  useEffect(() => {
    loadBackupData();
  }, []);

  const availableMonths = useMemo(() => {
    if (!backupData?.data) return [];
    const set = new Set();
    for (const o of backupData.data.orders || []) {
      const ym = extractYearMonth(o.date || o.createdAt);
      if (ym) set.add(ym);
    }
    for (const l of backupData.data.leads || []) {
      const ym = extractYearMonth(l.date || l.createdAt);
      if (ym) set.add(ym);
    }
    for (const e of backupData.data.expenses || []) {
      const ym = extractYearMonth(e.date || e.createdAt);
      if (ym) set.add(ym);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [backupData]);

  const filterByMonth = (arr) => {
    if (selectedMonth === 'ALL') return arr || [];
    return (arr || []).filter(item => extractYearMonth(item.date || item.createdAt) === selectedMonth);
  };

  const monthSuffix = selectedMonth === 'ALL' ? 'complet' : selectedMonth;
  const scopedOrders = useMemo(() => filterByMonth(backupData?.data?.orders), [backupData, selectedMonth]);
  const scopedLeads = useMemo(() => filterByMonth(backupData?.data?.leads), [backupData, selectedMonth]);
  const scopedExpenses = useMemo(() => filterByMonth(backupData?.data?.expenses), [backupData, selectedMonth]);
  const scopedInventory = backupData?.data?.inventory || [];

  const handleDownloadJsonArchive = () => {
    if (!backupData?.data) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      period: selectedMonth,
      counts: {
        orders: scopedOrders.length,
        leads: scopedLeads.length,
        inventory: scopedInventory.length,
        expenses: scopedExpenses.length,
        products: (backupData.data.products || []).length
      },
      data: {
        orders: scopedOrders,
        leads: scopedLeads,
        inventory: scopedInventory,
        expenses: scopedExpenses,
        products: backupData.data.products || [],
        users: backupData.data.users || []
      }
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ECO_SYSTEM_BACKUP_${monthSuffix}_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    onShowToast?.('success', `💾 Archive Backup JSON (${monthSuffix}) téléchargée !`);
  };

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
    <div className="space-y-6">
      {/* 💾 MONTHLY BACKUP & COMPLETE CSV EXPORTS */}
      <div className="bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">
                💾 Sauvegarde Mensuelle & Export Complet (Backup CSV / JSON)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Téléchargez chaque mois toutes vos données complètes (toutes les colonnes sans exception) en fichiers Excel/CSV ou Archive JSON complète.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-emerald-600" />
              <span className="text-[11px] font-bold text-slate-600">Période :</span>
              <select
                value={selectedMonth}
                onChange={e => setSelectedMonth(e.target.value)}
                className="text-xs font-black text-slate-900 bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="ALL">🌐 Tout (Backup Complet)</option>
                {availableMonths.map(ym => (
                  <option key={ym} value={ym}>📅 Mois {ym}</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              disabled={loadingBackup || !backupData}
              onClick={() => {
                exportFullBackupXLSX({
                  orders: scopedOrders,
                  leads: scopedLeads,
                  inventory: scopedInventory,
                  expenses: scopedExpenses,
                  monthSuffix
                });
                onShowToast?.('success', `📊 Backup Excel/Google Sheets (.xlsx — 5 onglets) téléchargé !`);
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-sm disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>📊 Backup Complet Excel / Google Sheets (.xlsx)</span>
            </button>

            <button
              type="button"
              disabled={loadingBackup || !backupData}
              onClick={handleDownloadJsonArchive}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shadow-xs disabled:opacity-50"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>.JSON</span>
            </button>
          </div>
        </div>

        {/* 5 Complete CSV Export Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <button
            type="button"
            disabled={loadingBackup || scopedOrders.length === 0}
            onClick={() => {
              exportOrdersToCSV(scopedOrders, `commandes_${monthSuffix}`);
              onShowToast?.('success', `✅ ${scopedOrders.length} commandes exportées (20 colonnes)`);
            }}
            className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-100/70 text-left transition-all cursor-pointer disabled:opacity-50"
          >
            <div className="flex items-center justify-between text-blue-700">
              <Package className="w-4 h-4" />
              <Download className="w-3.5 h-3.5" />
            </div>
            <div className="font-black text-slate-900 text-sm mt-2">Commandes Excel</div>
            <div className="text-[11px] font-bold text-blue-700">{scopedOrders.length} ligne(s) • 20 colonnes</div>
          </button>

          <button
            type="button"
            disabled={loadingBackup || scopedLeads.length === 0}
            onClick={() => {
              exportLeadsCompleteToCSV(scopedLeads, `leads_${monthSuffix}`);
              onShowToast?.('success', `✅ ${scopedLeads.length} leads exportés (17 colonnes)`);
            }}
            className="p-3.5 rounded-xl border border-purple-200 bg-purple-50/50 hover:bg-purple-100/70 text-left transition-all cursor-pointer disabled:opacity-50"
          >
            <div className="flex items-center justify-between text-purple-700">
              <Users className="w-4 h-4" />
              <Download className="w-3.5 h-3.5" />
            </div>
            <div className="font-black text-slate-900 text-sm mt-2">Leads Excel</div>
            <div className="text-[11px] font-bold text-purple-700">{scopedLeads.length} ligne(s) • 17 colonnes</div>
          </button>

          <button
            type="button"
            disabled={loadingBackup || scopedInventory.length === 0}
            onClick={() => {
              exportInventoryToCSV(scopedInventory);
              onShowToast?.('success', `✅ ${scopedInventory.length} articles d'inventaire exportés`);
            }}
            className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 hover:bg-amber-100/70 text-left transition-all cursor-pointer disabled:opacity-50"
          >
            <div className="flex items-center justify-between text-amber-700">
              <Boxes className="w-4 h-4" />
              <Download className="w-3.5 h-3.5" />
            </div>
            <div className="font-black text-slate-900 text-sm mt-2">Inventaire Excel</div>
            <div className="text-[11px] font-bold text-amber-700">{scopedInventory.length} variante(s)</div>
          </button>

          <button
            type="button"
            disabled={loadingBackup || scopedExpenses.length === 0}
            onClick={() => {
              exportExpensesCompleteToCSV(scopedExpenses, `finances_${monthSuffix}`);
              onShowToast?.('success', `✅ ${scopedExpenses.length} transactions financières exportées`);
            }}
            className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 hover:bg-emerald-100/70 text-left transition-all cursor-pointer disabled:opacity-50"
          >
            <div className="flex items-center justify-between text-emerald-700">
              <Wallet className="w-4 h-4" />
              <Download className="w-3.5 h-3.5" />
            </div>
            <div className="font-black text-slate-900 text-sm mt-2">Finances Excel</div>
            <div className="text-[11px] font-bold text-emerald-700">{scopedExpenses.length} transaction(s)</div>
          </button>

          <button
            type="button"
            disabled={loadingBackup || scopedOrders.length === 0}
            onClick={() => {
              exportClientsToCSV(scopedOrders);
              onShowToast?.('success', `✅ Base Clients CRM exportée`);
            }}
            className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/50 hover:bg-rose-100/70 text-left transition-all cursor-pointer disabled:opacity-50"
          >
            <div className="flex items-center justify-between text-rose-700">
              <Heart className="w-4 h-4" />
              <Download className="w-3.5 h-3.5" />
            </div>
            <div className="font-black text-slate-900 text-sm mt-2">Clients CRM Excel</div>
            <div className="text-[11px] font-bold text-rose-700">Historique & Taux</div>
          </button>
        </div>
      </div>

      {/* EXISTING GOOGLE SHEET IMPORT SECTION */}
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
    </div>
  );
}

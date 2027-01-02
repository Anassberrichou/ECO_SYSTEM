import React, { useState, useEffect } from 'react';
import {
  Save,
  CheckCircle,
  AlertCircle,
  Truck,
  MessageSquare,
  FileText,
  Send,
  RefreshCw,
  Sliders,
  ShoppingBag,
  Store,
  Copy,
  Check,
  Zap,
  ExternalLink,
  Code,
  Sparkles,
  Info,
  QrCode,
  Power,
  Smartphone,
  Megaphone,
  Eye,
  EyeOff,
  History
} from 'lucide-react';
import {
  testMaberrConnection,
  testWhatsApp,
  testWebhook,
  fetchWebhookLogs,
  fetchWhatsAppStatus,
  connectWhatsApp,
  disconnectWhatsApp,
  sendDailyWhatsAppReportNow,
  testMetaAdsConnection,
  syncMetaAds,
  testGeminiApi,
  getAuthToken
} from '../api';
import { HistoricalImportSection } from './HistoricalImportSection';
import { VersionHistorySection } from './VersionHistorySection';

export function SettingsTab({ settings, onSaveSettings, onShowToast, onDataImported }) {
  const [activeSubTab, setActiveSubTab] = useState('integrations'); // 'integrations' | 'maberr' | 'logs'
  const [formData, setFormData] = useState(settings || {});
  const [testingMaberr, setTestingMaberr] = useState(false);
  const [maberrTestResult, setMaberrTestResult] = useState(null);
  const [testingForcelog, setTestingForcelog] = useState(false);
  const [forcelogTestResult, setForcelogTestResult] = useState(null);
  const [testingMeta, setTestingMeta] = useState(false);
  const [metaTestResult, setMetaTestResult] = useState(null);
  const [syncingMeta, setSyncingMeta] = useState(false);
  const [showMetaToken, setShowMetaToken] = useState(false);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [geminiTestResult, setGeminiTestResult] = useState(null);
  const [sendingDailyReport, setSendingDailyReport] = useState(false);

  // WhatsApp Gateway states
  const [waGatewayStatus, setWaGatewayStatus] = useState({ status: 'DISCONNECTED', qrCode: null, phoneNumber: null, connected: false });
  const [loadingWaGateway, setLoadingWaGateway] = useState(false);
  const [showGreenApiDetails, setShowGreenApiDetails] = useState(false);
  const [testingWa, setTestingWa] = useState(false);
  const [waTestPhone, setWaTestPhone] = useState('0612345678');
  const [waTestResult, setWaTestResult] = useState(null);

  // Webhook states
  const [testingYouCan, setTestingYouCan] = useState(false);
  const [testingShopify, setTestingShopify] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(null);
  const [webhookLogs, setWebhookLogs] = useState([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Leads Group states
  const [leadsGroupName, setLeadsGroupName] = useState(settings?.leadsGroupName || '');
  const [availableGroups, setAvailableGroups] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [savingGroup, setSavingGroup] = useState(false);
  const [groupSaveResult, setGroupSaveResult] = useState(null);
  const [testLeadMsg, setTestLeadMsg] = useState('');
  const [testLeadResult, setTestLeadResult] = useState(null);

  useEffect(() => {
    if (settings) {
      setFormData(settings);
    }
  }, [settings]);

  useEffect(() => {
    if (activeSubTab === 'logs') {
      loadLogs();
    }
  }, [activeSubTab]);

  const loadWaStatus = async () => {
    try {
      const res = await fetchWhatsAppStatus();
      if (res.success) {
        setWaGatewayStatus(res);
      }
    } catch (e) {}
  };

  const handleLoadGroups = async () => {
    setLoadingGroups(true);
    try {
      const token = getAuthToken();
      const res = await fetch('/api/whatsapp/groups', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json();
      if (data.success) {
        setAvailableGroups(data.data || []);
      }
    } catch (e) {
      setAvailableGroups([]);
    } finally {
      setLoadingGroups(false);
    }
  };

  const handleSaveLeadsGroup = async () => {
    if (!leadsGroupName.trim()) return;
    setSavingGroup(true);
    setGroupSaveResult(null);
    try {
      const token = getAuthToken();
      const res = await fetch('/api/whatsapp/leads-group', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ groupName: leadsGroupName.trim() })
      });
      const data = await res.json();
      setGroupSaveResult(data);
      if (data.success) onShowToast('success', data.message);
      else onShowToast('error', data.message);
    } catch (e) {
      setGroupSaveResult({ success: false, message: e.message });
    } finally {
      setSavingGroup(false);
    }
  };

  const handleTestLeadParse = async () => {
    if (!testLeadMsg.trim()) return;
    setTestLeadResult(null);
    try {
      const token = getAuthToken();
      const res = await fetch('/api/whatsapp/parse-lead-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ text: testLeadMsg })
      });
      const data = await res.json();
      setTestLeadResult(data);
    } catch (e) {
      setTestLeadResult({ success: false, message: e.message });
    }
  };

  useEffect(() => {
    loadWaStatus();
  }, []);

  useEffect(() => {
    let interval = null;
    if (activeSubTab === 'whatsapp') {
      loadWaStatus();
      if (!waGatewayStatus.connected || waGatewayStatus.status === 'SCAN_QR') {
        interval = setInterval(() => {
          loadWaStatus();
        }, 2000);
      }
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [activeSubTab, waGatewayStatus.connected, waGatewayStatus.status]);

  const handleConnectWaGateway = async () => {
    setLoadingWaGateway(true);
    try {
      const res = await connectWhatsApp();
      if (res.success) {
        setWaGatewayStatus(res);
        onShowToast('info', 'QR Code WhatsApp en cours de génération...');
      }
    } catch (e) {
      onShowToast('error', 'Erreur de connexion WhatsApp');
    } finally {
      setLoadingWaGateway(false);
    }
  };

  const handleDisconnectWaGateway = async () => {
    if (!window.confirm('Voulez-vous vraiment déconnecter votre session WhatsApp ?')) return;
    try {
      const res = await disconnectWhatsApp();
      if (res.success) {
        loadWaStatus();
        onShowToast('success', 'WhatsApp déconnecté');
      }
    } catch (e) {
      onShowToast('error', 'Erreur de déconnexion');
    }
  };

  const loadLogs = async () => {
    setLoadingLogs(true);
    try {
      const res = await fetchWebhookLogs();
      if (res.success) {
        setWebhookLogs(res.data || []);
      }
    } catch (e) {
      console.error('Error fetching logs:', e);
    } finally {
      setLoadingLogs(false);
    }
  };

  const handleCopy = (text, type) => {
    navigator.clipboard.writeText(text);
    setCopiedUrl(type);
    if (onShowToast) onShowToast('success', 'URL copiée dans le presse-papier !');
    setTimeout(() => setCopiedUrl(null), 2000);
  };

  const handleTestMaberr = async () => {
    setTestingMaberr(true);
    setMaberrTestResult(null);
    try {
      const res = await testMaberrConnection(formData);
      setMaberrTestResult(res);
      if (res.success) {
        onShowToast('success', res.message);
      } else {
        onShowToast('error', res.message);
      }
    } catch (e) {
      setMaberrTestResult({ success: false, message: e.message });
      onShowToast('error', 'Erreur de test Maberr');
    } finally {
      setTestingMaberr(false);
    }
  };

  const handleTestForcelog = async () => {
    setTestingForcelog(true);
    setForcelogTestResult(null);
    try {
      const token = getAuthToken();
      const r = await fetch('/api/forcelog/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(formData)
      });
      const res = await r.json();
      setForcelogTestResult(res);
      onShowToast(res.success ? 'success' : 'error', res.message);
    } catch (e) {
      setForcelogTestResult({ success: false, message: e.message });
      onShowToast('error', 'Erreur de test Forcelog');
    } finally {
      setTestingForcelog(false);
    }
  };

  const handleTestMetaAds = async () => {
    setTestingMeta(true);
    setMetaTestResult(null);
    try {
      const res = await testMetaAdsConnection({
        metaAccessToken: formData.metaAccessToken,
        metaAdAccountIds: formData.metaAdAccountIds,
        metaUsdRate: formData.metaUsdRate,
        metaEurRate: formData.metaEurRate
      });
      setMetaTestResult(res);
      onShowToast(res.success ? 'success' : 'error', res.message);
    } catch (e) {
      setMetaTestResult({ success: false, message: e.message });
      onShowToast('error', 'Erreur de test Meta Ads');
    } finally {
      setTestingMeta(false);
    }
  };

  const handleSyncMetaAds = async (days = 30) => {
    setSyncingMeta(true);
    try {
      if (onSaveSettings) await onSaveSettings(formData);
      const res = await syncMetaAds({
        days,
        metaAccessToken: formData.metaAccessToken,
        metaAdAccountIds: formData.metaAdAccountIds,
        metaUsdRate: formData.metaUsdRate,
        metaEurRate: formData.metaEurRate
      });
      if (res.success) {
        onShowToast('success', `✅ Meta Ads synchronisé : ${res.campaigns?.length || 0} campagnes (${res.upsertedCount || 0} lignes dans Finances)`);
        if (onDataImported) onDataImported();
      } else {
        onShowToast('error', res.message || 'Erreur de synchronisation Meta Ads');
      }
    } catch (e) {
      onShowToast('error', 'Erreur Meta Ads : ' + e.message);
    } finally {
      setSyncingMeta(false);
    }
  };

  const handleTestWhatsApp = async () => {
    setTestingWa(true);
    setWaTestResult(null);
    try {
      const res = await testWhatsApp({
        ...formData,
        phone: waTestPhone,
        message: 'Salam! Test de connexion WhatsApp Green API réussi depuis MaberrCOD Pro.'
      });
      setWaTestResult(res);
      if (res.success) {
        onShowToast('success', 'Message WhatsApp de test envoyé !');
      } else {
        onShowToast('error', res.message);
      }
    } catch (e) {
      setWaTestResult({ success: false, message: e.message });
      onShowToast('error', 'Erreur de test WhatsApp');
    } finally {
      setTestingWa(false);
    }
  };

  const handleTestWebhookSim = async (platform) => {
    if (platform === 'youcan') setTestingYouCan(true);
    else setTestingShopify(true);

    try {
      const res = await testWebhook(platform);
      if (res.success) {
        const clientName = res.result?.data?.nom || 'Client';
        onShowToast('success', `Commande test ${platform.toUpperCase()} reçue avec succès pour ${clientName} !`);
        loadLogs();
      } else {
        onShowToast('error', `Échec du test ${platform}`);
      }
    } catch (e) {
      onShowToast('error', `Erreur test: ${e.message}`);
    } finally {
      if (platform === 'youcan') setTestingYouCan(false);
      else setTestingShopify(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSaveSettings(formData);
    onShowToast('success', 'Paramètres sauvegardés avec succès !');
  };

  // Base domain for webhooks - direct to http://localhost:5000
  const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const webhookBase = isLocal ? 'http://localhost:5000' : (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5000');
  const youcanWebhookUrl = `${webhookBase}/api/webhooks/youcan`;
  const shopifyWebhookUrl = `${webhookBase}/api/webhooks/shopify`;

  return (
    <form onSubmit={handleSubmit} className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            Paramètres & Intégrations E-Commerce
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Connectez votre boutique YouCan Shop, Shopify, l'API Maberr Delivery et l'automatisation WhatsApp.
          </p>
        </div>

        <button
          type="submit"
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs shadow-md transition-all cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>Enregistrer les Modifications</span>
        </button>
      </div>

      {/* Sub Tabs Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 pb-3">
        <button
          type="button"
          onClick={() => setActiveSubTab('integrations')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeSubTab === 'integrations'
              ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <Store className="w-3.5 h-3.5" />
          <span>Intégrations YouCan & Shopify</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('maberr')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeSubTab === 'maberr'
              ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>🔴 Maberr Express</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('forcelog')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeSubTab === 'forcelog'
              ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>🔵 Forcelog</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('whatsapp')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeSubTab === 'whatsapp'
              ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>💬 WhatsApp & Rapport 22h</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('meta')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeSubTab === 'meta'
              ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <Megaphone className="w-3.5 h-3.5" />
          <span>📣 Meta Ads API</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('logs')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeSubTab === 'logs'
              ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <Code className="w-3.5 h-3.5" />
          <span>Journal des Webhooks (Logs)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('import')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeSubTab === 'import'
              ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Import / Export & Backup</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('versions')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeSubTab === 'versions'
              ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>🕘 Historique des versions</span>
        </button>
      </div>

      {activeSubTab === 'versions' && (
        <VersionHistorySection onShowToast={onShowToast} onRestored={onDataImported} />
      )}

      {activeSubTab === 'import' && (
        <HistoricalImportSection onShowToast={onShowToast} onImportSuccess={onDataImported} />
      )}

      {/* SUB-TAB 1: YOUCAN & SHOPIFY INTEGRATIONS */}
      {activeSubTab === 'integrations' && (
        <div className="space-y-6">
          {/* 🤖 Assistant AI (Gemini) Configuration */}
          <div className="bg-white rounded-2xl border border-indigo-200/80 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  🤖 Assistant AI (Gemini)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Analyse vos données, génère le plan de décisions quotidien et répond à vos questions en Darija/Français.
                </p>
              </div>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
              >
                <span>Obtenir une clé gratuite (Google AI Studio)</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  type={showGeminiKey ? 'text' : 'password'}
                  placeholder="Collez votre GEMINI_API_KEY (AIza...)"
                  value={formData.geminiApiKey || ''}
                  onChange={(e) => setFormData({ ...formData, geminiApiKey: e.target.value })}
                  className="w-full px-3 py-2 pr-10 text-xs rounded-xl border border-slate-200 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey(!showGeminiKey)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="button"
                disabled={testingGemini}
                onClick={async () => {
                  setTestingGemini(true);
                  setGeminiTestResult(null);
                  try {
                    const res = await testGeminiApi(formData.geminiApiKey);
                    setGeminiTestResult(res);
                    onShowToast(res.success ? 'success' : 'error', res.message || 'Erreur test Gemini');
                  } catch {
                    setGeminiTestResult({ success: false, message: 'Erreur réseau lors du test.' });
                  } finally {
                    setTestingGemini(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
              >
                {testingGemini ? 'Test...' : '🧪 Tester Gemini'}
              </button>
            </div>

            {geminiTestResult && (
              <div className={`p-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                geminiTestResult.success ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}>
                {geminiTestResult.success ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{geminiTestResult.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={Boolean(formData.aiCriticalWhatsappEnabled)}
                  onChange={(e) => setFormData({ ...formData, aiCriticalWhatsappEnabled: e.target.checked })}
                  className="mt-0.5 rounded text-indigo-600 w-4 h-4 cursor-pointer"
                />
                <span>
                  <strong className="text-slate-900 block">📲 Alertes Critiques AI sur WhatsApp</strong>
                  <span className="text-[11px] text-slate-500">Envoie une alerte dès qu'un problème urgent apparaît (Pub déficitaire, rupture stock, retours).</span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={Boolean(formData.aiDailyWhatsappEnabled)}
                  onChange={(e) => setFormData({ ...formData, aiDailyWhatsappEnabled: e.target.checked })}
                  className="mt-0.5 rounded text-indigo-600 w-4 h-4 cursor-pointer"
                />
                <span>
                  <strong className="text-slate-900 block">📋 Plan de Décisions Quotidien AI</strong>
                  <span className="text-[11px] text-slate-500">Envoyé chaque jour avec votre rapport quotidien aux numéros configurés dans WhatsApp.</span>
                </span>
              </label>
            </div>
            <p className="text-[10px] text-slate-400">
              💡 Le radar local fonctionne 24/7 même sans clé API. Cliquez sur <strong>Enregistrer les paramètres</strong> après modification.
            </p>
          </div>

          {/* General Automation Preferences */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              Comportement automatique des nouvelles commandes
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  Destination des commandes reçues par Webhook :
                </label>
                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                    <input
                      type="radio"
                      name="webhookTargetMode"
                      value="LEAD"
                      checked={(formData.webhookTargetMode || 'LEAD') === 'LEAD'}
                      onChange={() => setFormData({ ...formData, webhookTargetMode: 'LEAD' })}
                      className="text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <span>
                      <strong className="text-slate-900">Centre d'appels / Leads</strong> (Conseillé pour le COD au Maroc : l'agent appelle d'abord pour confirmer).
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-700">
                    <input
                      type="radio"
                      name="webhookTargetMode"
                      value="ORDER"
                      checked={formData.webhookTargetMode === 'ORDER'}
                      onChange={() => setFormData({ ...formData, webhookTargetMode: 'ORDER' })}
                      className="text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <span>
                      <strong className="text-slate-900">Commandes directes</strong> (Validation automatique immédiate vers le suivi Maberr).
                    </span>
                  </label>
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200/90 bg-slate-50/50 space-y-2">
                <label className="text-xs font-bold text-slate-800 block">
                  Notification instantanée du client :
                </label>
                <label className="flex items-start gap-2.5 text-xs font-medium text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={formData.autoWhatsAppOnWebhook ?? true}
                    onChange={(e) => setFormData({ ...formData, autoWhatsAppOnWebhook: e.target.checked })}
                    className="rounded text-rose-600 focus:ring-rose-500 w-4 h-4 mt-0.5 cursor-pointer"
                  />
                  <span>
                    Envoyer automatiquement un message WhatsApp en Darija au client dès qu'il passe commande sur votre boutique pour lui annoncer que l'équipe va l'appeler.
                  </span>
                </label>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* YouCan Shop Integration */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-rose-500 text-white flex items-center justify-center font-bold text-base shadow-sm">
                    YC
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-sm">YouCan Shop (Maroc)</h3>
                    <p className="text-[11px] text-slate-500">Intégration native Webhook pour boutiques YouCan</p>
                  </div>
                </div>
                <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold px-2 py-0.5 rounded-full">
                  Actif
                </span>
              </div>

              {/* Webhook URL Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  URL Webhook YouCan Shop :
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={youcanWebhookUrl}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 font-mono text-slate-700 select-all focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(youcanWebhookUrl, 'youcan')}
                    title="Copier l'URL"
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shrink-0"
                  >
                    {copiedUrl === 'youcan' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>Copier</span>
                  </button>
                </div>
              </div>

              {/* Instructions */}
              <div className="bg-amber-50/60 border border-amber-200/60 rounded-xl p-3.5 text-xs text-amber-900 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-amber-600" />
                  Comment configurer YouCan en 2 minutes :
                </p>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-amber-800">
                  <li>Ouvrez votre tableau de bord <strong>YouCan.shop</strong>.</li>
                  <li>Allez dans <strong>Paramètres</strong> &gt; <strong>Webhooks</strong>.</li>
                  <li>Cliquez sur <strong>Nouveau Webhook</strong>.</li>
                  <li>Sélectionnez l'événement : <code>order.created</code>.</li>
                  <li>Collez l'URL ci-dessus et cliquez sur <strong>Enregistrer</strong>.</li>
                </ol>
              </div>

              {/* Simulator / Test button */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => handleTestWebhookSim('youcan')}
                  disabled={testingYouCan}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white font-bold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${testingYouCan ? 'animate-spin' : ''}`} />
                  <span>{testingYouCan ? 'Simulation en cours...' : 'Simuler une commande test YouCan'}</span>
                </button>
              </div>
            </div>

            {/* Shopify Integration */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center font-bold text-base shadow-sm">
                    SH
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-sm">Shopify E-Commerce</h3>
                    <p className="text-[11px] text-slate-500">Intégration Webhook pour boutiques Shopify</p>
                  </div>
                </div>
                <span className="text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-extrabold px-2 py-0.5 rounded-full">
                  Actif
                </span>
              </div>

              {/* Webhook URL Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  URL Webhook Shopify :
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={shopifyWebhookUrl}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 font-mono text-slate-700 select-all focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(shopifyWebhookUrl, 'shopify')}
                    title="Copier l'URL"
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shrink-0"
                  >
                    {copiedUrl === 'shopify' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>Copier</span>
                  </button>
                </div>
              </div>

              {/* Instructions */}
              <div className="bg-emerald-50/60 border border-emerald-200/60 rounded-xl p-3.5 text-xs text-emerald-900 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-emerald-600" />
                  Comment configurer Shopify en 2 minutes :
                </p>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-emerald-800">
                  <li>Ouvrez votre <strong>Shopify Admin</strong>.</li>
                  <li>Allez dans <strong>Paramètres</strong> &gt; <strong>Notifications</strong> &gt; <strong>Webhooks</strong>.</li>
                  <li>Cliquez sur <strong>Créer un webhook</strong>.</li>
                  <li>Événement : <strong>Création de commande</strong> (<code>orders/create</code>).</li>
                  <li>Format : <strong>JSON</strong> &gt; Collez l'URL ci-dessus et enregistrez.</li>
                </ol>
              </div>

              {/* Simulator / Test button */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => handleTestWebhookSim('shopify')}
                  disabled={testingShopify}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className={`w-3.5 h-3.5 ${testingShopify ? 'animate-spin' : ''}`} />
                  <span>{testingShopify ? 'Simulation en cours...' : 'Simuler une commande test Shopify'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: MABERR EXPRESS (DEDICATED) */}
      {activeSubTab === 'maberr' && (
        <div className="space-y-6 max-w-3xl">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">🔴 Paramètres Maberr Express</h3>
                  <p className="text-[11px] text-slate-500">Token API, Webhook temps réel et synchronisation Maberr</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500">Transporteur par défaut :</span>
                <select
                  value={formData.defaultTransporteur || 'maberr'}
                  onChange={(e) => setFormData({ ...formData, defaultTransporteur: e.target.value })}
                  className="px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-200 bg-slate-50 focus:outline-none"
                >
                  <option value="maberr">🔴 Maberr</option>
                  <option value="forcelog">🔵 Forcelog</option>
                </select>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Base URL Maberr</label>
                <input
                  type="text"
                  value={formData.maberrBaseUrl || ''}
                  onChange={(e) => setFormData({ ...formData, maberrBaseUrl: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Token API Maberr</label>
                <input
                  type="password"
                  value={formData.maberrApiToken || ''}
                  onChange={(e) => setFormData({ ...formData, maberrApiToken: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Webhook URL Maberr (à copier dans Maberr ➜ API ➜ Webhooks)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`${webhookBase}/api/webhooks/maberr`}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 font-mono text-slate-600"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(`${webhookBase}/api/webhooks/maberr`, 'maberr_wh')}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
                  >
                    {copiedUrl === 'maberr_wh' ? 'Copié ✓' : 'Copier'}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={handleTestMaberr}
                  disabled={testingMaberr}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingMaberr ? 'animate-spin' : ''}`} />
                  <span>{testingMaberr ? 'Test en cours...' : 'Tester Connexion Maberr'}</span>
                </button>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.autoSyncMaberr ?? true}
                    onChange={(e) => setFormData({ ...formData, autoSyncMaberr: e.target.checked })}
                    className="rounded text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer"
                  />
                  <span>Synchronisation auto (30 min)</span>
                </label>
              </div>

              {maberrTestResult && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium ${
                    maberrTestResult.success
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {maberrTestResult.message}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: FORCELOG (DEDICATED) */}
      {activeSubTab === 'forcelog' && (
        <div className="space-y-6 max-w-3xl">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">🔵 Paramètres Forcelog</h3>
                  <p className="text-[11px] text-slate-500">Clé API, Webhook temps réel, Étiquettes PDF 100×100 & Ramassage</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-500">Transporteur par défaut :</span>
                <select
                  value={formData.defaultTransporteur || 'maberr'}
                  onChange={(e) => setFormData({ ...formData, defaultTransporteur: e.target.value })}
                  className="px-2.5 py-1.5 text-xs font-bold rounded-xl border border-slate-200 bg-slate-50 focus:outline-none"
                >
                  <option value="maberr">🔴 Maberr</option>
                  <option value="forcelog">🔵 Forcelog</option>
                </select>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Clé API Forcelog (X-API-Key)</label>
                <input
                  type="password"
                  placeholder="Votre X-API-Key Forcelog..."
                  value={formData.forcelogApiToken || ''}
                  onChange={(e) => setFormData({ ...formData, forcelogApiToken: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Webhook URL Forcelog (à copier dans Espace Client Forcelog)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`${webhookBase}/api/webhooks/forcelog`}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 font-mono text-slate-600"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy(`${webhookBase}/api/webhooks/forcelog`, 'forcelog_wh')}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer shrink-0"
                  >
                    {copiedUrl === 'forcelog_wh' ? 'Copié ✓' : 'Copier'}
                  </button>
                </div>
              </div>

              {/* Forcelog Pickup Info */}
              <div className="p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-100 space-y-2.5">
                <p className="text-xs font-black text-indigo-900">📦 Adresse de Ramassage Forcelog (pour créer le Bon de Ramassage)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Téléphone Ramassage</label>
                    <input
                      type="tel"
                      placeholder="06XXXXXXXX"
                      value={formData.forcelogPickupPhone || ''}
                      onChange={(e) => setFormData({ ...formData, forcelogPickupPhone: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Ville Ramassage</label>
                    <input
                      type="text"
                      placeholder="Casablanca"
                      value={formData.forcelogPickupCity || ''}
                      onChange={(e) => setFormData({ ...formData, forcelogPickupCity: e.target.value })}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Adresse complète de Ramassage</label>
                  <input
                    type="text"
                    placeholder="Quartier, Rue, N°..."
                    value={formData.forcelogPickupAddress || ''}
                    onChange={(e) => setFormData({ ...formData, forcelogPickupAddress: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={handleTestForcelog}
                  disabled={testingForcelog}
                  className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingForcelog ? 'animate-spin' : ''}`} />
                  <span>{testingForcelog ? 'Test en cours...' : 'Tester Connexion Forcelog'}</span>
                </button>
              </div>

              {forcelogTestResult && (
                <div
                  className={`p-3 rounded-xl text-xs font-medium ${
                    forcelogTestResult.success
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border border-rose-200'
                  }`}
                >
                  {forcelogTestResult.message}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 4: WHATSAPP & RAPPORT QUOTIDIEN */}
      {activeSubTab === 'whatsapp' && (
        <div className="space-y-6">
          {/* Daily Automatic WhatsApp Report Card */}
          <div className="bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                  <Send className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">📊 Rapport Quotidien Automatique WhatsApp</h3>
                  <p className="text-[11px] text-slate-500">
                    Envoie chaque soir le résumé (Leads, Commandes, Livrées, CA, Retours, Ruptures Stock) sur WhatsApp
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(formData.dailyReportEnabled)}
                  onChange={(e) => setFormData({ ...formData, dailyReportEnabled: e.target.checked })}
                  className="rounded text-emerald-600 w-4 h-4 cursor-pointer"
                />
                <span>Activer l'envoi auto</span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Heure d'envoi (Maroc)</label>
                <input
                  type="time"
                  value={formData.dailyReportHour || '22:00'}
                  onChange={(e) => setFormData({ ...formData, dailyReportHour: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 font-mono font-bold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Numéros WhatsApp destinataires (Admin & Partenaire, séparés par virgule)</label>
                <input
                  type="text"
                  placeholder="Ex: 0619484710, 0636160618"
                  value={formData.dailyReportPhones || ''}
                  onChange={(e) => setFormData({ ...formData, dailyReportPhones: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <p className="text-[11px] text-slate-500">
                💡 Cliquez d'abord sur <strong>Enregistrer</strong> en haut après avoir saisi les numéros, puis testez !
              </p>
              <button
                type="button"
                disabled={sendingDailyReport}
                onClick={async () => {
                  setSendingDailyReport(true);
                  try {
                    const res = await sendDailyWhatsAppReportNow();
                    onShowToast(res.success ? 'success' : 'error', res.message || 'Erreur envoi rapport');
                  } catch {
                    onShowToast('error', 'Erreur connexion serveur');
                  } finally {
                    setSendingDailyReport(false);
                  }
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingDailyReport ? 'Envoi...' : 'Envoyer le rapport maintenant'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Section 2: WhatsApp Gateway Local (0 DH / 100% Gratuit) */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-sm">WhatsApp Automatique Local</h3>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-700">0 DH / FAPOR</span>
                    </div>
                    <p className="text-[11px] text-slate-500">Envoi direct via votre propre numéro sans abonnement Green API</p>
                  </div>
                </div>

                {/* Status Badge */}
                <div>
                  {waGatewayStatus.connected ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                      Connecté (+{waGatewayStatus.phoneNumber})
                    </span>
                  ) : waGatewayStatus.status === 'SCAN_QR' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping"></span>
                      Scanner le QR Code
                    </span>
                  ) : waGatewayStatus.status === 'CONNECTING' ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
                      <RefreshCw className="w-3 h-3 animate-spin text-blue-500" />
                      Connexion...
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                      Déconnecté
                    </span>
                  )}
                </div>
              </div>

              {/* QR Code Container */}
              {waGatewayStatus.status === 'SCAN_QR' && waGatewayStatus.qrCode && (
                <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-200/80 flex flex-col items-center text-center space-y-3">
                  <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
                    <img src={waGatewayStatus.qrCode} alt="WhatsApp QR Code" className="w-52 h-52 object-contain" />
                  </div>
                  <div className="space-y-1 text-xs text-slate-700">
                    <p className="font-bold text-slate-900">Scannez ce QR Code avec WhatsApp :</p>
                    <p className="text-[11px] text-slate-600">1. Ouvrez WhatsApp sur votre smartphone</p>
                    <p className="text-[11px] text-slate-600">2. Allez dans <strong>Appareils connectés</strong> &gt; <strong>Connecter un appareil</strong></p>
                    <p className="text-[11px] text-slate-600">3. Pointez votre caméra vers ce code</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleConnectWaGateway}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold border border-slate-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Rafraîchir le QR Code</span>
                  </button>
                </div>
              )}

              {/* Connected Card */}
              {waGatewayStatus.connected ? (
                <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center font-bold">
                      <Smartphone className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-emerald-950">Appareil actif et synchronisé</p>
                      <p className="text-[11px] text-emerald-700">Numéro connecté : <strong>+{waGatewayStatus.phoneNumber}</strong></p>
                      <p className="text-[10px] text-emerald-600">Les relances et messages sont envoyés automatiquement et gratuitement.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDisconnectWaGateway}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 text-xs font-bold border border-rose-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>Déconnecter</span>
                  </button>
                </div>
              ) : waGatewayStatus.status !== 'SCAN_QR' && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-800">Aucun numéro WhatsApp connecté</p>
                    <p className="text-[11px] text-slate-500">Cliquez pour générer un QR Code et lier votre numéro en 10 secondes.</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleConnectWaGateway}
                    disabled={loadingWaGateway}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50 transition-colors"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>{loadingWaGateway ? 'Génération...' : 'Connecter WhatsApp'}</span>
                  </button>
                </div>
              )}

              {/* Toggle Auto WhatsApp on Lead Confirmation Status */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-800">Messages automatiques Leads (Changement statut confirmation)</p>
                  <p className="text-[11px] text-slate-500">Envoyer automatiquement un WhatsApp au client quand vous changez le statut d'un lead (Pas de réponse 1/2/3, Valider, Annuler)</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.autoWhatsAppOnLeadStatus !== false}
                    onChange={(e) => {
                      const updated = { ...formData, autoWhatsAppOnLeadStatus: e.target.checked };
                      setFormData(updated);
                      onSaveSettings(updated);
                      onShowToast(e.target.checked ? 'info' : 'warning', e.target.checked ? 'Messages auto Leads activés' : 'Messages auto Leads DÉSACTIVÉS');
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              {/* Modèles de Messages Leads */}
              <div className="pt-3 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-slate-800">💬 Modèles des messages automatiques (Leads)</p>
                    <p className="text-[11px] text-slate-500">Variables disponibles : <code className="bg-slate-100 px-1 rounded">{'{nom}'}</code>, <code className="bg-slate-100 px-1 rounded">{'{produit}'}</code>, <code className="bg-slate-100 px-1 rounded">{'{code}'}</code></p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {[
                    { key: 'Pas de reponse 1', label: '📵 Pas de réponse 1' },
                    { key: 'Pas de reponse 2', label: '📵 Pas de réponse 2' },
                    { key: 'Pas de reponse 3', label: '📵 Pas de réponse 3' },
                    { key: 'Att de répondre', label: '💬 Att de répondre' },
                    { key: 'Commande Validee', label: '✅ Valider (Commande Validée)' },
                    { key: 'Annuler', label: '❌ Annuler' },
                  ].map(({ key, label }) => {
                    const defaultTexts = {
                      'Pas de reponse 1': "Salam {nom}, 3andna commande dyalek ({produit}) mazal mab9atch confirmé. Momkin tjawbna bach nkamlo l'livraison? Chokran 🙏",
                      'Pas de reponse 2': "Salam {nom}, hada 2ème rappel bach nkonfirmiw commande dyalek ({produit}). Ila mabghitich, 3afak 3lemna bach nlghiwha.",
                      'Pas de reponse 3': "Salam {nom}, hada akhir rappel dyal commande ({produit}). Ila matjawabnach, ghadi ntlgho commande automatiquement.",
                      'Att de répondre': "السلام عليكم {nom} 👋\nبخصوص الطلب ديالكم ({produit})، واش مازال مهتمين به؟\nإلا كنتو باغين تأكدو الطلب، جاوبونا باش نوجده ليكم . شكراً على ثقتكم 🙏",
                      'Commande Validee': "Salam {nom}, commande dyalek ({produit}) tvalidat o hiya db f tri9 m3a livreur Maberr. Numéro de suivi: {code}. Chokran bzaf!",
                      'Annuler': "Salam {nom}, t-annulat commande dyalek ({produit}). Ila bghiti t-3awed t-commander wla 3andek ay istifsar, merhba bik f ay we9t! 🙏"
                    };
                    const currentVal = formData.whatsappTemplates?.[key] ?? defaultTexts[key];
                    return (
                      <div key={key} className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">{label}</label>
                        <textarea
                          rows={2}
                          value={currentVal}
                          onChange={(e) => {
                            const updatedTemplates = {
                              ...defaultTexts,
                              ...(formData.whatsappTemplates || {}),
                              [key]: e.target.value
                            };
                            setFormData({ ...formData, whatsappTemplates: updatedTemplates });
                          }}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-400">N'oubliez pas de cliquer sur "Enregistrer les paramètres" en bas après modification des textes.</p>
              </div>

              {/* Toggle Auto WhatsApp on Status */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-slate-800">Messages automatiques de statut Maberr</p>
                  <p className="text-[11px] text-slate-500">Envoyer automatiquement un WhatsApp au client à chaque changement de statut de livraison</p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!formData.autoWhatsAppOnStatus}
                    onChange={(e) => {
                      const updated = { ...formData, autoWhatsAppOnStatus: e.target.checked };
                      setFormData(updated);
                      onSaveSettings(updated);
                      onShowToast(e.target.checked ? 'info' : 'warning', e.target.checked ? 'Messages auto de statut activés' : 'Messages auto de statut DÉSACTIVÉS');
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              {/* Test d'envoi WhatsApp */}
              <div className="pt-3 border-t border-slate-100">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Tester l'envoi d'un message direct :</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Numéro test (ex: 0612345678)"
                    value={waTestPhone}
                    onChange={(e) => setWaTestPhone(e.target.value)}
                    className="px-3 py-2 text-xs rounded-xl border border-slate-200 w-48 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                  <button
                    type="button"
                    onClick={handleTestWhatsApp}
                    disabled={testingWa}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3 h-3" />
                    <span>{testingWa ? 'Envoi...' : 'Tester Envoi'}</span>
                  </button>
                </div>

                {waTestResult && (
                  <div
                    className={`mt-2 p-3 rounded-xl text-xs font-medium ${
                      waTestResult.success
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-rose-50 text-rose-800 border border-rose-200'
                    }`}
                  >
                    {waTestResult.message}
                  </div>
                )}
              </div>

              {/* ── Leads Group Section ──────────────────────────────── */}
              <div className="pt-3 border-t border-slate-100 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-800">📥 Groupe WhatsApp des Leads</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-blue-100 text-blue-700">AUTO</span>
                </div>
                <p className="text-[11px] text-slate-500">Les messages envoyés dans ce groupe sont automatiquement transformés en leads dans le système.</p>

                {/* Group name input */}
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Nom exact du groupe (ex: Leads COD)"
                    value={leadsGroupName}
                    onChange={(e) => setLeadsGroupName(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleSaveLeadsGroup}
                    disabled={savingGroup || !leadsGroupName.trim()}
                    className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {savingGroup ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    <span>{savingGroup ? '...' : 'Enregistrer'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadGroups}
                    disabled={loadingGroups || !waGatewayStatus.connected}
                    title="Charger la liste des groupes"
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingGroups ? 'animate-spin' : ''}`} />
                    <span>Groupes</span>
                  </button>
                </div>

                {/* Available groups dropdown */}
                {availableGroups.length > 0 && (
                  <div className="p-2 bg-slate-50 rounded-xl border border-slate-200 max-h-32 overflow-y-auto">
                    <p className="text-[10px] font-bold text-slate-500 mb-1.5">Cliquez pour sélectionner :</p>
                    {availableGroups.map(g => (
                      <button
                        key={g.jid}
                        type="button"
                        onClick={() => setLeadsGroupName(g.name)}
                        className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-blue-50 text-xs text-slate-700 font-medium transition-colors cursor-pointer"
                      >
                        📌 {g.name} <span className="text-slate-400">({g.participants} membres)</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* Save result */}
                {groupSaveResult && (
                  <div className={`p-2.5 rounded-xl text-xs font-medium ${groupSaveResult.success ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>
                    {groupSaveResult.message}
                  </div>
                )}

                {/* Test parser */}
                <div className="pt-2 border-t border-slate-100">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">🧪 Tester le parser de message :</label>
                  <textarea
                    rows={3}
                    placeholder={"Ex: Youssef Alami 0612345678 Casablanca Rouge/42"}
                    value={testLeadMsg}
                    onChange={(e) => setTestLeadMsg(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-none"
                  />
                  <button
                    type="button"
                    onClick={handleTestLeadParse}
                    disabled={!testLeadMsg.trim()}
                    className="mt-1.5 px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <Zap className="w-3 h-3" />
                    <span>Tester Parser</span>
                  </button>
                  {testLeadResult && (
                    <div className={`mt-2 p-3 rounded-xl text-xs font-mono ${testLeadResult.success && testLeadResult.data ? 'bg-emerald-50 border border-emerald-200 text-emerald-900' : 'bg-rose-50 border border-rose-200 text-rose-800'}`}>
                      {testLeadResult.success && testLeadResult.data ? (
                        <pre className="whitespace-pre-wrap text-[10px]">{JSON.stringify(testLeadResult.data, null, 2)}</pre>
                      ) : (
                        <span>❌ Parsing échoué — téléphone non détecté</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Optional Collapsible: Green API (Ancien / Optionnel) */}
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowGreenApiDetails(!showGreenApiDetails)}
                  className="text-[11px] font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                >
                  <span>{showGreenApiDetails ? '▼ Masquer' : '▶ Afficher'} configuration Green API (Optionnel / Payant)</span>
                </button>

                {showGreenApiDetails && (
                  <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">ID Instance Green API</label>
                      <input
                        type="text"
                        value={formData.greenApiInstanceId || ''}
                        onChange={(e) => setFormData({ ...formData, greenApiInstanceId: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">API Token Instance</label>
                      <input
                        type="password"
                        value={formData.greenApiToken || ''}
                        onChange={(e) => setFormData({ ...formData, greenApiToken: e.target.value })}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-mono"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 3: WhatsApp Templates in Darija */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Modèles de Messages WhatsApp (Darija)</h3>
                  <p className="text-[11px] text-slate-500">
                    Variables disponibles: <code className="bg-slate-100 px-1 rounded text-purple-700 font-bold">{'{nom}'}</code>, <code className="bg-slate-100 px-1 rounded text-purple-700 font-bold">{'{produit}'}</code>, <code className="bg-slate-100 px-1 rounded text-purple-700 font-bold">{'{code}'}</code>
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Pas de réponse 1 (1er Appel)
                </label>
                <textarea
                  rows="4"
                  value={
                    formData.templateRappel1 ||
                    'Salam {nom}, 7awelna ntaslo bik 3la 9bel la commande dyalk ({produit}). 3afak jawbona bach n2akdo m3ak l\'envoi!'
                  }
                  onChange={(e) => setFormData({ ...formData, templateRappel1: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Pas de réponse 2 (2ème Appel)
                </label>
                <textarea
                  rows="4"
                  value={
                    formData.templateRappel2 ||
                    'Salam {nom}, mazal makanch jawabb 3la talab dyalk ({produit}). Wach mazal baghi(ya) la commande bach nwajdouha?'
                  }
                  onChange={(e) => setFormData({ ...formData, templateRappel2: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Pas de réponse 3 (Dernier Rappel)
                </label>
                <textarea
                  rows="4"
                  value={
                    formData.templateRappel3 ||
                    'Salam {nom}, akhir appel 3la {produit}. Ila makanch jawabb ghadi n2annuliw la commande automatiquement f 24h. Chokran!'
                  }
                  onChange={(e) => setFormData({ ...formData, templateRappel3: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: META ADS MARKETING API */}
      {activeSubTab === 'meta' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-blue-200/80 p-5 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-blue-600" />
                  Connexion Meta Ads API (Facebook & Instagram Ads)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Importe automatiquement vos dépenses quotidiennes par campagne et par produit dans <strong>Finances</strong>.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTestMetaAds}
                  disabled={testingMeta}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Zap className={`w-3.5 h-3.5 ${testingMeta ? 'animate-spin' : ''}`} />
                  <span>{testingMeta ? 'Test en cours...' : 'Tester la connexion'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSyncMetaAds(30)}
                  disabled={syncingMeta}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer shadow-sm transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingMeta ? 'animate-spin' : ''}`} />
                  <span>{syncingMeta ? 'Synchronisation...' : 'Synchroniser (30j)'}</span>
                </button>
              </div>
            </div>

            {metaTestResult && (
              <div className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                metaTestResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}>
                <div className="flex items-center gap-2 font-bold">
                  {metaTestResult.success ? <CheckCircle className="w-4 h-4 text-emerald-600" /> : <AlertCircle className="w-4 h-4 text-rose-600" />}
                  <span>{metaTestResult.message}</span>
                </div>
                {metaTestResult.tokenInfo && (
                  <div className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-white/80 border border-slate-200/70 inline-flex items-center gap-1.5">
                    <span>🔑</span>
                    <span>
                      {metaTestResult.tokenInfo.isNeverExpiring
                        ? 'Token permanent (n’expire jamais)'
                        : metaTestResult.tokenInfo.expiresAt
                        ? `Token valide encore ${metaTestResult.tokenInfo.daysRemaining} jour(s) — expire le ${new Date(metaTestResult.tokenInfo.expiresAt).toLocaleDateString('fr-FR')} (alerte WhatsApp auto à J-7 et J-2)`
                        : 'Statut token vérifié'}
                    </span>
                  </div>
                )}
                {Array.isArray(metaTestResult.accounts) && metaTestResult.accounts.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {metaTestResult.accounts.map(acc => (
                      <div key={acc.id} className="bg-white/90 rounded-lg p-2.5 border border-emerald-200/70 flex items-center justify-between">
                        <div>
                          <div className="font-black text-slate-900">{acc.name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{acc.id} • {acc.currency} • {acc.status}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] font-bold text-slate-400 uppercase">Solde dû</div>
                          <div className="font-black text-blue-700">{acc.balanceMad.toLocaleString()} DH</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  🔑 Meta Access Token (System User permanent recommandé)
                </label>
                <div className="relative">
                  <input
                    type={showMetaToken ? 'text' : 'password'}
                    value={formData.metaAccessToken || ''}
                    onChange={(e) => setFormData({ ...formData, metaAccessToken: e.target.value })}
                    placeholder="EAAG..."
                    className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMetaToken(!showMetaToken)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showMetaToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  🧾 Ad Account ID(s) <span className="font-normal text-slate-400">(un ou plusieurs séparés par une virgule, avec ou sans act_)</span>
                </label>
                <input
                  type="text"
                  value={formData.metaAdAccountIds || ''}
                  onChange={(e) => setFormData({ ...formData, metaAdAccountIds: e.target.value })}
                  placeholder="ex: 123456789012345 ou act_123456789012345, act_987654321098765"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  💵 Taux de conversion USD → MAD
                </label>
                <input
                  type="number"
                  step="0.05"
                  value={formData.metaUsdRate ?? 10}
                  onChange={(e) => setFormData({ ...formData, metaUsdRate: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <p className="text-[11px] text-slate-400 mt-1">Utilisé uniquement si votre compte Meta Ads est en USD ($).</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  💶 Taux de conversion EUR → MAD
                </label>
                <input
                  type="number"
                  step="0.05"
                  value={formData.metaEurRate ?? 10.8}
                  onChange={(e) => setFormData({ ...formData, metaEurRate: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <p className="text-[11px] text-slate-400 mt-1">Utilisé uniquement si votre compte Meta Ads est en EUR (€).</p>
              </div>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-blue-50/60 border border-blue-100">
              <div>
                <div className="text-xs font-bold text-slate-900">⏰ Synchronisation automatique toutes les heures (Auto-Sync 1h)</div>
                <div className="text-[11px] text-slate-500">Met à jour automatiquement les dépenses des 3 derniers jours dans Finances sans doublon.</div>
              </div>
              <input
                type="checkbox"
                checked={formData.metaAdsAutoSync !== false}
                onChange={(e) => setFormData({ ...formData, metaAdsAutoSync: e.target.checked })}
                className="w-5 h-5 accent-blue-600 rounded cursor-pointer"
              />
            </div>

            {/* Quick Setup Guide */}
            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-2 text-xs text-slate-700">
              <div className="font-black text-slate-900 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-blue-600" />
                Comment obtenir votre Token Permanent Meta Ads en 2 minutes :
              </div>
              <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
                <li>Ouvrez <strong>business.facebook.com/settings</strong> → <strong>Utilisateurs → Utilisateurs système</strong> (System Users).</li>
                <li>Créez un utilisateur système (ex: <code>ECO_SYSTEM</code>, rôle Admin), puis cliquez sur <strong>Ajouter des ressources → Comptes publicitaires</strong> et cochez votre Ad Account (Accès complet / Performances).</li>
                <li>Cliquez sur <strong>Générer un nouveau token</strong> → sélectionnez votre App Meta → cochez <code>ads_read</code> (et <code>read_insights</code>) → Expiration : <strong>Jamais</strong> → Copiez le token ici !</li>
                <li>Copiez votre <strong>Ad Account ID</strong> depuis l'URL de Ads Manager (<code>act=...</code>) et collez-le ci-dessus, puis cliquez sur <strong>Enregistrer</strong> et <strong>Tester la connexion</strong>.</li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: WEBHOOK LOGS */}
      {activeSubTab === 'logs' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Journal des Webhooks YouCan & Shopify</h3>
              <p className="text-[11px] text-slate-500">
                Historique en temps réel des réceptions de commandes depuis vos boutiques en ligne.
              </p>
            </div>
            <button
              type="button"
              onClick={loadLogs}
              disabled={loadingLogs}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200/80">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Date & Heure</th>
                  <th className="py-3 px-4">Source</th>
                  <th className="py-3 px-4">Événement</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4">Message / Résumé</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {webhookLogs.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="py-8 text-center text-slate-400">
                      Aucun événement de webhook enregistré pour le moment.
                    </td>
                  </tr>
                ) : (
                  webhookLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(log.timestamp).toLocaleString('fr-FR')}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            log.source === 'YouCan'
                              ? 'bg-amber-100 text-amber-800'
                              : log.source === 'Shopify'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-800'
                          }`}
                        >
                          {log.source}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        {log.eventType}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            log.status === 'SUCCESS'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {log.status === 'SUCCESS' ? '✓ Reçu (200 OK)' : '✗ Erreur'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-800">
                        {log.message}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </form>
  );
}
export default SettingsTab;

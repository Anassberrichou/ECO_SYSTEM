import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Bot,
  Sparkles,
  RefreshCw,
  Send,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ExternalLink,
  AlertTriangle,
  TrendingUp,
  Target,
  MessageSquare,
  FileText,
  Megaphone,
  Boxes,
  Truck,
  Headphones,
  Wallet,
  KeyRound,
  ShieldAlert,
  Trash2,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import {
  fetchAiOverview,
  updateAiDecisionStatus,
  generateAiBriefing,
  sendAiChatMessage,
  sendAiWhatsAppDigestNow
} from '../api';

const CATEGORY_META = {
  meta_ads: { label: 'Meta Ads', icon: Megaphone, color: 'bg-blue-50 text-blue-700 border-blue-200' },
  stock: { label: 'Stock', icon: Boxes, color: 'bg-amber-50 text-amber-700 border-amber-200' },
  returns: { label: 'Retours', icon: RotateCcw, color: 'bg-rose-50 text-rose-700 border-rose-200' },
  carriers: { label: 'Transporteurs & Villes', icon: Truck, color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  agents: { label: 'Agents & Leads', icon: Headphones, color: 'bg-purple-50 text-purple-700 border-purple-200' },
  finance: { label: 'Finances', icon: Wallet, color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  system: { label: 'Système', icon: KeyRound, color: 'bg-slate-100 text-slate-700 border-slate-300' },
};

const TAB_LABELS = {
  meta_ads: 'Meta Ads',
  inventory: 'Inventaire',
  returns: 'Retours',
  orders: 'Commandes',
  leads: 'Leads',
  team: 'Équipe',
  finance: 'Finances',
  settings: 'Paramètres',
};

const QUICK_QUESTIONS = [
  'شنو أهم 3 قرارات خاصني ناخد اليوم؟',
  'شمن منتج ربحنا فيه كثر هاد الشهر بعد Ads؟',
  'قارن ليا Maberr مع Forcelog',
  'شمن قياسات غيساليو فالستوك وخاصني نشري؟',
  'Quelles campagnes Meta Ads dois-je couper ou scaler ?',
];

function renderInlineBold(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAiText({ text }) {
  const lines = String(text || '').split('\n');
  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-700">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-sm font-black text-slate-900 pt-2">
              {renderInlineBold(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="text-base font-black text-slate-900 pt-3 pb-1 border-b border-slate-100">
              {renderInlineBold(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h2 key={idx} className="text-lg font-black text-slate-900 pt-2">
              {renderInlineBold(line.slice(2))}
            </h2>
          );
        }
        if (line.startsWith('> ')) {
          return (
            <div key={idx} className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 font-medium">
              {renderInlineBold(line.slice(2))}
            </div>
          );
        }
        if (/^(\d+[\.\)]|\-|\*)\s+/.test(line)) {
          return (
            <div key={idx} className="pl-2 flex items-start gap-2">
              <span className="text-indigo-500 font-black mt-0.5">•</span>
              <div className="flex-1">{renderInlineBold(line.replace(/^(\d+[\.\)]|\-|\*)\s+/, ''))}</div>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

export function AiAdvisorTab({ onNavigate, onShowToast, onCountsChange }) {
  const [subTab, setSubTab] = useState('decisions'); // 'decisions' | 'briefing' | 'chat'
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'critical' | 'warning' | 'opportunity' | 'applied' | 'ignored'
  const [updatingId, setUpdatingId] = useState(null);
  const [expandedCards, setExpandedCards] = useState({});

  // Briefing state
  const [lang, setLang] = useState('darija');
  const [generatingBriefing, setGeneratingBriefing] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);

  // Chat state
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [previousInteractionId, setPreviousInteractionId] = useState(null);
  const chatEndRef = useRef(null);

  const loadOverview = async (targetDays = days) => {
    setLoading(true);
    try {
      const res = await fetchAiOverview(targetDays);
      if (res.success && res.data) {
        setOverview(res.data);
        if (onCountsChange) {
          onCountsChange(res.data.counts?.critical || 0);
        }
      } else {
        onShowToast?.('error', res.message || 'Erreur chargement AI Advisor');
      }
    } catch {
      onShowToast?.('error', 'Erreur connexion serveur (AI Advisor)');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview(days);
  }, [days]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatLoading]);

  const handleDecisionStatus = async (id, nextStatus) => {
    setUpdatingId(id);
    try {
      const res = await updateAiDecisionStatus(id, nextStatus);
      if (res.success) {
        setOverview((prev) => {
          if (!prev) return prev;
          const nextDecisions = prev.decisions.map((d) =>
            d.id === id ? { ...d, status: nextStatus, updatedAt: res.updatedAt } : d
          );
          const critical = nextDecisions.filter(d => d.status === 'pending' && d.priority === 'critical').length;
          const warning = nextDecisions.filter(d => d.status === 'pending' && d.priority === 'warning').length;
          const opportunity = nextDecisions.filter(d => d.status === 'pending' && d.priority === 'opportunity').length;
          const applied = nextDecisions.filter(d => d.status === 'applied').length;
          const ignored = nextDecisions.filter(d => d.status === 'ignored').length;
          const penalty = Math.min(48, critical * 12) + Math.min(25, warning * 5);
          const healthScore = Math.max(15, Math.min(100, 100 - penalty));
          if (onCountsChange) onCountsChange(critical);
          return {
            ...prev,
            healthScore,
            counts: { ...prev.counts, critical, warning, opportunity, applied, ignored },
            decisions: nextDecisions
          };
        });
        const label = nextStatus === 'applied' ? 'Décision marquée comme appliquée ✅' : nextStatus === 'ignored' ? 'Décision ignorée' : 'Décision remise en attente';
        onShowToast?.('success', label);
      } else {
        onShowToast?.('error', res.message || 'Erreur mise à jour décision');
      }
    } catch {
      onShowToast?.('error', 'Erreur réseau');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleGenerateBriefing = async () => {
    setGeneratingBriefing(true);
    try {
      const res = await generateAiBriefing({ periodDays: days, lang });
      if (res.success) {
        setOverview((prev) => ({
          ...prev,
          lastBriefing: {
            text: res.text,
            generatedAt: res.generatedAt,
            lang: res.lang,
            periodDays: res.periodDays,
            aiPowered: res.aiPowered,
            needsApiKey: res.needsApiKey,
            model: res.model
          }
        }));
        onShowToast?.(
          res.aiPowered ? 'success' : 'info',
          res.aiPowered ? 'Plan d\'Action AI généré avec Gemini !' : 'Plan généré en mode Radar Local (ajoutez une clé Gemini pour l\'IA avancée).'
        );
      } else {
        onShowToast?.('error', res.message || 'Erreur génération du plan');
      }
    } catch {
      onShowToast?.('error', 'Erreur lors de l\'appel AI');
    } finally {
      setGeneratingBriefing(false);
    }
  };

  const handleSendWhatsApp = async () => {
    setSendingWa(true);
    try {
      const res = await sendAiWhatsAppDigestNow('daily');
      onShowToast?.(res.success ? 'success' : 'error', res.message || 'Erreur envoi WhatsApp');
    } catch {
      onShowToast?.('error', 'Erreur connexion WhatsApp');
    } finally {
      setSendingWa(false);
    }
  };

  const handleSendChat = async (customText) => {
    const text = String(customText ?? chatInput).trim();
    if (!text || chatLoading) return;

    setChatMessages((prev) => [...prev, { role: 'user', text }]);
    if (!customText) setChatInput('');
    setChatLoading(true);
    try {
      const res = await sendAiChatMessage({
        message: text,
        previousInteractionId,
        periodDays: days,
        lang
      });
      if (res.success) {
        if (res.interactionId) setPreviousInteractionId(res.interactionId);
        setChatMessages((prev) => [...prev, { role: 'ai', text: res.reply, model: res.model }]);
      } else {
        setChatMessages((prev) => [
          ...prev,
          { role: 'error', text: res.message || 'Erreur AI', needsApiKey: Boolean(res.needsApiKey) }
        ]);
      }
    } catch {
      setChatMessages((prev) => [...prev, { role: 'error', text: 'Erreur réseau lors de la réponse AI.' }]);
    } finally {
      setChatLoading(false);
    }
  };

  const filteredDecisions = useMemo(() => {
    const list = overview?.decisions || [];
    if (filter === 'all') return list.filter(d => d.status === 'pending');
    if (filter === 'applied') return list.filter(d => d.status === 'applied');
    if (filter === 'ignored') return list.filter(d => d.status === 'ignored');
    return list.filter(d => d.status === 'pending' && d.priority === filter);
  }, [overview, filter]);

  const healthScore = overview?.healthScore ?? 100;
  const scoreColor =
    healthScore >= 80
      ? 'from-emerald-500 to-teal-500 text-emerald-700'
      : healthScore >= 55
      ? 'from-amber-500 to-orange-500 text-amber-700'
      : 'from-rose-500 to-red-600 text-rose-700';

  const kpis = overview?.snapshot?.kpis || {};
  const counts = overview?.counts || { critical: 0, warning: 0, opportunity: 0, applied: 0, ignored: 0 };

  return (
    <div className="space-y-5 pb-8">
      {/* Clean Unslop Executive Header */}
      <div className="bg-white rounded-xl p-4 sm:p-5 border border-slate-200/90 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 flex-wrap">
            {/* Score Badge */}
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold text-sm text-white tabular-nums ${
                healthScore >= 80 ? 'bg-emerald-600' : healthScore >= 55 ? 'bg-amber-500' : 'bg-rose-600'
              }`}>
                {healthScore}
              </div>
              <div>
                <p className="text-[10px] uppercase font-semibold tracking-wider text-slate-500">Score</p>
                <p className="text-xs font-bold text-slate-900">
                  {healthScore >= 80 ? 'Sain' : healthScore >= 55 ? 'À ajuster' : 'Urgent'}
                </p>
              </div>
            </div>

            {overview?.snapshot && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                <span><strong className="text-slate-900">{kpis.totalOrders || 0}</strong> cmds ({kpis.deliveryRate || 0}%)</span>
                <span>CA <strong className="text-slate-900">{(kpis.caLivre || 0).toLocaleString()} DH</strong></span>
                <span>Ads <strong className="text-slate-900">{(kpis.adsSpendMad || 0).toLocaleString()} DH</strong></span>
                <span>
                  Profit{' '}
                  <strong className={kpis.profitNetEst >= 0 ? 'text-emerald-700' : 'text-rose-600'}>
                    {(kpis.profitNetEst || 0).toLocaleString()} DH
                  </strong>
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {overview?.geminiConfigured ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Sparkles className="w-3 h-3" />
                Gemini actif
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate?.('settings')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                <KeyRound className="w-3 h-3" />
                Activer Gemini
              </button>
            )}

            <div className="flex bg-slate-100 rounded-lg p-0.5">
              {[7, 15, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    days === d ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {d}j
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => loadOverview(days)}
              disabled={loading}
              className="btn-secondary disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Actualiser</span>
            </button>

            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={sendingWa}
              className="btn-primary disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingWa ? 'Envoi...' : 'WhatsApp'}</span>
            </button>
          </div>
        </div>

        {/* Sub-tab navigation */}
        <div className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-100">
          {[
            { id: 'decisions', label: 'Décisions', icon: Target, badge: counts.critical + counts.warning + counts.opportunity },
            { id: 'briefing', label: "Plan AI", icon: FileText },
            { id: 'chat', label: 'Chat AI', icon: MessageSquare },
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.badge > 0 && (
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── SUB-TAB 1: DÉCISIONS À PRENDRE ─── */}
      {subTab === 'decisions' && (
        <div className="space-y-4">
          {/* Summary KPI cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setFilter('critical')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                filter === 'critical' ? 'bg-rose-50 border-rose-300 ring-2 ring-rose-500/20' : 'bg-white border-slate-200/80 hover:border-rose-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-rose-700 uppercase">Urgentes</span>
                <ShieldAlert className="w-4 h-4 text-rose-500" />
              </div>
              <p className="text-2xl font-black text-rose-600 mt-1">{counts.critical}</p>
            </button>

            <button
              type="button"
              onClick={() => setFilter('warning')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                filter === 'warning' ? 'bg-amber-50 border-amber-300 ring-2 ring-amber-500/20' : 'bg-white border-slate-200/80 hover:border-amber-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-amber-700 uppercase">À surveiller</span>
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              </div>
              <p className="text-2xl font-black text-amber-600 mt-1">{counts.warning}</p>
            </button>

            <button
              type="button"
              onClick={() => setFilter('opportunity')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                filter === 'opportunity' ? 'bg-emerald-50 border-emerald-300 ring-2 ring-emerald-500/20' : 'bg-white border-slate-200/80 hover:border-emerald-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-700 uppercase">Opportunités</span>
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              </div>
              <p className="text-2xl font-black text-emerald-600 mt-1">{counts.opportunity}</p>
            </button>

            <button
              type="button"
              onClick={() => setFilter('applied')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                filter === 'applied' ? 'bg-indigo-50 border-indigo-300 ring-2 ring-indigo-500/20' : 'bg-white border-slate-200/80 hover:border-indigo-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-indigo-700 uppercase">Appliquées</span>
                <CheckCircle2 className="w-4 h-4 text-indigo-500" />
              </div>
              <p className="text-2xl font-black text-indigo-600 mt-1">{counts.applied}</p>
            </button>
          </div>

          {/* Filter pills */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `Actives (${counts.critical + counts.warning + counts.opportunity})` },
              { id: 'critical', label: `🔴 Urgentes (${counts.critical})` },
              { id: 'warning', label: `🟠 Attention (${counts.warning})` },
              { id: 'opportunity', label: `🟢 Opportunités (${counts.opportunity})` },
              { id: 'applied', label: `✅ Appliquées (${counts.applied})` },
              { id: 'ignored', label: `⏭️ Ignorées (${counts.ignored})` },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setFilter(p.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  filter === p.id
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Decisions list */}
          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-xs font-bold text-slate-400">
              Analyse du système en cours...
            </div>
          ) : filteredDecisions.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <p className="text-sm font-black text-slate-800">
                {filter === 'all' ? 'Aucune décision urgente en attente !' : 'Aucune décision dans cette catégorie.'}
              </p>
              <p className="text-xs text-slate-500">
                Le radar surveille automatiquement Meta Ads, Stock, Retours, Transporteurs, Agents & Finances.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredDecisions.map((d) => {
                const cat = CATEGORY_META[d.category] || CATEGORY_META.system;
                const CatIcon = cat.icon;
                const items = Array.isArray(d.items) ? d.items : [];
                const isExpanded = Boolean(expandedCards[d.id]);
                const visibleItems = isExpanded ? items : items.slice(0, 4);
                const hiddenCount = Math.max(0, items.length - 4);

                const prioBorder =
                  d.priority === 'critical'
                    ? 'border-l-rose-500'
                    : d.priority === 'warning'
                    ? 'border-l-amber-500'
                    : 'border-l-emerald-500';
                const prioDot =
                  d.priority === 'critical'
                    ? 'bg-rose-500'
                    : d.priority === 'warning'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';
                const prioActionBg =
                  d.priority === 'critical'
                    ? 'bg-rose-600 text-white'
                    : d.priority === 'warning'
                    ? 'bg-amber-500 text-white'
                    : 'bg-emerald-600 text-white';

                return (
                  <div
                    key={d.id}
                    className={`rounded-2xl bg-white border border-slate-200/80 border-l-4 ${prioBorder} shadow-xs px-4 py-3.5 sm:px-5 sm:py-4 transition-all hover:shadow-md`}
                  >
                    {/* Compact Top Row: Decision Pill + Title + Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${prioDot}`} />
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${cat.color}`}>
                          <CatIcon className="w-3 h-3" />
                          {cat.label}
                        </span>
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-black shadow-xs ${prioActionBg}`}>
                          {d.actionLabel}
                        </span>
                        <h3 className="text-sm font-black text-slate-900 truncate">{d.title}</h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {d.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={updatingId === d.id}
                              onClick={() => handleDecisionStatus(d.id, 'applied')}
                              title="Marquer comme appliquée"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Fait</span>
                            </button>
                            <button
                              type="button"
                              disabled={updatingId === d.id}
                              onClick={() => handleDecisionStatus(d.id, 'ignored')}
                              title="Ignorer"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-500 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={updatingId === d.id}
                            onClick={() => handleDecisionStatus(d.id, 'pending')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Remettre</span>
                          </button>
                        )}
                        {d.targetTab && (
                          <button
                            type="button"
                            onClick={() => onNavigate?.(d.targetTab)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                          >
                            <span>{TAB_LABELS[d.targetTab] || d.targetTab}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Grouped Compact Item Chips (No spam, 1-glance metrics) */}
                    {items.length > 0 && (
                      <div className="mt-3 flex flex-wrap items-center gap-1.5">
                        {visibleItems.map((it, idx) => (
                          <div
                            key={idx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/90 text-[11px]"
                          >
                            <span className="font-bold text-slate-800">{it.label}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-black text-[10px]">
                              {it.metric}
                            </span>
                            {it.sub && <span className="text-slate-500 text-[10px]">{it.sub}</span>}
                          </div>
                        ))}
                        {hiddenCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setExpandedCards(prev => ({ ...prev, [d.id]: !prev[d.id] }))}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold cursor-pointer"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3 h-3" />
                                <span>Réduire</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3 h-3" />
                                <span>+{hiddenCount} autres</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Single Compact Footer Line: Impact + Short Context */}
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500">{d.reason}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-indigo-700">
                        <Sparkles className="w-3 h-3" />
                        {d.estimatedImpact}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── SUB-TAB 2: PLAN D'ACTION AI (GEMINI) ─── */}
      {subTab === 'briefing' && (
        <div className="space-y-4">
          {!overview?.geminiConfigured && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-black text-amber-900">🔑 Activez Gemini AI gratuitement en 30 secondes</p>
                <p className="text-[11px] text-amber-800">
                  Créez une clé API gratuite sur{' '}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="underline font-bold">
                    Google AI Studio
                  </a>{' '}
                  et collez-la dans <strong>Paramètres → 🤖 Assistant AI (Gemini)</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate?.('settings')}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                Configurer Clé API
              </button>
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="flex bg-slate-100 rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => setLang('darija')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      lang === 'darija' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    🇲🇦 Darija
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang('fr')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      lang === 'fr' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                    }`}
                  >
                    🇫🇷 Français
                  </button>
                </div>
                {overview?.lastBriefing?.generatedAt && (
                  <span className="text-[11px] text-slate-400 font-medium">
                    Dernier : {new Date(overview.lastBriefing.generatedAt).toLocaleString('fr-FR')}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={generatingBriefing}
                onClick={handleGenerateBriefing}
                className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-rose-600 hover:from-indigo-500 hover:to-rose-500 text-white text-xs font-black shadow-lg shadow-indigo-500/20 cursor-pointer disabled:opacity-50"
              >
                <Sparkles className={`w-4 h-4 ${generatingBriefing ? 'animate-spin' : ''}`} />
                <span>{generatingBriefing ? 'Analyse en cours...' : "Générer le Plan AI du Jour"}</span>
              </button>
            </div>

            {overview?.lastBriefing?.text ? (
              <div dir={overview.lastBriefing.lang === 'darija' ? 'auto' : 'ltr'} className="p-4 rounded-2xl bg-slate-50/70 border border-slate-100">
                <FormattedAiText text={overview.lastBriefing.text} />
              </div>
            ) : (
              <div className="py-12 text-center space-y-2">
                <Sparkles className="w-9 h-9 text-indigo-400 mx-auto" />
                <p className="text-sm font-bold text-slate-700">Aucun plan généré pour le moment</p>
                <p className="text-xs text-slate-500">
                  Cliquez sur <strong>Générer le Plan AI du Jour</strong> pour obtenir vos priorités et décisions classées.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── SUB-TAB 3: CHAT AI BUSINESS ─── */}
      {subTab === 'chat' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col h-[70vh] min-h-[420px] max-h-[600px] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
            <div className="flex items-center gap-2">
              <Bot className="w-4 h-4 text-indigo-600" />
              <span className="text-xs font-black text-slate-900">Chat AI Business ({days} derniers jours)</span>
            </div>
            <button
              type="button"
              onClick={() => { setChatMessages([]); setPreviousInteractionId(null); }}
              className="flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Nouvelle conversation</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chatMessages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-4 px-4">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-black text-slate-800">سول الـ AI على أي حاجة فالسيستيم ديالك</p>
                  <p className="text-xs text-slate-500 mt-1">
                    كيقرا الأرقام الحقيقية (Commandes, Leads, Stock, Meta Ads, Transporteurs, Agents) وكيعطيك قرارات واضحة.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 max-w-2xl">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSendChat(q)}
                      className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 hover:border-indigo-200 text-xs font-semibold cursor-pointer transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {chatMessages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  dir="auto"
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                    m.role === 'user'
                      ? 'bg-slate-900 text-white font-medium'
                      : m.role === 'error'
                      ? 'bg-rose-50 text-rose-800 border border-rose-200'
                      : 'bg-slate-50 text-slate-800 border border-slate-200/80'
                  }`}
                >
                  {m.role === 'ai' ? (
                    <FormattedAiText text={m.text} />
                  ) : (
                    <p>{m.text}</p>
                  )}
                  {m.needsApiKey && (
                    <button
                      type="button"
                      onClick={() => onNavigate?.('settings')}
                      className="mt-2 px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Ajouter Clé API Gemini
                    </button>
                  )}
                </div>
              </div>
            ))}

            {chatLoading && (
              <div className="flex justify-start">
                <div className="px-4 py-3 rounded-2xl bg-indigo-50 text-indigo-700 text-xs font-bold flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Analyse des données en cours...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); handleSendChat(); }}
            className="p-3 border-t border-slate-100 bg-white flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Posez une question (Darija ou Français)..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>Envoyer</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export default AiAdvisorTab;

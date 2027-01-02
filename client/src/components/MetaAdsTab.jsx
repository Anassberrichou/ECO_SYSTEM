import React, { useState, useMemo, useEffect } from 'react';
import {
  Megaphone,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Link2,
  TrendingUp,
  Target,
  MousePointerClick,
  Eye,
  DollarSign,
  Package,
  Search,
  Settings,
  Flame,
  Wallet,
  CreditCard,
  Clock,
  Calendar,
  ExternalLink
} from 'lucide-react';
import { DateFilterBar } from './DateFilterBar';
import { filterByDate, getOrderCandidateDates } from '../utils/dateUtils';
import * as api from '../api';

function toIsoDate(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  const d = new Date(s);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function detectCampaignChannel(campaignName = '', resultType = '') {
  const n = String(campaignName || '').toLowerCase();
  const rt = String(resultType || '').toLowerCase();
  if (/whatsap|whstp|whtsp|wsp|\bwa\b/.test(n) || rt.includes('message')) {
    return 'whatsapp';
  }
  return 'web';
}

export function MetaAdsTab({ leads = [], orders = [], inventory = [], settings = {}, onNavigateSettings, onShowToast }) {
  const [activeSubTab, setActiveSubTab] = useState('products'); // 'products' | 'campaigns' | 'payments'
  const [dateFilter, setDateFilter] = useState('all');
  const [exactDate, setExactDate] = useState('');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [metaConfigured, setMetaConfigured] = useState(false);
  const [metaData, setMetaData] = useState(null);
  const [tokenInfo, setTokenInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncingDays, setSyncingDays] = useState(null);
  const [mappingCampaignId, setMappingCampaignId] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);

  // Campaign filters
  const [campaignStatusFilter, setCampaignStatusFilter] = useState('ALL'); // ALL | SPENT | ACTIVE | PAUSED
  const [campaignProductFilter, setCampaignProductFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const fraisLivre = Number(settings.fraisLivraisonLivre) || 38;
  const fraisRetour = Number(settings.fraisLivraisonRetour) || 15;

  const loadSummary = async () => {
    try {
      const res = await api.fetchMetaAdsSummary();
      if (res.success) {
        setMetaConfigured(Boolean(res.configured));
        setMetaData(res.data || null);
        if (res.tokenInfo) setTokenInfo(res.tokenInfo);
      }
      // Refresh live token expiration status silently if configured
      if (res.configured) {
        api.fetchMetaTokenStatus().then(tRes => {
          if (tRes?.success && tRes.tokenInfo) setTokenInfo(tRes.tokenInfo);
        }).catch(() => {});
      }
    } catch (e) {
      console.error('Error loading Meta Ads summary:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  const handleSync = async (days = 30) => {
    setSyncingDays(days);
    setStatusMessage(null);
    try {
      const res = await api.syncMetaAds({ days });
      if (res.success) {
        setMetaConfigured(true);
        setMetaData(res.metaAdsData || null);
        if (res.tokenInfo) setTokenInfo(res.tokenInfo);
        const msg = `✅ Meta Ads synchronisé (${days}j) : ${res.campaigns?.length || 0} campagnes • ${res.upsertedCount || 0} ligne(s) PAID dans Finances`;
        setStatusMessage({ type: 'success', text: msg });
        if (onShowToast) onShowToast('success', msg);
      } else {
        setStatusMessage({ type: 'error', text: res.message || 'Erreur de synchronisation Meta Ads' });
        if (onShowToast) onShowToast('error', res.message || 'Erreur Meta Ads');
      }
    } catch (e) {
      setStatusMessage({ type: 'error', text: e.message });
      if (onShowToast) onShowToast('error', e.message);
    } finally {
      setSyncingDays(null);
    }
  };

  const handleMapProduct = async (campaignId, produit) => {
    setMappingCampaignId(campaignId);
    try {
      const res = await api.mapMetaCampaignProduct(campaignId, produit);
      if (res.success) {
        if (res.data) setMetaData(res.data);
        if (onShowToast) onShowToast('success', `Campagne associée à ${produit}`);
      }
    } catch (e) {
      if (onShowToast) onShowToast('error', e.message);
    } finally {
      setMappingCampaignId(null);
    }
  };

  // Canonical list of known products
  const knownProducts = useMemo(() => {
    const map = new Map();
    inventory.forEach(i => {
      const n = String(i.produit || '').trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    orders.forEach(o => {
      const n = String(o.marchandise || '').trim();
      if (n && !map.has(n.toLowerCase())) map.set(n.toLowerCase(), n);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [inventory, orders]);

  // Product cost map (case-insensitive)
  const costMapLower = useMemo(() => {
    const m = {};
    inventory.forEach(i => {
      const key = String(i.produit || '').trim().toLowerCase();
      if (key && !m[key]) {
        m[key] = { coutAchat: Number(i.coutAchat) || 0, prixVente: Number(i.prixVente) || 0 };
      }
    });
    return m;
  }, [inventory]);

  // Date-filtered Leads, Orders, Meta Ads daily rows, and PAID payments
  const filteredLeads = useMemo(() => {
    return filterByDate(leads, dateFilter, exactDate, customStart, customEnd, l => [l.date, l.createdAt]);
  }, [leads, dateFilter, exactDate, customStart, customEnd]);

  const filteredOrders = useMemo(() => {
    return filterByDate(orders, dateFilter, exactDate, customStart, customEnd, getOrderCandidateDates);
  }, [orders, dateFilter, exactDate, customStart, customEnd]);

  const filteredDailyRows = useMemo(() => {
    const rows = Array.isArray(metaData?.dailyRows) ? metaData.dailyRows : [];
    return filterByDate(rows, dateFilter, exactDate, customStart, customEnd, r => [r.date]);
  }, [metaData, dateFilter, exactDate, customStart, customEnd]);

  const filteredPaidPayments = useMemo(() => {
    const pays = Array.isArray(metaData?.paidPayments) ? metaData.paidPayments : [];
    return filterByDate(pays, dateFilter, exactDate, customStart, customEnd, p => [p.date, p.eventTime]);
  }, [metaData, dateFilter, exactDate, customStart, customEnd]);

  const totalPaidMad = useMemo(() => {
    return Math.round(filteredPaidPayments.reduce((s, p) => s + (Number(p.amountMad) || 0), 0) * 100) / 100;
  }, [filteredPaidPayments]);

  // Daily Spend Journal (grouped by date)
  const dailyJournal = useMemo(() => {
    const map = {};
    filteredDailyRows.forEach(r => {
      const d = r.date || '';
      if (!d) return;
      if (!map[d]) {
        map[d] = { date: d, spendMad: 0, spendNative: 0, currency: r.currency || 'MAD', impressions: 0, clicks: 0, results: 0, campaigns: new Set() };
      }
      map[d].spendMad += Number(r.spendMad) || 0;
      map[d].spendNative += Number(r.spendNative) || 0;
      map[d].impressions += Number(r.impressions) || 0;
      map[d].clicks += Number(r.clicks) || 0;
      map[d].results += Number(r.results) || 0;
      if (r.campaignId) map[d].campaigns.add(r.campaignId);
    });
    return Object.values(map)
      .map(d => ({
        ...d,
        spendMad: Math.round(d.spendMad * 100) / 100,
        spendNative: Math.round(d.spendNative * 100) / 100,
        campaignsCount: d.campaigns.size,
        ctr: d.impressions > 0 ? Math.round((d.clicks / d.impressions) * 10000) / 100 : 0,
        cpl: d.results > 0 ? Math.round((d.spendMad / d.results) * 100) / 100 : 0
      }))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [filteredDailyRows]);

  // Per-Campaign aggregated stats + REAL Leads / Commandes / Livrées attribution from our system
  const campaignStats = useMemo(() => {
    const map = {};
    (metaData?.campaigns || []).forEach(c => {
      map[c.campaignId] = {
        campaignId: c.campaignId,
        campaignName: c.campaignName,
        accountName: c.accountName || c.accountId,
        status: c.status || 'UNKNOWN',
        dailyBudgetMad: Number(c.dailyBudgetMad) || 0,
        currency: c.currency || 'MAD',
        produit: c.produit || 'Non assigné',
        spendMad: 0,
        spendNative: 0,
        impressions: 0,
        clicks: 0,
        results: 0,
        resultType: c.resultType || '',
        minDate: '',
        maxDate: '',
        dailySpendByDate: {}
      };
    });

    // Track total spend per (product, date) to split same-day same-product leads/orders proportionally (no double-count)
    const prodDateSpend = {};

    filteredDailyRows.forEach(r => {
      if (!map[r.campaignId]) {
        map[r.campaignId] = {
          campaignId: r.campaignId,
          campaignName: r.campaignName,
          accountName: r.accountName || r.accountId,
          status: r.status || 'UNKNOWN',
          dailyBudgetMad: 0,
          currency: r.currency || 'MAD',
          produit: r.produit || 'Non assigné',
          spendMad: 0,
          spendNative: 0,
          impressions: 0,
          clicks: 0,
          results: 0,
          resultType: r.resultType || '',
          minDate: '',
          maxDate: '',
          dailySpendByDate: {}
        };
      }
      const c = map[r.campaignId];
      const sp = Number(r.spendMad) || 0;
      c.spendMad += sp;
      c.spendNative += Number(r.spendNative) || 0;
      c.impressions += Number(r.impressions) || 0;
      c.clicks += Number(r.clicks) || 0;
      c.results += Number(r.results) || 0;
      if (r.resultType && !c.resultType) c.resultType = r.resultType;
      if (r.produit) c.produit = r.produit;

      const d = String(r.date || '');
      if (d && sp > 0) {
        if (!c.minDate || d < c.minDate) c.minDate = d;
        if (!c.maxDate || d > c.maxDate) c.maxDate = d;
        c.dailySpendByDate[d] = (c.dailySpendByDate[d] || 0) + sp;
        const pKey = String(c.produit || '').trim().toLowerCase();
        if (pKey && pKey !== 'non assigné') {
          const pdKey = `${pKey}|${d}`;
          prodDateSpend[pdKey] = (prodDateSpend[pdKey] || 0) + sp;
        }
      }
    });

    // Helper: attribute leads & orders by product + date (or campaign active window)
    const addDays = (iso, delta) => {
      if (!iso) return '';
      const dt = new Date(`${iso}T00:00:00Z`);
      if (isNaN(dt.getTime())) return iso;
      dt.setUTCDate(dt.getUTCDate() + delta);
      return dt.toISOString().split('T')[0];
    };

    const getShareForProdDate = (camp, pKey, itemDate) => {
      if (!itemDate || !pKey || pKey === 'non assigné') return 0;
      // Exact day match with spend > 0
      const campDaySpend = camp.dailySpendByDate[itemDate] || 0;
      const totalDaySpend = prodDateSpend[`${pKey}|${itemDate}`] || 0;
      if (campDaySpend > 0 && totalDaySpend > 0) {
        return campDaySpend / totalDaySpend;
      }
      // Next-day attribution (WhatsApp lead/order confirmed 1 day after ad click)
      const prevDay = addDays(itemDate, -1);
      const prevCampSpend = camp.dailySpendByDate[prevDay] || 0;
      const prevTotalSpend = prodDateSpend[`${pKey}|${prevDay}`] || 0;
      if (totalDaySpend === 0 && prevCampSpend > 0 && prevTotalSpend > 0) {
        return prevCampSpend / prevTotalSpend;
      }
      return 0;
    };

    // Pre-index filtered leads & orders with ISO date & normalized product
    const indexedLeads = filteredLeads.map(l => ({
      pKey: String(l.produit || '').trim().toLowerCase(),
      isoDate: toIsoDate(l.date || l.createdAt),
      source: String(l.source || '').toLowerCase()
    })).filter(x => x.pKey && x.isoDate);

    const indexedOrders = filteredOrders.map(o => {
      const s = (o.statut || '').toUpperCase();
      const lbl = (o.statutLabel || '').toLowerCase();
      const isDelivered = s.includes('DELIVERED') || lbl.includes('livré');
      const isReturned = !isDelivered && (s.includes('RETURN') || s.includes('RECU_PAR') || s.includes('CANCEL') || s.includes('REFUS') || lbl.includes('retour') || lbl.includes('refus') || lbl.includes('annul'));
      return {
        pKey: String(o.marchandise || '').trim().toLowerCase(),
        isoDate: toIsoDate(o.date || o.createdAt),
        isDelivered,
        isReturned,
        ca: isDelivered ? (Number(o.montantCOD || o.prix) || 0) : 0
      };
    }).filter(x => x.pKey && x.isoDate);

    return Object.values(map)
      .map(c => {
        const spendMad = Math.round(c.spendMad * 100) / 100;
        const spendNative = Math.round(c.spendNative * 100) / 100;
        const ctr = c.impressions > 0 ? Math.round((c.clicks / c.impressions) * 10000) / 100 : 0;
        const cpc = c.clicks > 0 ? Math.round((spendMad / c.clicks) * 100) / 100 : 0;
        const cpm = c.impressions > 0 ? Math.round((spendMad / (c.impressions / 1000)) * 100) / 100 : 0;
        const cpl = c.results > 0 ? Math.round((spendMad / c.results) * 100) / 100 : 0;
        const channel = detectCampaignChannel(c.campaignName, c.resultType);

        // Compute Real Leads, Real Commandes & Real Livrées for this campaign
        const pKey = String(c.produit || '').trim().toLowerCase();
        let realLeadsRaw = 0;
        let realOrdersRaw = 0;
        let realDeliveredRaw = 0;
        let realReturnedRaw = 0;
        let realCaRaw = 0;

        if (spendMad > 0 && pKey && pKey !== 'non assigné') {
          for (const l of indexedLeads) {
            if (l.pKey !== pKey) continue;
            const share = getShareForProdDate(c, pKey, l.isoDate);
            if (share > 0) realLeadsRaw += share;
          }
          for (const o of indexedOrders) {
            if (o.pKey !== pKey) continue;
            const share = getShareForProdDate(c, pKey, o.isoDate);
            if (share > 0) {
              realOrdersRaw += share;
              if (o.isDelivered) {
                realDeliveredRaw += share;
                realCaRaw += o.ca * share;
              } else if (o.isReturned) {
                realReturnedRaw += share;
              }
            }
          }
        }

        const realLeads = Math.round(realLeadsRaw);
        const realOrders = Math.round(realOrdersRaw);
        const realDelivered = Math.round(realDeliveredRaw);
        const realReturned = Math.round(realReturnedRaw);
        const realCa = Math.round(realCaRaw);
        const costPerRealLead = realLeads > 0 ? Math.round((spendMad / realLeads) * 100) / 100 : 0;
        const costPerOrder = realOrders > 0 ? Math.round((spendMad / realOrders) * 100) / 100 : 0;
        const cpaDelivered = realDelivered > 0 ? Math.round((spendMad / realDelivered) * 100) / 100 : 0;
        const convRateFromMeta = c.results > 0 && realOrders > 0 ? Math.round((realOrders / c.results) * 1000) / 10 : 0;
        const deliveryRate = (realDelivered + realReturned) > 0
          ? Math.round((realDelivered / (realDelivered + realReturned)) * 100)
          : 0;

        return {
          ...c,
          channel,
          spendMad,
          spendNative,
          ctr,
          cpc,
          cpm,
          cpl,
          realLeads,
          realOrders,
          realDelivered,
          realReturned,
          realCa,
          costPerRealLead,
          costPerOrder,
          cpaDelivered,
          convRateFromMeta,
          deliveryRate
        };
      })
      .sort((a, b) => b.spendMad - a.spendMad);
  }, [metaData, filteredDailyRows, filteredLeads, filteredOrders]);

  const visibleCampaigns = useMemo(() => {
    return campaignStats.filter(c => {
      if (campaignStatusFilter === 'ACTIVE' && c.status !== 'ACTIVE') return false;
      if (campaignStatusFilter === 'PAUSED' && c.status !== 'PAUSED') return false;
      if (campaignStatusFilter === 'SPENT' && c.spendMad <= 0) return false;
      if (campaignProductFilter !== 'ALL' && (c.produit || 'Non assigné').toLowerCase() !== campaignProductFilter.toLowerCase()) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (!c.campaignName.toLowerCase().includes(q) && !(c.produit || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [campaignStats, campaignStatusFilter, campaignProductFilter, searchQuery]);

  // Per-Product Complete Performance
  const productStats = useMemo(() => {
    const map = {};
    const ensure = (rawName) => {
      const clean = String(rawName || 'Autre').trim() || 'Autre';
      const key = clean.toLowerCase();
      if (!map[key]) {
        map[key] = {
          produit: clean,
          campaignsCount: 0,
          activeCampaigns: 0,
          adsSpendMad: 0,
          adsSpendNative: 0,
          impressions: 0,
          clicks: 0,
          results: 0,
          realLeads: 0,
          totalOrders: 0,
          livrees: 0,
          retours: 0,
          chiffreAffaires: 0,
          coutStock: 0,
          fraisLivraison: 0
        };
      }
      return map[key];
    };

    campaignStats.forEach(c => {
      if (c.spendMad <= 0 && c.status !== 'ACTIVE') return;
      const p = ensure(c.produit || 'Non assigné');
      p.campaignsCount += 1;
      if (c.status === 'ACTIVE') p.activeCampaigns += 1;
      p.adsSpendMad += c.spendMad;
      p.adsSpendNative += c.spendNative;
      p.impressions += c.impressions;
      p.clicks += c.clicks;
      p.results += c.results;
    });

    filteredLeads.forEach(l => {
      const prodName = l.produit || '';
      if (!prodName.trim()) return;
      const p = ensure(prodName);
      p.realLeads += 1;
    });

    filteredOrders.forEach(o => {
      const prodName = o.marchandise || 'Autre';
      const key = prodName.trim().toLowerCase();
      const s = (o.statut || '').toUpperCase();
      const l = (o.statutLabel || '').toLowerCase();
      const isDelivered = s.includes('DELIVERED') || l.includes('livré');
      const isReturned = !isDelivered && (s.includes('RETURN') || s.includes('RECU_PAR') || s.includes('CANCEL') || s.includes('REFUS') || l.includes('retour') || l.includes('refus') || l.includes('annul'));

      const p = ensure(prodName);
      p.totalOrders += 1;
      if (isDelivered) {
        const qty = Number(o.quantite) || 1;
        p.livrees += 1;
        p.chiffreAffaires += Number(o.montantCOD || o.prix) || 0;
        p.coutStock += (costMapLower[key]?.coutAchat || 0) * qty;
        p.fraisLivraison += fraisLivre;
      } else if (isReturned) {
        p.retours += 1;
        p.fraisLivraison += fraisRetour;
      }
    });

    return Object.values(map)
      .filter(p => p.adsSpendMad > 0 || p.livrees > 0 || p.totalOrders > 0)
      .map(p => {
        const adsSpendMad = Math.round(p.adsSpendMad * 100) / 100;
        const ctr = p.impressions > 0 ? Math.round((p.clicks / p.impressions) * 10000) / 100 : 0;
        const cpc = p.clicks > 0 ? Math.round((adsSpendMad / p.clicks) * 100) / 100 : 0;
        const cpl = p.results > 0 ? Math.round((adsSpendMad / p.results) * 100) / 100 : 0;
        const cpaLivre = p.livrees > 0 && adsSpendMad > 0 ? Math.round((adsSpendMad / p.livrees) * 100) / 100 : 0;
        const tauxLivraison = (p.livrees + p.retours) > 0 ? Math.round((p.livrees / (p.livrees + p.retours)) * 100) : 0;
        const roas = adsSpendMad > 0 ? Math.round((p.chiffreAffaires / adsSpendMad) * 100) / 100 : 0;
        const profitNet = Math.round((p.chiffreAffaires - p.coutStock - p.fraisLivraison - adsSpendMad) * 100) / 100;
        let recommendation = { label: '⚪ Neutre', cls: 'bg-slate-100 text-slate-600' };
        if (profitNet > 0 && (roas >= 3 || adsSpendMad === 0)) {
          recommendation = { label: '🚀 Scale', cls: 'bg-emerald-100 text-emerald-800 border border-emerald-200' };
        } else if (profitNet > 0) {
          recommendation = { label: '✅ Rentable', cls: 'bg-teal-50 text-teal-800 border border-teal-200' };
        } else if (profitNet < 0) {
          recommendation = { label: '🛑 Stop / Revoir', cls: 'bg-rose-100 text-rose-800 border border-rose-200' };
        }
        return {
          ...p,
          adsSpendMad,
          ctr,
          cpc,
          cpl,
          cpaLivre,
          tauxLivraison,
          roas,
          profitNet,
          recommendation
        };
      })
      .sort((a, b) => (b.adsSpendMad + b.chiffreAffaires) - (a.adsSpendMad + a.chiffreAffaires));
  }, [campaignStats, filteredLeads, filteredOrders, costMapLower, fraisLivre, fraisRetour]);

  // Global KPIs
  const totals = useMemo(() => {
    const spendMad = Math.round(filteredDailyRows.reduce((s, r) => s + (Number(r.spendMad) || 0), 0) * 100) / 100;
    const spendNative = Math.round(filteredDailyRows.reduce((s, r) => s + (Number(r.spendNative) || 0), 0) * 100) / 100;
    const impressions = filteredDailyRows.reduce((s, r) => s + (Number(r.impressions) || 0), 0);
    const clicks = filteredDailyRows.reduce((s, r) => s + (Number(r.clicks) || 0), 0);
    const results = filteredDailyRows.reduce((s, r) => s + (Number(r.results) || 0), 0);
    const totalCA = productStats.reduce((s, p) => s + p.chiffreAffaires, 0);
    const totalNetProfit = Math.round(productStats.reduce((s, p) => s + p.profitNet, 0) * 100) / 100;
    const unpaidBalanceMad = Math.round((metaData?.accounts || []).reduce((s, a) => s + (Number(a.balanceMad) || 0), 0) * 100) / 100;
    const primaryCurrency = metaData?.accounts?.[0]?.currency || 'MAD';
    const activeCount = campaignStats.filter(c => c.status === 'ACTIVE').length;

    return {
      spendMad,
      spendNative,
      primaryCurrency,
      impressions,
      clicks,
      results,
      ctr: impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0,
      cpc: clicks > 0 ? Math.round((spendMad / clicks) * 100) / 100 : 0,
      cpm: impressions > 0 ? Math.round((spendMad / (impressions / 1000)) * 100) / 100 : 0,
      cpl: results > 0 ? Math.round((spendMad / results) * 100) / 100 : 0,
      totalCA,
      roas: spendMad > 0 ? Math.round((totalCA / spendMad) * 100) / 100 : 0,
      totalNetProfit,
      unpaidBalanceMad,
      activeCount
    };
  }, [filteredDailyRows, productStats, metaData, campaignStats]);

  const tokenExpFr = tokenInfo?.expiresAt
    ? new Date(tokenInfo.expiresAt).toLocaleDateString('fr-FR')
    : null;

  return (
    <div className="space-y-5">
      {/* Token Expiration Alert Banner (only when WARNING / CRITICAL / EXPIRED) */}
      {tokenInfo && ['WARNING', 'CRITICAL', 'EXPIRED'].includes(tokenInfo.status) && (
        <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
          tokenInfo.status === 'EXPIRED'
            ? 'bg-rose-50 border-rose-300 text-rose-900'
            : tokenInfo.status === 'CRITICAL'
            ? 'bg-orange-50 border-orange-300 text-orange-900'
            : 'bg-amber-50 border-amber-300 text-amber-900'
        }`}>
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="text-xs">
              <div className="font-black text-sm">
                {tokenInfo.status === 'EXPIRED'
                  ? '🔴 Token Meta Ads expiré ! Le Sync automatique est en pause.'
                  : `⚠️ Token Meta Ads expire dans ${tokenInfo.daysRemaining} jour(s) (${tokenExpFr}) !`}
              </div>
              <p className="mt-0.5 opacity-90">
                Renouvelez-le en 30s sur Meta Developers (Marketing API → Tools → Get Token) puis collez-le dans <strong>Paramètres → 📣 Meta Ads API</strong>.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href="https://developers.facebook.com/apps/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 hover:bg-slate-50 text-xs font-bold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Renouveler sur Meta</span>
            </a>
            {onNavigateSettings && (
              <button
                type="button"
                onClick={onNavigateSettings}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Coller nouveau Token
              </button>
            )}
          </div>
        </div>
      )}

      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-blue-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <Megaphone className="w-6 h-6 text-blue-600" />
              Meta Ads
            </h2>
            {metaConfigured ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" /> API Connectée
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-800 border border-amber-200">
                <AlertCircle className="w-3.5 h-3.5" /> Non configuré
              </span>
            )}
            {tokenInfo && tokenInfo.configured && (
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                tokenInfo.status === 'OK'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : tokenInfo.status === 'WARNING'
                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                  : 'bg-rose-100 text-rose-800 border-rose-300'
              }`}>
                <Clock className="w-3 h-3" />
                {tokenInfo.isNeverExpiring
                  ? 'Token permanent'
                  : tokenInfo.status === 'EXPIRED'
                  ? 'Token expiré'
                  : `Token valide : ${tokenInfo.daysRemaining}j (${tokenExpFr})`}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {metaData?.accounts?.length > 0
              ? `Compte : ${metaData.accounts.map(a => `${a.name} (${a.currency})`).join(', ')} • Dernière sync : ${metaData.syncedAt ? new Date(metaData.syncedAt).toLocaleString('fr-FR') : '—'}`
              : 'Connectez votre compte dans Paramètres → 📣 Meta Ads API.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSync(7)}
            disabled={syncingDays !== null}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingDays === 7 ? 'animate-spin' : ''}`} />
            <span>Sync 7j</span>
          </button>
          <button
            type="button"
            onClick={() => handleSync(30)}
            disabled={syncingDays !== null}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer shadow-sm shadow-blue-600/20 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingDays === 30 ? 'animate-spin' : ''}`} />
            <span>{syncingDays === 30 ? 'Sync...' : 'Sync 30j'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSync(90)}
            disabled={syncingDays !== null}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingDays === 90 ? 'animate-spin' : ''}`} />
            <span>90j</span>
          </button>
          {onNavigateSettings && (
            <button
              type="button"
              onClick={onNavigateSettings}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Config API</span>
            </button>
          )}
        </div>
      </div>

      {statusMessage && (
        <div className={`p-3.5 rounded-xl text-xs font-bold border ${
          statusMessage.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          {statusMessage.text}
        </div>
      )}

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
        activeCount={filteredDailyRows.length}
        label="Filtrer par période :"
      />

      {/* 3 Sub-Tabs Navigation Bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 pb-3">
        <button
          type="button"
          onClick={() => setActiveSubTab('products')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeSubTab === 'products'
              ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>📦 Produits & Rentabilité ({productStats.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('campaigns')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeSubTab === 'campaigns'
              ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          <span>🎯 Campagnes ({campaignStats.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('payments')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
            activeSubTab === 'payments'
              ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/30'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200/80'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>💳 Paiements PAID ({filteredPaidPayments.length}) & Journal</span>
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* SUB-TAB 1: PRODUITS & RENTABILITÉ                                  */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'products' && (
        <div className="space-y-5">
          {/* Top 6 KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3.5">
            <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white p-4 rounded-2xl shadow-sm">
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-blue-100">
                <span>Dépense Meta</span>
                <DollarSign className="w-4 h-4 text-blue-200" />
              </div>
              <div className="text-2xl font-black mt-1">{totals.spendMad.toLocaleString()} DH</div>
              <div className="text-[11px] text-blue-100/90 mt-0.5">
                {totals.primaryCurrency !== 'MAD' ? `${totals.spendNative.toLocaleString()} ${totals.primaryCurrency} • ` : ''}
                {totals.activeCount} active(s)
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">
                <span>Résultats / Leads</span>
                <Target className="w-4 h-4 text-indigo-500" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">{totals.results.toLocaleString()}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                CPL : <strong className="text-indigo-700">{totals.cpl > 0 ? `${totals.cpl} DH` : '—'}</strong>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-purple-600">
                <span>Clics & CTR</span>
                <MousePointerClick className="w-4 h-4 text-purple-500" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">{totals.ctr}%</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {totals.clicks.toLocaleString()} clics • CPC <strong>{totals.cpc} DH</strong>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <span>Impressions & CPM</span>
                <Eye className="w-4 h-4 text-slate-400" />
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">{totals.impressions.toLocaleString()}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                CPM : <strong>{totals.cpm} DH</strong>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-emerald-200/80 shadow-xs">
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                <span>ROAS Global</span>
                <Flame className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-black text-emerald-700 mt-1">
                {totals.roas > 0 ? `${totals.roas}x` : '—'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                CA Livré : <strong>{totals.totalCA.toLocaleString()} DH</strong>
              </div>
            </div>

            <div className={`p-4 rounded-2xl border shadow-xs ${
              totals.totalNetProfit >= 0
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-rose-50/70 border-rose-200'
            }`}>
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                <span>Bénéfice Net</span>
                <Wallet className="w-4 h-4 text-slate-600" />
              </div>
              <div className={`text-2xl font-black mt-1 ${totals.totalNetProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {totals.totalNetProfit >= 0 ? '+' : ''}{totals.totalNetProfit.toLocaleString()} DH
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Prélevé PAID : <strong>{totalPaidMad.toLocaleString()} DH</strong>
              </div>
            </div>
          </div>

          {/* Per-Product Profitability Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Package className="w-5 h-5 text-blue-600" />
                Rentabilité & Décision par Produit ({productStats.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Dépense Meta Ads + Commandes livrées/retours = Coût réel par commande livrée (CPA) et Profit Net.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Produit</th>
                    <th className="py-3 px-3 text-right text-blue-700">📢 Pub Meta</th>
                    <th className="py-3 px-3 text-right">Meta Résultats</th>
                    <th className="py-3 px-3 text-center text-indigo-700">📥 Leads / Cmd</th>
                    <th className="py-3 px-3 text-center">✅ Livrées / Taux</th>
                    <th className="py-3 px-3 text-right">CPA Livré</th>
                    <th className="py-3 px-3 text-right">CA Livré</th>
                    <th className="py-3 px-3 text-right">ROAS</th>
                    <th className="py-3 px-3 text-right">💰 Profit Net</th>
                    <th className="py-3 px-4 text-center">Décision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {productStats.length === 0 ? (
                    <tr>
                      <td colSpan="10" className="py-10 text-center text-slate-400">
                        {loading ? 'Chargement...' : 'Aucune donnée produit. Cliquez sur Sync 30j.'}
                      </td>
                    </tr>
                  ) : (
                    productStats.map(p => (
                      <tr key={p.produit} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-black text-slate-900 text-sm">{p.produit}</div>
                          <div className="text-[10px] text-slate-400">
                            {p.campaignsCount} campagne(s) {p.activeCampaigns > 0 ? `• ${p.activeCampaigns} active` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right whitespace-nowrap">
                          <div className="font-black text-blue-700">{p.adsSpendMad.toLocaleString()} DH</div>
                          {p.adsSpendNative > 0 && totals.primaryCurrency !== 'MAD' && (
                            <div className="text-[10px] text-slate-400">{Math.round(p.adsSpendNative * 100) / 100} {totals.primaryCurrency}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right whitespace-nowrap">
                          <div className="font-bold text-slate-800">{p.results > 0 ? p.results.toLocaleString() : '—'}</div>
                          <div className="text-[10px] text-purple-700 font-bold">{p.cpl > 0 ? `${p.cpl} DH/rés.` : ''}</div>
                        </td>
                        <td className="py-3.5 px-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[11px]">{p.realLeads} leads</span>
                            <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-bold text-[11px]">{p.totalOrders} cmd</span>
                          </div>
                          {p.totalOrders > 0 && p.adsSpendMad > 0 && (
                            <div className="text-[10px] text-slate-500 font-bold mt-0.5">
                              {Math.round(p.adsSpendMad / p.totalOrders)} DH / cmd
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold text-[11px]">{p.livrees} liv.</span>
                            {p.retours > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 font-bold text-[11px]">{p.retours} ret.</span>
                            )}
                          </div>
                          {(p.livrees + p.retours) > 0 && (
                            <div className={`text-[10px] font-bold mt-0.5 ${p.tauxLivraison >= 65 ? 'text-emerald-600' : p.tauxLivraison >= 50 ? 'text-amber-600' : 'text-rose-600'}`}>
                              Taux : {p.tauxLivraison}%
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right whitespace-nowrap">
                          {p.cpaLivre > 0 ? (
                            <span className={`px-2 py-0.5 rounded-md font-black text-[11px] ${
                              p.cpaLivre <= 60 ? 'bg-emerald-50 text-emerald-700' : p.cpaLivre <= 110 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                            }`}>
                              {p.cpaLivre} DH
                            </span>
                          ) : '—'}
                        </td>
                        <td className="py-3.5 px-3 text-right font-bold text-slate-800 whitespace-nowrap">
                          {p.chiffreAffaires.toLocaleString()} DH
                        </td>
                        <td className="py-3.5 px-3 text-right whitespace-nowrap">
                          {p.roas > 0 ? (
                            <span className={`px-2 py-0.5 rounded-md font-black text-[11px] ${
                              p.roas >= 3 ? 'bg-emerald-100 text-emerald-800' : p.roas >= 1.5 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                            }`}>
                              {p.roas}x
                            </span>
                          ) : '—'}
                        </td>
                        <td className={`py-3.5 px-3 text-right font-black text-sm whitespace-nowrap ${
                          p.profitNet >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}>
                          {p.profitNet >= 0 ? '+' : ''}{p.profitNet.toLocaleString()} DH
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-black ${p.recommendation.cls}`}>
                            {p.recommendation.label}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* SUB-TAB 2: CAMPAGNES & PERFORMANCES                                */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'campaigns' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-indigo-600" />
                Performances par Campagne ({visibleCampaigns.length})
              </h3>
              <p className="text-xs text-slate-500">
                Associez chaque campagne à son produit en 1 clic pour ventiler automatiquement les paiements PAID dans Finances.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Rechercher campagne..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <select
                value={campaignProductFilter}
                onChange={e => setCampaignProductFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold bg-white cursor-pointer"
              >
                <option value="ALL">Tous les produits</option>
                {knownProducts.map(prod => (
                  <option key={prod} value={prod}>{prod}</option>
                ))}
                <option value="Non assigné">⚠️ Non assigné</option>
              </select>

              <div className="flex items-center bg-slate-100 p-1 rounded-xl text-xs font-bold">
                {[
                  { id: 'ALL', label: 'Toutes' },
                  { id: 'SPENT', label: 'Avec Dépense' },
                  { id: 'ACTIVE', label: '🟢 Actives' },
                  { id: 'PAUSED', label: '⏸️ Pausées' }
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setCampaignStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition-all ${
                      campaignStatusFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Campagne & Canal</th>
                  <th className="py-3 px-3">Statut</th>
                  <th className="py-3 px-3">🔗 Produit</th>
                  <th className="py-3 px-3 text-right">Dépense</th>
                  <th className="py-3 px-3 text-right">Meta (Msgs/Rés.)</th>
                  <th className="py-3 px-3 text-center text-indigo-700 bg-indigo-50/50">📥 Leads Réels</th>
                  <th className="py-3 px-3 text-center text-blue-700 bg-blue-50/50">📦 Commandes</th>
                  <th className="py-3 px-3 text-center text-emerald-700 bg-emerald-50/50">✅ Livrées & CPA</th>
                  <th className="py-3 px-3 text-right">CTR / CPC</th>
                  <th className="py-3 px-4 text-center">Perf</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {visibleCampaigns.length === 0 ? (
                  <tr>
                    <td colSpan="10" className="py-10 text-center text-slate-400">
                      Aucune campagne trouvée pour ce filtre.
                    </td>
                  </tr>
                ) : (
                  visibleCampaigns.map(c => {
                    let perfBadge = null;
                    if (c.spendMad > 0) {
                      if (c.cpaDelivered > 0) {
                        if (c.cpaDelivered <= 65) perfBadge = { label: '🔥 Top CPA', cls: 'bg-emerald-100 text-emerald-800' };
                        else if (c.cpaDelivered <= 115) perfBadge = { label: '✅ Rentable', cls: 'bg-blue-100 text-blue-800' };
                        else perfBadge = { label: '⚠️ CPA élevé', cls: 'bg-rose-100 text-rose-800' };
                      } else if (c.results > 0) {
                        if (c.cpl <= 3) perfBadge = { label: '🔥 Top', cls: 'bg-emerald-100 text-emerald-800' };
                        else if (c.cpl <= 25) perfBadge = { label: '✅ Bon', cls: 'bg-blue-100 text-blue-800' };
                        else perfBadge = { label: '⚠️ Cher', cls: 'bg-rose-100 text-rose-800' };
                      }
                    }
                    return (
                      <tr key={c.campaignId} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 max-w-[260px]">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                              c.channel === 'whatsapp'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-blue-100 text-blue-800 border border-blue-200'
                            }`}>
                              {c.channel === 'whatsapp' ? '💬 WhatsApp' : '🌐 Site/Pixel'}
                            </span>
                            {c.minDate && (
                              <span className="text-[9px] text-slate-400 font-mono">
                                {c.minDate.slice(5)}→{c.maxDate.slice(5)}
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-slate-900 leading-snug mt-0.5">{c.campaignName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {c.accountName} {c.dailyBudgetMad > 0 ? `• ${c.dailyBudgetMad} DH/j` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            c.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'PAUSED'
                              ? 'bg-slate-100 text-slate-600'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {c.status === 'ACTIVE' ? '🟢 ACTIVE' : c.status === 'PAUSED' ? '⏸️ PAUSED' : c.status}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <select
                              value={c.produit || 'Non assigné'}
                              disabled={mappingCampaignId === c.campaignId}
                              onChange={e => handleMapProduct(c.campaignId, e.target.value)}
                              className={`px-2 py-1 rounded-lg border text-xs font-bold cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500/20 ${
                                c.produit && c.produit !== 'Non assigné'
                                  ? 'bg-blue-50 border-blue-200 text-blue-800'
                                  : 'bg-amber-50 border-amber-200 text-amber-800'
                              }`}
                            >
                              <option value="Non assigné">— Assigner —</option>
                              {knownProducts.map(prod => (
                                <option key={prod} value={prod}>{prod}</option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="font-black text-blue-700">{c.spendMad.toLocaleString()} DH</div>
                          {c.currency !== 'MAD' && c.spendNative > 0 && (
                            <div className="text-[10px] text-slate-400">{c.spendNative} {c.currency}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          {c.results > 0 ? (
                            <div>
                              <div className="font-black text-slate-900">{c.results.toLocaleString()} <span className="text-[10px] font-normal text-slate-500">{c.resultType}</span></div>
                              <div className="text-[10px] text-purple-700 font-bold">{c.cpl} DH / {c.channel === 'whatsapp' ? 'msg' : 'rés.'}</div>
                            </div>
                          ) : '—'}
                        </td>
                        {/* REAL LEADS FROM OUR SYSTEM */}
                        <td className="py-3 px-3 text-center whitespace-nowrap bg-indigo-50/30">
                          {c.realLeads > 0 ? (
                            <div>
                              <div className="font-black text-indigo-800 text-sm">{c.realLeads}</div>
                              <div className="text-[10px] text-indigo-600 font-bold">{c.costPerRealLead} DH/lead</div>
                            </div>
                          ) : (
                            <span className="text-slate-300 font-bold">0</span>
                          )}
                        </td>
                        {/* REAL ORDERS CREATED */}
                        <td className="py-3 px-3 text-center whitespace-nowrap bg-blue-50/30">
                          {c.realOrders > 0 ? (
                            <div>
                              <div className="font-black text-blue-800 text-sm">{c.realOrders}</div>
                              <div className="text-[10px] text-blue-600 font-bold">
                                {c.costPerOrder} DH/cmd
                                {c.convRateFromMeta > 0 ? ` • ${c.convRateFromMeta}%` : ''}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-300 font-bold">0</span>
                          )}
                        </td>
                        {/* REAL DELIVERED & CPA LIVRÉ */}
                        <td className="py-3 px-3 text-center whitespace-nowrap bg-emerald-50/30">
                          {c.realDelivered > 0 ? (
                            <div>
                              <div className="font-black text-emerald-700 text-sm">
                                {c.realDelivered} liv.
                                {c.deliveryRate > 0 && (
                                  <span className="text-[10px] ml-1 text-emerald-600">({c.deliveryRate}%)</span>
                                )}
                              </div>
                              <div className={`text-[10px] font-black ${
                                c.cpaDelivered <= 65 ? 'text-emerald-700' : c.cpaDelivered <= 115 ? 'text-amber-700' : 'text-rose-700'
                              }`}>
                                CPA: {c.cpaDelivered} DH
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-300 font-bold">0</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="font-bold text-indigo-600">{c.ctr > 0 ? `${c.ctr}%` : '—'}</div>
                          {c.cpc > 0 && <div className="text-[10px] text-slate-400">CPC {c.cpc} DH</div>}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          {perfBadge ? (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${perfBadge.cls}`}>
                              {perfBadge.label}
                            </span>
                          ) : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* SUB-TAB 3: PAIEMENTS PAID & JOURNAL QUOTIDIEN                      */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {activeSubTab === 'payments' && (
        <div className="space-y-6">
          {/* Paid Payments Table */}
          <div className="bg-white rounded-2xl border border-emerald-200/80 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-emerald-50/60 via-white to-blue-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-emerald-600" />
                  Paiements Meta Prélevés — Statut PAID uniquement ({filteredPaidPayments.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chaque paiement <strong>PAID</strong> est ventilé automatiquement par produit dans <strong>Finances → ADS spent</strong>.
                </p>
              </div>
              <div className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-right shrink-0 shadow-xs">
                <div className="text-[10px] font-bold uppercase text-emerald-100">Total Prélevé (PAID)</div>
                <div className="text-lg font-black">{totalPaidMad.toLocaleString()} DH</div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Date & Heure</th>
                    <th className="py-3 px-3">Statut</th>
                    <th className="py-3 px-3">Carte</th>
                    <th className="py-3 px-3">Répartition Produits (Finances)</th>
                    <th className="py-3 px-3 text-right">Montant Devise</th>
                    <th className="py-3 px-4 text-right">Total Finances</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredPaidPayments.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="py-8 text-center text-slate-400">
                        Aucun paiement PAID sur cette période. Cliquez sur <strong>Sync 30j</strong> ou <strong>90j</strong>.
                      </td>
                    </tr>
                  ) : (
                    filteredPaidPayments.map(p => (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                          <div>{p.eventTime ? new Date(p.eventTime).toLocaleString('fr-FR') : p.date}</div>
                          <div className="text-[10px] text-slate-400">Tx: {p.transactionId}</div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3" /> PAID
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-700 font-bold whitespace-nowrap">
                          {p.paymentMethod || p.accountName || '—'}
                        </td>
                        <td className="py-3 px-3">
                          {Array.isArray(p.productSplits) && p.productSplits.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {p.productSplits.map(sp => (
                                <span
                                  key={sp.produit}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-blue-50 text-blue-800 border border-blue-200"
                                >
                                  {sp.produit}: {sp.amountMad} DH ({sp.sharePct}%)
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400 text-[11px]">Synchronisé dans Finances</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600 font-bold whitespace-nowrap">
                          {p.amountNative.toLocaleString()} {p.currency}
                        </td>
                        <td className="py-3 px-4 text-right font-black text-rose-600 whitespace-nowrap">
                          -{p.amountMad.toLocaleString()} DH
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Daily Spend Journal */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-blue-600" />
                Journal Quotidien des Dépenses ({dailyJournal.length} jours)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Suivi jour par jour du budget dépensé, des résultats et du CPL moyen.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-3 text-center">Campagnes</th>
                    <th className="py-3 px-3 text-right">Dépense (DH)</th>
                    <th className="py-3 px-3 text-right">Impressions</th>
                    <th className="py-3 px-3 text-right">Clics / CTR</th>
                    <th className="py-3 px-3 text-right">Résultats</th>
                    <th className="py-3 px-4 text-right">CPL Moyen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {dailyJournal.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="py-8 text-center text-slate-400">
                        Aucune dépense journalière sur cette période.
                      </td>
                    </tr>
                  ) : (
                    dailyJournal.map(d => (
                      <tr key={d.date} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-slate-800 whitespace-nowrap">{d.date}</td>
                        <td className="py-3 px-3 text-center text-slate-600">{d.campaignsCount}</td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span className="font-black text-blue-700">{d.spendMad.toLocaleString()} DH</span>
                          {d.currency !== 'MAD' && (
                            <span className="text-[10px] text-slate-400 ml-1">({d.spendNative} {d.currency})</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600 whitespace-nowrap">{d.impressions.toLocaleString()}</td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <span className="font-bold text-slate-800">{d.clicks.toLocaleString()}</span>
                          <span className="text-[10px] text-indigo-600 ml-1 font-bold">({d.ctr}%)</span>
                        </td>
                        <td className="py-3 px-3 text-right font-black text-slate-900 whitespace-nowrap">{d.results.toLocaleString()}</td>
                        <td className="py-3 px-4 text-right font-black text-purple-700 whitespace-nowrap">
                          {d.cpl > 0 ? `${d.cpl} DH` : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export default MetaAdsTab;

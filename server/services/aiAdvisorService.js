// ─── 🤖 AI ADVISOR & DECISION CENTER SERVICE ───────────────────────────────
// Layer 1: Zero-cost deterministic 24/7 Proactive Radar & Decision Engine
// Layer 2: Google Gemini AI (@google/genai, Interactions API, gemini-helium)

const DEFAULT_GEMINI_MODEL = 'gemini-helium';

let cachedGenAiMod = null;
async function loadGoogleGenAI() {
  if (cachedGenAiMod) return cachedGenAiMod;
  try {
    cachedGenAiMod = await import('@google/genai');
  } catch {
    // Fallback if CommonJS require works in runtime
    cachedGenAiMod = require('@google/genai');
  }
  return cachedGenAiMod;
}

function resolveGeminiApiKey(apiKeyOrSettings) {
  if (typeof apiKeyOrSettings === 'string' && apiKeyOrSettings.trim()) {
    return apiKeyOrSettings.trim();
  }
  if (apiKeyOrSettings && typeof apiKeyOrSettings === 'object') {
    const k = String(apiKeyOrSettings.geminiApiKey || '').trim();
    if (k) return k;
  }
  return String(process.env.GEMINI_API_KEY || '').trim();
}

async function getGeminiClient(apiKeyOrSettings) {
  const apiKey = resolveGeminiApiKey(apiKeyOrSettings);
  if (!apiKey) return null;
  const mod = await loadGoogleGenAI();
  const GoogleGenAI = mod.GoogleGenAI || mod.default?.GoogleGenAI;
  if (!GoogleGenAI) {
    throw new Error('SDK @google/genai introuvable (GoogleGenAI export manquant).');
  }
  return new GoogleGenAI({ apiKey });
}

// Robust date parsing for YYYY-MM-DD, DD/MM/YYYY, ISO timestamps
function parseAnyDate(raw) {
  if (!raw) return null;
  if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
  const str = String(raw).trim();
  if (!str) return null;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]) - 1;
    const y = Number(dmy[3]);
    const hh = dmy[4] ? Number(dmy[4]) : 12;
    const mm = dmy[5] ? Number(dmy[5]) : 0;
    const dt = new Date(y, m, d, hh, mm, 0);
    return isNaN(dt.getTime()) ? null : dt;
  }

  // YYYY-MM-DD or ISO
  const dt = new Date(str);
  return isNaN(dt.getTime()) ? null : dt;
}

function normStr(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(s) {
  return normStr(s)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'item';
}

function isDeliveredOrder(o) {
  const code = String(o?.statut || '').toUpperCase();
  const lbl = normStr(o?.statutLabel || '');
  return (
    code === 'DELIVERED' ||
    code === 'PAID' ||
    code.includes('DELIVERED') ||
    lbl.includes('livre') ||
    lbl.includes('paye')
  );
}

function isReturnedOrder(o) {
  const code = String(o?.statut || '').toUpperCase();
  const lbl = normStr(o?.statutLabel || '');
  return (
    code === 'RETURNED' ||
    code === 'RECU_PAR_CLIENT' ||
    code === 'RETURN_REQUESTED' ||
    code === 'CLSMM' ||
    code.includes('RETURN') ||
    code.includes('REFUS') ||
    code.includes('CANCEL') ||
    lbl.includes('retour') ||
    lbl.includes('refus') ||
    lbl.includes('recu par client') ||
    lbl.includes('annul')
  );
}

function isUnscannedCarrierReturn(o) {
  if (!o || o.importedFromSheet || o.echange) return false;
  const code = String(o.statut || '').toUpperCase();
  const lbl = normStr(`${o.statut || ''} ${o.statutLabel || ''}`);
  if (!(code === 'RECU_PAR_CLIENT' || lbl.includes('recu par client'))) return false;
  const hist = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
  const confirmed = hist.some(
    h => h && (h.locked === true || h.stockRestored === true || h.source === 'return_scan' || h.source === 'manual_confirm')
  );
  return !confirmed;
}

function getStuckReturnDays(o, nowMs) {
  const code = String(o?.statut || '').toUpperCase();
  const lbl = normStr(`${o?.statut || ''} ${o?.statutLabel || ''}`);
  const isReq =
    code === 'RETURN_REQUESTED' ||
    code === 'CLSMM' ||
    lbl.includes('return_requested') ||
    lbl.includes('demande de retour');
  if (!isReq) return null;

  const hist = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
  const reqStep = hist.find(h => {
    const hs = String(h?.status || '').toUpperCase();
    const hl = normStr(`${h?.status || ''} ${h?.label || ''}`);
    return (
      hs === 'RETURN_REQUESTED' ||
      hs === 'CLSMM' ||
      hl.includes('return_requested') ||
      hl.includes('demande de retour')
    );
  });
  const refDate = reqStep?.date || reqStep?.timestamp || o.lastSync || o.date || o.createdAt;
  const dt = parseAnyDate(refDate);
  if (!dt) return null;
  return Math.floor((nowMs - dt.getTime()) / 86400000);
}

function isConfirmedLead(l) {
  const c = normStr(l?.confirmation || '');
  return c === 'valider' || c === 'commande validee' || c === 'confirme' || c === 'confirmed';
}

function isPendingLead(l) {
  const c = normStr(l?.confirmation || '');
  return (
    !c ||
    c === 'nouveau' ||
    c === 'en attente' ||
    c === 'att de repondre' ||
    c === 'pas de reponse 1' ||
    c === 'pas de reponse 2' ||
    c === 'pas de reponse 3' ||
    c === 'a rappeler'
  );
}

function isReserveLead(l) {
  const c = normStr(l?.confirmation || '');
  return c === 'reserve' || c === 'en reserve';
}

function getOrderProductName(o) {
  const raw = String(o?.produit || o?.marchandise || '').trim();
  if (!raw) return 'Non spécifié';
  // Strip trailing variant suffixes like " - Rouge/42" when possible
  return raw.split(/\s+[-–]\s+/)[0].trim() || raw;
}

function getOrderVariantKey(o) {
  return normStr(o?.variante || o?.taille || '');
}

function getOrderPrice(o) {
  return Number(o?.prix || o?.montantCOD || 0) || 0;
}

function getOrderQty(o) {
  const q = Number(o?.quantite || o?.qty || 1);
  return Number.isFinite(q) && q > 0 ? q : 1;
}

// ─── LAYER 1: ZERO-COST DETERMINISTIC ANALYZER & DECISION ENGINE ───────────
function analyzeBusiness(db, { periodDays = 30 } = {}) {
  const days = Math.max(1, Math.min(365, Number(periodDays) || 30));
  const now = new Date();
  const nowMs = now.getTime();
  const cutoffMs = nowMs - days * 86400000;
  const cutoff14Ms = nowMs - 14 * 86400000;
  const dayMs = 86400000;

  const settings = (typeof db.getSettings === 'function' ? db.getSettings() : db.data?.settings) || {};
  const allOrders = (typeof db.getOrders === 'function' ? db.getOrders() : db.data?.orders) || [];
  const allLeads = (typeof db.getLeads === 'function' ? db.getLeads() : db.data?.leads) || [];
  const inventory = (typeof db.getInventory === 'function' ? db.getInventory() : db.data?.inventory) || [];
  const allExpenses = (typeof db.getExpenses === 'function' ? db.getExpenses() : db.data?.expenses) || [];
  const users = (typeof db.getUsers === 'function' ? db.getUsers(false) : db.data?.users) || [];
  const metaAdsData = settings.metaAdsData || {};
  const decisionStates = settings.aiDecisionStates || {};

  // Filter orders, leads & expenses by period
  const orders = allOrders.filter(o => {
    const dt = parseAnyDate(o?.date || o?.createdAt || o?.lastSync);
    if (!dt) return true; // Keep undated records in calculations
    return dt.getTime() >= cutoffMs;
  });

  const leads = allLeads.filter(l => {
    const dt = parseAnyDate(l?.date || l?.createdAt);
    if (!dt) return true;
    return dt.getTime() >= cutoffMs;
  });

  const expenses = allExpenses.filter(e => {
    const dt = parseAnyDate(e?.date || e?.createdAt);
    if (!dt) return true;
    return dt.getTime() >= cutoffMs;
  });

  // Build product COGS map from inventory
  const cogsByProduct = {};
  const stockByProduct = {};
  for (const item of inventory) {
    const pKey = normStr(item?.produit || '');
    if (!pKey) continue;
    const cost = Number(item?.coutAchat) || 0;
    const qty = Math.max(0, Number(item?.stockActuel ?? item?.stockRestant ?? item?.stockInitial ?? 0));
    stockByProduct[pKey] = (stockByProduct[pKey] || 0) + qty;
    if (cost > 0) {
      if (!cogsByProduct[pKey]) cogsByProduct[pKey] = { sum: 0, count: 0 };
      cogsByProduct[pKey].sum += cost;
      cogsByProduct[pKey].count += 1;
    }
  }
  const avgCogs = (prodName) => {
    const pKey = normStr(prodName);
    if (cogsByProduct[pKey]) return cogsByProduct[pKey].sum / cogsByProduct[pKey].count;
    const matchKey = Object.keys(cogsByProduct).find(k => k && (pKey.includes(k) || k.includes(pKey)));
    if (matchKey) return cogsByProduct[matchKey].sum / cogsByProduct[matchKey].count;
    return 0;
  };
  const getProdStock = (prodName) => {
    const pKey = normStr(prodName);
    if (stockByProduct[pKey] !== undefined) return stockByProduct[pKey];
    let total = 0;
    let found = false;
    for (const [k, v] of Object.entries(stockByProduct)) {
      if (k && (pKey.includes(k) || k.includes(pKey))) {
        total += v;
        found = true;
      }
    }
    return found ? total : null;
  };

  // Global KPIs
  let totalDelivered = 0;
  let totalReturned = 0;
  let caLivre = 0;
  let totalCogs = 0;
  const byProduct = {};
  const byCity = {};
  const byCarrier = {
    maberr: { name: 'Maberr', orders: 0, delivered: 0, returned: 0 },
    forcelog: { name: 'Forcelog', orders: 0, delivered: 0, returned: 0 }
  };
  const byAgentOrders = {};
  const sales14dByVariant = {};

  for (const o of orders) {
    const del = isDeliveredOrder(o);
    const ret = !del && isReturnedOrder(o);
    const prod = getOrderProductName(o);
    const prodKey = normStr(prod);
    const city = String(o?.ville || 'Inconnue').trim() || 'Inconnue';
    const carrierKey = normStr(o?.transporteur || 'maberr').includes('forcelog') ? 'forcelog' : 'maberr';
    const agent = String(o?.agent || 'Non assigné').trim() || 'Non assigné';
    const price = getOrderPrice(o);
    const qty = getOrderQty(o);
    const cogs = avgCogs(prod) * qty;

    if (del) {
      totalDelivered += 1;
      caLivre += price;
      totalCogs += cogs;
    } else if (ret) {
      totalReturned += 1;
    }

    // By Product
    if (!byProduct[prodKey]) {
      byProduct[prodKey] = {
        produit: prod,
        orders: 0,
        delivered: 0,
        returned: 0,
        caLivre: 0,
        cogs: 0,
        adsSpendMad: 0,
        stockRemaining: getProdStock(prod)
      };
    }
    byProduct[prodKey].orders += 1;
    if (del) {
      byProduct[prodKey].delivered += 1;
      byProduct[prodKey].caLivre += price;
      byProduct[prodKey].cogs += cogs;
    } else if (ret) {
      byProduct[prodKey].returned += 1;
    }

    // By City
    const cityKey = normStr(city);
    if (!byCity[cityKey]) byCity[cityKey] = { ville: city, orders: 0, delivered: 0, returned: 0 };
    byCity[cityKey].orders += 1;
    if (del) byCity[cityKey].delivered += 1;
    else if (ret) byCity[cityKey].returned += 1;

    // By Carrier
    byCarrier[carrierKey].orders += 1;
    if (del) byCarrier[carrierKey].delivered += 1;
    else if (ret) byCarrier[carrierKey].returned += 1;

    // By Agent (orders)
    const agKey = normStr(agent);
    if (!byAgentOrders[agKey]) byAgentOrders[agKey] = { agent, orders: 0, delivered: 0, returned: 0 };
    byAgentOrders[agKey].orders += 1;
    if (del) byAgentOrders[agKey].delivered += 1;
    else if (ret) byAgentOrders[agKey].returned += 1;
  }

  // Recent 14-day sales velocity per variant (from allOrders so 7d period still gets good velocity)
  for (const o of allOrders) {
    if (isReturnedOrder(o)) continue;
    const dt = parseAnyDate(o?.date || o?.createdAt);
    if (dt && dt.getTime() < cutoff14Ms) continue;
    const pKey = normStr(getOrderProductName(o));
    const vKey = getOrderVariantKey(o);
    const key = `${pKey}||${vKey}`;
    sales14dByVariant[key] = (sales14dByVariant[key] || 0) + getOrderQty(o);
    sales14dByVariant[`${pKey}||*`] = (sales14dByVariant[`${pKey}||*`] || 0) + getOrderQty(o);
  }

  // Leads KPIs & by Agent
  let confirmedLeads = 0;
  let pendingOldLeads = 0;
  const reserveByProdVar = {};
  const byAgentLeads = {};

  for (const l of leads) {
    const conf = isConfirmedLead(l);
    if (conf) confirmedLeads += 1;

    const agName = String(l?.agent || 'Non assigné').trim() || 'Non assigné';
    const agKey = normStr(agName);
    if (!byAgentLeads[agKey]) byAgentLeads[agKey] = { agent: agName, leads: 0, confirmed: 0 };
    byAgentLeads[agKey].leads += 1;
    if (conf) byAgentLeads[agKey].confirmed += 1;

    if (isPendingLead(l)) {
      const dt = parseAnyDate(l?.date || l?.createdAt);
      if (dt && nowMs - dt.getTime() >= dayMs) {
        pendingOldLeads += 1;
      }
    }

    if (isReserveLead(l)) {
      const pk = normStr(l?.produit || '');
      const vk = normStr(l?.variante || '');
      const q = Number(l?.quantite || 1) || 1;
      reserveByProdVar[`${pk}||${vk}`] = (reserveByProdVar[`${pk}||${vk}`] || 0) + q;
    }
  }

  // Expenses & Meta Ads Spend
  let totalAdsSpendMad = 0;
  let totalOtherExpensesMad = 0;
  for (const e of expenses) {
    const amt = Number(e?.montant) || 0;
    const isAd = normStr(e?.type || '').includes('ads') || String(e?.id || '').startsWith('meta_');
    if (isAd) {
      totalAdsSpendMad += amt;
      const pk = normStr(e?.produit || '');
      if (pk && byProduct[pk]) {
        byProduct[pk].adsSpendMad += amt;
      } else if (pk) {
        const matchKey = Object.keys(byProduct).find(k => k && (k.includes(pk) || pk.includes(k)));
        if (matchKey) byProduct[matchKey].adsSpendMad += amt;
      }
    } else {
      totalOtherExpensesMad += amt;
    }
  }

  // Also include Meta campaign spend directly if expenses haven't captured it
  const metaCampaigns = Array.isArray(metaAdsData?.campaigns) ? metaAdsData.campaigns : [];
  const metaDailyRows = Array.isArray(metaAdsData?.dailyRows) ? metaAdsData.dailyRows : [];
  const campaignSpendMap = {};
  for (const r of metaDailyRows) {
    const dt = parseAnyDate(r?.date);
    if (dt && dt.getTime() < cutoffMs) continue;
    const id = r?.campaignId || r?.campaignName || 'unknown';
    if (!campaignSpendMap[id]) {
      campaignSpendMap[id] = {
        campaignId: r?.campaignId || '',
        campaignName: r?.campaignName || id,
        produit: r?.produit || 'Non assigné',
        spendMad: 0,
        results: 0
      };
    }
    campaignSpendMap[id].spendMad += Number(r?.spendMad) || 0;
    campaignSpendMap[id].results += Number(r?.results) || 0;
  }
  const campaignList = Object.values(campaignSpendMap).length > 0
    ? Object.values(campaignSpendMap)
    : metaCampaigns.map(c => ({
        campaignId: c.campaignId || '',
        campaignName: c.campaignName || c.name || 'Campagne',
        produit: c.produit || 'Non assigné',
        spendMad: Number(c.spendMad || c.spend || 0),
        results: Number(c.results || 0),
        status: c.status || ''
      }));

  // If no ADS expenses logged in Finances yet, reflect Meta spend in global estimate
  if (totalAdsSpendMad === 0 && campaignList.length > 0) {
    for (const c of campaignList) {
      const sp = Number(c.spendMad) || 0;
      totalAdsSpendMad += sp;
      const pk = normStr(c.produit || '');
      if (pk && pk !== 'non assigne') {
        const matchKey = Object.keys(byProduct).find(k => k && (k === pk || k.includes(pk) || pk.includes(k)));
        if (matchKey) byProduct[matchKey].adsSpendMad += sp;
      }
    }
  }

  // Average delivery fee estimate (assume 35 DH per delivered order if not configured)
  const avgDeliveryFee = Number(settings.defaultDeliveryFee || 35);
  const deliveryFeesEst = totalDelivered * avgDeliveryFee;
  const closedGlobal = totalDelivered + totalReturned;
  const deliveryRate = closedGlobal > 0 ? Math.round((totalDelivered / closedGlobal) * 100) : 0;
  const returnRate = closedGlobal > 0 ? Math.round((totalReturned / closedGlobal) * 100) : 0;
  const confirmationRate = leads.length > 0 ? Math.round((confirmedLeads / leads.length) * 100) : 0;
  const profitNetEst = Math.round(caLivre - totalCogs - totalAdsSpendMad - totalOtherExpensesMad - deliveryFeesEst);

  // Enrich product stats
  const productStats = Object.values(byProduct)
    .map(p => {
      const closed = p.delivered + p.returned;
      const pDeliveryRate = closed > 0 ? Math.round((p.delivered / closed) * 100) : 0;
      const pReturnRate = closed > 0 ? Math.round((p.returned / closed) * 100) : 0;
      const pFees = p.delivered * avgDeliveryFee;
      const profitNet = Math.round(p.caLivre - p.cogs - p.adsSpendMad - pFees);
      const roas = p.adsSpendMad > 0 ? Math.round((p.caLivre / p.adsSpendMad) * 100) / 100 : null;
      const cpaDelivered = p.delivered > 0 && p.adsSpendMad > 0 ? Math.round(p.adsSpendMad / p.delivered) : null;
      return {
        ...p,
        adsSpendMad: Math.round(p.adsSpendMad),
        caLivre: Math.round(p.caLivre),
        cogs: Math.round(p.cogs),
        deliveryRate: pDeliveryRate,
        returnRate: pReturnRate,
        profitNet,
        roas,
        cpaDelivered
      };
    })
    .sort((a, b) => b.orders - a.orders);

  // Enrich carrier stats
  const carrierStats = Object.values(byCarrier).map(c => {
    const closed = c.delivered + c.returned;
    return {
      ...c,
      closed,
      deliveryRate: closed > 0 ? Math.round((c.delivered / closed) * 100) : 0,
      returnRate: closed > 0 ? Math.round((c.returned / closed) * 100) : 0
    };
  });

  // Enrich city stats
  const cityStats = Object.values(byCity)
    .map(c => {
      const closed = c.delivered + c.returned;
      return {
        ...c,
        closed,
        deliveryRate: closed > 0 ? Math.round((c.delivered / closed) * 100) : 0,
        returnRate: closed > 0 ? Math.round((c.returned / closed) * 100) : 0
      };
    })
    .sort((a, b) => b.closed - a.closed);

  // Enrich agent stats
  const activeAgentNames = new Set(
    users.filter(u => u.role !== 'admin' && u.statut !== 'Inactif').map(u => normStr(u.nom || u.username))
  );
  const allAgentKeys = new Set([...Object.keys(byAgentLeads), ...Object.keys(byAgentOrders)]);
  const agentStats = [...allAgentKeys]
    .filter(k => k && k !== 'non assigne')
    .map(k => {
      const l = byAgentLeads[k] || { agent: byAgentOrders[k]?.agent || k, leads: 0, confirmed: 0 };
      const o = byAgentOrders[k] || { agent: l.agent, orders: 0, delivered: 0, returned: 0 };
      const closed = o.delivered + o.returned;
      return {
        agent: l.agent || o.agent,
        isActiveAgent: activeAgentNames.size === 0 || activeAgentNames.has(k),
        leads: l.leads,
        confirmed: l.confirmed,
        confirmRate: l.leads > 0 ? Math.round((l.confirmed / l.leads) * 100) : 0,
        orders: o.orders,
        delivered: o.delivered,
        returned: o.returned,
        deliveryRate: closed > 0 ? Math.round((o.delivered / closed) * 100) : 0
      };
    });

  // ─── BUILD ACTIONABLE DECISIONS ─────────────────────────────────────────
  const rawDecisions = [];
  const pushDecision = (d) => {
    const saved = decisionStates[d.id];
    rawDecisions.push({
      ...d,
      status: saved?.status || 'pending',
      updatedAt: saved?.updatedAt || null
    });
  };

  // 1) META ADS DECISIONS
  for (const camp of campaignList) {
    const spend = Math.round(Number(camp.spendMad) || 0);
    if (spend <= 0) continue;
    const prodName = camp.produit && camp.produit !== 'Non assigné' ? camp.produit : '';
    const pStat = prodName
      ? productStats.find(p => normStr(p.produit) === normStr(prodName) || normStr(p.produit).includes(normStr(prodName)) || normStr(prodName).includes(normStr(p.produit)))
      : null;
    const prodStock = prodName ? getProdStock(prodName) : null;
    const statusUpper = String(camp.status || '').toUpperCase();
    const isActiveCamp = !statusUpper || statusUpper === 'ACTIVE';

    // Campaign active on Out-of-Stock product
    if (isActiveCamp && prodName && prodStock !== null && prodStock <= 0) {
      pushDecision({
        id: `ads-oos-${slugify(camp.campaignId || camp.campaignName)}`,
        priority: 'critical',
        category: 'meta_ads',
        decisionType: 'PAUSE_OOS_AD',
        actionLabel: '⏸️ Mettre en pause Ads (Stock 0)',
        title: `Campagne "${camp.campaignName}" tourne sur ${prodName} en rupture !`,
        reason: `${spend} DH dépensés sur la période alors que le stock restant de ${prodName} est à 0.`,
        estimatedImpact: `Économie immédiate d'environ ${Math.round(spend / Math.max(1, days) * 7)} DH / semaine gaspillés.`,
        targetTab: 'meta_ads'
      });
      continue;
    }

    // Burning campaign (spend >= 150 DH with 0 delivered or CPA > 150 DH)
    const deliveredForCamp = pStat?.delivered || 0;
    const cpaEst = deliveredForCamp > 0 ? Math.round(spend / deliveredForCamp) : null;
    if (spend >= 150 && (deliveredForCamp === 0 || (cpaEst !== null && cpaEst > 150))) {
      pushDecision({
        id: `ads-burn-${slugify(camp.campaignId || camp.campaignName)}`,
        priority: 'critical',
        category: 'meta_ads',
        decisionType: 'STOP_OR_REDUCE_AD',
        actionLabel: '🛑 Couper / Réduire le budget',
        title: `"${camp.campaignName}" consomme trop sans rentabilité`,
        reason: deliveredForCamp === 0
          ? `${spend} DH dépensés avec 0 commande livrée${prodName ? ` (${prodName})` : ''}.`
          : `${spend} DH dépensés pour ${deliveredForCamp} livraison(s) → CPA Livré ≈ ${cpaEst} DH (> 150 DH).`,
        estimatedImpact: `Stopper la perte : jusqu'à ${Math.round(spend * 0.6)} DH économisables sur la prochaine période.`,
        targetTab: 'meta_ads'
      });
    } else if (pStat && pStat.roas !== null && pStat.roas >= 3 && (prodStock === null || prodStock > 5) && spend >= 50) {
      pushDecision({
        id: `ads-scale-${slugify(prodName)}`,
        priority: 'opportunity',
        category: 'meta_ads',
        decisionType: 'SCALE_AD',
        actionLabel: '🚀 Scaler le budget (+20%)',
        title: `${prodName} performant (ROAS ${pStat.roas}x) — prêt à scaler`,
        reason: `${pStat.delivered} livraisons, CA ${pStat.caLivre} DH pour ${pStat.adsSpendMad} DH d'Ads (Profit estimé: +${pStat.profitNet} DH).`,
        estimatedImpact: `Potentiel +${Math.round(Math.max(0, pStat.profitNet) * 0.2)} DH de profit net avec +20% de budget.`,
        targetTab: 'meta_ads'
      });
    }
  }

  // 2) STOCK & RUPTURE DECISIONS
  for (const item of inventory) {
    const prod = String(item?.produit || '').trim();
    const variant = String(item?.variante || '').trim();
    if (!prod) continue;
    const stockActuel = Number(item?.stockActuel ?? item?.stockRestant ?? item?.stockInitial ?? 0);
    const pk = normStr(prod);
    const vk = normStr(variant);
    const reserveQty = Number(item?.leadsReserve ?? reserveByProdVar[`${pk}||${vk}`] ?? 0);
    const sold14d = sales14dByVariant[`${pk}||${vk}`] || 0;
    const dailyVelocity = sold14d / 14;
    const daysLeft = dailyVelocity > 0 ? Math.floor(stockActuel / dailyVelocity) : null;
    const suggestedOrder = Math.max(10, Math.ceil(Math.max(dailyVelocity, 0.5) * 14 + reserveQty - Math.max(0, stockActuel)));

    if (stockActuel <= 0 && (reserveQty > 0 || sold14d > 0)) {
      pushDecision({
        id: `stock-oos-${slugify(`${prod}_${variant}`)}`,
        priority: 'critical',
        category: 'stock',
        decisionType: 'RESTOCK_NOW',
        actionLabel: `📦 Réapprovisionner d'urgence (+${suggestedOrder})`,
        title: `Rupture de stock : ${prod} ${variant}`.trim(),
        reason: `Stock actuel: ${stockActuel} | ${reserveQty} lead(s) en Réserve | ${sold14d} vente(s) sur 14j.`,
        estimatedImpact: reserveQty > 0
          ? `Débloquer ${reserveQty} lead(s) en attente (~${Math.round(reserveQty * (Number(item?.prixVente) || 0))} DH de CA potentiel).`
          : `Éviter de perdre les ventes quotidiennes (${dailyVelocity.toFixed(1)}/jour).`,
        targetTab: 'inventory'
      });
    } else if (stockActuel > 0 && ((daysLeft !== null && daysLeft <= 5) || stockActuel <= 3)) {
      pushDecision({
        id: `stock-low-${slugify(`${prod}_${variant}`)}`,
        priority: 'warning',
        category: 'stock',
        decisionType: 'RESTOCK_NOW',
        actionLabel: `📦 Commander +${suggestedOrder} unités`,
        title: `Stock bas : ${prod} ${variant}`.trim(),
        reason: `Il reste ${stockActuel} unité(s)${daysLeft !== null ? ` (~${daysLeft} jour(s) restant au rythme actuel de ${sold14d} ventes/14j)` : ''}${reserveQty > 0 ? `, dont ${reserveQty} réservé(s)` : ''}.`,
        estimatedImpact: `Éviter la rupture avant le réapprovisionnement.`,
        targetTab: 'inventory'
      });
    }
  }

  // 3) RETURNS DECISIONS (Unscanned carrier returns & Stuck RETURN_REQUESTED)
  const unscannedReturns = allOrders.filter(isUnscannedCarrierReturn);
  if (unscannedReturns.length > 0) {
    const val = Math.round(unscannedReturns.reduce((s, o) => s + getOrderPrice(o), 0));
    pushDecision({
      id: 'returns-unscanned-recu-client',
      priority: 'critical',
      category: 'returns',
      decisionType: 'SCAN_RETURNS',
      actionLabel: `✅ Scanner ${unscannedReturns.length} retour(s) reçu(s)`,
      title: `${unscannedReturns.length} colis marqués "Reçu par client" non scannés !`,
      reason: `Le transporteur indique un retour reçu mais vous ne l'avez pas encore scanné/confirmé pour réintégrer le stock.`,
      estimatedImpact: `Sécuriser ${unscannedReturns.length} pièce(s) (~${val} DH valeur commande) dans l'inventaire réel.`,
      targetTab: 'returns'
    });
  }

  const stuckReturns = allOrders.filter(o => {
    const d = getStuckReturnDays(o, nowMs);
    return d !== null && d >= 3;
  });
  if (stuckReturns.length > 0) {
    pushDecision({
      id: 'returns-stuck-requested-3d',
      priority: 'critical',
      category: 'returns',
      decisionType: 'FOLLOW_UP_RETURNS',
      actionLabel: `↩️ Relancer agence (${stuckReturns.length} colis)`,
      title: `${stuckReturns.length} colis bloqués en RETURN_REQUESTED (+3 jours)`,
      reason: `Ces retours sont demandés depuis plus de 3 jours sans livraison ni retour confirmé.`,
      estimatedImpact: `Récupérer le stock bloqué et limiter les pertes.`,
      targetTab: 'returns'
    });
  }

  // 4) CARRIER & CITY RETURN DECISIONS
  const maberr = carrierStats.find(c => c.name === 'Maberr');
  const forcelog = carrierStats.find(c => c.name === 'Forcelog');
  if (maberr && forcelog && maberr.closed >= 5 && forcelog.closed >= 5) {
    const diff = maberr.deliveryRate - forcelog.deliveryRate;
    if (Math.abs(diff) >= 15) {
      const best = diff > 0 ? maberr : forcelog;
      const worst = diff > 0 ? forcelog : maberr;
      pushDecision({
        id: `carrier-prefer-${slugify(best.name)}`,
        priority: 'opportunity',
        category: 'carriers',
        decisionType: 'SWITCH_CARRIER',
        actionLabel: `🚚 Prioriser ${best.name}`,
        title: `${best.name} livre beaucoup mieux que ${worst.name} (+${Math.abs(diff)} pts)`,
        reason: `${best.name}: ${best.deliveryRate}% livré (${best.delivered}/${best.closed}) vs ${worst.name}: ${worst.deliveryRate}% (${worst.delivered}/${worst.closed}).`,
        estimatedImpact: `Améliorer le taux de livraison global en routant plus de colis vers ${best.name}.`,
        targetTab: 'orders'
      });
    }
  }

  for (const city of cityStats) {
    if (city.closed >= 5 && city.returnRate >= 40) {
      pushDecision({
        id: `city-return-${slugify(city.ville)}`,
        priority: 'warning',
        category: 'carriers',
        decisionType: 'SWITCH_CARRIER',
        actionLabel: `🚚 Revoir transporteur / Confirmation (${city.ville})`,
        title: `Taux de retour élevé à ${city.ville} (${city.returnRate}%)`,
        reason: `${city.returned} retour(s) sur ${city.closed} commande(s) clôturées à ${city.ville}.`,
        estimatedImpact: `Renforcer la confirmation téléphonique ou tester l'autre transporteur sur ${city.ville}.`,
        targetTab: 'orders'
      });
    }
  }

  // 5) AGENTS & PENDING LEADS DECISIONS
  if (pendingOldLeads >= 3) {
    pushDecision({
      id: 'leads-pending-over-24h',
      priority: 'warning',
      category: 'agents',
      decisionType: 'CALL_PENDING_LEADS',
      actionLabel: `📞 Appeler ${pendingOldLeads} leads en attente`,
      title: `${pendingOldLeads} leads non confirmés depuis +24h`,
      reason: `Des leads chauds attendent un appel ou une relance depuis plus d'une journée.`,
      estimatedImpact: `Chaque lead rappelé vite augmente le taux de confirmation.`,
      targetTab: 'leads'
    });
  }

  for (const ag of agentStats) {
    if (ag.leads >= 5 && ag.confirmRate < 40) {
      pushDecision({
        id: `agent-confirm-${slugify(ag.agent)}`,
        priority: 'warning',
        category: 'agents',
        decisionType: 'COACH_AGENT',
        actionLabel: `🎧 Suivi & Coaching (${ag.agent})`,
        title: `Taux de confirmation bas pour ${ag.agent} (${ag.confirmRate}%)`,
        reason: `${ag.confirmed} confirmé(s) sur ${ag.leads} leads sur la période (${days}j).`,
        estimatedImpact: `Remonter vers 60% ajouterait ~${Math.round(ag.leads * 0.2)} commande(s).`,
        targetTab: 'team'
      });
    } else if (ag.delivered + ag.returned >= 5 && ag.deliveryRate < 50) {
      pushDecision({
        id: `agent-delivery-${slugify(ag.agent)}`,
        priority: 'warning',
        category: 'agents',
        decisionType: 'COACH_AGENT',
        actionLabel: `🎧 Vérifier qualité confirmation (${ag.agent})`,
        title: `Taux de livraison bas pour ${ag.agent} (${ag.deliveryRate}%)`,
        reason: `${ag.delivered} livrée(s) / ${ag.delivered + ag.returned} clôturées pour les commandes de ${ag.agent}.`,
        estimatedImpact: `Réduire les fausses confirmations et améliorer le net.`,
        targetTab: 'team'
      });
    }
  }

  // 6) FINANCE & SYSTEM DECISIONS
  for (const p of productStats) {
    if (p.profitNet < 0 && (p.orders >= 3 || p.adsSpendMad > 100)) {
      pushDecision({
        id: `finance-loss-${slugify(p.produit)}`,
        priority: 'critical',
        category: 'finance',
        decisionType: 'REVIEW_MARGIN',
        actionLabel: '💰 Revoir prix / réduire Ads',
        title: `Produit déficitaire : ${p.produit} (${p.profitNet} DH)`,
        reason: `CA Livré: ${p.caLivre} DH | Coût achat: ${p.cogs} DH | Ads: ${p.adsSpendMad} DH | Livraison est.: ${p.delivered * avgDeliveryFee} DH.`,
        estimatedImpact: `Corriger le prix, le CPA ou le taux de retour (${p.returnRate}%) pour redevenir rentable.`,
        targetTab: 'finance'
      });
    }
  }

  const tokenInfo = settings.metaTokenInfo || metaAdsData?.tokenInfo || null;
  if (tokenInfo && ['WARNING', 'CRITICAL', 'EXPIRED'].includes(tokenInfo.status)) {
    pushDecision({
      id: 'system-meta-token-expiring',
      priority: tokenInfo.status === 'WARNING' ? 'warning' : 'critical',
      category: 'system',
      decisionType: 'RENEW_TOKEN',
      actionLabel: '🔑 Renouveler Meta Token',
      title:
        tokenInfo.status === 'EXPIRED'
          ? 'Meta Ads Token expiré — Sync arrêté !'
          : `Meta Ads Token expire dans ${tokenInfo.daysRemaining} jour(s)`,
      reason: `Sans token valide, les dépenses Ads et paiements PAID ne se synchronisent plus automatiquement.`,
      estimatedImpact: `Garder Finances & ROI à jour automatiquement.`,
      targetTab: 'settings'
    });
  }

  // Sort: pending first -> priority (critical, warning, opportunity) -> category
  const prioRank = { critical: 0, warning: 1, opportunity: 2 };
  const statusRank = { pending: 0, applied: 1, ignored: 2 };
  const decisions = rawDecisions.sort((a, b) => {
    const sr = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
    if (sr !== 0) return sr;
    const pr = (prioRank[a.priority] ?? 9) - (prioRank[b.priority] ?? 9);
    if (pr !== 0) return pr;
    return String(a.category).localeCompare(String(b.category));
  });

  // Health Score (0-100)
  const pendingCritical = decisions.filter(d => d.status === 'pending' && d.priority === 'critical').length;
  const pendingWarning = decisions.filter(d => d.status === 'pending' && d.priority === 'warning').length;
  const pendingOpportunity = decisions.filter(d => d.status === 'pending' && d.priority === 'opportunity').length;
  const appliedCount = decisions.filter(d => d.status === 'applied').length;
  const ignoredCount = decisions.filter(d => d.status === 'ignored').length;

  const penalty = Math.min(48, pendingCritical * 12) + Math.min(25, pendingWarning * 5);
  const healthScore = Math.max(15, Math.min(100, 100 - penalty));

  return {
    analyzedAt: new Date().toISOString(),
    periodDays: days,
    healthScore,
    counts: {
      total: decisions.length,
      critical: pendingCritical,
      warning: pendingWarning,
      opportunity: pendingOpportunity,
      applied: appliedCount,
      ignored: ignoredCount
    },
    snapshot: {
      periodDays: days,
      kpis: {
        totalOrders: orders.length,
        deliveredOrders: totalDelivered,
        returnedOrders: totalReturned,
        deliveryRate,
        returnRate,
        caLivre: Math.round(caLivre),
        totalLeads: leads.length,
        confirmedLeads,
        confirmationRate,
        pendingOldLeads,
        adsSpendMad: Math.round(totalAdsSpendMad),
        otherExpensesMad: Math.round(totalOtherExpensesMad),
        estimatedDeliveryFeesMad: Math.round(deliveryFeesEst),
        profitNetEst,
        unscannedReturnsCount: unscannedReturns.length,
        stuckReturnsCount: stuckReturns.length
      },
      products: productStats.slice(0, 12),
      carriers: carrierStats,
      topCities: cityStats.slice(0, 10),
      agents: agentStats.slice(0, 10),
      lowStockCount: inventory.filter(i => Number(i?.stockActuel ?? i?.stockRestant ?? 0) <= 3).length
    },
    decisions
  };
}

// ─── LAYER 2: GEMINI AI (PLAN, CHAT, TEST, WHATSAPP DIGEST) ────────────────
function buildDeterministicFallbackBriefing(analysis, lang = 'darija') {
  const { healthScore, snapshot, decisions } = analysis;
  const k = snapshot.kpis;
  const pending = decisions.filter(d => d.status === 'pending').slice(0, 6);

  if (lang === 'fr') {
    const lines = [
      `## 📊 Résumé Exécutif (Mode Radar Local — Score: ${healthScore}/100)`,
      `Sur les **${snapshot.periodDays} derniers jours** : **${k.totalOrders} commandes** (${k.deliveredOrders} livrées • ${k.deliveryRate}% livraison • ${k.returnRate}% retour), **CA livré: ${k.caLivre} DH**, **Ads: ${k.adsSpendMad} DH**, **Profit net estimé: ${k.profitNetEst} DH**.`,
      '',
      `## 🎯 Décisions prioritaires à prendre aujourd'hui`
    ];
    if (pending.length === 0) {
      lines.push(`- ✅ Aucune alerte urgente détectée pour le moment. Continuez le suivi quotidien !`);
    } else {
      pending.forEach((d, idx) => {
        const icon = d.priority === 'critical' ? '🔴' : d.priority === 'warning' ? '🟠' : '🟢';
        lines.push(`${idx + 1}. ${icon} **${d.actionLabel}** — ${d.title}\n   - *Preuve:* ${d.reason}\n   - *Impact:* ${d.estimatedImpact}`);
      });
    }
    lines.push('', `> 💡 *Ajoutez votre clé API Gemini dans Paramètres → 🤖 Assistant AI pour activer l'analyse profonde et le chat interactif.*`);
    return lines.join('\n');
  }

  const lines = [
    `## 📊 الوضع العام (رادار محلي بدون API — النقطة: ${healthScore}/100)`,
    `فآخر **${snapshot.periodDays} يوم**: **${k.totalOrders} طلبية** (${k.deliveredOrders} تليفرات • نسبة التوصيل **${k.deliveryRate}%** • الروتور **${k.returnRate}%**)، **CA livré: ${k.caLivre} DH**، **Ads: ${k.adsSpendMad} DH**، **الربح الصافي التقديري: ${k.profitNetEst} DH**.`,
    '',
    `## 🎯 أهم القرارات اللي خاصك تاخد اليوم`
  ];
  if (pending.length === 0) {
    lines.push(`- ✅ حتى مشكل عاجل ما بان دابا. الخدمة غادية مزيان!`);
  } else {
    pending.forEach((d, idx) => {
      const icon = d.priority === 'critical' ? '🔴' : d.priority === 'warning' ? '🟠' : '🟢';
      lines.push(`${idx + 1}. ${icon} **${d.actionLabel}** — ${d.title}\n   - *السبب:* ${d.reason}\n   - *الأثر:* ${d.estimatedImpact}`);
    });
  }
  lines.push('', `> 💡 *زيد مفتاح Gemini API فـ Paramètres باش يولي يعطيك تحليل عميق وشات ذكي بالدارجة.*`);
  return lines.join('\n');
}

function buildAdvisorSystemInstruction(analysis, lang = 'darija') {
  const compact = {
    periodDays: analysis.periodDays,
    healthScore: analysis.healthScore,
    kpis: analysis.snapshot.kpis,
    products: analysis.snapshot.products.slice(0, 8),
    carriers: analysis.snapshot.carriers,
    topCities: analysis.snapshot.topCities.slice(0, 8),
    agents: analysis.snapshot.agents.slice(0, 8),
    pendingDecisions: analysis.decisions.filter(d => d.status === 'pending').slice(0, 15).map(d => ({
      priority: d.priority,
      actionLabel: d.actionLabel,
      title: d.title,
      reason: d.reason,
      estimatedImpact: d.estimatedImpact
    }))
  };

  const langRule = lang === 'fr'
    ? 'Réponds en Français professionnel, clair, direct et orienté décisions concrètes.'
    : 'جاوب بالدارجة المغربية الواضحة والمختصرة (مع مصطلحات الـ E-commerce بالفرنسية بحال CPA, ROAS, Livraison, Stock, Ads, Retour) بشكل عملي ومباشر.';

  return [
    `Tu es le Directeur des Opérations IA (AI COO) de ECO_SYSTEM PRO, une plateforme e-commerce COD au Maroc (Maberr & Forcelog + Meta Ads).`,
    langRule,
    `Règles strictes:`,
    `- Base-toi UNIQUEMENT sur les chiffres réels ci-dessous. N'invente jamais de chiffres.`,
    `- Donne toujours des DÉCISIONS concrètes (quoi couper, quoi scaler, combien commander, quel transporteur/ville surveiller, quelle agent coacher).`,
    `- Sois concis, structuré avec des titres et des listes numérotées.`,
    ``,
    `DONNÉES EN TEMPS RÉEL (JSON):`,
    JSON.stringify(compact)
  ].join('\n');
}

async function generateDailyBriefing(db, { periodDays = 30, lang = 'darija' } = {}) {
  const settings = db.getSettings() || {};
  const analysis = analyzeBusiness(db, { periodDays });
  const client = await getGeminiClient(settings);

  if (!client) {
    const text = buildDeterministicFallbackBriefing(analysis, lang);
    const briefing = {
      text,
      generatedAt: new Date().toISOString(),
      lang,
      periodDays: analysis.periodDays,
      aiPowered: false,
      needsApiKey: true,
      model: 'local-radar'
    };
    db.updateSettings({ aiLastBriefing: briefing });
    return { success: true, ...briefing };
  }

  const prompt = lang === 'fr'
    ? `Prépare mon Plan d'Action & Décisions du Jour structuré exactement en 4 sections courtes:
1. **Résumé Exécutif** (2-3 lignes avec les chiffres clés)
2. **🎯 Décisions prioritaires à prendre maintenant** (top 5 numérotées, action concrète + chiffre)
3. **⚠️ Angles morts / risques que je pourrais rater**
4. **🚀 Opportunités pour augmenter le profit net**`
    : `وجد ليا خطة العمل والقرارات ديال اليوم منظمة فـ 4 أقسام واضحة ومختصرة:
1. **الوضع العام** (2 أو 3 سطور بالأرقام المهمة)
2. **🎯 أهم القرارات اللي خاصني ناخد دابا** (من 1 حتى لـ 5 مرتبين بالأولوية، كل قرار عملي ومبني على رقم)
3. **⚠️ حوايج ممكن ما رديتش ليها البال (مخاطر)**
4. **🚀 فرص باش نزيدو الربح الصافي**`;

  const interaction = await client.interactions.create({
    model: DEFAULT_GEMINI_MODEL,
    system_instruction: buildAdvisorSystemInstruction(analysis, lang),
    input: prompt
  });

  const text = String(interaction?.output_text || '').trim() || buildDeterministicFallbackBriefing(analysis, lang);
  const briefing = {
    text,
    generatedAt: new Date().toISOString(),
    lang,
    periodDays: analysis.periodDays,
    aiPowered: true,
    needsApiKey: false,
    model: DEFAULT_GEMINI_MODEL
  };
  db.updateSettings({ aiLastBriefing: briefing });
  return { success: true, ...briefing };
}

async function chatWithAdvisor(db, { message, previousInteractionId, periodDays = 30, lang = 'darija' } = {}) {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) {
    return { success: false, message: 'Message vide.' };
  }

  const settings = db.getSettings() || {};
  const client = await getGeminiClient(settings);
  if (!client) {
    return {
      success: false,
      needsApiKey: true,
      message: 'Clé API Gemini non configurée. Ajoutez-la dans Paramètres → 🤖 Assistant AI (Gemini) pour activer le chat interactif.'
    };
  }

  const analysis = analyzeBusiness(db, { periodDays });
  const payload = {
    model: DEFAULT_GEMINI_MODEL,
    system_instruction: buildAdvisorSystemInstruction(analysis, lang),
    input: cleanMsg
  };
  if (previousInteractionId) {
    payload.previous_interaction_id = previousInteractionId;
  }

  const interaction = await client.interactions.create(payload);
  return {
    success: true,
    reply: String(interaction?.output_text || '').trim() || 'Aucune réponse générée.',
    interactionId: interaction?.id || null,
    model: DEFAULT_GEMINI_MODEL
  };
}

async function testGeminiConnection(apiKeyOrSettings) {
  const started = Date.now();
  const apiKey = resolveGeminiApiKey(apiKeyOrSettings);
  if (!apiKey) {
    return { success: false, message: 'Clé API Gemini manquante.' };
  }
  try {
    const client = await getGeminiClient(apiKey);
    const interaction = await client.interactions.create({
      model: DEFAULT_GEMINI_MODEL,
      input: 'Reply with OK only.',
      store: false
    });
    return {
      success: true,
      model: DEFAULT_GEMINI_MODEL,
      latencyMs: Date.now() - started,
      reply: String(interaction?.output_text || 'OK').trim(),
      message: `Connexion Gemini réussie (${DEFAULT_GEMINI_MODEL}) en ${Date.now() - started}ms !`
    };
  } catch (err) {
    return {
      success: false,
      model: DEFAULT_GEMINI_MODEL,
      message: err?.message || 'Erreur lors du test Gemini API.'
    };
  }
}

async function sendAiWhatsAppDigest(db, whatsappService, { mode = 'daily', onlyIds = null } = {}) {
  const settings = db.getSettings() || {};
  const phonesRaw = String(settings.dailyReportPhones || '').trim();
  if (!phonesRaw) {
    return { success: false, message: 'Aucun numéro WhatsApp configuré (dailyReportPhones).' };
  }

  const analysis = analyzeBusiness(db, { periodDays: 30 });
  const k = analysis.snapshot.kpis;
  let pending = analysis.decisions.filter(d => d.status === 'pending');
  if (Array.isArray(onlyIds) && onlyIds.length > 0) {
    pending = pending.filter(d => onlyIds.includes(d.id));
  }
  if (mode === 'critical') {
    pending = pending.filter(d => d.priority === 'critical');
  }
  if (mode === 'critical' && pending.length === 0) {
    return { success: true, sentCount: 0, message: 'Aucune nouvelle alerte critique.' };
  }

  const header = mode === 'critical'
    ? `🚨 *تنبيه عاجل — AI Advisor*`
    : `🤖 *خطة القرارات اليومية — AI Advisor*\n📊 صحة البيزنس: *${analysis.healthScore}/100*\n💰 CA Livré (30j): *${k.caLivre} DH* | Profit Est.: *${k.profitNetEst} DH*`;

  const lines = [header, ''];
  const top = pending.slice(0, 6);
  if (top.length === 0) {
    lines.push('✅ حتى قرار عاجل اليوم — كلشي مزيان!');
  } else {
    top.forEach((d, i) => {
      const icon = d.priority === 'critical' ? '🔴' : d.priority === 'warning' ? '🟠' : '🟢';
      lines.push(`${i + 1}. ${icon} *${d.actionLabel}*\n   ${d.title}\n   _${d.reason}_`);
    });
  }

  const msg = lines.join('\n');
  const phones = phonesRaw.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  let sentCount = 0;
  for (const phone of phones) {
    try {
      const waRes = await whatsappService.sendMessage(phone, msg, settings);
      if (waRes?.success) sentCount++;
    } catch (e) {
      console.error('AI WhatsApp digest error:', e.message);
    }
  }

  return {
    success: sentCount > 0,
    sentCount,
    totalPhones: phones.length,
    message: sentCount > 0
      ? `Digest AI envoyé à ${sentCount}/${phones.length} numéro(s) WhatsApp.`
      : 'Échec de l\'envoi WhatsApp (vérifiez la connexion WhatsApp Gateway).'
  };
}

module.exports = {
  DEFAULT_GEMINI_MODEL,
  resolveGeminiApiKey,
  analyzeBusiness,
  generateDailyBriefing,
  chatWithAdvisor,
  testGeminiConnection,
  sendAiWhatsAppDigest
};

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

function normalizeAdAccountIds(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(/[\s,;]+/);
  return [...new Set(
    list
      .map(s => String(s || '').trim())
      .filter(Boolean)
      .map(id => (id.startsWith('act_') ? id : `act_${id.replace(/^act_?/i, '')}`))
  )];
}

function getCurrencyRate(currency, settings = {}) {
  const c = String(currency || 'MAD').toUpperCase();
  if (c === 'MAD') return 1;
  if (c === 'USD') return Number(settings.metaUsdRate) || 10;
  if (c === 'EUR') return Number(settings.metaEurRate) || 10.8;
  return 1;
}

function extractResultsFromActions(actions = []) {
  if (!Array.isArray(actions) || actions.length === 0) return { results: 0, resultType: '' };
  // Priority order for Moroccan COD campaigns (Leads, Pixel Leads, Messages, Purchases)
  const priority = [
    { key: 'lead', label: 'Leads' },
    { key: 'offsite_conversion.fb_pixel_lead', label: 'Leads Pixel' },
    { key: 'onsite_conversion.lead_grouped', label: 'Leads Formulaire' },
    { key: 'offsite_conversion.fb_pixel_purchase', label: 'Achats Pixel' },
    { key: 'purchase', label: 'Achats' },
    { key: 'onsite_conversion.messaging_conversation_started_7d', label: 'Messages' },
    { key: 'onsite_conversion.total_messaging_connection', label: 'Messages' },
  ];
  for (const p of priority) {
    const found = actions.find(a => a.action_type === p.key);
    if (found && Number(found.value) > 0) {
      return { results: Number(found.value), resultType: p.label };
    }
  }
  return { results: 0, resultType: '' };
}

function autoMatchProduct(campaignName, campaignId, productNames = [], manualMap = {}) {
  if (manualMap && manualMap[campaignId]) {
    return manualMap[campaignId];
  }
  const cleanCamp = String(campaignName || '').toLowerCase();
  const compactCamp = cleanCamp.replace(/[\s_-]+/g, '');
  if (!cleanCamp) return 'Non assigné';

  // Sort longest product names first to avoid partial match collisions
  const sorted = [...new Set(productNames.filter(Boolean))]
    .sort((a, b) => b.length - a.length);

  for (const prod of sorted) {
    const cleanProd = String(prod).trim().toLowerCase();
    const compactProd = cleanProd.replace(/[\s_-]+/g, '');
    if (cleanProd.length >= 2 && (cleanCamp.includes(cleanProd) || (compactProd.length >= 3 && compactCamp.includes(compactProd)))) {
      return prod;
    }
  }
  return 'Non assigné';
}

async function graphGet(pathWithQuery, accessToken) {
  const sep = pathWithQuery.includes('?') ? '&' : '?';
  const url = `${GRAPH_BASE}/${pathWithQuery}${sep}access_token=${encodeURIComponent(accessToken)}`;
  const res = await fetch(url, { method: 'GET' });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const errMsg = json.error?.message || `HTTP ${res.status}`;
    const errCode = json.error?.code ? ` (code ${json.error.code})` : '';
    throw new Error(`${errMsg}${errCode}`);
  }
  return json;
}

async function checkTokenStatus(settings = {}) {
  const token = String(settings.metaAccessToken || '').trim();
  if (!token) {
    return {
      configured: false,
      valid: false,
      status: 'MISSING',
      daysRemaining: null,
      expiresAt: null,
      message: 'Aucun token Meta configuré'
    };
  }

  try {
    const res = await fetch(
      `${GRAPH_BASE}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(token)}`
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error || !json.data) {
      const code = json.error?.code;
      const msg = json.error?.message || `HTTP ${res.status}`;
      return {
        configured: true,
        valid: false,
        status: code === 190 ? 'EXPIRED' : 'INVALID',
        daysRemaining: 0,
        expiresAt: null,
        message: msg,
        checkedAt: new Date().toISOString()
      };
    }

    const d = json.data;
    const isValid = Boolean(d.is_valid);
    const expSec = Number(d.expires_at) || 0;
    const isNeverExpiring = isValid && expSec === 0;
    const nowSec = Math.floor(Date.now() / 1000);
    const daysRemaining = isNeverExpiring
      ? 9999
      : (expSec > 0 ? Math.max(0, Math.ceil((expSec - nowSec) / 86400)) : 0);
    const expiresAt = expSec > 0 ? new Date(expSec * 1000).toISOString() : null;

    let status = 'OK';
    if (!isValid || (!isNeverExpiring && expSec > 0 && expSec <= nowSec)) status = 'EXPIRED';
    else if (!isNeverExpiring && daysRemaining <= 2) status = 'CRITICAL';
    else if (!isNeverExpiring && daysRemaining <= 7) status = 'WARNING';

    return {
      configured: true,
      valid: isValid && status !== 'EXPIRED',
      isNeverExpiring,
      status,
      daysRemaining,
      expiresAt,
      appName: d.application || '',
      appId: d.app_id || '',
      scopes: Array.isArray(d.scopes) ? d.scopes : [],
      checkedAt: new Date().toISOString()
    };
  } catch (e) {
    return {
      configured: true,
      valid: false,
      status: 'ERROR',
      daysRemaining: null,
      expiresAt: null,
      message: e.message,
      checkedAt: new Date().toISOString()
    };
  }
}

async function testConnection(settings = {}) {
  const token = String(settings.metaAccessToken || '').trim();
  const accountIds = normalizeAdAccountIds(settings.metaAdAccountIds);

  if (!token) {
    return { success: false, message: 'Access Token Meta manquant.' };
  }
  if (accountIds.length === 0) {
    return { success: false, message: 'Veuillez renseigner au moins un Ad Account ID (ex: 1234567890).' };
  }

  const accounts = [];
  const errors = [];

  for (const actId of accountIds) {
    try {
      const data = await graphGet(
        `${actId}?fields=id,name,currency,account_status,balance,amount_spent,spend_cap`,
        token
      );
      const currency = data.currency || 'MAD';
      const rate = getCurrencyRate(currency, settings);
      // Meta returns balance & amount_spent in account minor units (cents / centimes)
      const balanceNative = (Number(data.balance) || 0) / 100;
      const amountSpentNative = (Number(data.amount_spent) || 0) / 100;
      const statusMap = {
        1: 'ACTIVE',
        2: 'DISABLED',
        3: 'UNSETTLED',
        7: 'PENDING_RISK_REVIEW',
        8: 'PENDING_SETTLEMENT',
        9: 'IN_GRACE_PERIOD',
        100: 'PENDING_CLOSURE',
        101: 'CLOSED'
      };
      accounts.push({
        id: data.id || actId,
        name: data.name || actId,
        currency,
        rateToMad: rate,
        status: statusMap[data.account_status] || String(data.account_status || 'UNKNOWN'),
        balanceNative: Math.round(balanceNative * 100) / 100,
        balanceMad: Math.round(balanceNative * rate * 100) / 100,
        amountSpentNative: Math.round(amountSpentNative * 100) / 100,
        amountSpentMad: Math.round(amountSpentNative * rate * 100) / 100,
      });
    } catch (e) {
      errors.push(`${actId}: ${e.message}`);
    }
  }

  if (accounts.length === 0) {
    return {
      success: false,
      message: `Échec connexion Meta Ads : ${errors.join(' | ')}`,
      errors
    };
  }

  const tokenInfo = await checkTokenStatus(settings);

  return {
    success: true,
    message: `Connecté à ${accounts.length} compte(s) Meta Ads : ${accounts.map(a => `${a.name} (${a.currency})`).join(', ')}`,
    accounts,
    tokenInfo,
    errors
  };
}

function getDateRange(days = 30, since, until) {
  const fmt = (d) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
  const end = until ? new Date(until) : new Date();
  const start = since ? new Date(since) : new Date(end.getTime() - (Math.max(1, Number(days) || 30) - 1) * 86400000);
  return { since: fmt(start), until: fmt(end) };
}

async function fetchMetaAdsData(settings = {}, options = {}, productNames = []) {
  const token = String(settings.metaAccessToken || '').trim();
  const accountIds = normalizeAdAccountIds(settings.metaAdAccountIds);
  if (!token || accountIds.length === 0) {
    return { success: false, message: 'Token Meta ou Ad Account ID non configuré.' };
  }

  const range = getDateRange(options.days || 30, options.since, options.until);
  const manualMap = settings.metaCampaignProductMap || {};

  const accounts = [];
  const dailyRows = [];
  const paidPayments = [];
  const campaignMetaMap = {};
  const errors = [];

  for (const actId of accountIds) {
    try {
      // 1. Account info, card & unpaid balance
      const accInfo = await graphGet(
        `${actId}?fields=id,name,currency,account_status,balance,amount_spent,funding_source_details`,
        token
      );
      const currency = accInfo.currency || 'MAD';
      const rate = getCurrencyRate(currency, settings);
      const balanceNative = (Number(accInfo.balance) || 0) / 100;
      const amountSpentNative = (Number(accInfo.amount_spent) || 0) / 100;
      const paymentMethod = accInfo.funding_source_details?.display_string || '';

      accounts.push({
        id: accInfo.id || actId,
        name: accInfo.name || actId,
        currency,
        rateToMad: rate,
        status: accInfo.account_status === 1 ? 'ACTIVE' : String(accInfo.account_status),
        paymentMethod,
        balanceNative: Math.round(balanceNative * 100) / 100,
        balanceMad: Math.round(balanceNative * rate * 100) / 100,
        amountSpentNative: Math.round(amountSpentNative * 100) / 100,
        amountSpentMad: Math.round(amountSpentNative * rate * 100) / 100,
      });

      // 1b. Fetch ONLY PAID billing charges (event_type === 'ad_account_billing_charge')
      try {
        const sinceUnix = Math.floor(new Date(`${range.since}T00:00:00Z`).getTime() / 1000);
        let nextActPath = `${actId}/activities?limit=100&since=${sinceUnix}&fields=event_type,event_time,extra_data,object_name,translated_event_type`;
        let actPages = 0;
        const seenTx = new Set();

        while (nextActPath && actPages < 5) {
          actPages++;
          const actRes = nextActPath.startsWith('http')
            ? await (await fetch(nextActPath)).json()
            : await graphGet(nextActPath, token);

          if (actRes.error) break;

          for (const ev of actRes.data || []) {
            // STRICTLY PAID charges only (ignore ad_account_billing_charge_failed, refunds, etc.)
            if (ev.event_type !== 'ad_account_billing_charge') continue;

            let extra = {};
            try { extra = JSON.parse(ev.extra_data || '{}'); } catch {}
            const amountNative = (Number(extra.new_value) || 0) / 100;
            if (amountNative <= 0) continue;

            const txCurrency = extra.currency || currency;
            const txRate = getCurrencyRate(txCurrency, settings);
            const amountMad = Math.round(amountNative * txRate * 100) / 100;
            const txId = String(extra.transaction_id || `${actId}_${ev.event_time}_${extra.new_value}`).replace(/[^a-zA-Z0-9_-]/g, '');
            if (seenTx.has(txId)) continue;
            seenTx.add(txId);

            const evDate = ev.event_time
              ? new Date(ev.event_time).toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' })
              : range.until;

            paidPayments.push({
              id: `meta_pay_${txId}`,
              transactionId: String(extra.transaction_id || txId),
              date: evDate,
              eventTime: ev.event_time || '',
              accountId: actId,
              accountName: accInfo.name || actId,
              paymentMethod,
              status: 'PAID',
              currency: txCurrency,
              amountNative: Math.round(amountNative * 100) / 100,
              amountMad
            });
          }

          nextActPath = actRes.paging?.next || null;
        }
      } catch (e) {
        console.warn(`⚠️ [Meta Ads] Billing activities warning for ${actId}:`, e.message);
      }

      // 2. Campaigns list (for status & daily budget)
      try {
        const campsRes = await graphGet(
          `${actId}/campaigns?fields=id,name,status,effective_status,daily_budget,lifetime_budget,objective&limit=200`,
          token
        );
        for (const c of campsRes.data || []) {
          campaignMetaMap[c.id] = {
            id: c.id,
            name: c.name,
            accountId: actId,
            accountName: accInfo.name || actId,
            currency,
            rateToMad: rate,
            status: c.effective_status || c.status || 'UNKNOWN',
            dailyBudgetMad: c.daily_budget ? Math.round(((Number(c.daily_budget) / 100) * rate) * 100) / 100 : 0,
            objective: c.objective || ''
          };
        }
      } catch (e) {
        console.warn(`⚠️ [Meta Ads] Campaigns list warning for ${actId}:`, e.message);
      }

      // 3. Daily insights per campaign (paginated up to 500 rows)
      const timeRangeParam = encodeURIComponent(JSON.stringify({ since: range.since, until: range.until }));
      let nextPath = `${actId}/insights?level=campaign&time_increment=1&time_range=${timeRangeParam}&fields=campaign_id,campaign_name,spend,impressions,clicks,cpc,cpm,ctr,actions&limit=250`;

      let pages = 0;
      while (nextPath && pages < 5) {
        pages++;
        const insightsRes = nextPath.startsWith('http')
          ? await (await fetch(nextPath)).json()
          : await graphGet(nextPath, token);

        if (insightsRes.error) {
          throw new Error(insightsRes.error.message || 'Insights API error');
        }

        for (const row of insightsRes.data || []) {
          const spendNative = Number(row.spend) || 0;
          if (spendNative <= 0 && (Number(row.impressions) || 0) <= 0) continue;

          const spendMad = Math.round(spendNative * rate * 100) / 100;
          const impressions = Number(row.impressions) || 0;
          const clicks = Number(row.clicks) || 0;
          const { results, resultType } = extractResultsFromActions(row.actions);
          const campaignId = String(row.campaign_id || '');
          const campaignName = String(row.campaign_name || campaignMetaMap[campaignId]?.name || 'Campagne Meta');
          const produit = autoMatchProduct(campaignName, campaignId, productNames, manualMap);

          dailyRows.push({
            id: `meta_${row.date_start}_${campaignId}`,
            date: row.date_start,
            accountId: actId,
            accountName: accInfo.name || actId,
            campaignId,
            campaignName,
            status: campaignMetaMap[campaignId]?.status || 'UNKNOWN',
            produit,
            currency,
            spendNative: Math.round(spendNative * 100) / 100,
            spendMad,
            impressions,
            clicks,
            results,
            resultType,
            cplMad: results > 0 ? Math.round((spendMad / results) * 100) / 100 : 0
          });
        }

        nextPath = insightsRes.paging?.next || null;
      }
    } catch (e) {
      errors.push(`${actId}: ${e.message}`);
    }
  }

  if (accounts.length === 0) {
    return { success: false, message: `Erreur Meta Ads : ${errors.join(' | ')}`, errors };
  }

  // Build campaign summary map (including active campaigns with 0 spend in range)
  const campaignsMap = {};
  for (const c of Object.values(campaignMetaMap)) {
    campaignsMap[c.id] = {
      campaignId: c.id,
      campaignName: c.name,
      accountId: c.accountId,
      accountName: c.accountName,
      status: c.status,
      dailyBudgetMad: c.dailyBudgetMad,
      produit: autoMatchProduct(c.name, c.id, productNames, manualMap),
      spendMad: 0,
      spendNative: 0,
      currency: c.currency,
      impressions: 0,
      clicks: 0,
      results: 0,
      resultType: ''
    };
  }

  for (const r of dailyRows) {
    if (!campaignsMap[r.campaignId]) {
      campaignsMap[r.campaignId] = {
        campaignId: r.campaignId,
        campaignName: r.campaignName,
        accountId: r.accountId,
        accountName: r.accountName,
        status: r.status,
        dailyBudgetMad: 0,
        produit: r.produit,
        spendMad: 0,
        spendNative: 0,
        currency: r.currency,
        impressions: 0,
        clicks: 0,
        results: 0,
        resultType: r.resultType
      };
    }
    const c = campaignsMap[r.campaignId];
    c.spendMad = Math.round((c.spendMad + r.spendMad) * 100) / 100;
    c.spendNative = Math.round((c.spendNative + r.spendNative) * 100) / 100;
    c.impressions += r.impressions;
    c.clicks += r.clicks;
    c.results += r.results;
    if (r.resultType && !c.resultType) c.resultType = r.resultType;
  }

  const campaigns = Object.values(campaignsMap)
    .map(c => ({
      ...c,
      cplMad: c.results > 0 ? Math.round((c.spendMad / c.results) * 100) / 100 : 0
    }))
    .sort((a, b) => b.spendMad - a.spendMad);

  paidPayments.sort((a, b) => String(b.eventTime || b.date).localeCompare(String(a.eventTime || a.date)));
  const tokenInfo = await checkTokenStatus(settings);

  return {
    success: true,
    syncedAt: new Date().toISOString(),
    range,
    accounts,
    campaigns,
    dailyRows,
    paidPayments,
    tokenInfo,
    errors
  };
}

module.exports = {
  normalizeAdAccountIds,
  autoMatchProduct,
  checkTokenStatus,
  testConnection,
  fetchMetaAdsData
};

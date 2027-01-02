// ─── 📣 META ADS MARKETING API ROUTES ───────────────────────────────────────
function splitPaidPaymentByProduct(pay, prevPayDate, dailyRows = []) {
  const accountRows = dailyRows.filter(r => !pay.accountId || r.accountId === pay.accountId);
  const payDate = String(pay.date || '');

  // 1. Primary window: spend between prevPayDate and payDate (inclusive)
  let windowRows = accountRows.filter(r => {
    const d = String(r.date || '');
    if (!d) return false;
    if (prevPayDate) return d >= prevPayDate && d <= payDate;
    const start14 = new Date(new Date(`${payDate}T00:00:00Z`).getTime() - 14 * 86400000).toISOString().split('T')[0];
    return d >= start14 && d <= payDate;
  });

  // 2. Fallback: look back 7 days if exact window had 0 spend
  if (windowRows.length === 0 && payDate) {
    const start7 = new Date(new Date(`${payDate}T00:00:00Z`).getTime() - 7 * 86400000).toISOString().split('T')[0];
    windowRows = accountRows.filter(r => String(r.date || '') >= start7 && String(r.date || '') <= payDate);
  }

  // 3. Fallback: use all account spend in range
  if (windowRows.length === 0) windowRows = accountRows;

  const byProd = {};
  let totalWindowSpend = 0;
  for (const r of windowRows) {
    const sp = Number(r.spendMad) || 0;
    if (sp <= 0) continue;
    const prod = (r.produit && r.produit !== 'Non assigné') ? r.produit : 'Non assigné';
    byProd[prod] = (byProd[prod] || 0) + sp;
    totalWindowSpend += sp;
  }

  const entries = Object.entries(byProd).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0 || totalWindowSpend <= 0) {
    return [{ produit: 'Général', sharePct: 100, amountMad: pay.amountMad }];
  }

  const splits = [];
  let allocated = 0;
  for (let i = 0; i < entries.length; i++) {
    const [produit, sp] = entries[i];
    const ratio = sp / totalWindowSpend;
    const sharePct = Math.round(ratio * 100);
    const amountMad = Math.round(pay.amountMad * ratio * 100) / 100;
    allocated = Math.round((allocated + amountMad) * 100) / 100;
    splits.push({ produit, sharePct, amountMad });
  }
  const diff = Math.round((pay.amountMad - allocated) * 100) / 100;
  if (Math.abs(diff) > 0 && splits.length > 0) {
    splits[0].amountMad = Math.round((splits[0].amountMad + diff) * 100) / 100;
  }
  return splits.filter(s => s.amountMad > 0);
}

function registerMetaAdsRoutes(app, { db, metaAdsService, whatsappService, requireAdmin }) {
  async function checkMetaTokenAndNotify(prefetchedTokenInfo = null) {
    const settings = db.getSettings();
    const token = String(settings.metaAccessToken || '').trim();
    if (!token) return null;

    const tokenInfo = prefetchedTokenInfo || await metaAdsService.checkTokenStatus(settings);
    if (tokenInfo) {
      db.updateSettings({ metaTokenInfo: tokenInfo });
    }

    if (!tokenInfo || !['WARNING', 'CRITICAL', 'EXPIRED'].includes(tokenInfo.status)) {
      return tokenInfo;
    }

    const phonesRaw = String(settings.dailyReportPhones || '').trim();
    if (!phonesRaw) return tokenInfo;

    const fingerprint = token.slice(-16);
    const sentState = settings.metaTokenAlertsSent?.fingerprint === fingerprint
      ? { ...settings.metaTokenAlertsSent }
      : { fingerprint, sent7d: false, sent2d: false, sentExpired: false };

    let alertKey = null;
    let alertMsg = '';
    const expDateFr = tokenInfo.expiresAt
      ? new Date(tokenInfo.expiresAt).toLocaleDateString('fr-FR', { timeZone: 'Africa/Casablanca' })
      : 'bientôt';

    if (tokenInfo.status === 'EXPIRED' && !sentState.sentExpired) {
      alertKey = 'sentExpired';
      alertMsg =
        `🔴 *تنبيه مهم — Meta Ads Token سالا!*\n\n` +
        `الـ Token ديال Meta Ads (${tokenInfo.appName || 'ECO_SYSTEM'}) سالا ووقف Sync الأوتوماتيكي ديال المصاريف.\n\n` +
        `🔄 *باش تجدّدو فـ 30 ثانية:*\n` +
        `1. دخل لـ https://developers.facebook.com/apps/\n` +
        `2. Marketing API → Tools → علم على ads_read → Get Token\n` +
        `3. لصقو فـ Paramètres → 📣 Meta Ads API ودير Enregistrer.`;
    } else if (tokenInfo.status === 'CRITICAL' && !sentState.sent2d) {
      alertKey = 'sent2d';
      alertMsg =
        `🚨 *تنبيه — Meta Ads Token باقي ليه ${tokenInfo.daysRemaining} يوم فقط!*\n\n` +
        `غيسالي نهار *${expDateFr}*.\n` +
        `جدّدو من دابا باش ما يتوقفش Sync ديال المصاريف فـ Finances:\n` +
        `👉 https://developers.facebook.com/apps/ (Marketing API → Tools → Get Token)`;
    } else if (tokenInfo.status === 'WARNING' && !sentState.sent7d) {
      alertKey = 'sent7d';
      alertMsg =
        `⚠️ *تذكير — Meta Ads Token قرب يسالي*\n\n` +
        `باقي ليه *${tokenInfo.daysRemaining} أيام* (غيسالي نهار *${expDateFr}*).\n` +
        `ملي تلقى دقيقة، جدّدو من Marketing API → Tools وحطو فـ Paramètres → 📣 Meta Ads API.`;
    }

    if (alertKey && alertMsg) {
      const phones = phonesRaw.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
      let anySent = false;
      for (const phone of phones) {
        try {
          const waRes = await whatsappService.sendMessage(phone, alertMsg, settings);
          if (waRes?.success) anySent = true;
        } catch (e) {
          console.error('Meta token WA alert error:', e.message);
        }
      }
      if (anySent) {
        sentState[alertKey] = true;
        db.updateSettings({ metaTokenAlertsSent: sentState });
        db.logAction('META_TOKEN_ALERT', `Alerte WhatsApp envoyée (${tokenInfo.status}, ${tokenInfo.daysRemaining}j restants).`);
      }
    }

    return tokenInfo;
  }

  async function syncMetaAdsToDb(options = {}) {
    const settings = { ...db.getSettings(), ...(options.settingsOverride || {}) };
    const inventory = db.data.inventory || [];
    const products = typeof db.getProducts === 'function' ? db.getProducts() : (db.data.products || []);
    const orders = db.getOrders ? db.getOrders() : [];

    const productNames = [
      ...inventory.map(i => i.produit),
      ...products.map(p => p.nom),
      ...orders.map(o => o.marchandise)
    ].filter(Boolean);

    const result = await metaAdsService.fetchMetaAdsData(settings, {
      days: options.days || 30,
      since: options.since,
      until: options.until
    }, productNames);

    if (!result.success) return result;

    const prevDaily = Array.isArray(settings.metaAdsData?.dailyRows) ? settings.metaAdsData.dailyRows : [];
    const mergedMap = new Map();
    for (const oldRow of prevDaily) mergedMap.set(oldRow.id, oldRow);
    for (const newRow of result.dailyRows) mergedMap.set(newRow.id, newRow);
    const mergedDaily = Array.from(mergedMap.values()).sort((a, b) => String(b.date).localeCompare(String(a.date)));

    const prevPays = Array.isArray(settings.metaAdsData?.paidPayments) ? settings.metaAdsData.paidPayments : [];
    const payMap = new Map();
    for (const p of prevPays) payMap.set(p.id, p);
    for (const p of result.paidPayments || []) payMap.set(p.id, p);
    const mergedPayments = Array.from(payMap.values()).sort((a, b) => String(b.eventTime || b.date).localeCompare(String(a.eventTime || a.date)));

    for (const existing of [...db.getExpenses()]) {
      if (String(existing.id || '').startsWith('meta_')) {
        db.deleteExpense(existing.id);
      }
    }

    const chronoPayments = [...mergedPayments].sort((a, b) => String(a.eventTime || a.date).localeCompare(String(b.eventTime || b.date)));
    const lastPayDateByAcc = {};
    let upsertedCount = 0;

    for (const pay of chronoPayments) {
      if (pay.status !== 'PAID' || pay.amountMad <= 0) continue;
      const prevDate = lastPayDateByAcc[pay.accountId] || null;
      lastPayDateByAcc[pay.accountId] = pay.date;

      const splits = splitPaidPaymentByProduct(pay, prevDate, mergedDaily);
      pay.productSplits = splits;

      for (const sp of splits) {
        const safeProdKey = String(sp.produit || 'GEN').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 20) || 'GEN';
        const expId = `${pay.id}_${safeProdKey}`;
        const descParts = [`Meta PAID • ${sp.produit}`];
        if (splits.length > 1) descParts.push(`${sp.sharePct}% de ${pay.amountNative} ${pay.currency}`);
        else if (pay.currency !== 'MAD') descParts.push(`${pay.amountNative} ${pay.currency}`);
        if (pay.paymentMethod) descParts.push(pay.paymentMethod);
        descParts.push(`Tx: ${pay.transactionId}`);

        db.upsertExpense({
          id: expId,
          date: pay.date,
          type: 'ADS spent',
          source: `Meta Ads (Paid) • ${sp.produit}`,
          montant: sp.amountMad,
          description: descParts.join(' • '),
          produit: sp.produit === 'Général' || sp.produit === 'Non assigné' ? '' : sp.produit
        });
        upsertedCount++;
      }
    }

    const metaAdsData = {
      syncedAt: result.syncedAt,
      range: result.range,
      accounts: result.accounts,
      campaigns: result.campaigns,
      dailyRows: mergedDaily.slice(0, 1500),
      paidPayments: mergedPayments.slice(0, 500),
      tokenInfo: result.tokenInfo || settings.metaTokenInfo || null
    };

    db.updateSettings({
      metaAdsData,
      ...(result.tokenInfo ? { metaTokenInfo: result.tokenInfo } : {})
    });
    db.logAction('META_ADS_SYNC', `Sync Meta Ads (${result.range.since} → ${result.range.until}): ${result.campaigns.length} campagnes, ${mergedPayments.length} paiements PAID ventilés en ${upsertedCount} lignes produit dans Finances.`);

    if (result.tokenInfo) {
      checkMetaTokenAndNotify(result.tokenInfo).catch(() => {});
    }

    return {
      ...result,
      upsertedCount,
      metaAdsData
    };
  }

  app.post('/api/meta-ads/test', requireAdmin, async (req, res) => {
    try {
      const mergedSettings = { ...db.getSettings(), ...(req.body || {}) };
      const result = await metaAdsService.testConnection(mergedSettings);
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/meta-ads/sync', requireAdmin, async (req, res) => {
    try {
      const { days, since, until, metaAccessToken, metaAdAccountIds, metaUsdRate, metaEurRate } = req.body || {};
      const settingsOverride = {};
      if (metaAccessToken !== undefined) settingsOverride.metaAccessToken = metaAccessToken;
      if (metaAdAccountIds !== undefined) settingsOverride.metaAdAccountIds = metaAdAccountIds;
      if (metaUsdRate !== undefined) settingsOverride.metaUsdRate = metaUsdRate;
      if (metaEurRate !== undefined) settingsOverride.metaEurRate = metaEurRate;

      const result = await syncMetaAdsToDb({ days: days || 30, since, until, settingsOverride });
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/meta-ads/summary', requireAdmin, (req, res) => {
    try {
      const settings = db.getSettings();
      res.json({
        success: true,
        configured: Boolean(settings.metaAccessToken && settings.metaAdAccountIds),
        data: settings.metaAdsData || null,
        tokenInfo: settings.metaTokenInfo || settings.metaAdsData?.tokenInfo || null,
        campaignProductMap: settings.metaCampaignProductMap || {}
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.get('/api/meta-ads/token-status', requireAdmin, async (req, res) => {
    try {
      const tokenInfo = await checkMetaTokenAndNotify();
      res.json({ success: true, tokenInfo });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/meta-ads/map-product', requireAdmin, (req, res) => {
    try {
      const { campaignId, produit } = req.body || {};
      if (!campaignId) return res.status(400).json({ success: false, message: 'campaignId requis' });

      const settings = db.getSettings();
      const nextMap = { ...(settings.metaCampaignProductMap || {}) };
      const cleanProd = String(produit || '').trim();
      if (!cleanProd || cleanProd === 'Non assigné') {
        delete nextMap[campaignId];
      } else {
        nextMap[campaignId] = cleanProd;
      }

      const metaAdsData = settings.metaAdsData ? { ...settings.metaAdsData } : null;
      if (metaAdsData) {
        metaAdsData.campaigns = (metaAdsData.campaigns || []).map(c =>
          c.campaignId === campaignId ? { ...c, produit: cleanProd || 'Non assigné' } : c
        );
        metaAdsData.dailyRows = (metaAdsData.dailyRows || []).map(r =>
          r.campaignId === campaignId ? { ...r, produit: cleanProd || 'Non assigné' } : r
        );
      }

      db.updateSettings({
        metaCampaignProductMap: nextMap,
        ...(metaAdsData ? { metaAdsData } : {})
      });

      if (metaAdsData && Array.isArray(metaAdsData.paidPayments) && metaAdsData.paidPayments.length > 0) {
        for (const exp of [...db.getExpenses()]) {
          if (String(exp.id || '').startsWith('meta_')) db.deleteExpense(exp.id);
        }
        const chrono = [...metaAdsData.paidPayments].sort((a, b) => String(a.eventTime || a.date).localeCompare(String(b.eventTime || b.date)));
        const lastPayByAcc = {};
        for (const pay of chrono) {
          if (pay.status !== 'PAID' || pay.amountMad <= 0) continue;
          const prevDate = lastPayByAcc[pay.accountId] || null;
          lastPayByAcc[pay.accountId] = pay.date;
          const splits = splitPaidPaymentByProduct(pay, prevDate, metaAdsData.dailyRows || []);
          pay.productSplits = splits;
          for (const sp of splits) {
            const safeProdKey = String(sp.produit || 'GEN').replace(/[^a-zA-Z0-9_-]/g, '').toUpperCase().slice(0, 20) || 'GEN';
            const descParts = [`Meta PAID • ${sp.produit}`];
            if (splits.length > 1) descParts.push(`${sp.sharePct}% de ${pay.amountNative} ${pay.currency}`);
            else if (pay.currency !== 'MAD') descParts.push(`${pay.amountNative} ${pay.currency}`);
            if (pay.paymentMethod) descParts.push(pay.paymentMethod);
            descParts.push(`Tx: ${pay.transactionId}`);
            db.upsertExpense({
              id: `${pay.id}_${safeProdKey}`,
              date: pay.date,
              type: 'ADS spent',
              source: `Meta Ads (Paid) • ${sp.produit}`,
              montant: sp.amountMad,
              description: descParts.join(' • '),
              produit: sp.produit === 'Général' || sp.produit === 'Non assigné' ? '' : sp.produit
            });
          }
        }
        db.updateSettings({ metaAdsData });
      }

      res.json({ success: true, campaignProductMap: nextMap, data: metaAdsData });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  return { syncMetaAdsToDb, checkMetaTokenAndNotify };
}

module.exports = { registerMetaAdsRoutes, splitPaidPaymentByProduct };

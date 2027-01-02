// ─── 🤖 AI ADVISOR & DECISION CENTER ROUTES (ADMIN ONLY) ───────────────────
function registerAiAdvisorRoutes(app, { db, aiAdvisorService, whatsappService, requireAdmin }) {
  app.get('/api/ai/overview', requireAdmin, (req, res) => {
    try {
      const days = Math.max(1, Math.min(365, Number(req.query.days) || 30));
      const settings = db.getSettings() || {};
      const analysis = aiAdvisorService.analyzeBusiness(db, { periodDays: days });
      const geminiConfigured = Boolean(aiAdvisorService.resolveGeminiApiKey(settings));

      res.json({
        success: true,
        data: {
          ...analysis,
          geminiConfigured,
          geminiModel: aiAdvisorService.DEFAULT_GEMINI_MODEL,
          lastBriefing: settings.aiLastBriefing || null,
          whatsappConfig: {
            phonesConfigured: Boolean(String(settings.dailyReportPhones || '').trim()),
            dailyEnabled: Boolean(settings.aiDailyWhatsappEnabled),
            criticalEnabled: Boolean(settings.aiCriticalWhatsappEnabled),
            hour: settings.dailyReportHour || '22:00'
          }
        }
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/ai/decisions/:id/status', requireAdmin, (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const status = String(req.body?.status || '').trim();
      if (!id) {
        return res.status(400).json({ success: false, message: 'ID décision requis.' });
      }
      if (!['pending', 'applied', 'ignored'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Statut invalide (pending, applied, ignored).' });
      }

      const settings = db.getSettings() || {};
      const nextStates = { ...(settings.aiDecisionStates || {}) };
      if (status === 'pending') {
        delete nextStates[id];
      } else {
        nextStates[id] = {
          status,
          updatedAt: new Date().toISOString()
        };
      }

      // Cap map size to keep settings lightweight
      const entries = Object.entries(nextStates);
      if (entries.length > 300) {
        entries.sort((a, b) => String(b[1]?.updatedAt || '').localeCompare(String(a[1]?.updatedAt || '')));
        const trimmed = Object.fromEntries(entries.slice(0, 300));
        db.updateSettings({ aiDecisionStates: trimmed });
      } else {
        db.updateSettings({ aiDecisionStates: nextStates });
      }

      res.json({
        success: true,
        id,
        status,
        updatedAt: nextStates[id]?.updatedAt || null
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/ai/briefing', requireAdmin, async (req, res) => {
    try {
      const periodDays = Math.max(1, Math.min(365, Number(req.body?.periodDays) || 30));
      const lang = req.body?.lang === 'fr' ? 'fr' : 'darija';
      const result = await aiAdvisorService.generateDailyBriefing(db, { periodDays, lang });
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, message: err.message || 'Erreur génération briefing AI.' });
    }
  });

  app.post('/api/ai/chat', requireAdmin, async (req, res) => {
    try {
      const { message, previousInteractionId, periodDays, lang } = req.body || {};
      if (!String(message || '').trim()) {
        return res.status(400).json({ success: false, message: 'Message requis.' });
      }
      const result = await aiAdvisorService.chatWithAdvisor(db, {
        message: String(message),
        previousInteractionId: previousInteractionId || undefined,
        periodDays: Number(periodDays) || 30,
        lang: lang === 'fr' ? 'fr' : 'darija'
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, message: err.message || 'Erreur chat AI Gemini.' });
    }
  });

  app.post('/api/ai/test', requireAdmin, async (req, res) => {
    try {
      const settings = db.getSettings() || {};
      const key = req.body?.apiKey !== undefined ? String(req.body.apiKey || '').trim() : settings.geminiApiKey;
      const result = await aiAdvisorService.testGeminiConnection(key);
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, message: err.message || 'Erreur test Gemini.' });
    }
  });

  app.post('/api/ai/whatsapp-digest', requireAdmin, async (req, res) => {
    try {
      const mode = req.body?.mode === 'critical' ? 'critical' : 'daily';
      const result = await aiAdvisorService.sendAiWhatsAppDigest(db, whatsappService, { mode });
      res.json(result);
    } catch (err) {
      res.status(500).json({ success: false, message: err.message || 'Erreur envoi WhatsApp AI.' });
    }
  });
}

module.exports = { registerAiAdvisorRoutes };

const db = require('../db');
const googleSheetSyncService = require('./googleSheetSyncService');

class SheetQueueWorker {
  constructor() {
    this.intervalId = null;
    this.isProcessing = false;
    this.pollIntervalMs = 10000; // Poll every 10 seconds
  }

  start() {
    if (this.intervalId) return;
    console.log('🔄 [SheetQueueWorker] Démarre le worker de synchronisation Google Sheet en arrière-plan (intervalle: 10s)...');
    
    // Process immediately on startup
    this.processQueue();

    this.intervalId = setInterval(() => {
      this.processQueue();
    }, this.pollIntervalMs);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('⏹️ [SheetQueueWorker] Worker de synchronisation arrêté.');
    }
  }

  async processQueue() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      const settings = db.getSettings();
      if (!settings || settings.enableGoogleSheetSync !== true) {
        this.isProcessing = false;
        return;
      }

      const webhookUrl = googleSheetSyncService.getWebhookUrl();
      if (!webhookUrl) {
        // No webhook URL configured yet, skip processing without spamming logs
        this.isProcessing = false;
        return;
      }

      const pendingItems = db.getPendingSyncs(5);
      if (!pendingItems || pendingItems.length === 0) {
        this.isProcessing = false;
        return;
      }

      console.log(`📋 [SheetQueueWorker] Traitement de ${pendingItems.length} tâche(s) de synchronisation en attente...`);

      for (const item of pendingItems) {
        try {
          const result = await googleSheetSyncService.sync(item.action, item.payload);
          if (result && result.success) {
            db.markSyncSuccess(item.id);
            console.log(`✅ [SheetQueueWorker] Sync réussie pour tâche ${item.id} (${item.action} - ${item.entityType} ${item.entityId})`);
          } else {
            const errorMsg = result ? (result.error || result.reason || 'Erreur inconnue') : 'Réponse vide';
            db.markSyncFailed(item.id, errorMsg);
            console.warn(`⚠️ [SheetQueueWorker] Échec sync pour tâche ${item.id}: ${errorMsg} (Tentative ${item.retryCount + 1}/5)`);
          }
        } catch (itemErr) {
          db.markSyncFailed(item.id, itemErr.message);
          console.error(`❌ [SheetQueueWorker] Erreur inattendue pour tâche ${item.id}:`, itemErr.message);
        }
      }
    } catch (e) {
      console.error('❌ [SheetQueueWorker] Erreur boucle principale:', e.message);
    } finally {
      this.isProcessing = false;
    }
  }

  // Permet de forcer un traitement immédiat (ex: après un ajout de commande)
  processNow() {
    setTimeout(() => this.processQueue(), 200);
  }
}

const sheetQueueWorker = new SheetQueueWorker();
module.exports = sheetQueueWorker;


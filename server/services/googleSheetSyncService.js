const axios = require('axios');
const db = require('../db');

/**
 * Normalise la confirmation pour respecter la validation Google Sheet (colonne J)
 * Valeurs acceptées par Google Sheet: Réserve, Valider, Annuler, Appel2, Appel3, Att de répondre
 */
function normalizeSheetConfirmation(conf) {
  if (!conf) return 'Réserve';
  const c = String(conf).trim().toLowerCase();
  if (c.includes('valider') || c.includes('valid') || c.includes('confirm')) return 'Valider';
  if (c.includes('annul')) return 'Annuler';
  if (c.includes('appel3') || c.includes('reponse 3') || c.includes('réponse 3')) return 'Appel3';
  if (c.includes('appel2') || c.includes('reponse 2') || c.includes('réponse 2')) return 'Appel2';
  if (c.includes('att') || c.includes('reponse 1') || c.includes('réponse 1')) return 'Att de répondre';
  return 'Réserve';
}

/**
 * Service to sync Orders, Leads and Inventory directly to Google Sheet Webhook
 */
class GoogleSheetSyncService {
  /**
   * 
   * 
   * Get configured webhook URL from settings
   */
  getWebhookUrl() {
    try {
      const settings = db.getSettings();
      return (settings && settings.googleSheetWebhookUrl) ? String(settings.googleSheetWebhookUrl).trim() : '';
    } catch (e) {
      return '';
    }
  }

  /**
   * Send payload to Google Sheet Webhook
   * @param {string} action - 'ADD_ORDER' | 'UPDATE_ORDER_STATUS' | 'ADD_LEAD' | 'UPDATE_LEAD' | 'SYNC_INVENTORY'
   * @param {object} data
   */
  async sync(action, data) {
    try {
      const settings = db.getSettings();
      if (!settings || settings.enableGoogleSheetSync !== true) {
        return { success: true, skipped: true, reason: 'Mode Standalone actif (sync Google Sheet désactivée)' };
      }
    } catch (e) {}

    const url = this.getWebhookUrl();
    if (!url) {
      return { success: false, skipped: true, reason: 'URL Google Sheet Webhook non configurée' };
    }

    // Normaliser la confirmation si présente dans les données
    const payloadData = { ...data };
    if (payloadData.confirmation !== undefined) {
      payloadData.confirmation = normalizeSheetConfirmation(payloadData.confirmation);
    }

    try {
      // Axios followRedirects by default for 302 Google Apps Script redirects
      const res = await axios.post(url, { action, data: payloadData }, {
        headers: { 'Content-Type': 'application/json' },
        timeout: 15000,
        maxRedirects: 5
      });

      // Google Apps Script renvoie parfois du HTML d'erreur avec un status 200
      if (typeof res.data === 'string' && (res.data.includes('<!DOCTYPE html>') || res.data.includes('règles de validation'))) {
        console.error(`❌ [GoogleSheetSync] Erreur validation Sheet pour ${action}:`, res.data.substring(0, 150));
        return { success: false, error: 'Erreur validation Google Sheet' };
      }

      console.log(`[GoogleSheetSync] ${action} envoyé avec succès:`, res.data);
      return { success: true, response: res.data };
    } catch (err) {
      console.error(`[GoogleSheetSync] Erreur d'envoi ${action}:`, err.message);
      return { success: false, error: err.message };
    }
  }

  // Helpers
  async syncOrder(order) {
    return this.sync('ADD_ORDER', order);
  }

  async updateOrderStatus(order) {
    // Le statut de livraison est géré par l'API de livraison (Maberr)
    // On ne doit JAMAIS écraser ou envoyer les statuts de livraison vers Google Sheet
    return { success: true, skipped: true, reason: 'Statut géré par Maberr API, non envoyé à Google Sheet' };
  }

  async syncLead(lead) {
    return this.sync('ADD_LEAD', lead);
  }

  async updateLead(lead) {
    return this.sync('UPDATE_LEAD', lead);
  }

  async syncInventory(item) {
    return this.sync('SYNC_INVENTORY', item);
  }
}

module.exports = new GoogleSheetSyncService();

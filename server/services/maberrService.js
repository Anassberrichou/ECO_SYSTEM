const axios = require('axios');
const { MABERR_STATUS_LABELS, FINAL_STATUSES } = require('../constants');

class MaberrService {
  /**
   * Test connection to Maberr API
   */
  async testConnection(settings) {
    const baseUrl = settings.maberrBaseUrl || 'https://maberr.ma/apiclient';
    const token = settings.maberrApiToken;

    if (!token) {
      return { success: false, message: "Token API Maberr manquant." };
    }

    try {
      const response = await axios.get(`${baseUrl}/listcities`, {
        headers: {
          'Authorization': token,
          'Accept': 'application/json'
        },
        timeout: 10000
      });

      if (response.status === 200) {
        const count = Array.isArray(response.data) ? response.data.length : 604;
        return {
          success: true,
          message: `Connexion Maberr réussie! ${count} villes disponibles.`,
          data: response.data
        };
      } else {
        return {
          success: false,
          message: `Erreur Maberr HTTP ${response.status}: ${JSON.stringify(response.data)}`
        };
      }
    } catch (err) {
      console.error('Maberr testConnection error:', err.message);
      return {
        success: false,
        message: `Erreur de connexion Maberr: ${err.response?.data?.message || err.message}`
      };
    }
  }

  /**
   * Create parcel in Maberr
   */
  async sendParcel(order, settings) {
    const baseUrl = settings.maberrBaseUrl || 'https://maberr.ma/apiclient';
    const token = settings.maberrApiToken;

    if (!token) {
      return { success: false, message: "Token API Maberr manquant." };
    }

    const variante = String(order.variante || '').trim();
    const noteBase = String(order.commentaire || '').trim();
    const fullNote = variante ? (noteBase ? `[${variante}] ${noteBase}` : `[${variante}]`) : noteBase;

    const payload = {
      parcel_code: order.codeSuivi,
      parcel_receiver: order.destinataire,
      parcel_phone: order.telephone,
      parcel_city: order.ville,
      parcel_price: Number(order.prix || order.montantCOD) || 0,
      parcel_address: order.adresse || order.ville,
      parcel_note: fullNote,
      parcel_product_name: order.marchandise,
      parcel_product_qty: Number(order.quantite) || 1,
      parcel_open: order.interditOuvrir ? 0 : 1,   // coché -> ouverture interdite (0), sinon normal (1)
      parcel_replace: order.echange ? 1 : 0,       // coché -> échange autorisé (1), sinon normal (0)
      parcel_from_stock: 0
    };

    // parcel_essiage n'est envoyé QUE si la case "Interdit d'essaie" est cochée
    if (order.interditEssaie) {
      payload.parcel_essiage = 0;
    }

    try {
      const response = await axios.post(`${baseUrl}/addparcelsnew`, payload, {
        headers: {
          'Authorization': token,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        timeout: 15000
      });

      const body = response.data || {};
      if ((response.status === 200 || response.status === 201) && (body.success || body.parcel)) {
        const assignedCode = body.parcel?.code || body.parcel?.parcel_code || order.codeSuivi;
        return {
          success: true,
          code: assignedCode,
          message: "Colis envoyé à Maberr avec succès",
          raw: body
        };
      } else {
        const errMsg = body.message || body.error || "Réponse non validée par Maberr";
        return {
          success: false,
          message: errMsg,
          raw: body
        };
      }
    } catch (err) {
      console.error(`Maberr sendParcel error for ${order.codeSuivi}:`, err.message);
      return {
        success: false,
        message: err.response?.data?.message || err.message,
        raw: err.response?.data
      };
    }
  }

  /**
   * Create official Maberr Delivery Note (Bon de Livraison / Ramassage)
   * POST https://maberr.ma/apiclient/create-delivery-note
   */
  async createDeliveryNote(parcelCodes, settings) {
    const baseUrl = settings.maberrBaseUrl || 'https://maberr.ma/apiclient';
    const token = settings.maberrApiToken;
    if (!token) {
      return { success: false, message: 'Token API Maberr non configuré dans Paramètres.' };
    }

    try {
      const payload =
        Array.isArray(parcelCodes) && parcelCodes.length > 0
          ? { parcel_codes: parcelCodes }
          : { auto_add_all: true };

      const response = await axios.post(`${baseUrl}/create-delivery-note`, payload, {
        headers: {
          'Authorization': token,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        timeout: 15000
      });

      const body = response.data || {};
      if ((response.status === 200 || response.status === 201) && body.success) {
        const dn = body.delivery_note || {};
        const addedParcels = body.added_parcels || dn.added_parcels || [];
        return {
          success: true,
          ref: dn.delivery_note_ref || body.delivery_note_ref || '',
          id: dn.delivery_note_id || body.delivery_note_id || '',
          parcelsCount: dn.parcels_count || addedParcels.length || 0,
          addedParcels,
          message: body.message || `Bon de livraison Maberr ${dn.delivery_note_ref || ''} créé (${dn.parcels_count || addedParcels.length || 0} colis) !`
        };
      }
      return {
        success: false,
        message: body.message || body.error || 'Aucun colis NEW_PARCEL disponible pour créer un bon Maberr.'
      };
    } catch (err) {
      return {
        success: false,
        message: err.response?.data?.message || err.response?.data?.error || err.message
      };
    }
  }

  /**
   * Track single parcel from Maberr
   */
  async trackParcel(code, settings) {
    const baseUrl = settings.maberrBaseUrl || 'https://maberr.ma/apiclient';
    const token = settings.maberrApiToken;

    if (!token || !code) {
      return { success: false, message: "Code ou token manquant." };
    }

    try {
      const response = await axios.get(`${baseUrl}/trackparcel?parcel_code=${encodeURIComponent(code)}`, {
        headers: {
          'Authorization': token,
          'Accept': 'application/json'
        },
        timeout: 10000
      });

      const body = response.data || {};
      if (response.status === 200 && (body.success || body.parcel)) {
        const parcel = body.parcel || {};
        const tracking = body.tracking || parcel.tracking || {};
        const rawStatus = tracking.current_status || parcel.delivery_status || "UNKNOWN";
        const lastHistory = (tracking.history && tracking.history.length > 0) ? tracking.history[tracking.history.length - 1] : null;
        const description = lastHistory?.description || '';
        const isTechCode = /^[A-Z0-9_]+$/.test(String(rawStatus || '').trim());
        const exactText = !isTechCode ? String(rawStatus).trim() : (lastHistory?.status_name || '');
        const friendlyLabel = exactText || MABERR_STATUS_LABELS[rawStatus] || description || rawStatus;

        return {
          success: true,
          rawStatus,
          friendlyLabel,
          description,
          history: tracking.history || [],
          parcel
        };
      } else {
        return {
          success: false,
          message: body.message || `Erreur suivi ${code}`
        };
      }
    } catch (err) {
      return {
        success: false,
        message: err.response?.data?.message || err.message
      };
    }
  }

  /**
   * Smart Relance: Request redelivery / update receiver on Maberr Express
   */
  async relaunchParcel(code, newClient, settings) {
    const baseUrl = settings.maberrBaseUrl || 'https://maberr.ma/apiclient';
    const token = settings.maberrApiToken;
    if (!token || !code) {
      return { success: false, carrierAccepted: false, message: 'Token Maberr ou code colis manquant.' };
    }

    const noteText = `Nouveau client: ${newClient.nom || ''} | Tel: ${newClient.telephone || ''} | Adresse: ${newClient.adresse || ''} | Prix: ${newClient.prix || ''} DH`;

    // Try Maberr edit/relivraison endpoint
    try {
      const response = await axios.post(`${baseUrl}/request-redelivery`, {
        parcel_code: code,
        receiver: newClient.nom || newClient.destinataire || '',
        phone: newClient.telephone || '',
        address: newClient.adresse || '',
        price: Number(newClient.prix) || 0,
        note: noteText
      }, {
        headers: {
          'Authorization': token,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        timeout: 12000
      });
      const body = response.data || {};
      if (response.status >= 200 && response.status < 300 && (body.success !== false)) {
        return {
          success: true,
          carrierAccepted: true,
          message: body.message || `Demande de relivraison Maberr envoyée pour ${code} !`,
          data: body
        };
      }
      return {
        success: false,
        carrierAccepted: false,
        message: body.message || 'Maberr demande une validation manuelle dans le portail.'
      };
    } catch (err) {
      return {
        success: false,
        carrierAccepted: false,
        message: err.response?.data?.message || err.message
      };
    }
  }

  /**
   * Sync all active orders with Maberr
   */
  async syncOrders(orders, settings) {
    const results = { updated: 0, errors: 0, details: [] };

    for (const order of orders) {
      if (!order.codeSuivi || String(order.codeSuivi).startsWith('HIST-')) continue;
      if (Array.isArray(order.trackingHistory) && order.trackingHistory.some(h => h && h.locked === true)) continue;

      // Skip final status orders
      const current = String(order.statut || '');
      const label = String(order.statutLabel || '');
      if (
        FINAL_STATUSES.some(s => current.includes(s)) ||
        label.includes("Livré") ||
        label.includes("Reçu par client")
      ) {
        continue;
      }

      const res = await this.trackParcel(order.codeSuivi, settings);
      if (res.success && res.rawStatus) {
        results.details.push({
          orderId: order.id,
          code: order.codeSuivi,
          newStatus: res.rawStatus,
          newLabel: res.friendlyLabel,
          changed: order.statut !== res.rawStatus
        });
        if (order.statut !== res.rawStatus) {
          results.updated++;
        }
      } else {
        results.errors++;
      }

      // Small pause between requests to respect API rate limits
      await new Promise(r => setTimeout(r, 250));
    }

    return results;
  }
}

module.exports = new MaberrService();

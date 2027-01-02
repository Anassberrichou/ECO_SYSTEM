const axios = require('axios');
const { MABERR_STATUS_LABELS, FINAL_STATUSES, normalizeMaberrStatus } = require('../constants');

class ForcelogService {
  _baseUrl(settings) {
    return (settings.forcelogBaseUrl || 'https://api.forcelog.ma/customer').replace(/\/+$/, '');
  }

  _headers(settings) {
    return {
      'X-API-Key': String(settings.forcelogApiToken || '').trim(),
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    };
  }

  async testConnection(settings) {
    const token = String(settings.forcelogApiToken || '').trim();
    if (!token) {
      return { success: false, message: 'Clé API Forcelog (X-API-Key) manquante.' };
    }

    try {
      const response = await axios.get(`${this._baseUrl(settings)}/Cities`, {
        headers: this._headers(settings),
        timeout: 10000
      });

      const data = response.data || {};
      if (response.status === 200 && typeof data === 'object' && !data.ERROR) {
        const count = Array.isArray(data) ? data.length : Object.keys(data).length;
        return {
          success: true,
          message: `Connexion Forcelog réussie ! ${count} villes disponibles.`,
          data
        };
      }
      return {
        success: false,
        message: data.MESSAGE || 'Réponse inattendue de Forcelog.'
      };
    } catch (err) {
      return {
        success: false,
        message: `Erreur de connexion Forcelog: ${err.response?.data?.MESSAGE || err.message}`
      };
    }
  }

  async sendParcel(order, settings) {
    const token = String(settings.forcelogApiToken || '').trim();
    if (!token) {
      return { success: false, message: 'Clé API Forcelog (X-API-Key) manquante.' };
    }

    const variante = String(order.variante || '').trim();
    const noteBase = String(order.commentaire || '').trim();
    const fullNote = variante ? (noteBase ? `[${variante}] ${noteBase}` : `[${variante}]`) : noteBase;

    const payload = {
      ORDER_NUM: String(order.codeSuivi || order.id).slice(0, 20),
      RECEIVER: String(order.destinataire || 'Client').slice(0, 50),
      PHONE: String(order.telephone || '').slice(0, 14),
      CITY: String(order.ville || 'Casablanca').slice(0, 50),
      ADDRESS: String(order.adresse || order.ville || 'Maroc').slice(0, 100),
      COMMENT: fullNote.slice(0, 100),
      PRODUCT_NATURE: `${order.marchandise || 'Produit'}${order.quantite > 1 ? ` x${order.quantite}` : ''}`.slice(0, 100),
      COD: Number(order.prix || order.montantCOD) || 0,
      CAN_OPEN: order.interditOuvrir ? 0 : 1
    };

    try {
      const response = await axios.post(`${this._baseUrl(settings)}/Parcels/AddParcel`, payload, {
        headers: this._headers(settings),
        timeout: 15000
      });

      const body = response.data || {};
      const addRes = body['ADD-PARCEL'] || body;
      if (addRes.RESULT === 'SUCCESS' && addRes['NEW-PARCEL']?.TRACKING_NUMBER) {
        const assignedCode = addRes['NEW-PARCEL'].TRACKING_NUMBER;
        return {
          success: true,
          code: assignedCode,
          message: 'Colis envoyé à Forcelog avec succès',
          raw: body
        };
      }
      return {
        success: false,
        message: addRes.MESSAGE || body.MESSAGE || 'Réponse non validée par Forcelog',
        raw: body
      };
    } catch (err) {
      console.error(`Forcelog sendParcel error for ${order.codeSuivi}:`, err.message);
      return {
        success: false,
        message: err.response?.data?.['ADD-PARCEL']?.MESSAGE || err.response?.data?.MESSAGE || err.message,
        raw: err.response?.data
      };
    }
  }

  async trackParcel(code, settings) {
    const token = String(settings.forcelogApiToken || '').trim();
    if (!token || !code) {
      return { success: false, message: 'Code ou clé API Forcelog manquant.' };
    }

    try {
      const trackRes = await axios.get(
        `${this._baseUrl(settings)}/Parcels/GetTracking?Code=${encodeURIComponent(code)}`,
        { headers: this._headers(settings), timeout: 10000 }
      );

      const trackBody = trackRes.data?.['GET-TRACKING'] || trackRes.data || {};
      if (trackBody.RESULT === 'SUCCESS' && Array.isArray(trackBody.HISTORY) && trackBody.HISTORY.length > 0) {
        const last = trackBody.HISTORY[trackBody.HISTORY.length - 1];
        const rawCode = normalizeMaberrStatus(last.STATUS_CODE || last.STATUS_NAME || 'NEW_PARCEL');
        const friendlyLabel = (last.STATUS_NAME && String(last.STATUS_NAME).trim()) || MABERR_STATUS_LABELS[rawCode] || rawCode;
        return {
          success: true,
          rawStatus: rawCode,
          friendlyLabel,
          description: last.CITY_NAME ? `${last.STATUS_NAME} (${last.CITY_NAME})` : (last.STATUS_NAME || ''),
          history: trackBody.HISTORY.map(h => ({
            status: normalizeMaberrStatus(h.STATUS_CODE || h.STATUS_NAME),
            label: (h.STATUS_NAME && String(h.STATUS_NAME).trim()) || MABERR_STATUS_LABELS[normalizeMaberrStatus(h.STATUS_CODE)] || h.STATUS_CODE,
            city: h.CITY_NAME || '',
            date: h.TIME || (h.TIMESTAMP ? new Date(h.TIMESTAMP * 1000).toISOString() : '')
          }))
        };
      }

      // Fallback to GetParcel
      const parcelRes = await axios.get(
        `${this._baseUrl(settings)}/Parcels/GetParcel?Code=${encodeURIComponent(code)}`,
        { headers: this._headers(settings), timeout: 10000 }
      );
      const pBody = parcelRes.data || {};
      if (pBody.RESULT === 'SUCCESS' && pBody.PARCEL) {
        const rawStatus = normalizeMaberrStatus(pBody.PARCEL.STATUS || 'NEW_PARCEL');
        const friendlyLabel = (pBody.PARCEL.STATUS && String(pBody.PARCEL.STATUS).trim()) || MABERR_STATUS_LABELS[rawStatus] || rawStatus;
        return {
          success: true,
          rawStatus,
          friendlyLabel,
          description: pBody.PARCEL.STATUS || '',
          history: []
        };
      }

      return {
        success: false,
        message: trackBody.MESSAGE || pBody.MESSAGE || `Colis ${code} introuvable sur Forcelog`
      };
    } catch (err) {
      return {
        success: false,
        message: err.response?.data?.MESSAGE || err.message
      };
    }
  }

  async getParcelLabel(code, settings) {
    if (!code) return { success: false, message: 'Code de suivi manquant.' };
    if (!String(settings.forcelogApiToken || '').trim()) {
      return { success: false, message: 'Clé API Forcelog manquante dans Paramètres.' };
    }
    try {
      const res = await axios.get(
        `${this._baseUrl(settings)}/Parcels/GetParcelLabel?Code=${encodeURIComponent(code)}`,
        { headers: this._headers(settings), timeout: 15000 }
      );
      const body = res.data?.['GET-PARCEL-LABEL'] || res.data || {};
      if (body.RESULT === 'SUCCESS' && body.FILE_BASE64) {
        return {
          success: true,
          fileName: body.FILE_NAME || `${code}.pdf`,
          base64: body.FILE_BASE64,
          trackingNumber: body.TRACKING_NUMBER || code
        };
      }
      return { success: false, message: body.MESSAGE || 'Étiquette introuvable sur Forcelog.' };
    } catch (err) {
      return { success: false, message: err.response?.data?.['GET-PARCEL-LABEL']?.MESSAGE || err.message };
    }
  }

  async createPickupRequest(parcelCodes, settings) {
    if (!String(settings.forcelogApiToken || '').trim()) {
      return { success: false, message: 'Clé API Forcelog manquante dans Paramètres.' };
    }
    const phone = String(settings.forcelogPickupPhone || '').trim();
    const city = String(settings.forcelogPickupCity || '').trim();
    const address = String(settings.forcelogPickupAddress || '').trim();
    if (!phone || !city || !address) {
      return {
        success: false,
        message: 'Veuillez renseigner Téléphone, Ville et Adresse de ramassage Forcelog dans Paramètres.'
      };
    }

    try {
      const payload = {
        PHONE: phone.slice(0, 14),
        CITY: city.slice(0, 50),
        ADDRESS: address.slice(0, 100),
        COMMENT: 'Ramassage créé depuis ECO_SYSTEM PRO',
        STICKERS: true,
        ...(Array.isArray(parcelCodes) && parcelCodes.length > 0 ? { PARCELS: parcelCodes } : {})
      };
      const res = await axios.post(`${this._baseUrl(settings)}/Pickups/CreateRequest`, payload, {
        headers: this._headers(settings),
        timeout: 15000
      });
      const body = res.data?.['ADD-PICKUP'] || res.data || {};
      if (body.RESULT === 'SUCCESS') {
        return {
          success: true,
          pickupId: body.PICKUP_ID,
          message: body.MESSAGE || `Bon de ramassage Forcelog #${body.PICKUP_ID} créé avec succès !`
        };
      }
      return { success: false, message: body.MESSAGE || 'Erreur création bon de ramassage Forcelog.' };
    } catch (err) {
      return { success: false, message: err.response?.data?.['ADD-PICKUP']?.MESSAGE || err.message };
    }
  }

  /**
   * Smart Relance: Relaunch a refused/cancelled parcel at Forcelog agency to a new customer in the same city
   */
  async relaunchParcel(code, newClient, settings) {
    const token = String(settings.forcelogApiToken || '').trim();
    if (!token || !code) {
      return { success: false, message: 'Token Forcelog ou code colis manquant.' };
    }
    const baseUrl = this.getBaseUrl(settings);
    try {
      const payload = {
        PARCEL_CODE: code,
        RECEIVER: newClient.nom || newClient.destinataire || 'Client',
        PHONE: newClient.telephone || '',
        ADDRESS: newClient.adresse || newClient.ville || '',
        PRICE: Number(newClient.prix) || 0,
        NOTE: newClient.commentaire || 'Smart Relance nouveau client'
      };
      const res = await axios.post(`${baseUrl}/Parcels/Relaunch`, payload, {
        headers: this.getHeaders(token),
        timeout: 15000
      });
      const body = res.data?.['RELAUNCH-PARCEL'] || res.data || {};
      if (body.RESULT === 'SUCCESS' || body.success === true || res.status === 200) {
        return {
          success: true,
          carrierAccepted: true,
          message: body.MESSAGE || `Colis ${code} relancé sur Forcelog vers ${payload.RECEIVER} !`,
          data: body
        };
      }
      return {
        success: false,
        carrierAccepted: false,
        message: body.MESSAGE || 'Forcelog n’a pas accepté la relance automatique.'
      };
    } catch (err) {
      return {
        success: false,
        carrierAccepted: false,
        message: err.response?.data?.['RELAUNCH-PARCEL']?.MESSAGE || err.response?.data?.message || err.message
      };
    }
  }

  async syncOrders(orders, settings) {
    const results = { updated: 0, errors: 0, details: [] };
    if (!String(settings.forcelogApiToken || '').trim()) return results;

    for (const order of orders) {
      if (!order.codeSuivi || !order.maberrSent || String(order.codeSuivi).startsWith('HIST-')) continue;
      if (Array.isArray(order.trackingHistory) && order.trackingHistory.some(h => h && h.locked === true)) continue;

      const current = String(order.statut || '');
      const label = String(order.statutLabel || '');
      if (
        FINAL_STATUSES.some(s => current.includes(s)) ||
        label.includes('Livré') ||
        label.includes('Reçu par client')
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

      await new Promise(r => setTimeout(r, 250));
    }

    return results;
  }
}

module.exports = new ForcelogService();

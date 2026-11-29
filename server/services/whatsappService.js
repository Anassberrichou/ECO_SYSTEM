const axios = require('axios');
const localWhatsApp = require('./localWhatsAppService');

class WhatsAppService {
  constructor() {
    this.local = localWhatsApp;
  }

  /**
   * Format Moroccan phone number to international standard (2126XXXXXXXX / 2127XXXXXXXX)
   */
  formatPhoneForWhatsApp(tel) {
    return this.local.formatPhone(tel);
  }

  /**
   * Generate direct WhatsApp click-to-chat URL (1-Click Web)
   */
  getDirectChatLink(phone, message = '') {
    return this.local.getDirectChatLink(phone, message);
  }

  /**
   * Send WhatsApp message:
   * Supports both signatures:
   * - sendMessage(phone, message, settings?)
   * - sendMessage(idInstance, apiToken, phone, message)
   * 1. If Local WhatsApp (Baileys) is connected -> Send for FREE with 0$ cost!
   * 2. Else if Green API credentials provided -> fallback to Green API
   * 3. Else -> prompt to scan QR code
   */
  async sendMessage(arg1, arg2, arg3, arg4) {
    let phone, message, idInstance, apiToken;

    if (arg4 === undefined) {
      phone = arg1;
      message = arg2;
      const settings = (typeof arg3 === 'object' ? arg3 : {}) || {};
      idInstance = settings.whatsappInstanceId;
      apiToken = settings.whatsappApiToken;
    } else {
      idInstance = arg1;
      apiToken = arg2;
      phone = arg3;
      message = arg4;
    }

    if (!phone) {
      return { success: false, message: "Numéro de téléphone manquant." };
    }

    // 1. Prioritize Free Local WhatsApp Gateway
    if (this.local.status === 'CONNECTED') {
      return await this.local.sendMessage(phone, message);
    }

    // 2. If Green API credentials exist and user still has them configured
    if (idInstance && apiToken) {
      const phoneFormatted = this.formatPhoneForWhatsApp(phone);
      if (!phoneFormatted || phoneFormatted.length < 11) {
        return { success: false, message: `Numéro de téléphone invalide: ${phone}` };
      }

      const url = `https://api.green-api.com/waInstance${idInstance}/sendMessage/${apiToken}`;
      const payload = {
        chatId: `${phoneFormatted}@c.us`,
        message: message
      };

      try {
        const response = await axios.post(url, payload, {
          headers: { 'Content-Type': 'application/json' },
          timeout: 10000
        });

        return {
          success: true,
          data: response.data,
          message: `Message WhatsApp envoyé avec succès via Green API à ${phoneFormatted}`
        };
      } catch (err) {
        console.error(`Erreur envoi WhatsApp Green API à ${phoneFormatted}:`, err.message);
        const resData = err.response?.data || {};
        const status = err.response?.status;
        let detailedMsg = resData.message || resData.invokeStatus?.description || resData.correspondentsStatus?.description || err.message;

        if (status === 466) {
          detailedMsg = "Quota Green API dépassé. Scannez le QR Code dans les Paramètres pour activer WhatsApp Gratuit.";
        }

        return {
          success: false,
          message: detailedMsg,
          rawError: resData
        };
      }
    }

    // 3. Neither local connected nor Green API configured
    return {
      success: false,
      notConnected: true,
      message: "WhatsApp Local non connecté. Scannez le QR Code dans les Paramètres pour envoyer automatiquement."
    };
  }

  /**
   * Send reminder based on status: 'Pas de reponse 1', 'Pas de reponse 2', 'Pas de reponse 3', 'Commande Validee'
   */
  async sendReminder(settings, phone, name, product, etat, codeSuivi = '') {
    // 1. If Local WhatsApp is connected, use it directly (0 DH / 0$)
    if (this.local.status === 'CONNECTED') {
      return await this.local.sendReminder(settings, phone, name, product, etat, codeSuivi);
    }

    // 2. Fallback to Green API if configured
    if (settings && settings.greenApiInstanceId && settings.greenApiToken) {
      const message = this.local.resolveTemplateMessage(settings, etat, name, product, codeSuivi);

      if (!message) {
        return { success: false, message: `Aucun modèle WhatsApp configuré pour: "${etat}"` };
      }

      return await this.sendMessage(
        settings.greenApiInstanceId,
        settings.greenApiToken,
        phone,
        message
      );
    }

    return {
      success: false,
      notConnected: true,
      message: "WhatsApp non connecté. Scannez le QR Code dans les Paramètres pour activer les relances automatiques."
    };
  }
}

module.exports = new WhatsAppService();

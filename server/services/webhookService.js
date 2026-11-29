const db = require('../db');
const whatsappService = require('./whatsappService');
const googleSheetSyncService = require('./googleSheetSyncService');

// In-memory or persisted webhook logs
const webhookLogs = [];
const MAX_LOGS = 50;

function logWebhookEvent(source, eventType, status, message, details = {}) {
  const entry = {
    id: 'wh_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7),
    timestamp: new Date().toISOString(),
    source, // 'YouCan' | 'Shopify' | 'Test'
    eventType, // 'order.created' | 'orders/create'
    status, // 'SUCCESS' | 'ERROR' | 'IGNORED'
    message,
    details
  };
  webhookLogs.unshift(entry);
  if (webhookLogs.length > MAX_LOGS) {
    webhookLogs.pop();
  }
  return entry;
}

function getWebhookLogs() {
  return webhookLogs;
}

/**
 * Standardize phone number for Moroccan COD (06XXXXXXXX -> 06XXXXXXXX, or +212 -> 0)
 */
function normalizeMoroccanPhone(phone) {
  if (!phone) return '';
  let cleaned = String(phone).replace(/\s+/g, '').replace(/[-.]/g, '');
  if (cleaned.startsWith('+212')) {
    cleaned = '0' + cleaned.substring(4);
  } else if (cleaned.startsWith('212') && cleaned.length >= 11) {
    cleaned = '0' + cleaned.substring(3);
  } else if (cleaned.startsWith('00212')) {
    cleaned = '0' + cleaned.substring(5);
  }
  return cleaned;
}

/**
 * Process incoming YouCan Shop order webhook
 */
async function processYouCanWebhook(payload, settings = {}) {
  try {
    if (!payload) {
      logWebhookEvent('YouCan', 'order.created', 'ERROR', 'Payload vide reçu');
      return { success: false, message: 'Payload vide' };
    }

    // YouCan order structure: payload.customer, payload.order_items / payload.variants, payload.shipping_address
    const customer = payload.customer || {};
    const shipping = payload.shipping_address || payload.billing_address || {};

    const firstName = customer.first_name || shipping.first_name || '';
    const lastName = customer.last_name || shipping.last_name || '';
    const fullName = `${firstName} ${lastName}`.trim() || customer.name || 'Client YouCan';

    const rawPhone = customer.phone || shipping.phone || payload.phone || '';
    const phone = normalizeMoroccanPhone(rawPhone);

    const city = shipping.city || shipping.province || customer.city || 'Casablanca';
    const address = [shipping.address1, shipping.address2].filter(Boolean).join(', ') || '';

    // Extract products
    const items = payload.order_items || payload.variants || payload.line_items || [];
    let productName = 'Article YouCan';
    let variantName = '';
    let quantity = 1;

    if (items.length > 0) {
      const firstItem = items[0];
      productName = firstItem.product?.name || firstItem.name || firstItem.title || 'Article YouCan';
      variantName = firstItem.variant?.name || firstItem.variant_title || '';
      quantity = Number(firstItem.quantity) || 1;
      if (items.length > 1) {
        productName += ` (+${items.length - 1} autre(s))`;
      }
    }

    const price = parseFloat(payload.total_price || payload.total || payload.subtotal || 0);
    const orderRef = payload.id || payload.order_id || payload.number || Date.now().toString().slice(-6);

    const mode = settings.webhookTargetMode || 'LEAD'; // 'LEAD' (Call Center) or 'ORDER' (Direct Maberr)

    let createdRecord = null;

    if (mode === 'ORDER') {
      // Create directly as confirmed order
      createdRecord = db.addOrder({
        destinataire: fullName,
        telephone: phone,
        ville: city,
        adresse: address,
        marchandise: productName,
        variante: variantName,
        quantite: quantity,
        prix: price,
        commentaire: `YouCan #${orderRef} - ${payload.note || ''}`.trim(),
        confirmation: 'Valider',
        maberrSent: false,
        source: 'YouCan'
      });
      logWebhookEvent('YouCan', 'order.created', 'SUCCESS', `Commande directe créée: #${orderRef} (${fullName} - ${price} DH)`, {
        type: 'ORDER',
        id: createdRecord.id,
        phone,
        city
      });
    } else {
      // Create as Lead to be confirmed by phone call
      createdRecord = db.addLead({
        nom: fullName,
        telephone: phone,
        ville: city,
        adresse: address,
        produit: productName,
        variante: variantName,
        quantite: quantity,
        prix: price,
        commentaire: `YouCan #${orderRef} - ${payload.note || ''}`.trim(),
        source: 'YouCan',
        confirmation: 'Réserve',
        agent: 'Non assigné'
      });
      logWebhookEvent('YouCan', 'order.created', 'SUCCESS', `Nouveau lead YouCan: #${orderRef} (${fullName} - ${city})`, {
        type: 'LEAD',
        id: createdRecord.id,
        phone,
        city
      });
    }

    // Sync to Google Sheet
    if (mode === 'ORDER') {
      googleSheetSyncService.syncOrder(createdRecord).catch(e => console.error('Sheet Sync Webhook Order Error:', e.message));
    } else {
      googleSheetSyncService.syncLead(createdRecord).catch(e => console.error('Sheet Sync Webhook Lead Error:', e.message));
    }

    // Optional Instant WhatsApp to customer
    if (settings.autoWhatsAppOnWebhook && phone) {
      const waMsg = `Salam ${fullName}! 7na tssalna b talab dyalk (${productName}) f l'boutique dyalna. Ghadi ntaslo bik 9riban b téléphone bach n2akdo m3ak l'adresse w wa9t livraison f ${city}. Chokran!`;
      whatsappService.sendMessage(phone, waMsg, settings).catch(e => console.error('Error sending auto-webhook WhatsApp:', e));
    }

    return {
      success: true,
      mode,
      data: createdRecord
    };
  } catch (err) {
    console.error('Error processing YouCan webhook:', err);
    logWebhookEvent('YouCan', 'order.created', 'ERROR', `Erreur traitement: ${err.message}`);
    return { success: false, message: err.message };
  }
}

/**
 * Process incoming Shopify order webhook (orders/create)
 */
async function processShopifyWebhook(payload, settings = {}) {
  try {
    if (!payload) {
      logWebhookEvent('Shopify', 'orders/create', 'ERROR', 'Payload vide reçu');
      return { success: false, message: 'Payload vide' };
    }

    const shipping = payload.shipping_address || payload.billing_address || {};
    const customer = payload.customer || {};

    const firstName = shipping.first_name || customer.first_name || '';
    const lastName = shipping.last_name || customer.last_name || '';
    const fullName = `${firstName} ${lastName}`.trim() || 'Client Shopify';

    const rawPhone = shipping.phone || payload.phone || customer.phone || '';
    const phone = normalizeMoroccanPhone(rawPhone);

    const city = shipping.city || shipping.province || 'Casablanca';
    const address = [shipping.address1, shipping.address2].filter(Boolean).join(', ') || '';

    // Extract items
    const lineItems = payload.line_items || [];
    let productName = 'Article Shopify';
    let variantName = '';
    let quantity = 1;

    if (lineItems.length > 0) {
      const firstItem = lineItems[0];
      productName = firstItem.title || firstItem.name || 'Article Shopify';
      variantName = firstItem.variant_title || '';
      quantity = Number(firstItem.quantity) || 1;
      if (lineItems.length > 1) {
        productName += ` (+${lineItems.length - 1} autre(s))`;
      }
    }

    const price = parseFloat(payload.total_price || payload.current_total_price || 0);
    const orderNumber = payload.order_number || payload.name || payload.id || Date.now().toString().slice(-6);

    const mode = settings.webhookTargetMode || 'LEAD';

    let createdRecord = null;

    if (mode === 'ORDER') {
      createdRecord = db.addOrder({
        destinataire: fullName,
        telephone: phone,
        ville: city,
        adresse: address,
        marchandise: productName,
        variante: variantName,
        quantite: quantity,
        prix: price,
        commentaire: `Shopify #${orderNumber} - ${payload.note || ''}`.trim(),
        confirmation: 'Valider',
        maberrSent: false,
        source: 'Shopify'
      });
      logWebhookEvent('Shopify', 'orders/create', 'SUCCESS', `Commande directe Shopify: #${orderNumber} (${fullName} - ${price} DH)`, {
        type: 'ORDER',
        id: createdRecord.id,
        phone,
        city
      });
    } else {
      createdRecord = db.addLead({
        nom: fullName,
        telephone: phone,
        ville: city,
        adresse: address,
        produit: productName,
        variante: variantName,
        quantite: quantity,
        prix: price,
        commentaire: `Shopify #${orderNumber} - ${payload.note || ''}`.trim(),
        source: 'Shopify',
        confirmation: 'Réserve',
        agent: 'Non assigné'
      });
      logWebhookEvent('Shopify', 'orders/create', 'SUCCESS', `Nouveau lead Shopify: #${orderNumber} (${fullName} - ${city})`, {
        type: 'LEAD',
        id: createdRecord.id,
        phone,
        city
      });
    }

    // Sync to Google Sheet
    if (mode === 'ORDER') {
      googleSheetSyncService.syncOrder(createdRecord).catch(e => console.error('Sheet Sync Webhook Order Error:', e.message));
    } else {
      googleSheetSyncService.syncLead(createdRecord).catch(e => console.error('Sheet Sync Webhook Lead Error:', e.message));
    }

    // Optional Instant WhatsApp
    if (settings.autoWhatsAppOnWebhook && phone) {
      const waMsg = `Salam ${fullName}! Votre commande (${productName}) a bien été enregistrée sur notre boutique. Notre équipe vous appellera sous peu pour confirmer l'expédition à ${city}. Merci!`;
      whatsappService.sendMessage(phone, waMsg, settings).catch(e => console.error('Error sending auto-webhook WhatsApp:', e));
    }

    return {
      success: true,
      mode,
      data: createdRecord
    };
  } catch (err) {
    console.error('Error processing Shopify webhook:', err);
    logWebhookEvent('Shopify', 'orders/create', 'ERROR', `Erreur traitement: ${err.message}`);
    return { success: false, message: err.message };
  }
}

module.exports = {
  processYouCanWebhook,
  processShopifyWebhook,
  getWebhookLogs,
  logWebhookEvent
};

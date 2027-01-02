// ─── ♻️ SMART RELANCE ROUTE (REASSIGN AGENCY PARCEL TO NEW LEAD) ────────────
function registerSmartRelanceRoutes(app, { db, forcelogService, maberrService, requireAuth }) {
  app.post('/api/smart-relance/execute', requireAuth, async (req, res) => {
    try {
      const { leadId, orderId, nom, telephone, adresse, ville, prix, commentaire } = req.body || {};
      if (!leadId || !orderId) {
        return res.status(400).json({ success: false, message: 'leadId et orderId sont requis.' });
      }

      const lead = db.getLeads().find(l => l.id === leadId);
      const order = db.getOrders().find(o => o.id === orderId);
      if (!lead) return res.status(404).json({ success: false, message: 'Lead introuvable.' });
      if (!order) return res.status(404).json({ success: false, message: 'Colis introuvable.' });

      const settings = db.getSettings();
      const carrier = (order.transporteur || 'maberr').toLowerCase();
      const newClient = {
        nom: nom || lead.nom || order.destinataire,
        telephone: telephone || lead.telephone || order.telephone,
        adresse: adresse || lead.adresse || order.adresse,
        ville: ville || lead.ville || order.ville,
        prix: prix !== undefined ? Number(prix) : (Number(lead.prix) || Number(order.prix) || 0),
        commentaire: commentaire || lead.commentaire || `Smart Relance depuis Lead ${lead.nom}`
      };

      let carrierRes = { success: false, carrierAccepted: false, message: '' };
      if (order.codeSuivi) {
        if (carrier === 'forcelog') {
          carrierRes = await forcelogService.relaunchParcel(order.codeSuivi, newClient, settings);
        } else {
          carrierRes = await maberrService.relaunchParcel(order.codeSuivi, newClient, settings);
        }
      }

      const prevClientInfo = `${order.destinataire || ''} (${order.telephone || ''})`;
      const history = Array.isArray(order.trackingHistory) ? [...order.trackingHistory] : [];
      history.push({
        status: 'RELENCE_NEW_CLIENT',
        label: `♻️ Smart Relance → ${newClient.nom} (${newClient.telephone})`,
        previousClient: prevClientInfo,
        carrierAccepted: Boolean(carrierRes.carrierAccepted),
        carrierMessage: carrierRes.message || '',
        date: new Date().toISOString(),
        source: 'smart_relance'
      });

      const updatedOrder = db.updateOrder(order.id, {
        destinataire: newClient.nom,
        telephone: newClient.telephone,
        adresse: newClient.adresse,
        ville: newClient.ville,
        prix: newClient.prix,
        montantCOD: newClient.prix,
        commentaire: `${newClient.commentaire} [♻️ Relancé depuis ${prevClientInfo}]`,
        statut: 'RELENCE_NEW_CLIENT',
        statutLabel: '🔁 Relancé nouveau client',
        lastSync: new Date().toISOString(),
        trackingHistory: history
      });

      const updatedLead = db.updateLead(lead.id, {
        confirmation: 'Valider',
        convertedOrderId: order.id,
        commentaire: `${lead.commentaire ? lead.commentaire + ' | ' : ''}♻️ Smart Relance sur colis ${order.codeSuivi}`
      });

      db.logAction(
        'SMART_RELANCE',
        `♻️ Smart Relance (${carrier.toUpperCase()}): Colis ${order.codeSuivi} réaffecté de ${prevClientInfo} → ${newClient.nom} (${newClient.telephone}, ${newClient.ville}). API: ${carrierRes.carrierAccepted ? 'OK' : 'Manuel'}`
      );

      res.json({
        success: true,
        carrier,
        carrierAccepted: Boolean(carrierRes.carrierAccepted),
        carrierMessage: carrierRes.message || '',
        order: updatedOrder,
        lead: updatedLead,
        message: carrierRes.carrierAccepted
          ? `♻️ Smart Relance réussie sur ${carrier === 'forcelog' ? 'Forcelog' : 'Maberr'} ! Colis ${order.codeSuivi} réaffecté à ${newClient.nom} (0 stock redéduit).`
          : `♻️ Colis ${order.codeSuivi} réaffecté à ${newClient.nom} dans le système (0 stock redéduit). Pensez à confirmer le changement de destinataire dans ${carrier === 'forcelog' ? 'Forcelog' : 'Maberr'} (${carrierRes.message || 'API manuelle'}).`
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });
}

module.exports = { registerSmartRelanceRoutes };

// ─── 🕘 VERSION HISTORY, ROLLBACK & FULL BACKUP ROUTES (ADMIN ONLY) ─────────
function registerVersionRoutes(app, { db, versionHistoryService, requireAdmin, getActorName }) {
  app.get('/api/versions', requireAdmin, (req, res) => {
    try {
      const pruned = versionHistoryService.pruneAll(db);
      const settings = db.getSettings();
      const revisions = (settings.versionHistory || []).map(r => {
        const inferredOrigin = r.origin
          || (String(r.actor || '').toLowerCase().includes('syst') || /webhook|sync|auto/i.test(String(r.summary || '')) ? 'auto' : 'manual');
        return {
          id: r.id,
          timestamp: r.timestamp,
          actor: r.actor,
          origin: inferredOrigin,
          entity: r.entity,
          action: r.action,
          entityId: r.entityId,
          summary: r.summary,
          changes: r.changes || [],
          canRestore: Boolean(r.before || r.action === 'CREATE')
        };
      });
      const snapshots = (settings.versionSnapshots || []).map(s => ({
        id: s.id,
        timestamp: s.timestamp,
        actor: s.actor,
        auto: s.auto,
        label: s.label,
        counts: s.counts || {}
      }));
      res.json({
        success: true,
        retentionDays: pruned.retentionDays,
        revisions,
        snapshots
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/versions/retention', requireAdmin, (req, res) => {
    try {
      const days = Number(req.body?.retentionDays);
      if (![7, 10, 15, 30].includes(days)) {
        return res.status(400).json({ success: false, message: 'Durée invalide (7, 10, 15 ou 30 jours).' });
      }
      db.updateSettings({ versionRetentionDays: days });
      const stats = versionHistoryService.pruneAll(db);
      res.json({ success: true, ...stats, message: `Nettoyage automatique configuré sur ${days} jours.` });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/versions/snapshot', requireAdmin, (req, res) => {
    try {
      const label = String(req.body?.label || '').trim() || 'Point de sauvegarde manuel';
      const snap = versionHistoryService.createSnapshot(db, {
        actor: getActorName(req),
        label,
        auto: false
      });
      res.json({
        success: true,
        snapshot: snap ? { id: snap.id, timestamp: snap.timestamp, actor: snap.actor, label: snap.label, counts: snap.counts } : null,
        message: '📸 Point de sauvegarde créé avec succès !'
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/versions/restore/:id', requireAdmin, (req, res) => {
    try {
      const revId = req.params.id;
      const settings = db.getSettings();
      const rev = (settings.versionHistory || []).find(r => r.id === revId);
      if (!rev) return res.status(404).json({ success: false, message: 'Version introuvable ou expirée.' });

      const actor = getActorName(req);
      let restoredMsg = '';

      if (rev.entity === 'inventory') {
        if (rev.action === 'CREATE') {
          db.deleteInventoryItem(rev.entityId);
          restoredMsg = `Ajout annulé : ${rev.summary}`;
        } else if (rev.action === 'DELETE' && rev.before) {
          db.addInventoryItem(rev.before);
          restoredMsg = `Article d'inventaire restauré : ${rev.before.produit} (${rev.before.variante || ''})`;
        } else if (rev.action === 'UPDATE' && rev.before) {
          const current = (db.data.inventory || []).find(i => i.id === rev.entityId);
          if (current) {
            db.updateInventoryItem(rev.entityId, rev.before);
            versionHistoryService.recordRevision(db, {
              actor,
              entity: 'inventory',
              action: 'UPDATE',
              entityId: rev.entityId,
              summary: `↩️ Restauration Stock : ${rev.before.produit} (${rev.before.variante || ''})`,
              before: current,
              after: rev.before
            });
          } else {
            db.addInventoryItem(rev.before);
          }
          restoredMsg = `Stock restauré à l'état d'avant : ${rev.before.produit} (${rev.before.variante || ''})`;
        }
      } else if (rev.entity === 'order') {
        if ((rev.action === 'DELETE' || rev.action === 'ORDER_TO_LEAD') && rev.before) {
          const restoredOrder = db.addOrder(rev.before);
          const movedLeadId = rev.after?.movedToLeadId;
          if (movedLeadId) {
            if (rev.after?.wasExistingLead) {
              db.updateLead(movedLeadId, {
                confirmation: 'Valider',
                convertedOrderId: restoredOrder.id,
                orderCode: restoredOrder.codeSuivi || null
              });
            } else {
              db.deleteLead(movedLeadId);
            }
          }
          restoredMsg = `Commande ${rev.before.codeSuivi || rev.entityId} restaurée dans Commandes !`;
        } else if (rev.action === 'UPDATE' && rev.before) {
          const current = db.getOrderById(rev.entityId);
          if (current) {
            db.updateOrder(rev.entityId, rev.before);
            versionHistoryService.recordRevision(db, {
              actor,
              entity: 'order',
              action: 'UPDATE',
              entityId: rev.entityId,
              summary: `↩️ Restauration Commande ${rev.before.codeSuivi || rev.entityId}`,
              before: current,
              after: rev.before
            });
          } else {
            db.addOrder(rev.before);
          }
          restoredMsg = `Commande ${rev.before.codeSuivi || rev.entityId} restaurée à l'état précédent !`;
        }
      } else if (rev.entity === 'lead') {
        if (rev.action === 'DELETE' && rev.before) {
          db.addLead(rev.before);
          restoredMsg = `Lead restauré : ${rev.before.nom || rev.before.telephone}`;
        } else if (rev.action === 'UPDATE' && rev.before) {
          const current = db.getLeadById(rev.entityId);
          if (current) {
            db.updateLead(rev.entityId, rev.before);
            versionHistoryService.recordRevision(db, {
              actor,
              entity: 'lead',
              action: 'UPDATE',
              entityId: rev.entityId,
              summary: `↩️ Restauration Lead : ${rev.before.nom || rev.entityId}`,
              before: current,
              after: rev.before
            });
          } else {
            db.addLead(rev.before);
          }
          restoredMsg = `Lead ${rev.before.nom || ''} restauré à l'état précédent !`;
        }
      } else if (rev.entity === 'expense') {
        if (rev.action === 'DELETE' && rev.before) {
          db.upsertExpense(rev.before);
          restoredMsg = `Transaction financière restaurée (${rev.before.montant} DH) !`;
        }
      } else {
        return res.status(400).json({ success: false, message: 'Type de version non restaurable.' });
      }

      db.logAction('VERSION_RESTORE', `${actor} a restauré : ${restoredMsg}`);
      res.json({ success: true, message: `↩️ ${restoredMsg}` });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post('/api/versions/snapshot/:id/restore', requireAdmin, (req, res) => {
    try {
      const snapId = req.params.id;
      const scope = String(req.body?.scope || 'inventory');
      const settings = db.getSettings();
      const snap = (settings.versionSnapshots || []).find(s => s.id === snapId);
      if (!snap || !snap.data) {
        return res.status(404).json({ success: false, message: 'Point de sauvegarde introuvable.' });
      }

      const actor = getActorName(req);
      versionHistoryService.createSnapshot(db, {
        actor,
        label: `Auto-sauvegarde avant restauration (${snap.label})`,
        auto: true
      });

      let count = 0;
      if (scope === 'inventory' && Array.isArray(snap.data.inventory)) {
        for (const item of snap.data.inventory) {
          const exists = (db.data.inventory || []).find(i => i.id === item.id);
          if (exists) db.updateInventoryItem(item.id, item);
          else db.addInventoryItem(item);
          count++;
        }
      } else if (scope === 'expenses' && Array.isArray(snap.data.expenses)) {
        for (const exp of snap.data.expenses) {
          db.upsertExpense(exp);
          count++;
        }
      }

      db.logAction('SNAPSHOT_RESTORE', `${actor} a restauré le snapshot "${snap.label}" (${scope}: ${count} éléments).`);
      res.json({
        success: true,
        count,
        message: `↩️ Snapshot "${snap.label}" restauré (${count} éléments dans ${scope === 'inventory' ? 'Inventaire' : 'Finances'}) ! Une sauvegarde de sécurité a été créée avant.`
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ─── 💾 FULL SYSTEM BACKUP EXPORT (ADMIN ONLY) ──────────────
  app.get('/api/backup/full', requireAdmin, (req, res) => {
    try {
      const leads = db.getLeads ? db.getLeads() : [];
      const orders = db.getOrders ? db.getOrders() : [];
      const inventory = db.getInventoryWithCalculations ? db.getInventoryWithCalculations() : (db.data.inventory || []);
      const expenses = db.getExpenses ? db.getExpenses() : [];
      const products = typeof db.getProducts === 'function' ? db.getProducts() : (db.data.products || []);
      const users = typeof db.getUsers === 'function' ? db.getUsers(false) : [];

      res.json({
        success: true,
        exportedAt: new Date().toISOString(),
        counts: {
          leads: leads.length,
          orders: orders.length,
          inventory: inventory.length,
          expenses: expenses.length,
          products: products.length,
          users: users.length
        },
        data: {
          leads,
          orders,
          inventory,
          expenses,
          products,
          users
        }
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });
}

module.exports = { registerVersionRoutes };

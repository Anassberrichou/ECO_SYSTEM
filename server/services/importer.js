const axios = require('axios');
const db = require('../db');
const maberrService = require('./maberrService');

/**
 * Robust CSV parser that handles quotes, escaped quotes, commas and newlines
 */
function parseCSV(text) {
  const lines = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentField += '"';
        i++; // skip escaped quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if ((char === '\r' || char === '\n') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') {
        i++;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some(f => f !== '')) {
        lines.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }

  if (currentField || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some(f => f !== '')) {
      lines.push(currentRow);
    }
  }

  return lines;
}

/**
 * Extract Spreadsheet ID from Google Sheet URL
 */
function extractSheetId(url) {
  if (!url) return null;
  const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match) return match[1];
  // If user passed the raw ID directly
  if (/^[a-zA-Z0-9-_]{20,}$/.test(url.trim())) return url.trim();
  return null;
}

class ImporterService {
  /**
   * Fetch a sheet as CSV from Google Sheets public export URL
   */
  async fetchSheetCSV(sheetId, sheetName) {
    const encodedName = encodeURIComponent(sheetName);
    const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodedName}`;

    try {
      const response = await axios.get(url, {
        headers: { 'Accept': 'text/csv' },
        timeout: 15000
      });
      if (typeof response.data === 'string' && (response.data.includes('<!DOCTYPE html>') || response.data.includes('<html'))) {
        return null;
      }
      return response.data;
    } catch (err) {
      console.warn(`Could not fetch sheet "${sheetName}":`, err.message);
      return null;
    }
  }

  async fetchSheetWithFallback(sheetId, candidateNames) {
    for (const name of candidateNames) {
      const csv = await this.fetchSheetCSV(sheetId, name);
      if (csv && typeof csv === 'string' && !csv.includes('<!DOCTYPE html>') && csv.trim().length > 10) {
        return { name, csv };
      }
    }
    return null;
  }

  /**
   * Import all data from a Google Sheet URL
   */
  async importFromGoogleSheetUrl(sheetUrl) {
    const sheetId = extractSheetId(sheetUrl);
    if (!sheetId) {
      return {
        success: false,
        message: "Lien Google Sheet invalide. Assurez-vous d'avoir collé l'URL complète (ex: https://docs.google.com/spreadsheets/d/.../edit)"
      };
    }

    const results = {
      commandesCount: 0,
      leadsCount: 0,
      inventoryCount: 0,
      teamCount: 0,
      syncedWithMaberr: 0,
      errors: []
    };

    // 1. Fetch Commandes
    const cmdResult = await this.fetchSheetWithFallback(sheetId, ["Commandes", "commandes", "Orders", "orders", "Feuille 1", "Sheet1"]);
    const commandesCSV = cmdResult ? cmdResult.csv : null;
    if (commandesCSV) {
      const rows = parseCSV(commandesCSV);
      // Skip header row
      const dataRows = rows.slice(1);
      const importedOrders = [];

      for (const row of dataRows) {
        // According to user's Apps Script:
        // DATE: 1, CODE_SUIVI: 2, DESTINATAIRE: 3, TELEPHONE: 4, MARCHANDISE: 5,
        // QUANTITE: 6, PRIX: 7, VILLE: 8, ADRESSE: 9, COMMENTAIRE: 10,
        // VARIANTE: 11, CONFIRMATION: 12, STATUT: 13
        const destinataire = row[2];
        if (!destinataire) continue;

        const codeSuivi = row[1] || '';
        const telephone = row[3] || '';
        const marchandise = row[4] || '';
        const quantite = Number(row[5]) || 1;
        const prix = Number(row[6]) || 0;
        const ville = row[7] || '';
        const adresse = row[8] || '';
        const commentaire = row[9] || '';
        const variante = row[10] || '';
        const confirmation = row[11] || 'Valider';
        const statut = row[12] || 'NEW_PARCEL';

        importedOrders.push({
          id: codeSuivi ? `ord_${codeSuivi}` : `ord_sheet_${Date.now()}_${importedOrders.length}`,
          date: row[0] || new Date().toISOString().split('T')[0],
          codeSuivi,
          destinataire,
          telephone,
          marchandise,
          variante,
          quantite,
          prix,
          ville,
          adresse,
          commentaire,
          confirmation,
          statut,
          statutLabel: statut,
          maberrSent: Boolean(codeSuivi),
          importedFromSheet: true
        });
      }

      if (importedOrders.length > 0) {
        db.importOrdersBatch(importedOrders);
        results.commandesCount = importedOrders.length;
      }
    } else {
      results.errors.push("Feuille 'Commandes' non trouvée ou feuille protégée en privé.");
    }

    // 2. Fetch Leads
    const leadsResult = await this.fetchSheetWithFallback(sheetId, ["Leads", "leads", "Prospects", "prospects", "Feuille 2", "Sheet2"]);
    const leadsCSV = leadsResult ? leadsResult.csv : null;
    if (leadsCSV) {
      const rows = parseCSV(leadsCSV);
      const dataRows = rows.slice(1);
      const importedLeads = [];

      for (const row of dataRows) {
        // DATE: 1, NOM: 2, TELEPHONE: 3, PRODUIT: 4, QUANTITE: 5, PRIX: 6,
        // VILLE: 7, ADRESSE: 8, COMMENTAIRE: 9, VARIANTE: 10, SOURCE: 11, AGENT: 12, CONFIRMATION: 13
        const nom = row[1];
        if (!nom) continue;

        importedLeads.push({
          id: `lead_sheet_${Date.now()}_${importedLeads.length}`,
          date: row[0] || new Date().toISOString().split('T')[0],
          nom,
          telephone: row[2] || '',
          produit: row[3] || '',
          quantite: Number(row[4]) || 1,
          prix: Number(row[5]) || 0,
          ville: row[6] || '',
          adresse: row[7] || '',
          commentaire: row[8] || '',
          variante: row[9] || '',
          source: row[10] || 'WhatsApp',
          agent: row[11] || '',
          confirmation: row[12] || 'Réserve',
          createdAt: new Date().toISOString()
        });
      }

      if (importedLeads.length > 0) {
        db.importLeadsBatch(importedLeads);
        results.leadsCount = importedLeads.length;
      }
    }

    // 3. Fetch Inventaire
    const invResult = await this.fetchSheetWithFallback(sheetId, ["Inventaire", "inventaire", "Stock", "stock", "Inventory", "inventory", "Feuille 3", "Sheet3"]);
    const invCSV = invResult ? invResult.csv : null;
    if (invCSV) {
      const rows = parseCSV(invCSV);
      const dataRows = rows.slice(1);
      const importedInventory = [];

      for (const row of dataRows) {
        // PRODUIT: 1, VARIANTE: 2, STOCK_INITIAL: 3, COMMANDE_SORTIE: 4, VENDU: 5, STOCK_RESTANT: 6, PRIX_VENTE: 7, ALERTE: 8
        const produit = row[0];
        if (!produit) continue;

        importedInventory.push({
          id: `inv_sheet_${Date.now()}_${importedInventory.length}`,
          produit,
          variante: row[1] || '',
          stockInitial: Number(row[2]) || 0,
          prixVente: Number(row[6]) || 0,
          coutAchat: 0
        });
      }

      if (importedInventory.length > 0) {
        db.importInventoryBatch(importedInventory);
        results.inventoryCount = importedInventory.length;
      }
    }

    // 4. Fetch Équipe
    const eqResult = await this.fetchSheetWithFallback(sheetId, ["Équipe", "Equipe", "equipe", "Team", "team"]);
    const equipeCSV = eqResult ? eqResult.csv : null;
    if (equipeCSV) {
      const rows = parseCSV(equipeCSV);
      const dataRows = rows.slice(1);
      const importedTeam = [];

      for (const row of dataRows) {
        const nom = row[0];
        if (!nom) continue;

        importedTeam.push({
          id: `agent_sheet_${Date.now()}_${importedTeam.length}`,
          nom,
          role: row[1] || 'Confirmation',
          telephone: '',
          statut: 'Actif'
        });
      }

      if (importedTeam.length > 0) {
        db.importTeamBatch(importedTeam);
        results.teamCount = importedTeam.length;
      }
    }

    // Save DB
    db.save();
    db.logAction("GOOGLE_SHEET_IMPORTED", `Importation Google Sheet réussie: ${results.commandesCount} commandes, ${results.leadsCount} leads, ${results.inventoryCount} produits.`);

    return {
      success: results.commandesCount > 0 || results.leadsCount > 0 || results.inventoryCount > 0,
      results
    };
  }

  /**
   * Import data directly from JSON (e.g. sent by Google Apps Script exporter)
   */
  importFromJSON(payload) {
    let importedOrders = 0;
    let importedLeads = 0;
    let importedInventory = 0;
    let importedTeam = 0;

    if (Array.isArray(payload.orders) && payload.orders.length > 0) {
      importedOrders = db.importOrdersBatch(payload.orders);
    }

    if (Array.isArray(payload.leads) && payload.leads.length > 0) {
      importedLeads = db.importLeadsBatch(payload.leads);
    }

    if (Array.isArray(payload.inventory) && payload.inventory.length > 0) {
      importedInventory = db.importInventoryBatch(payload.inventory);
    }

    if (Array.isArray(payload.team) && payload.team.length > 0) {
      importedTeam = db.importTeamBatch(payload.team);
    }

    db.save();
    db.logAction("JSON_IMPORTED", `Données importées: ${importedOrders} commandes, ${importedLeads} leads, ${importedInventory} articles.`);

    return {
      success: true,
      results: {
        commandesCount: importedOrders,
        leadsCount: importedLeads,
        inventoryCount: importedInventory,
        teamCount: importedTeam
      }
    };
  }

  /**
   * Return Google Apps Script snippet to export all sheets directly from Google Sheets to this web app
   */
  getAppsScriptSnippet(serverUrl = "http://localhost:5000") {
    return `// ============================================================
//   🚀 EXPORTATEUR GOOGLE SHEET ➜ WEB APP MaberrCOD Pro
//   Collez cette fonction dans votre Apps Script pour exporter
//   vos vraies données vers votre nouvelle application web en 1 clic !
// ============================================================
function exporterVersApplicationWeb() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const urlWeb = "${serverUrl}/api/import/json";

  // 1. Lire Commandes
  const sheetCmd = ss.getSheetByName("Commandes");
  const orders = [];
  if (sheetCmd) {
    const data = sheetCmd.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const r = data[i];
      if (!r[2]) continue; // destinataire manquant
      orders.push({
        date:         r[0] ? Utilities.formatDate(new Date(r[0]), "GMT+1", "yyyy-MM-dd") : "",
        codeSuivi:    String(r[1] || ""),
        destinataire: String(r[2] || ""),
        telephone:    String(r[3] || ""),
        marchandise:  String(r[4] || ""),
        quantite:     Number(r[5]) || 1,
        prix:         Number(r[6]) || 0,
        ville:        String(r[7] || ""),
        adresse:      String(r[8] || ""),
        commentaire:  String(r[9] || ""),
        variante:     String(r[10] || ""),
        confirmation: String(r[11] || "Valider"),
        statut:       String(r[12] || "NEW_PARCEL")
      });
    }
  }

  // 2. Lire Leads
  const sheetLeads = ss.getSheetByName("Leads");
  const leads = [];
  if (sheetLeads) {
    const data = sheetLeads.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const r = data[i];
      if (!r[1]) continue; // nom manquant
      leads.push({
        date:         r[0] ? Utilities.formatDate(new Date(r[0]), "GMT+1", "yyyy-MM-dd") : "",
        nom:          String(r[1] || ""),
        telephone:    String(r[2] || ""),
        produit:      String(r[3] || ""),
        quantite:     Number(r[4]) || 1,
        prix:         Number(r[5]) || 0,
        ville:        String(r[6] || ""),
        adresse:      String(r[7] || ""),
        commentaire:  String(r[8] || ""),
        variante:     String(r[9] || ""),
        source:       String(r[10] || "WhatsApp"),
        agent:        String(r[11] || ""),
        confirmation: String(r[12] || "Réserve")
      });
    }
  }

  // 3. Lire Inventaire
  const sheetInv = ss.getSheetByName("Inventaire");
  const inventory = [];
  if (sheetInv) {
    const data = sheetInv.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      const r = data[i];
      if (!r[0]) continue; // produit manquant
      inventory.push({
        produit:      String(r[0] || ""),
        variante:     String(r[1] || ""),
        stockInitial: Number(r[2]) || 0,
        prixVente:    Number(r[6]) || 0
      });
    }
  }

  // 4. Envoyer à l'application web
  const payload = JSON.stringify({ orders: orders, leads: leads, inventory: inventory });
  
  try {
    const response = UrlFetchApp.fetch(urlWeb, {
      method: "POST",
      contentType: "application/json",
      payload: payload,
      muteHttpExceptions: true
    });
    
    SpreadsheetApp.getUi().alert(
      "✅ IMPORTATION RÉUSSIE !\\n\\n" +
      orders.length + " commandes transférées\\n" +
      leads.length + " leads transférés\\n" +
      inventory.length + " articles de stock transférés\\n\\n" +
      "Rafraîchissez votre application web !"
    );
  } catch(e) {
    SpreadsheetApp.getUi().alert("❌ Erreur de transfert : " + e.message);
  }
}`;
  }
}

module.exports = new ImporterService();

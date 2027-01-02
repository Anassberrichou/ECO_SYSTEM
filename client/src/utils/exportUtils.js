// ─── Export Utilities ─── Real Excel / Google Sheets (.xlsx) exports with auto-sized columns ───
import * as XLSX from 'xlsx';

function buildWorksheet(data, columns) {
  const rows = (data || []).map(row => {
    const obj = {};
    for (const c of columns) {
      const raw = typeof c.value === 'function' ? c.value(row) : (row[c.key] ?? '');
      // Preserve leading zeros on phone numbers and tracking codes as text
      obj[c.label] = raw === null || raw === undefined ? '' : raw;
    }
    return obj;
  });

  const ws = rows.length > 0
    ? XLSX.utils.json_to_sheet(rows, { header: columns.map(c => c.label) })
    : XLSX.utils.aoa_to_sheet([columns.map(c => c.label)]);

  // Auto-fit column widths so everything looks super clean in Excel & Google Sheets
  ws['!cols'] = columns.map(c => {
    let maxLen = String(c.label || '').length + 2;
    for (const r of rows.slice(0, 500)) {
      const len = String(r[c.label] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 2, 10), 42) };
  });

  return ws;
}

export function exportToCSV(data, filename, columns, sheetName = 'Données') {
  const wb = XLSX.utils.book_new();
  const ws = buildWorksheet(data, columns);
  XLSX.utils.book_append_sheet(wb, ws, String(sheetName || 'Données').slice(0, 31));
  const dateTag = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `${filename}_${dateTag}.xlsx`);
}

export const ORDERS_COLUMNS = [
  { key: 'date', label: 'Date' },
  { key: 'codeSuivi', label: 'Code Suivi' },
  { key: 'destinataire', label: 'Destinataire' },
  { key: 'telephone', label: 'Téléphone', value: r => String(r.telephone || '') },
  { key: 'ville', label: 'Ville' },
  { key: 'adresse', label: 'Adresse' },
  { key: 'marchandise', label: 'Produit' },
  { key: 'variante', label: 'Variante' },
  { key: 'quantite', label: 'Quantité', value: r => Number(r.quantite) || 1 },
  { key: 'prix', label: 'Prix (DH)', value: r => Number(r.prix) || 0 },
  { key: 'montantCOD', label: 'Montant COD (DH)', value: r => Number(r.montantCOD || r.prix) || 0 },
  { key: 'transporteur', label: 'Transporteur' },
  { key: 'agent', label: 'Agent' },
  { key: 'confirmation', label: 'Confirmation' },
  { key: 'statut', label: 'Statut Code' },
  { key: 'statutLabel', label: 'Statut Livraison' },
  { key: 'echange', label: 'Échange', value: r => (r.echange ? 'Oui' : 'Non') },
  { key: 'commentaire', label: 'Commentaire' },
  { key: 'importedFromSheet', label: 'Importé Sheet', value: r => (r.importedFromSheet ? 'Oui' : 'Non') },
  { key: 'createdAt', label: 'Date Création' },
];

export const LEADS_COLUMNS = [
  { key: 'date', label: 'Date' },
  { key: 'nom', label: 'Nom Client' },
  { key: 'telephone', label: 'Téléphone', value: r => String(r.telephone || '') },
  { key: 'ville', label: 'Ville' },
  { key: 'adresse', label: 'Adresse' },
  { key: 'produit', label: 'Produit' },
  { key: 'variante', label: 'Variante' },
  { key: 'quantite', label: 'Quantité', value: r => Number(r.quantite) || 1 },
  { key: 'prix', label: 'Prix (DH)', value: r => Number(r.prix) || 0 },
  { key: 'source', label: 'Source' },
  { key: 'agent', label: 'Agent' },
  { key: 'transporteur', label: 'Transporteur' },
  { key: 'confirmation', label: 'Confirmation' },
  { key: 'isDuplicate', label: 'Doublon', value: r => (r.isDuplicate ? 'Oui' : 'Non') },
  { key: 'orderCode', label: 'Code Commande' },
  { key: 'commentaire', label: 'Commentaire' },
  { key: 'createdAt', label: 'Date Création' },
];

export const INVENTORY_COLUMNS = [
  { key: 'produit', label: 'Produit' },
  { key: 'variante', label: 'Variante' },
  { key: 'stockInitial', label: 'Stock Initial', value: r => Number(r.stockInitial) || 0 },
  { key: 'commandeSortie', label: 'En Sortie', value: r => Number(r.commandeSortie) || 0 },
  { key: 'vendu', label: 'Vendu', value: r => Number(r.vendu) || 0 },
  { key: 'stockRestant', label: 'Stock Restant', value: r => Number(r.stockRestant) || 0 },
  { key: 'stockDisponible', label: 'Stock Disponible', value: r => Number(r.stockDisponible ?? r.stockRestant) || 0 },
  { key: 'prixVente', label: 'Prix Vente (DH)', value: r => Number(r.prixVente) || 0 },
  { key: 'coutAchat', label: 'Coût Achat (DH)', value: r => Number(r.coutAchat) || 0 },
];

export const EXPENSES_COLUMNS = [
  { key: 'date', label: 'Date' },
  { key: 'type', label: 'Catégorie' },
  { key: 'produit', label: 'Produit' },
  { key: 'source', label: 'Source' },
  { key: 'montant', label: 'Montant (DH)', value: r => Number(r.montant) || 0 },
  { key: 'description', label: 'Description' },
  { key: 'createdAt', label: 'Date Création' },
];

function buildClientsRows(orders = []) {
  const map = {};
  orders.forEach(o => {
    const p = String(o.telephone || '').trim();
    if (!p) return;
    if (!map[p]) {
      map[p] = {
        nom: o.destinataire || '',
        telephone: p,
        ville: o.ville || '',
        nbCommandes: 0,
        livrees: 0,
        retours: 0,
        totalCOD: 0,
        derniereCommande: ''
      };
    }
    const c = map[p];
    c.nbCommandes++;
    const st = `${o.statut || ''} ${o.statutLabel || ''}`.toLowerCase();
    if (st.includes('delivered') || st.includes('livré')) {
      c.livrees++;
      c.totalCOD += Number(o.montantCOD || o.prix) || 0;
    } else if (st.includes('return') || st.includes('retour') || st.includes('refus') || st.includes('reçu par client')) {
      c.retours++;
    }
    const d = o.date || o.createdAt || '';
    if (d > c.derniereCommande) c.derniereCommande = d;
  });
  return Object.values(map).map(c => ({
    ...c,
    tauxLivraison: (c.livrees + c.retours) > 0 ? `${Math.round((c.livrees / (c.livrees + c.retours)) * 100)}%` : '—'
  }));
}

export const CLIENTS_COLUMNS = [
  { key: 'nom', label: 'Client' },
  { key: 'telephone', label: 'Téléphone' },
  { key: 'ville', label: 'Ville' },
  { key: 'nbCommandes', label: 'Total Commandes' },
  { key: 'livrees', label: 'Livrées' },
  { key: 'retours', label: 'Retours' },
  { key: 'tauxLivraison', label: 'Taux Livraison' },
  { key: 'totalCOD', label: 'CA Livré (DH)' },
  { key: 'derniereCommande', label: 'Dernière Commande' },
];

export function exportOrdersToCSV(orders, filename = 'commandes_complet') {
  exportToCSV(orders, filename, ORDERS_COLUMNS, 'Commandes');
}

export function exportLeadsCompleteToCSV(leads, filename = 'leads_complet') {
  exportToCSV(leads, filename, LEADS_COLUMNS, 'Leads');
}

export function exportInventoryToCSV(inventory, filename = 'inventaire_complet') {
  exportToCSV(inventory, filename, INVENTORY_COLUMNS, 'Inventaire');
}

export function exportExpensesCompleteToCSV(expenses, filename = 'finances_complet') {
  exportToCSV(expenses, filename, EXPENSES_COLUMNS, 'Finances');
}

export function exportClientsToCSV(orders, filename = 'clients_crm') {
  exportToCSV(buildClientsRows(orders), filename, CLIENTS_COLUMNS, 'Clients CRM');
}

export function exportFinanceToCSV(productFinance) {
  exportToCSV(productFinance, 'finance_produits', [
    { key: 'produit', label: 'Produit' },
    { key: 'qteVendue', label: 'Qté Vendue' },
    { key: 'chiffreAffaires', label: 'CA Livré (DH)' },
    { key: 'coutAchat', label: 'Coût Achat (DH)' },
    { key: 'margeBrute', label: 'Marge Brute (DH)' },
    { key: 'margePct', label: 'Marge (%)' },
  ], 'Finances Produits');
}

/**
 * 1-Click Full Multi-Sheet Excel / Google Sheets Workbook (.xlsx)
 * Contains 5 neatly formatted tabs: Commandes, Leads, Inventaire, Finances, Clients CRM
 */
export function exportFullBackupXLSX({ orders = [], leads = [], inventory = [], expenses = [], monthSuffix = 'complet' }) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildWorksheet(orders, ORDERS_COLUMNS), 'Commandes');
  XLSX.utils.book_append_sheet(wb, buildWorksheet(leads, LEADS_COLUMNS), 'Leads');
  XLSX.utils.book_append_sheet(wb, buildWorksheet(inventory, INVENTORY_COLUMNS), 'Inventaire');
  XLSX.utils.book_append_sheet(wb, buildWorksheet(expenses, EXPENSES_COLUMNS), 'Finances');
  XLSX.utils.book_append_sheet(wb, buildWorksheet(buildClientsRows(orders), CLIENTS_COLUMNS), 'Clients CRM');
  const dateTag = new Date().toISOString().split('T')[0];
  XLSX.writeFile(wb, `ECO_SYSTEM_BACKUP_${monthSuffix}_${dateTag}.xlsx`);
}

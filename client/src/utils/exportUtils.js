// ─── Export Utilities ─── CSV exports for Orders, Inventory, Clients ───

export function exportToCSV(data, filename, columns) {
  const headers = columns.map(c => `"${String(c.label || '').replace(/"/g, '""')}"`).join(',');
  const rows = data.map(row =>
    columns.map(c => {
      const raw = typeof c.value === 'function' ? c.value(row) : (row[c.key] ?? '');
      const val = String(raw ?? '');
      return (val.includes(',') || val.includes('"') || val.includes('\n') || val.includes('\r'))
        ? `"${val.replace(/"/g, '""')}"`
        : val;
    }).join(',')
  );
  const csv = '\uFEFF' + [headers, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportOrdersToCSV(orders, filename = 'commandes_complet') {
  exportToCSV(orders, filename, [
    { key: 'date', label: 'Date' },
    { key: 'codeSuivi', label: 'Code Suivi' },
    { key: 'destinataire', label: 'Destinataire' },
    { key: 'telephone', label: 'Téléphone' },
    { key: 'ville', label: 'Ville' },
    { key: 'adresse', label: 'Adresse' },
    { key: 'marchandise', label: 'Produit' },
    { key: 'variante', label: 'Variante' },
    { key: 'quantite', label: 'Quantité' },
    { key: 'prix', label: 'Prix (DH)' },
    { key: 'montantCOD', label: 'Montant COD (DH)' },
    { key: 'transporteur', label: 'Transporteur' },
    { key: 'agent', label: 'Agent' },
    { key: 'confirmation', label: 'Confirmation' },
    { key: 'statut', label: 'Statut Code' },
    { key: 'statutLabel', label: 'Statut Livraison' },
    { key: 'echange', label: 'Échange', value: r => (r.echange ? 'Oui' : 'Non') },
    { key: 'commentaire', label: 'Commentaire' },
    { key: 'importedFromSheet', label: 'Importé Sheet', value: r => (r.importedFromSheet ? 'Oui' : 'Non') },
    { key: 'createdAt', label: 'Date Création' },
  ]);
}

export function exportLeadsCompleteToCSV(leads, filename = 'leads_complet') {
  exportToCSV(leads, filename, [
    { key: 'date', label: 'Date' },
    { key: 'nom', label: 'Nom Client' },
    { key: 'telephone', label: 'Téléphone' },
    { key: 'ville', label: 'Ville' },
    { key: 'adresse', label: 'Adresse' },
    { key: 'produit', label: 'Produit' },
    { key: 'variante', label: 'Variante' },
    { key: 'quantite', label: 'Quantité' },
    { key: 'prix', label: 'Prix (DH)' },
    { key: 'source', label: 'Source' },
    { key: 'agent', label: 'Agent' },
    { key: 'transporteur', label: 'Transporteur' },
    { key: 'confirmation', label: 'Confirmation' },
    { key: 'isDuplicate', label: 'Doublon', value: r => (r.isDuplicate ? 'Oui' : 'Non') },
    { key: 'orderCode', label: 'Code Commande' },
    { key: 'commentaire', label: 'Commentaire' },
    { key: 'createdAt', label: 'Date Création' },
  ]);
}

export function exportExpensesCompleteToCSV(expenses, filename = 'finances_complet') {
  exportToCSV(expenses, filename, [
    { key: 'date', label: 'Date' },
    { key: 'type', label: 'Catégorie' },
    { key: 'produit', label: 'Produit' },
    { key: 'source', label: 'Source' },
    { key: 'montant', label: 'Montant (DH)' },
    { key: 'description', label: 'Description' },
    { key: 'createdAt', label: 'Date Création' },
  ]);
}

export function exportInventoryToCSV(inventory) {
  exportToCSV(inventory, 'inventaire', [
    { key: 'produit', label: 'Produit' },
    { key: 'variante', label: 'Variante' },
    { key: 'stockInitial', label: 'Stock Initial' },
    { key: 'commandeSortie', label: 'En Sortie' },
    { key: 'vendu', label: 'Vendu' },
    { key: 'stockRestant', label: 'Stock Restant' },
    { key: 'prixVente', label: 'Prix Vente (DH)' },
    { key: 'coutAchat', label: 'Coût Achat (DH)' },
    { key: 'alerte', label: 'Alerte' },
  ]);
}

export function exportClientsToCSV(orders) {
  const map = {};
  orders.forEach(o => {
    const p = o.telephone;
    if (!p) return;
    if (!map[p]) map[p] = { nom: o.destinataire, telephone: p, ville: o.ville, nbCommandes: 0, totalCOD: 0, derniereCommande: '' };
    map[p].nbCommandes++;
    map[p].totalCOD += Number(o.montantCOD || o.prix) || 0;
    const d = o.createdAt || o.dateEnvoi;
    if (d && (!map[p].derniereCommande || d > map[p].derniereCommande)) map[p].derniereCommande = d;
  });
  exportToCSV(Object.values(map), 'clients_crm', [
    { key: 'nom', label: 'Nom Client' },
    { key: 'telephone', label: 'Téléphone' },
    { key: 'ville', label: 'Ville' },
    { key: 'nbCommandes', label: 'Nb Commandes' },
    { key: 'totalCOD', label: 'Total COD (DH)' },
    { key: 'derniereCommande', label: 'Dernière Commande' },
  ]);
}

export function exportFinanceToCSV(financeRows) {
  exportToCSV(financeRows, 'rapport_financier', [
    { key: 'produit', label: 'Produit' },
    { key: 'qteVendue', label: 'Qté Vendue' },
    { key: 'chiffreAffaires', label: "Chiffre d'Affaires (DH)" },
    { key: 'coutAchat', label: 'Coût Achat (DH)' },
    { key: 'margeBrute', label: 'Marge Brute (DH)' },
    { key: 'margePct', label: 'Marge (%)' },
  ]);
}

// ─── Export Utilities ─── CSV exports for Orders, Inventory, Clients ───

export function exportToCSV(data, filename, columns) {
  const headers = columns.map(c => c.label).join(',');
  const rows = data.map(row =>
    columns.map(c => {
      const val = row[c.key] ?? '';
      return typeof val === 'string' && (val.includes(',') || val.includes('"'))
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

export function exportOrdersToCSV(orders) {
  exportToCSV(orders, 'commandes_maberr', [
    { key: 'codeSuivi', label: 'Code Suivi' },
    { key: 'destinataire', label: 'Client' },
    { key: 'telephone', label: 'Téléphone' },
    { key: 'ville', label: 'Ville' },
    { key: 'marchandise', label: 'Produit' },
    { key: 'montantCOD', label: 'Montant COD (DH)' },
    { key: 'prix', label: 'Prix (DH)' },
    { key: 'statutLabel', label: 'Statut' },
    { key: 'confirmation', label: 'Confirmation' },
    { key: 'dateEnvoi', label: 'Date Envoi' },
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

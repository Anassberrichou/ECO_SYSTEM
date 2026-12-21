import React, { useState, useEffect } from 'react';
import { X, Save, Phone, MapPin, Package, Tag, DollarSign, MessageSquare, User, CheckCircle2 } from 'lucide-react';

export function EditLeadModal({ lead, onClose, onSave, inventory, cities, team }) {
  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [ville, setVille] = useState('');
  const [adresse, setAdresse] = useState('');
  const [produit, setProduit] = useState('');
  const [variante, setVariante] = useState('');
  const [quantite, setQuantite] = useState(1);
  const [prix, setPrix] = useState(0);
  const [commentaire, setCommentaire] = useState('');
  const [agent, setAgent] = useState('');
  const [confirmation, setConfirmation] = useState('Réserve');
  const [transporteur, setTransporteur] = useState('maberr');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setNom(lead.nom || '');
    setTelephone(lead.telephone || '');
    setVille(lead.ville || '');
    setAdresse(lead.adresse || '');
    setProduit(lead.produit || '');
    setVariante(lead.variante || '');
    setQuantite(lead.quantite || 1);
    setPrix(lead.prix ?? 0);
    setCommentaire(lead.commentaire || '');
    setAgent(lead.agent || '');
    setConfirmation(lead.confirmation || 'Réserve');
    setTransporteur(lead.transporteur || 'maberr');
  }, [lead]);

  if (!lead) return null;

  const uniqueProducts = [...new Set((inventory || []).map((i) => i.produit).filter(Boolean))];
  const availableVariants = (inventory || [])
    .filter((i) => i.produit === produit && i.variante)
    .map((i) => i.variante);

  const handleProductSelect = (prod) => {
    setProduit(prod);
    const item = (inventory || []).find((i) => i.produit === prod);
    if (item && item.prixVente && (!prix || Number(prix) === 0)) {
      setPrix(item.prixVente * (Number(quantite) || 1));
    }
  };

  const submitForm = async (overrideConfirmation) => {
    if (!nom.trim() || !telephone.trim()) {
      alert('Veuillez remplir au moins le nom et le téléphone.');
      return;
    }
    setSaving(true);
    try {
      await onSave(lead.id, {
        nom: nom.trim(),
        telephone: telephone.trim(),
        ville: ville.trim(),
        adresse: adresse.trim(),
        produit: produit.trim(),
        variante: variante.trim(),
        quantite: Number(quantite) || 1,
        prix: Number(prix) || 0,
        commentaire: commentaire.trim(),
        agent: agent || 'Non assigné',
        confirmation: overrideConfirmation || confirmation,
        transporteur
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-purple-700 to-indigo-600 px-6 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">Fiche Lead — {lead.nom || 'Client'}</h3>
              <p className="text-purple-100 text-[11px]">{lead.source || 'Manuel'} • {lead.date || ''}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/20 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 text-xs">
          {/* Client + Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Nom Client *</label>
              <input
                type="text"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="Nom complet"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-semibold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Téléphone *</label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={telephone}
                  onChange={(e) => setTelephone(e.target.value)}
                  placeholder="06XXXXXXXX"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-mono font-semibold"
                />
              </div>
            </div>
          </div>

          {/* Ville + Adresse */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Ville (Maberr)</label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  list="edit-lead-cities"
                  value={ville}
                  onChange={(e) => setVille(e.target.value)}
                  placeholder="Casablanca, Rabat..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-semibold"
                />
                <datalist id="edit-lead-cities">
                  {(cities || []).map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Adresse</label>
              <input
                type="text"
                value={adresse}
                onChange={(e) => setAdresse(e.target.value)}
                placeholder="Quartier, Rue, N°..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
              />
            </div>
          </div>

          {/* Produit + Variante */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Produit</label>
              <div className="relative">
                <Package className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  list="edit-lead-products"
                  value={produit}
                  onChange={(e) => handleProductSelect(e.target.value)}
                  placeholder="Nom du produit"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-semibold"
                />
                <datalist id="edit-lead-products">
                  {uniqueProducts.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Variante (Couleur / Taille)</label>
              <div className="relative">
                <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  list="edit-lead-variants"
                  value={variante}
                  onChange={(e) => setVariante(e.target.value)}
                  placeholder="Ex: Noir / 42"
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
                />
                <datalist id="edit-lead-variants">
                  {availableVariants.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          {/* Quantité + Prix + Agent */}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Quantité</label>
              <input
                type="number"
                min="1"
                value={quantite}
                onChange={(e) => setQuantite(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Prix (DH)</label>
              <div className="relative">
                <DollarSign className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="number"
                  min="0"
                  value={prix}
                  onChange={(e) => setPrix(e.target.value)}
                  className="w-full pl-7 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-bold text-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Agent</label>
              <select
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium bg-white"
              >
                <option value="">Non assigné</option>
                {(team || []).map((t) => (
                  <option key={t.id || t.nom} value={t.nom}>
                    {t.nom}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Statut Confirmation + Transporteur + Commentaire */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Statut Confirmation</label>
              <select
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-semibold bg-white"
              >
                <option value="Réserve">⏳ Réserve</option>
                <option value="Att de répondre">💬 Att de répondre (WA)</option>
                <option value="Pas de reponse 1">📵 Pas de réponse 1 (WA)</option>
                <option value="Pas de reponse 2">📵 Pas de réponse 2 (WA)</option>
                <option value="Pas de reponse 3">📵 Pas de réponse 3 (WA)</option>
                <option value="Annuler">❌ Annuler (WA)</option>
                <option value="Valider">✅ Valider → Livraison</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Société de Livraison</label>
              <select
                value={transporteur}
                onChange={(e) => setTransporteur(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-bold bg-white"
              >
                <option value="maberr">🔴 Maberr</option>
                <option value="forcelog">🔵 Forcelog</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Note / Commentaire</label>
            <div className="relative">
              <MessageSquare className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={commentaire}
                onChange={(e) => setCommentaire(e.target.value)}
                placeholder="Remarque pour le livreur..."
                className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 font-medium"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold text-xs hover:bg-slate-100 cursor-pointer"
          >
            Annuler
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => submitForm()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Enregistrer</span>
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={() => submitForm('Valider')}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Valider & Envoyer ({transporteur === 'forcelog' ? 'Forcelog' : 'Maberr'})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
export default EditLeadModal;

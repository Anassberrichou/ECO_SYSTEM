import React, { useState } from 'react';
import { X, UserPlus, Phone, MapPin, Package, Tag, DollarSign, MessageSquare } from 'lucide-react';

export function NewLeadModal({ isOpen, onClose, onSave, inventory, cities, team }) {
  if (!isOpen) return null;

  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [produit, setProduit] = useState('');
  const [variante, setVariante] = useState('');
  const [quantite, setQuantite] = useState(1);
  const [prix, setPrix] = useState('');
  const [ville, setVille] = useState('Casablanca');
  const [adresse, setAdresse] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [source, setSource] = useState('WhatsApp');
  const [transporteur, setTransporteur] = useState('maberr');
  const [agent, setAgent] = useState((team && team[0]?.nom) || '');
  const [isCustomProduct, setIsCustomProduct] = useState(false);
  const [isCustomVariant, setIsCustomVariant] = useState(false);

  // Unique products from inventory

  const uniqueProducts = [...new Set((inventory || []).map((i) => i.produit).filter(Boolean))];

  // Variants for chosen product
  const availableVariants = (inventory || [])
    .filter((i) => i.produit === produit && i.variante)
    .map((i) => i.variante);

  // Handle product select: auto-set price if available
  const handleProductChange = (prod) => {
    if (prod === '__custom__') {
      setIsCustomProduct(true);
      setProduit('');
      return;
    }
    setProduit(prod);
    const item = (inventory || []).find((i) => i.produit === prod);
    if (item && item.prixVente) {
      setPrix(item.prixVente * quantite);
    }
  };

  const [trustScore, setTrustScore] = useState(null);

  // Moroccan phone formatting on input + live trust score check
  const handlePhoneChange = async (val) => {
    let clean = val.replace(/\D/g, '');
    if (clean.length === 9 && (clean.startsWith('6') || clean.startsWith('7'))) {
      clean = '0' + clean;
    }
    setTelephone(clean);

    if (clean.length >= 9) {
      try {
        const token = localStorage.getItem('maberr_token');
        const res = await fetch(`/api/clients/trust-score/${clean}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const data = await res.json();
        if (data.success) setTrustScore(data.data);
      } catch (e) {
        console.error('Trust score check error:', e);
      }
    } else {
      setTrustScore(null);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!nom || !telephone || !produit) {
      alert('Veuillez remplir au moins le nom, téléphone et produit.');
      return;
    }

    onSave({
      nom,
      telephone,
      produit,
      variante,
      quantite: Number(quantite) || 1,
      prix: Number(prix) || 0,
      ville,
      adresse,
      commentaire,
      source,
      transporteur,
      agent,
      confirmation: 'Réserve',
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <h3 className="font-black text-slate-900 text-lg">Nouveau Lead</h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 🛡️ Real-time Blacklist & Risk Warning Banner */}
        {trustScore && (trustScore.isBlacklisted || trustScore.level === 'HIGH_RISK') && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2.5 text-xs text-rose-800 animate-pulse">
            <span className="text-base">⚠️</span>
            <div>
              <p className="font-black">{trustScore.isBlacklisted ? 'CLIENT DANS LA LISTE NOIRE (BLACKLIST) !' : 'ATTENTION : CLIENT À RISQUE ÉLEVÉ !'}</p>
              <p className="text-[11px] text-rose-600 mt-0.5">{trustScore.motif || trustScore.label}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          {/* Client Name & Phone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Nom du client *</label>
              <input
                type="text"
                required
                placeholder="Ex: Youssef Bennani"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700">Téléphone *</label>
                {trustScore && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${trustScore.isBlacklisted ? 'bg-rose-100 text-rose-800' : trustScore.score >= 80 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                    Score: {trustScore.score}%
                  </span>
                )}
              </div>
              <input
                type="tel"
                required
                placeholder="06XXXXXXXX"
                value={telephone}
                onChange={(e) => handlePhoneChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 font-mono"
              />
            </div>
          </div>

          {/* Product & Variant */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block font-bold text-slate-700">Produit *</label>
                {uniqueProducts.length > 0 && isCustomProduct && (
                  <button
                    type="button"
                    onClick={() => { setIsCustomProduct(false); setProduit(''); }}
                    className="text-[10px] text-purple-600 hover:underline font-bold"
                  >
                    Choisir dans la liste
                  </button>
                )}
              </div>
              {uniqueProducts.length === 0 || isCustomProduct ? (
                <input
                  type="text"
                  required
                  placeholder="Ex: Asics Gel Kayano 14..."
                  value={produit}
                  onChange={(e) => setProduit(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              ) : (
                <select
                  value={produit}
                  onChange={(e) => handleProductChange(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                >
                  <option value="">Sélectionner un produit...</option>
                  {uniqueProducts.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                  <option value="__custom__">✍️ Saisir manuellement...</option>
                </select>
              )}
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block font-bold text-slate-700">Variante (Couleur/Taille)</label>
                {availableVariants.length > 0 && isCustomVariant && (
                  <button
                    type="button"
                    onClick={() => { setIsCustomVariant(false); setVariante(''); }}
                    className="text-[10px] text-purple-600 hover:underline font-bold"
                  >
                    Choisir dans la liste
                  </button>
                )}
              </div>
              {availableVariants.length > 0 && !isCustomVariant ? (
                <select
                  value={variante}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setIsCustomVariant(true);
                      setVariante('');
                    } else {
                      setVariante(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                >
                  <option value="">Sélectionner variante...</option>
                  {availableVariants.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                  <option value="__custom__">✍️ Saisir manuellement...</option>
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="Ex: Noir 42, XL..."
                  value={variante}
                  onChange={(e) => setVariante(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                />
              )}
            </div>
          </div>

          {/* Quantity & Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Quantité</label>
              <input
                type="number"
                min="1"
                value={quantite}
                onChange={(e) => setQuantite(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Prix Total (DH) *</label>
              <input
                type="number"
                required
                placeholder="450"
                value={prix}
                onChange={(e) => setPrix(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 font-bold"
              />
            </div>
          </div>

          {/* City & Address */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Ville Maberr *</label>
              <input
                list="maberr-cities"
                value={ville}
                onChange={(e) => setVille(e.target.value)}
                placeholder="Sélectionner ou chercher ville..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              />
              <datalist id="maberr-cities">
                {cities.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Adresse de livraison</label>
              <input
                type="text"
                placeholder="Quartier, Rue, N°..."
                value={adresse}
                onChange={(e) => setAdresse(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              />
            </div>
          </div>

          {/* Source, Transporteur & Assigned Agent */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Source du Lead</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              >
                <option value="WhatsApp">💬 WhatsApp</option>
                <option value="Facebook">📘 Facebook Ads</option>
                <option value="TikTok">🎵 TikTok Ads</option>
                <option value="Appel">📞 Appel Téléphonique</option>
                <option value="Site Web">🌐 Site Web / Landing Page</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Transporteur</label>
              <select
                value={transporteur}
                onChange={(e) => setTransporteur(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20 font-bold"
              >
                <option value="maberr">🔴 Maberr</option>
                <option value="forcelog">🔵 Forcelog</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Agent de Confirmation</label>
              <select
                value={agent}
                onChange={(e) => setAgent(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
              >
                <option value="">Non assigné</option>
                {team.map((t) => (
                  <option key={t.id} value={t.nom}>
                    {t.nom} ({t.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Comment */}
          <div>
            <label className="block font-bold text-slate-700 mb-1">Commentaire / Note</label>
            <input
              type="text"
              placeholder="Ex: Demande confirmation le matin..."
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold shadow-md shadow-purple-600/20 cursor-pointer"
            >
              Enregistrer le Lead
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

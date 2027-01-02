import React, { useState } from 'react';
import { X, PackagePlus, Truck } from 'lucide-react';

export function NewOrderModal({ isOpen, onClose, onSave, inventory, cities }) {
  if (!isOpen) return null;

  const [destinataire, setDestinataire] = useState('');
  const [telephone, setTelephone] = useState('');
  const [marchandise, setMarchandise] = useState('');
  const [variante, setVariante] = useState('');
  const [quantite, setQuantite] = useState(1);
  const [prix, setPrix] = useState('');
  const [ville, setVille] = useState('Casablanca');
  const [adresse, setAdresse] = useState('');
  const [commentaire, setCommentaire] = useState('');
  const [interditOuvrir, setInterditOuvrir] = useState(false);
  const [echange, setEchange] = useState(false);
  const [interditEssaie, setInterditEssaie] = useState(false);
  const [sendDirectlyToMaberr, setSendDirectlyToMaberr] = useState(false);
  const [isCustomProduct, setIsCustomProduct] = useState(false);
  const [isCustomVariant, setIsCustomVariant] = useState(false);

  const uniqueProducts = [...new Set((inventory || []).map((i) => i.produit).filter(Boolean))];
  const availableVariants = (inventory || [])
    .filter((i) => i.produit === marchandise && i.variante)
    .map((i) => i.variante);

  const handleProductChange = (prod) => {
    if (prod === '__custom__') {
      setIsCustomProduct(true);
      setMarchandise('');
      return;
    }
    setMarchandise(prod);
    const item = (inventory || []).find((i) => i.produit === prod);
    if (item && item.prixVente) {
      setPrix(item.prixVente * quantite);
    }
  };

  const [trustScore, setTrustScore] = useState(null);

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
    if (!destinataire || !telephone || !marchandise) {
      alert('Veuillez remplir au moins le destinataire, téléphone et marchandise.');
      return;
    }

    onSave(
      {
        destinataire,
        telephone,
        marchandise,
        variante,
        quantite: Number(quantite) || 1,
        prix: Number(prix) || 0,
        ville,
        adresse,
        commentaire: commentaire || variante,
        confirmation: 'Valider',
        statut: 'NEW_PARCEL',
        statutLabel: '🆕 En Attente',
        interditOuvrir,
        echange,
        interditEssaie,
        maberrSent: false,
      },
      sendDirectlyToMaberr
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <PackagePlus className="w-4 h-4" />
            </div>
            <h3 className="font-black text-slate-900 text-lg">Nouvelle Commande</h3>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Destinataire *</label>
              <input
                type="text"
                required
                placeholder="Ex: Tariq Lamrani"
                value={destinataire}
                onChange={(e) => setDestinataire(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-bold text-slate-700">Téléphone *</label>
                {trustScore && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                    trustScore.isBlacklisted ? 'bg-rose-100 text-rose-800' : trustScore.score >= 80 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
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
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block font-bold text-slate-700">Marchandise (Produit) *</label>
                {uniqueProducts.length > 0 && isCustomProduct && (
                  <button
                    type="button"
                    onClick={() => { setIsCustomProduct(false); setMarchandise(''); }}
                    className="text-[10px] text-rose-600 hover:underline font-bold"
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
                  value={marchandise}
                  onChange={(e) => setMarchandise(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              ) : (
                <select
                  value={marchandise}
                  onChange={(e) => handleProductChange(e.target.value)}
                  required
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                >
                  <option value="">Sélectionner produit...</option>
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
                <label className="block font-bold text-slate-700">Variante</label>
                {availableVariants.length > 0 && isCustomVariant && (
                  <button
                    type="button"
                    onClick={() => { setIsCustomVariant(false); setVariante(''); }}
                    className="text-[10px] text-rose-600 hover:underline font-bold"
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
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
                  placeholder="Ex: Noir 42, Blanc L..."
                  value={variante}
                  onChange={(e) => setVariante(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Quantité</label>
              <input
                type="number"
                min="1"
                value={quantite}
                onChange={(e) => setQuantite(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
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
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-bold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Ville Maberr *</label>
              <input
                list="maberr-cities-orders"
                value={ville}
                onChange={(e) => setVille(e.target.value)}
                placeholder="Chercher ville..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              />
              <datalist id="maberr-cities-orders">
                {cities.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Adresse</label>
              <input
                type="text"
                placeholder="Adresse complète..."
                value={adresse}
                onChange={(e) => setAdresse(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">Commentaire Colis</label>
            <input
              type="text"
              placeholder="Note sur le colis (ex: ouvrir avant de payer)"
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>

          {/* Options Spéciales Colis Maberr */}
          <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-2">
            <p className="font-extrabold text-slate-800 text-[11px] uppercase tracking-wider">Options Spéciales Colis (Maberr)</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex items-center gap-2 cursor-pointer bg-white p-2 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  checked={interditOuvrir}
                  onChange={(e) => setInterditOuvrir(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <span className="text-[11px] font-semibold text-slate-700">Interdit d'ouvrir</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer bg-white p-2 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  checked={echange}
                  onChange={(e) => setEchange(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <span className="text-[11px] font-semibold text-slate-700">Échange</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer bg-white p-2 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  checked={interditEssaie}
                  onChange={(e) => setInterditEssaie(e.target.checked)}
                  className="rounded text-rose-600 focus:ring-rose-500"
                />
                <span className="text-[11px] font-semibold text-slate-700">Interdit d'essaie</span>
              </label>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-rose-600" />
              <div>
                <p className="font-bold text-slate-900">Expédier directement vers Maberr</p>
                <p className="text-[10px] text-slate-500">Appelle l'API /addparcelsnew immédiatement</p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={sendDirectlyToMaberr}
              onChange={(e) => setSendDirectlyToMaberr(e.target.checked)}
              className="w-4 h-4 text-rose-600 rounded focus:ring-rose-500 cursor-pointer"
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
              className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold shadow-md shadow-rose-600/20 cursor-pointer"
            >
              Créer la Commande
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

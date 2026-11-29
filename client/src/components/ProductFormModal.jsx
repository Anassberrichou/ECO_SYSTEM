import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  Image as ImageIcon,
  Tag,
  DollarSign,
  Layers,
  Sparkles,
  Check,
  AlertCircle
} from 'lucide-react';

const DEFAULT_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44'];
const DEFAULT_COLORS = ['Noir', 'Blanc', 'Gris', 'Jaune'];
const DEFAULT_CATEGORIES = ['Sneakers', 'Running', 'Basketball', 'Lifestyle', 'Accessoires'];
const DEFAULT_BRANDS = ['Viper', 'Asics', 'Nike', 'Adidas', 'Puma', 'New Balance'];

export function ProductFormModal({ isOpen, onClose, onSave, product = null }) {
  if (!isOpen) return null;

  const isEdit = !!product;

  // Active section tab inside modal
  const [activeFormTab, setActiveFormTab] = useState('general'); // general | images | prices | variants

  // Section 1: General Info
  const [nom, setNom] = useState('');
  const [sku, setSku] = useState('');
  const [prefix, setPrefix] = useState('ASICS');
  const [categorie, setCategorie] = useState('Sneakers');
  const [customCategory, setCustomCategory] = useState('');
  const [marque, setMarque] = useState('Viper');
  const [customBrand, setCustomBrand] = useState('');
  const [description, setDescription] = useState('');
  const [statut, setStatut] = useState('Actif');

  // Section 2: Images
  const [imagePrincipale, setImagePrincipale] = useState('');
  const [additionalImages, setAdditionalImages] = useState([]);
  const [newImageInput, setNewImageInput] = useState('');

  // Section 3: Prices
  const [prixAchat, setPrixAchat] = useState('');
  const [prixVente, setPrixVente] = useState('');

  // Section 4: Variants
  const [selectedColors, setSelectedColors] = useState(['Noir', 'Blanc']);
  const [customColorInput, setCustomColorInput] = useState('');

  const [selectedSizes, setSelectedSizes] = useState(['36', '37', '38', '39', '40', '41']);
  const [customSizeInput, setCustomSizeInput] = useState('');

  const [variantes, setVariantes] = useState([]);

  // Initialize form on open or when product prop changes
  useEffect(() => {
    if (product) {
      setNom(product.nom || '');
      setSku(product.sku || '');
      setPrefix(product.prefix || product.trackingPrefix || 'ASICS');
      setCategorie(product.categorie || 'Sneakers');
      setMarque(product.marque || 'Viper');
      setDescription(product.description || '');
      setStatut(product.statut || 'Actif');
      setImagePrincipale(product.imagePrincipale || '');
      setAdditionalImages(product.images || []);
      setPrixAchat(product.prixAchat ? String(product.prixAchat) : '');
      setPrixVente(product.prixVente ? String(product.prixVente) : '');
      setSelectedColors(product.couleurs && product.couleurs.length > 0 ? product.couleurs : ['Noir', 'Blanc']);
      setSelectedSizes(product.tailles && product.tailles.length > 0 ? product.tailles : ['36', '37', '38', '39', '40', '41']);
      setVariantes(product.variantes || []);
    } else {
      // Default reset for new product
      setNom('');
      setSku(`SKU-VIPER-${Math.floor(1000 + Math.random() * 9000)}`);
      setPrefix('ASICS');
      setCategorie('Sneakers');
      setMarque('Viper');
      setDescription('');
      setStatut('Actif');
      setImagePrincipale('https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=600&q=80');
      setAdditionalImages([]);
      setPrixAchat('200');
      setPrixVente('490');
      setSelectedColors(['Noir', 'Blanc']);
      setSelectedSizes(['36', '37', '38', '39', '40', '41']);

      // Generate default variants for new product
      generateVariantsFromSelection(['Noir', 'Blanc'], ['36', '37', '38', '39', '40', '41'], `SKU-VIPER-${Math.floor(1000 + Math.random() * 9000)}`);
    }
  }, [product, isOpen]);

  // Helper to generate variants matrix from colors & sizes
  const generateVariantsFromSelection = (colors, sizes, baseSku) => {
    const list = [];
    const prefix = baseSku || sku || 'SKU';
    colors.forEach(c => {
      sizes.forEach(s => {
        const cleanC = c.toUpperCase().replace(/\s+/g, '');
        list.push({
          couleur: c,
          taille: s,
          stock: 2,
          sku: `${prefix}-${cleanC}-${s}`
        });
      });
    });
    setVariantes(list);
  };

  // Synchronise les variantes en conservant les stocks existants
  const syncVariantsFromSelection = (colors, sizes, baseSku) => {
    const prefix = baseSku || sku || 'SKU';
    const currentMap = new Map();
    (variantes || []).forEach(v => {
      const key = `${String(v.couleur || '').trim().toLowerCase()}__${String(v.taille || '').trim().toLowerCase()}`;
      currentMap.set(key, v);
    });

    const list = [];
    colors.forEach(c => {
      sizes.forEach(s => {
        const key = `${String(c || '').trim().toLowerCase()}__${String(s || '').trim().toLowerCase()}`;
        if (currentMap.has(key)) {
          list.push(currentMap.get(key));
        } else {
          const cleanC = String(c).toUpperCase().replace(/\s+/g, '');
          list.push({
            couleur: c,
            taille: s,
            stock: 2,
            sku: `${prefix}-${cleanC}-${s}`
          });
        }
      });
    });
    setVariantes(list);
  };

  // Color handlers
  const handleToggleColor = (color) => {
    const updated = selectedColors.includes(color)
      ? selectedColors.filter(c => c !== color)
      : [...selectedColors, color];
    setSelectedColors(updated);
    syncVariantsFromSelection(updated, selectedSizes, sku);
  };

  const handleAddCustomColor = () => {
    const val = customColorInput.trim();
    if (val) {
      const updated = selectedColors.includes(val) ? selectedColors : [...selectedColors, val];
      setSelectedColors(updated);
      setCustomColorInput('');
      syncVariantsFromSelection(updated, selectedSizes, sku);
    }
  };

  // Size handlers
  const handleToggleSize = (size) => {
    const updated = selectedSizes.includes(size)
      ? selectedSizes.filter(s => s !== size)
      : [...selectedSizes, size];
    setSelectedSizes(updated);
    syncVariantsFromSelection(selectedColors, updated, sku);
  };

  const handleAddCustomSize = () => {
    const val = customSizeInput.trim();
    if (val) {
      const updated = selectedSizes.includes(val) ? selectedSizes : [...selectedSizes, val];
      setSelectedSizes(updated);
      setCustomSizeInput('');
      syncVariantsFromSelection(selectedColors, updated, sku);
    }
  };

  // Auto-generate variants button
  const handleRebuildVariants = () => {
    if (selectedColors.length === 0 || selectedSizes.length === 0) {
      alert('Veuillez sélectionner au moins une couleur et une taille.');
      return;
    }
    generateVariantsFromSelection(selectedColors, selectedSizes, sku);
  };

  // Variant row edits
  const handleUpdateVariantField = (index, field, value) => {
    const updated = [...variantes];
    if (field === 'stock') {
      updated[index].stock = Math.max(0, parseInt(value, 10) || 0);
    } else {
      updated[index][field] = value;
    }
    setVariantes(updated);
  };

  const handleUpdateVariantStock = (index, value) => {
    handleUpdateVariantField(index, 'stock', value);
  };

  const handleUpdateVariantSku = (index, value) => {
    handleUpdateVariantField(index, 'sku', value);
  };

  const handleDeleteVariant = (index) => {
    setVariantes(variantes.filter((_, i) => i !== index));
  };

  const handleAddSingleVariantRow = () => {
    const c = selectedColors[0] || 'Noir';
    const s = selectedSizes[0] || '40';
    setVariantes([
      ...variantes,
      { couleur: c, taille: s, stock: 1, sku: `${sku || 'SKU'}-${c.toUpperCase()}-${s}-${Date.now().toString().slice(-3)}` }
    ]);
  };

  // Additional image handlers
  const handleAddImage = () => {
    if (newImageInput.trim()) {
      setAdditionalImages([...additionalImages, newImageInput.trim()]);
      setNewImageInput('');
    }
  };

  const handleRemoveImage = (index) => {
    setAdditionalImages(additionalImages.filter((_, i) => i !== index));
  };

  // Financial calculations
  const cost = parseFloat(prixAchat) || 0;
  const price = parseFloat(prixVente) || 0;
  const grossMargin = price - cost;
  const marginPct = price > 0 ? Math.round((grossMargin / price) * 100) : 0;

  // Submit Handler
  const handleSubmit = (e) => {
    e.preventDefault();
    if (!nom.trim()) {
      alert('Veuillez renseigner le nom du produit.');
      return;
    }
    if (!sku.trim()) {
      alert('Veuillez renseigner le SKU du produit.');
      return;
    }

    const payload = {
      nom: nom.trim(),
      sku: sku.trim(),
      prefix: prefix.trim().toUpperCase() || 'ASICS',
      categorie: categorie === 'Autre' ? customCategory.trim() || 'Sneakers' : categorie,
      marque: marque === 'Autre' ? customBrand.trim() || 'Viper' : marque,
      description: description.trim(),
      statut,
      prixAchat: cost,
      prixVente: price,
      imagePrincipale: imagePrincipale.trim() || 'https://images.unsplash.com/photo-1552346154-21d32810aba3?auto=format&fit=crop&w=600&q=80',
      images: additionalImages,
      couleurs: selectedColors,
      tailles: selectedSizes,
      variantes: variantes
    };

    onSave(payload);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-3xl w-full p-6 shadow-2xl space-y-5 my-8 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex justify-between items-center border-b border-slate-100 pb-3 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
              <Tag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-lg">
                {isEdit ? 'Modifier le Produit' : 'Créer un Nouveau Produit'}
              </h3>
              <p className="text-xs text-slate-500">
                {isEdit ? `ID: ${product.id} • SKU: ${product.sku}` : 'Gestion des articles & variantes de stock'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="flex border-b border-slate-200 gap-2 overflow-x-auto flex-shrink-0 text-xs font-bold">
          {[
            { id: 'general', label: '1. Informations générales', icon: Tag },
            { id: 'images', label: '2. Images', icon: ImageIcon },
            { id: 'prices', label: '3. Prix', icon: DollarSign },
            { id: 'variants', label: '4. Variantes & Stock', icon: Layers, badge: variantes.length }
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeFormTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFormTab(tab.id)}
                className={`py-2.5 px-3.5 border-b-2 flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'border-rose-600 text-rose-700 font-extrabold'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-rose-600' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    isActive ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-600'
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto flex-1 pr-1 text-xs">
          {/* SECTION 1: Informations Générales */}
          {activeFormTab === 'general' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="block font-bold text-slate-700 mb-1">Nom du Produit *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Asics Gel Kayano 14"
                    value={nom}
                    onChange={e => setNom(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">SKU Principal *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: ASICS-GEL-01"
                    value={sku}
                    onChange={e => setSku(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Préfixe Tracking (Maberr) *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: ASICS, GEL, XGUIN"
                    value={prefix}
                    onChange={e => setPrefix(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold text-amber-600 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">Ex: {prefix || 'ASICS'}262, {prefix || 'ASICS'}263...</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Catégorie</label>
                  <select
                    value={categorie}
                    onChange={e => setCategorie(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  >
                    {DEFAULT_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                    <option value="Autre">➕ Autre catégorie...</option>
                  </select>
                  {categorie === 'Autre' && (
                    <input
                      type="text"
                      placeholder="Préciser catégorie..."
                      value={customCategory}
                      onChange={e => setCustomCategory(e.target.value)}
                      className="mt-1.5 w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Marque</label>
                  <select
                    value={marque}
                    onChange={e => setMarque(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 font-semibold focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  >
                    {DEFAULT_BRANDS.map(b => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                    <option value="Autre">➕ Autre marque...</option>
                  </select>
                  {marque === 'Autre' && (
                    <input
                      type="text"
                      placeholder="Préciser marque..."
                      value={customBrand}
                      onChange={e => setCustomBrand(e.target.value)}
                      className="mt-1.5 w-full px-3 py-1.5 rounded-lg border border-slate-200"
                    />
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Statut du Produit</label>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    <button
                      type="button"
                      onClick={() => setStatut('Actif')}
                      className={`py-1.5 rounded-xl border font-bold text-center cursor-pointer transition-all ${
                        statut === 'Actif'
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      🟢 Actif
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatut('Inactif')}
                      className={`py-1.5 rounded-xl border font-bold text-center cursor-pointer transition-all ${
                        statut === 'Inactif'
                          ? 'bg-slate-800 text-white border-slate-800'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      ⚪ Inactif
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Description du Produit</label>
                <textarea
                  rows="3"
                  placeholder="Caractéristiques, matières, guide d'entretien..."
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                ></textarea>
              </div>
            </div>
          )}

          {/* SECTION 2: Images */}
          {activeFormTab === 'images' && (
            <div className="space-y-4">
              <div>
                <label className="block font-bold text-slate-700 mb-1">URL Image Principale *</label>
                <input
                  type="url"
                  required
                  placeholder="https://..."
                  value={imagePrincipale}
                  onChange={e => setImagePrincipale(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-mono text-xs"
                />
                {imagePrincipale && (
                  <div className="mt-2.5 flex items-center gap-3 bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
                    <img
                      src={imagePrincipale}
                      alt="Preview principale"
                      className="w-16 h-16 object-cover rounded-xl border border-slate-200"
                      onError={e => { e.target.src = 'https://via.placeholder.com/150?text=Image+Invalide'; }}
                    />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">Aperçu Image Principale</span>
                      <span className="text-[11px] text-slate-400">Sera affichée dans la liste des produits</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3">
                <label className="block font-bold text-slate-700 mb-1">Images Supplémentaires</label>
                <div className="flex gap-2 mb-3">
                  <input
                    type="url"
                    placeholder="Lien d'une image supplémentaire (https://...)"
                    value={newImageInput}
                    onChange={e => setNewImageInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddImage();
                      }
                    }}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-mono text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddImage}
                    className="px-3 py-2 bg-slate-900 text-white rounded-xl font-bold cursor-pointer hover:bg-slate-800"
                  >
                    Ajouter Image
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                  {additionalImages.map((imgUrl, idx) => (
                    <div key={idx} className="relative group bg-slate-50 p-1.5 rounded-xl border border-slate-200">
                      <img
                        src={imgUrl}
                        alt={`Supplémentaire ${idx + 1}`}
                        className="w-full h-20 object-cover rounded-lg"
                        onError={e => { e.target.src = 'https://via.placeholder.com/150?text=Erreur'; }}
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        className="absolute top-2 right-2 p-1 bg-rose-600 text-white rounded-full opacity-80 group-hover:opacity-100 hover:bg-rose-700 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* SECTION 3: Prix */}
          {activeFormTab === 'prices' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Prix d'Achat Fournisseur (DH) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="Ex: 220"
                    value={prixAchat}
                    onChange={e => setPrixAchat(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">Coût produit livré par le fournisseur</span>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Prix de Vente Client (DH) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="Ex: 450"
                    value={prixVente}
                    onChange={e => setPrixVente(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 font-black text-emerald-600 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">Prix affiché sur votre boutique / landing page</span>
                </div>
              </div>

              {/* Marge Calculée Widget */}
              <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white p-4 rounded-2xl flex justify-between items-center border border-slate-700 shadow-sm">
                <div>
                  <span className="text-[11px] text-slate-400 font-bold uppercase tracking-wider block">Marge Brute par Unité</span>
                  <div className="text-2xl font-black mt-0.5">
                    {grossMargin >= 0 ? `+${grossMargin.toFixed(2)} DH` : `${grossMargin.toFixed(2)} DH`}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-slate-400 font-bold uppercase tracking-wider block">Pourcentage Marge</span>
                  <div className={`text-xl font-black ${marginPct >= 40 ? 'text-emerald-400' : marginPct >= 20 ? 'text-amber-400' : 'text-rose-400'}`}>
                    {marginPct}%
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: Variantes & Stock Matrix */}
          {activeFormTab === 'variants' && (
            <div className="space-y-4">
              {/* Couleur Manager */}
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-2">
                <label className="block font-bold text-slate-800">Couleurs disponibles pour ce produit</label>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_COLORS.map(c => {
                    const isSelected = selectedColors.includes(c);
                    return (
                      <button
                        type="button"
                        key={c}
                        onClick={() => handleToggleColor(c)}
                        className={`px-3 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          isSelected ? 'bg-rose-600 text-white border-rose-600 shadow-xs' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 inline-block mr-1" />}
                        {c}
                      </button>
                    );
                  })}
                  {/* Custom colors tags */}
                  {selectedColors.filter(c => !DEFAULT_COLORS.includes(c)).map(c => (
                    <button
                      type="button"
                      key={c}
                      onClick={() => handleToggleColor(c)}
                      className="px-3 py-1 rounded-xl text-xs font-bold border bg-rose-600 text-white border-rose-600 cursor-pointer"
                    >
                      <Check className="w-3 h-3 inline-block mr-1" />
                      {c}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Ajouter couleur personnalisée (ex: Rouge, Camo)..."
                    value={customColorInput}
                    onChange={e => setCustomColorInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomColor();
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs flex-1"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomColor}
                    className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer transition-all"
                  >
                    + Ajouter Couleur
                  </button>
                </div>
              </div>

              {/* Taille Manager */}
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-2">
                <label className="block font-bold text-slate-800">Tailles disponibles (Sneakers)</label>
                <div className="flex flex-wrap gap-1.5">
                  {DEFAULT_SIZES.map(s => {
                    const isSelected = selectedSizes.includes(s);
                    return (
                      <button
                        type="button"
                        key={s}
                        onClick={() => handleToggleSize(s)}
                        className={`px-3 py-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          isSelected ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 inline-block mr-1" />}
                        {s}
                      </button>
                    );
                  })}
                  {/* Custom size tags */}
                  {selectedSizes.filter(s => !DEFAULT_SIZES.includes(s)).map(s => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => handleToggleSize(s)}
                      className="px-3 py-1 rounded-xl text-xs font-bold border bg-slate-900 text-white border-slate-900 cursor-pointer"
                    >
                      <Check className="w-3 h-3 inline-block mr-1" />
                      {s}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Ajouter autre taille (ex: 35, 45, Unique)..."
                    value={customSizeInput}
                    onChange={e => setCustomSizeInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomSize();
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs flex-1"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomSize}
                    className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer transition-all"
                  >
                    + Ajouter Taille
                  </button>
                </div>
              </div>

              {/* Rebuild combinations button */}
              <div className="flex justify-between items-center bg-rose-50/80 p-3 rounded-2xl border border-rose-200">
                <span className="text-rose-900 font-bold text-xs">
                  Combinaisons sélectionnées: {selectedColors.length} couleur(s) × {selectedSizes.length} taille(s) = {selectedColors.length * selectedSizes.length} variantes
                </span>
                <button
                  type="button"
                  onClick={handleRebuildVariants}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-black rounded-xl text-xs shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>⚡ Générer la Grille</span>
                </button>
              </div>

              {/* Matrix Table */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-3 bg-slate-100 border-b border-slate-200 flex justify-between items-center">
                  <span className="font-extrabold text-slate-900 text-xs">
                    Grille des Variantes et Stock Actuel ({variantes.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSingleVariantRow}
                    className="px-2.5 py-1 bg-white border border-slate-300 text-slate-800 rounded-lg text-xs font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    + Ajouter variante manuelle
                  </button>
                </div>

                <div className="max-h-60 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase text-[10px]">
                      <tr>
                        <th className="py-2 px-3">Couleur</th>
                        <th className="py-2 px-3">Taille</th>
                        <th className="py-2 px-3">SKU Variante</th>
                        <th className="py-2 px-3 text-center">Stock Actuel</th>
                        <th className="py-2 px-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {variantes.length === 0 ? (
                        <tr>
                          <td colSpan="5" className="py-6 text-center text-slate-400">
                            Aucune variante générée. Cliquez sur "+ Ajouter Couleur" ou "+ Ajouter Taille" ci-dessus.
                          </td>
                        </tr>
                      ) : (
                        variantes.map((v, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={v.couleur || ''}
                                onChange={e => handleUpdateVariantField(idx, 'couleur', e.target.value)}
                                className="w-24 px-2 py-1 border border-slate-200 rounded-lg font-bold text-slate-900 text-xs"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={v.taille || ''}
                                onChange={e => handleUpdateVariantField(idx, 'taille', e.target.value)}
                                className="w-16 px-2 py-1 border border-slate-200 rounded-lg font-bold text-slate-700 text-xs text-center"
                              />
                            </td>
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={v.sku || ''}
                                onChange={e => handleUpdateVariantSku(idx, e.target.value)}
                                className="w-full px-2 py-1 border border-slate-200 rounded-lg font-mono text-[11px]"
                              />
                            </td>
                            <td className="py-2 px-3 text-center">
                              <input
                                type="number"
                                min="0"
                                value={v.stock}
                                onChange={e => handleUpdateVariantStock(idx, e.target.value)}
                                className="w-16 px-2 py-1 border border-slate-200 rounded-lg font-black text-center"
                              />
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteVariant(idx)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Form Footer Action Bar */}
          <div className="flex justify-between items-center pt-3 border-t border-slate-100 flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-extrabold shadow-md shadow-rose-600/20 cursor-pointer transition-all flex items-center gap-2"
            >
              <Check className="w-4 h-4" />
              <span>{isEdit ? 'Enregistrer les Modifications' : 'Créer le Produit'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

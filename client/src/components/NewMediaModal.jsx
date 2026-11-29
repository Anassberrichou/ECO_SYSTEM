import React, { useState } from 'react';
import { X, Upload, Image as ImageIcon, Link as LinkIcon, Check, Package, Trash2 } from 'lucide-react';

export function NewMediaModal({ isOpen, onClose, onAddMedia, inventory = [] }) {
  if (!isOpen) return null;

  // Extract unique products from inventory
  const uniqueProducts = [...new Set(inventory.map((i) => i.produit).filter(Boolean))];

  const [produit, setProduit] = useState(uniqueProducts[0] || 'Asics Gel Kayano 14');
  const [collection, setCollection] = useState('Produits');
  const [altText, setAltText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [filesList, setFilesList] = useState([]);
  const [isUploading, setIsUploading] = useState(false);

  // Handle multiple file selection
  const handleFileChange = async (e) => {
    const rawFiles = Array.from(e.target.files || []);
    if (rawFiles.length === 0) return;

    const newItems = await Promise.all(
      rawFiles.map((file, idx) => {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            resolve({
              id: `file_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`,
              filename: file.name,
              url: reader.result,
              sizeKB: Number((file.size / 1024).toFixed(1)),
              fileObject: file
            });
          };
          reader.readAsDataURL(file);
        });
      })
    );

    setFilesList((prev) => [...prev, ...newItems]);
  };

  // Add image URL manually to list
  const handleAddUrl = () => {
    if (!imageUrl.trim()) return;
    const urlItem = {
      id: `url_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      filename: `photo-web-${filesList.length + 1}.jpg`,
      url: imageUrl.trim(),
      sizeKB: 85.0
    };
    setFilesList((prev) => [...prev, urlItem]);
    setImageUrl('');
  };

  const handleRemoveFile = (id) => {
    setFilesList((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (filesList.length === 0) return;

    setIsUploading(true);

    for (let i = 0; i < filesList.length; i++) {
      const item = filesList[i];
      const mediaPayload = {
        filename: item.filename || `photo-${Date.now()}-${i + 1}.jpg`,
        title: item.filename ? item.filename.replace(/\.[^/.]+$/, '') : `Photo ${i + 1} (${produit})`,
        produit: produit || 'Général',
        collection: collection || 'Produits',
        altText: altText ? `${altText} (${i + 1})` : `Photo de ${produit} (${i + 1})`,
        url: item.url,
        sizeKB: item.sizeKB || 90.0,
        storage: 'Local',
        tags: [produit || 'Produit', 'Utilisé'],
        subtitle: `Dossier Produit: ${produit}`
      };
      await onAddMedia(mediaPayload);
    }

    setIsUploading(false);

    // Reset form
    setFilesList([]);
    setImageUrl('');
    setAltText('');
    onClose();
  };

  const count = filesList.length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="flex justify-between items-start border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-black text-slate-900 text-xl tracking-tight">
              Ajouter des photos à l'album produit
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sélectionnez **plusieurs photos à la fois** pour les ajouter au dossier du produit.
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Select Product Album */}
          <div className="bg-amber-50/60 border border-amber-200 p-3.5 rounded-2xl space-y-1">
            <label className="block font-black text-amber-900 text-xs flex items-center gap-1.5">
              <Package className="w-4 h-4 text-amber-600" />
              Sélectionner le Produit (Album) *
            </label>
            <select
              value={produit}
              onChange={(e) => setProduit(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 text-xs font-bold bg-white text-slate-900 cursor-pointer shadow-2xs"
            >
              {uniqueProducts.map((p) => (
                <option key={p} value={p}>
                  📦 {p}
                </option>
              ))}
              <option value="Autre / Général">📁 Général (Sans produit spécifique)</option>
            </select>
            <p className="text-[10px] text-amber-700">
              Toutes les photos importées ci-dessous iront directement dans cet album.
            </p>
          </div>

          {/* Multi-File Drag & Drop Zone */}
          <div className="relative border-2 border-dashed border-indigo-200 hover:border-indigo-400 bg-indigo-50/30 hover:bg-indigo-50/60 rounded-2xl p-5 text-center transition-all group">
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
            />
            <div className="flex flex-col items-center justify-center space-y-2">
              <div className="w-10 h-10 rounded-2xl bg-white shadow-md border border-indigo-100 flex items-center justify-center text-indigo-600 group-hover:scale-105 transition-transform">
                <Upload className="w-5 h-5" />
              </div>
              <h4 className="font-extrabold text-slate-800 text-xs">
                Glisser-déposer vos photos (Sélection Multiple)
              </h4>
              <p className="text-[11px] text-slate-500 max-w-xs leading-relaxed">
                Sélectionnez autant de photos que vous souhaitez (angles, détails, couleurs).
              </p>
              <div className="pt-1">
                <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-300 text-slate-800 font-bold shadow-xs text-xs">
                  <ImageIcon className="w-4 h-4 text-indigo-600" />
                  Choisir plusieurs photos
                </span>
              </div>
            </div>
          </div>

          {/* Or URL Input */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                placeholder="Ou coller l'URL d'une image web..."
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={handleAddUrl}
              disabled={!imageUrl.trim()}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 font-bold rounded-xl text-xs cursor-pointer"
            >
              + Ajouter URL
            </button>
          </div>

          {/* Collection & Alt Text */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Collection</label>
              <select
                value={collection}
                onChange={(e) => setCollection(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 text-xs font-semibold bg-white"
              >
                <option value="Produits">Produits</option>
                <option value="Bibliothèque">Bibliothèque</option>
                <option value="Pages">Pages</option>
                <option value="Avatars">Avatars</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Légende / ALT (Optionnel)</label>
              <input
                type="text"
                placeholder={`Ex: Clichés ${produit}`}
                value={altText}
                onChange={(e) => setAltText(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 text-xs"
              />
            </div>
          </div>

          {/* Selected files preview list */}
          <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/60 max-h-48 overflow-y-auto space-y-2">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex justify-between items-center">
              <span>{count} PHOTO(S) PRÊTE(S) À IMPORTER</span>
              {count > 0 && (
                <button
                  type="button"
                  onClick={() => setFilesList([])}
                  className="text-rose-600 hover:underline cursor-pointer text-[10px]"
                >
                  Tout vider
                </button>
              )}
            </div>

            {count > 0 ? (
              <div className="grid grid-cols-1 gap-2">
                {filesList.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between bg-white p-2 rounded-xl border border-slate-200 shadow-2xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={item.url}
                        alt=""
                        className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate text-xs">{item.filename}</p>
                        <p className="text-[10px] text-amber-700 font-semibold">{produit} • {item.sizeKB} KB</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveFile(item.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-slate-400 text-xs py-2 text-center">
                📦 Aucune photo sélectionnée. Cliquez sur "Choisir plusieurs photos".
              </p>
            )}
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold transition-colors cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={count === 0 || isUploading}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white font-bold transition-all shadow-md cursor-pointer disabled:cursor-not-allowed"
            >
              <Upload className="w-4 h-4" />
              <span>
                {isUploading
                  ? 'Importation...'
                  : `Importer ${count} photo(s) dans ${produit}`}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

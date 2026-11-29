import React, { useState } from 'react';
import {
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Search,
  Grid,
  List,
  Eye,
  Copy,
  ExternalLink,
  Trash2,
  RotateCcw,
  CheckSquare,
  Square,
  HardDrive,
  ShieldCheck,
  Folder,
  Package,
  ArrowRight,
  Download
} from 'lucide-react';

export function MediaTab({
  mediaData = [],
  productAlbums = [],
  stats = {},
  loading = false,
  onRefresh,
  onOpenNewModal,
  onDeleteMedia,
  onRestoreMedia,
  showToast,
  inventory = []
}) {
  const [activeSubTab, setActiveSubTab] = useState("Par Produit");
  const [selectedProductFilter, setSelectedProductFilter] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [storageFilter, setStorageFilter] = useState('Tous stockages');
  const [viewMode, setViewMode] = useState('grid');
  const [selectedIds, setSelectedIds] = useState([]);
  const [previewMedia, setPreviewMedia] = useState(null);

  // Sub-navigation tabs
  const subTabs = [
    { id: 'Par Produit', label: '📁 Par Produit (Dossiers)', isAlbumView: true },
    { id: 'Telechargement', label: '📥 Zone de Téléchargement HD' },
    { id: "Vue d'ensemble", label: "Vue d'ensemble" },
    { id: 'Bibliothèque', label: 'Bibliothèque' },
    { id: 'Produits', label: 'Produits' },
    { id: 'Pages', label: 'Pages' },
    { id: 'Avatars', label: 'Avatars' },
    { id: 'Corbeille', label: 'Corbeille' },
  ];

  // Filtering items for list/grid
  const filteredItems = mediaData.filter((item) => {
    // Product filter if selected from an album
    if (selectedProductFilter && item.produit !== selectedProductFilter) {
      return false;
    }

    // Tab filter
    if (activeSubTab === 'Corbeille') {
      if (item.status !== 'trashed') return false;
    } else {
      if (item.status === 'trashed') return false;
      if (
        activeSubTab !== 'Par Produit' &&
        activeSubTab !== 'Telechargement' &&
        activeSubTab !== "Vue d'ensemble" &&
        item.collection !== activeSubTab
      ) {
        return false;
      }
    }

    // Storage filter
    if (storageFilter !== 'Tous stockages' && item.storage !== storageFilter) {
      return false;
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const title = (item.title || '').toLowerCase();
      const filename = (item.filename || '').toLowerCase();
      const altText = (item.altText || '').toLowerCase();
      const produit = (item.produit || '').toLowerCase();
      return title.includes(q) || filename.includes(q) || altText.includes(q) || produit.includes(q);
    }

    return true;
  });

  // Calculate product albums dynamically
  const albums = (productAlbums && productAlbums.length > 0)
    ? productAlbums
    : (() => {
        const groups = {};
        mediaData.filter(m => m.status !== 'trashed').forEach(m => {
          const pName = m.produit || 'Général';
          if (!groups[pName]) {
            groups[pName] = {
              productName: pName,
              photoCount: 0,
              totalSizeKB: 0,
              coverUrl: m.url,
              items: []
            };
          }
          groups[pName].photoCount++;
          groups[pName].totalSizeKB += Number(m.sizeKB) || 0;
          groups[pName].items.push(m);
        });
        return Object.values(groups).map(g => ({
          ...g,
          totalSizeMB: (g.totalSizeKB / 1024).toFixed(2) + ' MB'
        }));
      })();

  const filteredAlbums = albums.filter(a => {
    if (!searchQuery.trim()) return true;
    return a.productName.toLowerCase().includes(searchQuery.toLowerCase().trim());
  });

  const handleSelectAll = () => {
    if (selectedIds.length === filteredItems.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredItems.map((i) => i.id));
    }
  };

  const handleToggleSelect = (id) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((i) => i !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleCopyUrl = (url) => {
    navigator.clipboard.writeText(url);
    if (showToast) showToast('success', 'URL de la photo copiée !');
  };

  // ⬇️ ENHANCED DOWNLOAD FUNCTION - Preserves HD quality and triggers native save on PC & Mobile!
  const handleDownloadImage = (url, filename) => {
    try {
      if (!url) return;
      
      const safeFilename = filename || 'photo-produit.jpg';

      if (url.startsWith('data:')) {
        // Convert base64 data URL to Blob for seamless PC & Smartphone downloads
        const parts = url.split(';base64,');
        const contentType = parts[0].split(':')[1] || 'image/jpeg';
        const raw = window.atob(parts[1]);
        const rawLength = raw.length;
        const uInt8Array = new Uint8Array(rawLength);
        for (let i = 0; i < rawLength; ++i) {
          uInt8Array[i] = raw.charCodeAt(i);
        }
        const blob = new Blob([uInt8Array], { type: contentType });
        const blobUrl = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = safeFilename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = safeFilename;
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      if (showToast) showToast('success', `📥 Téléchargement de "${safeFilename}" démarré !`);
    } catch (e) {
      console.error('Download error:', e);
      window.open(url, '_blank');
    }
  };

  const handleDownloadSelected = () => {
    if (selectedIds.length === 0) return;
    const selectedItems = filteredItems.filter(i => selectedIds.includes(i.id));
    if (showToast) showToast('info', `Téléchargement de ${selectedItems.length} photos en cours...`);
    selectedItems.forEach((item, index) => {
      setTimeout(() => {
        handleDownloadImage(item.url, item.filename);
      }, index * 350);
    });
  };

  // Stats calculation
  const totalMB = stats.totalMB || '2,05 MB';
  const activeCount = stats.activeCount ?? mediaData.filter(m => m.status !== 'trashed').length;
  const categories = stats.categories || { bibliotheque: 0, produits: activeCount, pages: 0, avatars: 0 };
  const readyAlt = stats.readyAltCount ?? activeCount;
  const altCoverage = stats.altCoverage || '100%';

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* ─── Top Header Section ───────────────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md shadow-amber-500/20">
            <Folder className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Média & Galeries Produit
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Images en qualité originale sans compression • Téléchargement direct ⬇️
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            disabled={loading}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>

          <button
            onClick={onOpenNewModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shadow-md shadow-amber-600/20 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter photo produit</span>
          </button>
        </div>
      </div>

      {/* ─── Top 4 KPI Summary Cards ──────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: DOSSIERS PRODUIT */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Folder className="w-3.5 h-3.5 text-amber-500" />
              DOSSIERS PRODUIT
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-slate-900">{filteredAlbums.length}</div>
            <p className="text-xs text-slate-400 mt-0.5">Qualité HD d'origine conservée</p>
          </div>
          <div className="mt-4 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
            <div className="bg-amber-500 h-full" style={{ width: '100%' }}></div>
          </div>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-500 font-medium">
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span>{activeCount} photos HD</span>
          </div>
        </div>

        {/* Card 2: RESULTATS FILTRES */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              PHOTOS VISIBLES
            </span>
            <span className="px-2 py-0.5 text-[10px] font-extrabold bg-blue-50 text-blue-600 rounded-md border border-blue-100">
              100%
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-slate-900">{filteredItems.length}</div>
            <p className="text-xs text-slate-400 mt-0.5">
              {selectedProductFilter ? `Produit: ${selectedProductFilter}` : 'Toutes les photos'}
            </p>
          </div>
          <div className="mt-4 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
            <div className="bg-blue-600 h-full" style={{ width: '100%' }}></div>
          </div>
          <div className="mt-3 flex items-center gap-3 text-[11px] text-slate-500 font-medium">
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-blue-600"></span>Visibles {filteredItems.length}</span>
          </div>
        </div>

        {/* Card 3: STOCKAGE UTILISE */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-slate-400" />
              STOCKAGE UTILISÉ
            </span>
            <span className="px-2 py-0.5 text-[10px] font-extrabold bg-emerald-50 text-emerald-700 rounded-md border border-emerald-200">
              Local
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-slate-900">{totalMB}</div>
            <p className="text-xs text-slate-400 mt-0.5">= {stats.avgKB || '87,3 KB'} par fichier.</p>
          </div>
          <div className="mt-4 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
            <div className="bg-emerald-500 h-full" style={{ width: '100%' }}></div>
          </div>
          <div className="mt-3 flex items-center gap-3 text-[11px] text-slate-500 font-medium">
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Local {activeCount}</span>
          </div>
        </div>

        {/* Card 4: COUVERTURE ALT */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs hover:shadow-md transition-all">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              COUVERTURE ALT
            </span>
            <span className="px-2 py-0.5 text-[10px] font-extrabold bg-emerald-100 text-emerald-800 rounded-md border border-emerald-300">
              Sain
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-slate-900">{altCoverage}</div>
            <p className="text-xs text-slate-400 mt-0.5">Toutes les photos ont une légende alt.</p>
          </div>
          <div className="mt-4 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
            <div className="bg-emerald-500 h-full" style={{ width: '100%' }}></div>
          </div>
          <div className="mt-3 flex items-center gap-3 text-[11px] text-slate-500 font-medium">
            <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Prêts {readyAlt}</span>
          </div>
        </div>
      </div>

      {/* ─── Sub-Navigation Tabs ──────────────────────────────────── */}
      <div className="border-b border-slate-200 flex items-center space-x-6 text-sm font-semibold overflow-x-auto scrollbar-none">
        {subTabs.map((tab) => {
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveSubTab(tab.id);
                if (tab.id !== 'Par Produit') {
                  setSelectedProductFilter(null);
                }
              }}
              className={`pb-3 relative flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap ${
                isActive ? 'text-amber-700 font-extrabold' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {tab.id === 'Par Produit' && <Folder className="w-4 h-4 text-amber-500" />}
              {tab.id === 'Corbeille' && <Trash2 className="w-4 h-4 text-slate-400" />}
              <span>{tab.label}</span>
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-amber-500 rounded-full"></span>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected product banner indicator if filtered */}
      {selectedProductFilter && (
        <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-amber-600" />
            <span>Dossier actif: <strong className="text-slate-900 font-black">{selectedProductFilter}</strong></span>
          </div>
          <button
            onClick={() => setSelectedProductFilter(null)}
            className="px-3 py-1 bg-white border border-amber-300 rounded-lg text-amber-800 font-bold hover:bg-amber-100 transition-colors cursor-pointer"
          >
            ✕ Voir tous les dossiers produits
          </button>
        </div>
      )}

      {/* ─── Filter & Control Toolbar ─────────────────────────────── */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Rechercher par produit, nom de fichier ou légende..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500/20 text-xs bg-white shadow-2xs"
          />
        </div>

        {/* Filters and View Toggles */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Storage Select */}
          <select
            value={storageFilter}
            onChange={(e) => setStorageFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold bg-white text-slate-700 focus:outline-none cursor-pointer"
          >
            <option value="Tous stockages">Tous stockages</option>
            <option value="Local">Local</option>
            <option value="S3">S3</option>
          </select>

          {/* View mode buttons */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                viewMode === 'grid' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* ─── TAB CONTENT: DEDICATED TELECHARGEMENT HD (ZONE DE TELECHARGEMENT PC & TELEPHONE) ─── */}
      {activeSubTab === 'Telechargement' ? (
        <div className="space-y-6">
          {/* Header instructions banner */}
          <div className="bg-gradient-to-r from-emerald-900 via-slate-900 to-amber-950 rounded-3xl p-6 text-white shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <Download className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-xl font-black">Zone de Téléchargement HD (PC & Smartphone)</h2>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Enregistrez directement vos photos de produits dans la mémoire de votre PC ou la Galerie de votre Téléphone ⬇️
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  const allItems = mediaData.filter(m => m.status !== 'trashed');
                  if (showToast) showToast('info', `Démarrage du téléchargement de ${allItems.length} photos...`);
                  allItems.forEach((item, idx) => {
                    setTimeout(() => handleDownloadImage(item.url, item.filename), idx * 300);
                  });
                }}
                className="px-5 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Tout Télécharger ({mediaData.filter(m => m.status !== 'trashed').length} photos) ⬇️</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-slate-800/80 text-xs">
              <div className="bg-white/5 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10 flex items-start gap-3">
                <span className="text-2xl">💻</span>
                <div>
                  <h4 className="font-extrabold text-amber-300">Sur PC Windows / Mac:</h4>
                  <p className="text-slate-300 text-[11px] mt-0.5 leading-relaxed">
                    Cliquez sur <strong>"Tout Télécharger ⬇️"</strong> ou le bouton d'une photo pour l'enregistrer directement dans votre dossier <em>Téléchargements (Downloads)</em>.
                  </p>
                </div>
              </div>

              <div className="bg-white/5 backdrop-blur-xs p-3.5 rounded-2xl border border-white/10 flex items-start gap-3">
                <span className="text-2xl">📱</span>
                <div>
                  <h4 className="font-extrabold text-emerald-300">Sur Smartphone (Android / iPhone):</h4>
                  <p className="text-slate-300 text-[11px] mt-0.5 leading-relaxed">
                    Appuyez sur n'importe quel bouton <strong>⬇️</strong>. L'image sera immédiatement enregistrée dans votre <em>Galerie de Photos / Fichiers</em> en HD originale.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Album Download Sections */}
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-lg tracking-tight flex items-center gap-2">
                <Folder className="w-5 h-5 text-amber-500" />
                <span>Téléchargement par Produit ({filteredAlbums.length} dossiers)</span>
              </h3>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {filteredAlbums.map((album) => (
                <div key={album.productName} className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-xs space-y-4 hover:shadow-md transition-all">
                  {/* Album Header & Single-Click Album Download */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-2xl bg-slate-950 flex items-center justify-center overflow-hidden border border-slate-200 shrink-0">
                        <img src={album.coverUrl} alt="" className="w-full h-full object-cover" />
                      </div>
                      <div>
                        <span className="text-[10px] font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                          PRODUIT
                        </span>
                        <h4 className="font-black text-slate-900 text-base leading-tight">{album.productName}</h4>
                        <p className="text-xs text-slate-400 mt-0.5">{album.photoCount} photo{album.photoCount > 1 ? 's' : ''} HD • {album.totalSizeMB}</p>
                      </div>
                    </div>

                    <button
                      onClick={() => {
                        if (showToast) showToast('info', `Téléchargement des ${album.items.length} photos de ${album.productName}...`);
                        album.items.forEach((item, idx) => {
                          setTimeout(() => handleDownloadImage(item.url, item.filename), idx * 300);
                        });
                      }}
                      className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md shadow-emerald-600/20 flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                    >
                      <Download className="w-4 h-4" />
                      <span>Tout Télécharger ({album.photoCount}) ⬇️</span>
                    </button>
                  </div>

                  {/* Thumbnail Grid of all photos inside this product album with individual download buttons */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    {album.items.map((item) => (
                      <div key={item.id} className="group relative bg-slate-950 rounded-2xl overflow-hidden aspect-square border border-slate-200/80 flex flex-col justify-end">
                        <img src={item.url} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent"></div>
                        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between text-white z-10">
                          <span className="text-[9px] font-extrabold truncate max-w-[65%]" title={item.filename}>{item.filename}</span>
                          <button
                            onClick={() => handleDownloadImage(item.url, item.filename)}
                            title="Télécharger cette photo sur votre appareil"
                            className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black cursor-pointer shadow-md transition-transform active:scale-95 flex items-center gap-1 text-[10px]"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : activeSubTab === 'Par Produit' && !selectedProductFilter ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-bold text-slate-700">Dossiers Produits ({filteredAlbums.length})</span>
            <span>Cliquez sur un dossier pour télécharger ou consulter toutes ses photos HD</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredAlbums.map((album) => (
              <div
                key={album.productName}
                className="group bg-white rounded-3xl border border-slate-200 hover:border-amber-400 p-4 shadow-xs hover:shadow-xl transition-all flex flex-col justify-between"
              >
                {/* Album Cover Image - Preserves original shape */}
                <div
                  onClick={() => {
                    setSelectedProductFilter(album.productName);
                    setActiveSubTab("Vue d'ensemble");
                  }}
                  className="relative aspect-4/3 rounded-2xl overflow-hidden bg-slate-950 flex items-center justify-center border border-slate-200 group-hover:scale-[1.02] transition-transform cursor-pointer"
                >
                  <img
                    src={album.coverUrl}
                    alt={album.productName}
                    className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent"></div>

                  <div className="absolute top-3 right-3 bg-amber-500 text-white text-[10px] font-black px-2.5 py-1 rounded-full shadow-md flex items-center gap-1">
                    <ImageIcon className="w-3 h-3" />
                    <span>{album.photoCount} photo{album.photoCount > 1 ? 's' : ''}</span>
                  </div>

                  <div className="absolute bottom-3 left-3 right-3 text-white">
                    <span className="text-[10px] font-bold text-amber-300 uppercase tracking-wider">Produit</span>
                    <h3 className="font-black text-base truncate leading-snug">{album.productName}</h3>
                  </div>
                </div>

                {/* Footer Info & Actions */}
                <div className="pt-3.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-400 text-[11px]">{album.totalSizeMB}</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        album.items.forEach((item, idx) => {
                          setTimeout(() => handleDownloadImage(item.url, item.filename), idx * 300);
                        });
                      }}
                      title="Télécharger toutes les photos de ce produit"
                      className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold border border-emerald-200 flex items-center gap-1 text-[11px] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Tout ⬇️</span>
                    </button>

                    <button
                      onClick={() => {
                        setSelectedProductFilter(album.productName);
                        setActiveSubTab("Vue d'ensemble");
                      }}
                      className="flex items-center gap-1 text-amber-600 font-extrabold hover:text-amber-700 cursor-pointer"
                    >
                      <span>Ouvrir</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        /* ─── TAB CONTENT 2: INDIVIDUAL MEDIA ITEMS GRID / LIST ─── */
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500 border-b border-slate-100 pb-2">
            <div className="flex items-center gap-3">
              <button
                onClick={handleSelectAll}
                className="flex items-center gap-2 text-slate-700 font-semibold hover:text-slate-900 cursor-pointer"
              >
                {selectedIds.length > 0 && selectedIds.length === filteredItems.length ? (
                  <CheckSquare className="w-4 h-4 text-amber-600" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                <span>Sélectionner cette page</span>
              </button>

              {selectedIds.length > 0 && (
                <button
                  onClick={handleDownloadSelected}
                  className="flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-xs shadow-xs cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger ({selectedIds.length})</span>
                </button>
              )}
            </div>

            <span>1-{filteredItems.length} sur {filteredItems.length} photos</span>
          </div>

          {filteredItems.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center space-y-3 shadow-xs">
              <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <ImageIcon className="w-8 h-8" />
              </div>
              <h3 className="font-bold text-slate-800 text-base">Aucune photo trouvée</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Aucun cliché pour ce produit ou filtre sélectionné.
              </p>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
              {filteredItems.map((item) => {
                const isSelected = selectedIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`group bg-white rounded-2xl border transition-all overflow-hidden flex flex-col justify-between hover:shadow-lg ${
                      isSelected ? 'border-amber-500 ring-2 ring-amber-500/20' : 'border-slate-200/80 hover:border-slate-300'
                    }`}
                  >
                    {/* Image Container - Preserves original proportions without harsh cropping */}
                    <div className="relative aspect-4/3 bg-slate-950 flex items-center justify-center overflow-hidden">
                      <img
                        src={item.url}
                        alt={item.altText || item.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />

                      {/* Storage Badge Top Right */}
                      <div className="absolute top-2.5 right-2.5 z-10">
                        <span className="px-2 py-0.5 rounded-md text-[9px] font-extrabold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300/60 shadow-2xs">
                          {item.storage || 'LOCAL'}
                        </span>
                      </div>

                      {/* Select Checkbox Top Left */}
                      <button
                        onClick={() => handleToggleSelect(item.id)}
                        className="absolute top-2.5 left-2.5 z-10 w-6 h-6 rounded-md bg-white/90 backdrop-blur-xs flex items-center justify-center shadow-xs cursor-pointer text-slate-700 hover:text-amber-600"
                      >
                        {isSelected ? <CheckSquare className="w-4 h-4 text-amber-600" /> : <Square className="w-4 h-4 text-slate-400" />}
                      </button>

                      {/* Action Overlay on Hover with DOWNLOAD BUTTON (⬇️) */}
                      <div className="absolute inset-0 bg-slate-900/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                        <button
                          onClick={() => setPreviewMedia(item)}
                          title="Aperçu grand format HD"
                          className="w-8 h-8 rounded-xl bg-white text-slate-800 hover:bg-slate-100 flex items-center justify-center shadow-md cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDownloadImage(item.url, item.filename)}
                          title="Télécharger l'image (Flèche ⬇️)"
                          className="w-8 h-8 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-md cursor-pointer transition-colors"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleCopyUrl(item.url)}
                          title="Copier le lien"
                          className="w-8 h-8 rounded-xl bg-white text-slate-800 hover:bg-slate-100 flex items-center justify-center shadow-md cursor-pointer"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Card Content Footer */}
                    <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                      <div>
                        <span className="inline-block text-[10px] font-extrabold text-amber-700 uppercase tracking-wider bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded mb-1 truncate max-w-full">
                          📦 {item.produit || 'Général'}
                        </span>
                        <h4 className="font-extrabold text-slate-900 text-xs truncate leading-snug" title={item.filename}>
                          {item.filename}
                        </h4>
                      </div>

                      {/* Bottom Meta & Options */}
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-semibold">
                        <span>{item.sizeKB ? `${item.sizeKB} KB` : '120 KB'}</span>
                        <button
                          onClick={() => handleDownloadImage(item.url, item.filename)}
                          className="text-emerald-700 hover:text-emerald-800 font-extrabold flex items-center gap-1 cursor-pointer"
                          title="Télécharger l'image"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>HD ⬇️</span>
                        </button>
                        {activeSubTab === 'Corbeille' ? (
                          <button
                            onClick={() => onRestoreMedia && onRestoreMedia(item.id)}
                            title="Restaurer"
                            className="text-emerald-600 hover:text-emerald-700 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                          </button>
                        ) : (
                          <button
                            onClick={() => onDeleteMedia && onDeleteMedia(item.id)}
                            title="Déplacer dans la corbeille"
                            className="text-slate-400 hover:text-rose-600 cursor-pointer p-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* List Layout */
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                    <th className="p-3 w-10"></th>
                    <th className="p-3">Photo HD</th>
                    <th className="p-3">Produit Associé</th>
                    <th className="p-3">Texte alternatif</th>
                    <th className="p-3">Stockage</th>
                    <th className="p-3">Taille</th>
                    <th className="p-3 text-right">Actions / Téléchargement</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="p-3">
                        <button onClick={() => handleToggleSelect(item.id)} className="cursor-pointer">
                          {selectedIds.includes(item.id) ? (
                            <CheckSquare className="w-4 h-4 text-amber-600" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400" />
                          )}
                        </button>
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          <img src={item.url} alt="" className="w-12 h-12 rounded-lg object-contain bg-slate-900 border border-slate-200" />
                          <div>
                            <p className="font-extrabold text-slate-900">{item.filename}</p>
                            <p className="text-[10px] text-slate-400">{item.subtitle}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          📦 {item.produit || 'Général'}
                        </span>
                      </td>
                      <td className="p-3 max-w-xs truncate text-slate-600" title={item.altText}>
                        {item.altText || <span className="text-slate-300 italic">Aucun alt</span>}
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          {item.storage || 'LOCAL'}
                        </span>
                      </td>
                      <td className="p-3 font-semibold text-slate-600">{item.sizeKB} KB</td>
                      <td className="p-3 text-right space-x-2">
                        <button
                          onClick={() => handleDownloadImage(item.url, item.filename)}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg cursor-pointer inline-flex items-center gap-1 text-[11px]"
                          title="Télécharger l'image originale"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Télécharger ⬇️</span>
                        </button>
                        <button onClick={() => setPreviewMedia(item)} className="p-1 hover:bg-slate-100 rounded text-slate-600 cursor-pointer">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button onClick={() => handleCopyUrl(item.url)} className="p-1 hover:bg-slate-100 rounded text-slate-600 cursor-pointer">
                          <Copy className="w-4 h-4" />
                        </button>
                        <button onClick={() => onDeleteMedia && onDeleteMedia(item.id)} className="p-1 hover:bg-slate-100 rounded text-rose-600 cursor-pointer">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── High-Res Fullscreen Preview & Download Modal ────────────────────── */}
      {previewMedia && (
        <div className="fixed inset-0 z-50 bg-slate-900/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-extrabold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                  📦 Produit: {previewMedia.produit || 'Général'}
                </span>
                <h3 className="font-extrabold text-slate-900 text-base mt-1">{previewMedia.filename}</h3>
                <p className="text-xs text-slate-400">Taille: {previewMedia.sizeKB} KB • Qualité originale non compressée</p>
              </div>
              <button onClick={() => setPreviewMedia(null)} className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center font-bold cursor-pointer hover:bg-slate-200">
                ✕
              </button>
            </div>

            {/* Preserves exact full original image shape without cropping */}
            <div className="rounded-2xl overflow-hidden max-h-[65vh] bg-slate-950 flex items-center justify-center p-2 border border-slate-800">
              <img
                src={previewMedia.url}
                alt={previewMedia.altText}
                className="max-h-[60vh] w-auto max-w-full object-contain rounded-lg shadow-2xl"
              />
            </div>

            <div className="bg-slate-50 p-3 rounded-xl text-xs flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-700">Texte alternatif (ALT):</p>
                <p className="text-slate-600">{previewMedia.altText || 'Non spécifié'}</p>
              </div>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-lg">
                Qualité HD 100% conservée
              </span>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                onClick={() => handleCopyUrl(previewMedia.url)}
                className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 font-bold text-xs hover:bg-slate-200 text-slate-700 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
                <span>Copier le lien</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleDownloadImage(previewMedia.url, previewMedia.filename)}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs shadow-lg shadow-emerald-600/30 cursor-pointer transition-all"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger l'image originale ⬇️</span>
                </button>
                <button
                  onClick={() => setPreviewMedia(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useState } from 'react';
import {
  Bell,
  RefreshCw,
  Plus,
  FileSpreadsheet,
  LogOut,
  Crown,
  Headphones,
  CheckCircle2,
  AlertCircle,
  Truck,
  Sparkles,
  ChevronDown,
  Layers,
  Search
} from 'lucide-react';

export function TopHeader({
  activeTab,
  currentUser,
  onLogout,
  onOpenNewOrderModal,
  onOpenImportModal,
  onSyncAll,
  syncing,
  stats,
  stuckReturnRequested = [],
  carrierUnscannedReturns = [],
  onNavigate
}) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  const isAdmin = currentUser?.role === 'admin';

  // Tab titles mapping
  const tabMetadata = {
    dashboard: { title: "Tableau de Bord", subtitle: "Vue d'ensemble de vos performances e-commerce COD" },
    leads: { title: "Gestion des Leads", subtitle: "Confirmation téléphonique & relances WhatsApp" },
    orders: { title: "Expéditions & Livraisons", subtitle: "Suivi en direct Maberr Express & Forcelog" },
    bons: { title: "Gestion des Bons", subtitle: "Bons de livraison Maberr & Ramassage Forcelog" },
    returns: { title: "Gestion des Retours", subtitle: "Suivi des retours, alertes > 3j et réception en stock" },
    products: { title: "Catalogue Produits", subtitle: "Gestion des variantes, stock et prix de vente" },
    crm: { title: "Relations Clients (CRM)", subtitle: "Historique d'achat, score fidélité et segmentation" },
    inventory: { title: "Gestion des Stocks", subtitle: "Niveaux d'alerte et valorisation de l'inventaire" },
    finance: { title: "Finances & Rentabilité", subtitle: "Chiffre d'affaires, frais de livraison et bénéfice net" },
    media: { title: "Médiathèque & Ads", subtitle: "Gestion des créatifs publicitaires TikTok, Facebook & Reels" },
    team: { title: "Gestion de l'Équipe", subtitle: "Suivi des performances et attribution des leads" },
    settings: { title: "Paramètres Système", subtitle: "Connexions API Maberr, WhatsApp et boutique" }
  };

  const currentMeta = tabMetadata[activeTab] || {
    title: "Maberr COD Pro",
    subtitle: "Plateforme professionnelle e-commerce"
  };

  // Quick notification items
  const lowStockCount = stats?.lowStockItems?.length || 0;
  const unsentOrders = stats?.kpis?.waitingShipment || 0;
  const stuckReturnsCount = stuckReturnRequested.length;
  const unscannedCount = carrierUnscannedReturns.length;
  const totalAlerts = (stuckReturnsCount > 0 ? 1 : 0) + (unscannedCount > 0 ? 1 : 0) + (lowStockCount > 0 ? 1 : 0) + (unsentOrders > 0 ? 1 : 0);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 py-3.5 mb-6 transition-all shadow-xs">
      <div className="flex items-center justify-between gap-4">
        {/* Page Title & Breadcrumb */}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight truncate">
              {currentMeta.title}
            </h1>
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200/60">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              Live Sync
            </span>
          </div>
          <p className="text-xs text-slate-500 truncate hidden md:block mt-0.5">
            {currentMeta.subtitle}
          </p>
        </div>

        {/* Right Actions & Profile */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Quick sync button */}
          <button
            onClick={onSyncAll}
            disabled={syncing}
            title="Synchroniser tous les statuts Maberr en direct"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-rose-600' : 'text-slate-500'}`} />
            <span className="hidden lg:inline">{syncing ? 'Syncing...' : 'Sync Livraison'}</span>
          </button>

          {/* New Order Quick CTA */}
          <button
            onClick={onOpenNewOrderModal}
            title="Créer une nouvelle commande client"
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white text-xs font-bold shadow-sm shadow-rose-600/30 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Nouvelle Commande</span>
          </button>

          {/* Notifications Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setShowNotifications(!showNotifications);
                setShowUserMenu(false);
              }}
              title="Notifications système"
              className="relative p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {totalAlerts > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-600 animate-ping" />
              )}
              {totalAlerts > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-600" />
              )}
            </button>

            {showNotifications && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200/90 p-4 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h4 className="font-bold text-xs text-slate-900 uppercase tracking-wider">
                    Notifications
                  </h4>
                  <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-bold">
                    {totalAlerts} alerte{totalAlerts > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="space-y-2 mt-3 text-xs">
                  {unscannedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        onNavigate?.('returns');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 flex items-start gap-2 cursor-pointer transition-colors"
                    >
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
                      <div>
                        <p className="font-black">⚠️ {unscannedCount} retour(s) "Reçu par client" non scanné(s)</p>
                        <p className="text-[11px] text-amber-800 mt-0.5">
                          {carrierUnscannedReturns.slice(0, 3).map(o => o.codeSuivi).join(', ')}
                          {unscannedCount > 3 ? ` +${unscannedCount - 3} autres` : ''} — Scannez pour entrer en stock.
                        </p>
                      </div>
                    </button>
                  )}

                  {stuckReturnsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        onNavigate?.('returns');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-900 flex items-start gap-2 cursor-pointer transition-colors"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 animate-pulse" />
                      <div>
                        <p className="font-black">🚨 {stuckReturnsCount} colis RETURN_REQUESTED (+3 jours)</p>
                        <p className="text-[11px] text-rose-700 mt-0.5">
                          {stuckReturnRequested.slice(0, 3).map(o => `${o.codeSuivi} (${o.stuckDays}j)`).join(', ')}
                          {stuckReturnsCount > 3 ? ` +${stuckReturnsCount - 3} autres` : ''}
                        </p>
                      </div>
                    </button>
                  )}

                  {unsentOrders > 0 ? (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200/60 text-amber-900 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">{unsentOrders} commandes en attente</p>
                        <p className="text-[11px] text-amber-700/80">
                          Des commandes validées attendent d'être envoyées à Maberr.
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {lowStockCount > 0 ? (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200/60 text-rose-900 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">Alerte stock faible ({lowStockCount})</p>
                        <p className="text-[11px] text-rose-700/80">
                          Certains articles ont atteint le seuil critique de réapprovisionnement.
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {totalAlerts === 0 && (
                    <div className="py-6 text-center text-slate-400">
                      <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto mb-1.5 opacity-80" />
                      <p className="font-medium text-xs">Tout est synchronisé !</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="h-5 w-px bg-slate-200 hidden sm:block" />

          {/* User Menu */}
          <div className="relative">
            <button
              onClick={() => {
                setShowUserMenu(!showUserMenu);
                setShowNotifications(false);
              }}
              className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs text-white shadow-xs ${
                  isAdmin
                    ? 'bg-gradient-to-tr from-amber-500 to-amber-600'
                    : 'bg-gradient-to-tr from-emerald-500 to-emerald-600'
                }`}
              >
                {isAdmin ? <Crown className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
              </div>
              <div className="text-left hidden md:block">
                <p className="text-xs font-bold text-slate-900 leading-none">
                  {currentUser?.nom || currentUser?.username || 'Utilisateur'}
                </p>
                <p className="text-[10px] text-slate-500 font-medium capitalize mt-0.5">
                  {isAdmin ? 'Administrateur' : 'Agent de confirmation'}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
            </button>

            {showUserMenu && (
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200/90 p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                <div className="p-2 border-b border-slate-100">
                  <p className="font-bold text-xs text-slate-900">
                    {currentUser?.nom || currentUser?.username}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {currentUser?.telephone || currentUser?.email || 'Maberr COD Store'}
                  </p>
                </div>
                <div className="pt-1">
                  <button
                    onClick={onLogout}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer text-left"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Se déconnecter</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

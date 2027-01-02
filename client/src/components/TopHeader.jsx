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
  onNavigate,
  theme = 'obsidian-lime',
  onChangeTheme
}) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  const THEMES = [
    { id: 'obsidian-lime', label: 'Obsidian Lime', dot: '#b4f745', bg: '#15181b' },
    { id: 'eco-mint', label: 'Eco Mint', dot: '#16a34a', bg: '#eef4f0' },
    { id: 'northpay-amber', label: 'Northpay Amber', dot: '#f97316', bg: '#161311' },
  ];

  const isAdmin = currentUser?.role === 'admin';

  const tabMetadata = {
    dashboard: { title: isAdmin ? 'Tableau de Bord' : 'Espace Agent' },
    ai_advisor: { title: 'AI Advisor' },
    leads: { title: 'Leads' },
    orders: { title: 'Commandes' },
    bons: { title: 'Gestion des Bons' },
    returns: { title: 'Retours' },
    products: { title: 'Produits' },
    crm: { title: 'Clients CRM' },
    inventory: { title: 'Inventaire' },
    finance: { title: 'Finances' },
    meta_ads: { title: 'Meta Ads' },
    media: { title: 'Médiathèque' },
    team: { title: 'Équipe' },
    settings: { title: 'Paramètres' }
  };

  const currentMeta = tabMetadata[activeTab] || { title: 'ECO_SYSTEM PRO' };

  // Quick notification items
  const lowStockCount = stats?.lowStockItems?.length || 0;
  const unsentOrders = stats?.kpis?.waitingShipment || 0;
  const stuckReturnsCount = stuckReturnRequested.length;
  const unscannedCount = carrierUnscannedReturns.length;
  const totalAlerts = (stuckReturnsCount > 0 ? 1 : 0) + (unscannedCount > 0 ? 1 : 0) + (lowStockCount > 0 ? 1 : 0) + (unsentOrders > 0 ? 1 : 0);

  return (
    <header className="lg:sticky lg:top-0 z-20 top-header-bar backdrop-blur-md px-3 sm:px-6 lg:px-8 py-2.5 lg:py-0 lg:h-14 mb-4 sm:mb-5 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
      <div className="min-w-0 flex items-center gap-2.5">
        <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
          {currentMeta.title}
        </h1>
      </div>

      {/* Right Actions & Profile */}
      <div className="flex items-center gap-2 shrink-0">
        {/* 3-Theme Instant Switcher */}
        {onChangeTheme && (
          <div
            className="flex items-center gap-1 p-1 rounded-xl border border-slate-200 bg-slate-50"
            title="Changer de thème"
          >
            {THEMES.map((t) => {
              const active = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeTheme(t.id)}
                  title={t.label}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    active ? 'shadow-xs ring-1 ring-slate-400/40' : 'opacity-65 hover:opacity-100'
                  }`}
                  style={active ? { backgroundColor: t.bg, color: t.id === 'eco-mint' ? '#0f1c15' : '#ffffff' } : undefined}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: t.dot }}
                  />
                  <span className="hidden xl:inline">{t.label.split(' ')[1]}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Quick sync button */}
        <button
          onClick={onSyncAll}
          disabled={syncing}
          title="Synchroniser les statuts de livraison"
          className="btn-secondary disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span className="hidden lg:inline">{syncing ? 'Sync...' : 'Sync'}</span>
        </button>

        {/* New Order Quick CTA */}
        <button
          onClick={onOpenNewOrderModal}
          title="Créer une nouvelle commande"
          className="btn-primary"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Nouvelle commande</span>
        </button>

        {/* Notifications Dropdown */}
        <div className="relative">
          <button
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowUserMenu(false);
            }}
            title="Alertes"
            className="relative p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <Bell className="w-4 h-4" />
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
              className="flex items-center gap-2 p-1 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <div className="w-7 h-7 rounded-lg bg-slate-900 text-white flex items-center justify-center font-bold text-xs">
                {isAdmin ? <Crown className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
              </div>
              <span className="text-xs font-semibold text-slate-800 hidden md:inline">
                {currentUser?.nom || currentUser?.username || 'Utilisateur'}
              </span>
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
    </header>
  );
}

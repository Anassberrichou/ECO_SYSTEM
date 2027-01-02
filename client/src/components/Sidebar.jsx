import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  PackageCheck,
  Boxes,
  UserCheck,
  Settings,
  RefreshCw,
  Truck,
  FileSpreadsheet,
  Image as ImageIcon,
  TrendingUp,
  Heart,
  Tag,
  LogOut,
  Crown,
  Headphones,
  Menu,
  X,
  ChevronRight,
  Zap,
  RotateCcw,
  FileText,
  Megaphone,
  Bot
} from 'lucide-react';

export function Sidebar({
  activeTab,
  setActiveTab,
  stats,
  stuckReturnsCount = 0,
  aiCriticalCount = 0,
  onSyncAll,
  syncing,
  onOpenImportModal,
  currentUser,
  onLogout
}) {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const isAdmin = currentUser?.role === 'admin';

  const allTabs = [
    { id: 'dashboard', label: isAdmin ? 'Dashboard' : 'Espace Agent', icon: isAdmin ? LayoutDashboard : Headphones },
    {
      id: 'ai_advisor',
      label: 'AI Advisor',
      icon: Bot,
      adminOnly: true,
      badge: aiCriticalCount > 0 ? undefined : 'AI',
      alertBadge: aiCriticalCount > 0 ? aiCriticalCount : null
    },
    { id: 'leads', label: 'Leads', icon: Users, badge: stats?.kpis?.totalLeads },
    { id: 'orders', label: 'Commandes', icon: PackageCheck, badge: stats?.kpis?.totalOrders },
    { id: 'bons', label: 'Gestion des Bons', icon: FileText },
    {
      id: 'returns',
      label: 'Retours',
      icon: RotateCcw,
      adminOnly: true,
      badge: stuckReturnsCount > 0 ? undefined : (stats?.kpis?.returnedOrders || undefined),
      alertBadge: stuckReturnsCount > 0 ? stuckReturnsCount : null
    },
    { id: 'products', label: 'Produits', icon: Tag, badge: stats?.productsStats?.produitsActifs ?? 4 },
    { id: 'crm', label: 'Clients CRM', icon: Heart },
    {
      id: 'inventory',
      label: 'Inventaire',
      icon: Boxes,
      alertBadge: stats?.lowStockItems?.length > 0 ? stats.lowStockItems.length : null
    },
    { id: 'finance', label: 'Finances', icon: TrendingUp, adminOnly: true },
    { id: 'meta_ads', label: 'Meta Ads', icon: Megaphone, badge: 'API', adminOnly: true },
    { id: 'media', label: 'Média', icon: ImageIcon, badge: stats?.mediaStats?.activeCount ?? 24, adminOnly: true },
    { id: 'team', label: 'Équipe', icon: UserCheck, adminOnly: true },
    { id: 'settings', label: 'Paramètres & Boutiques', icon: Settings, badge: 'YouCan/Shopify', adminOnly: true },
  ];

  const visibleTabs = isAdmin ? allTabs : allTabs.filter(t => !t.adminOnly);

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    setIsMobileOpen(false);
  };

  const navContent = (
    <div className="sidebar-premium flex flex-col h-full relative overflow-hidden">
      {/* Branding Header */}
      <div className="p-5 border-b border-white/[0.06] flex items-center justify-between relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center text-white shadow-lg shadow-rose-500/25 shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-black text-xl tracking-tight text-white leading-snug">
                ECO_<span className="text-gradient-brand">SYSTEM</span>
              </span>
              <span className="px-1.5 py-0.5 text-[8px] font-black uppercase tracking-widest bg-gradient-to-r from-rose-500/20 to-amber-500/20 text-rose-400 rounded-md border border-rose-500/20">
                PRO
              </span>
            </div>
          </div>
        </div>

        {/* Mobile close button */}
        <button
          onClick={() => setIsMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* User Information Card */}
      {currentUser && (
        <div className="p-3 mx-3 my-3 rounded-xl glass relative z-10">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              isAdmin
                ? 'bg-amber-500/15 text-amber-400'
                : 'bg-emerald-500/15 text-emerald-400'
            }`}>
              {isAdmin ? <Crown className="w-4.5 h-4.5" /> : <Headphones className="w-4.5 h-4.5" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-white truncate">
                {currentUser.nom || currentUser.username}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={`inline-flex items-center text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md ${
                  isAdmin
                    ? 'bg-amber-500/15 text-amber-400 border border-amber-500/20'
                    : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                }`}>
                  {isAdmin ? 'Administrateur' : 'Agent COD'}
                </span>
                <span className="status-dot online" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Navigation Tabs */}
      <nav className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto scrollbar-none relative z-10">
        <div className="px-3 pb-2 pt-1 text-[10px] font-bold text-slate-500 uppercase tracking-[0.15em]">
          Menu Principal
        </div>
        {visibleTabs.map((tab, index) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleSelectTab(tab.id)}
              className={`sidebar-nav-item ${isActive ? 'active' : ''}`}
              style={{ animationDelay: `${index * 30}ms` }}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-[18px] h-[18px] transition-colors duration-200 ${
                  isActive ? 'text-rose-400' : 'text-slate-500'
                }`} />
                <span>{tab.label}</span>
              </div>

              <div className="flex items-center gap-1.5">
                {tab.badge !== undefined && (
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors ${
                    isActive
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-white/[0.06] text-slate-400'
                  }`}>
                    {tab.badge}
                  </span>
                )}
                {tab.alertBadge && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500 text-white animate-pulse shadow-lg shadow-rose-500/30">
                    {tab.alertBadge}
                  </span>
                )}
                {isActive && (
                  <ChevronRight className="w-3.5 h-3.5 text-rose-400 opacity-60" />
                )}
              </div>
            </button>
          );
        })}
      </nav>

      {/* Action Footer */}
      <div className="p-3 border-t border-white/[0.06] space-y-2 relative z-10">
        <button
          onClick={onSyncAll}
          disabled={syncing}
          className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 disabled:opacity-50 rounded-xl shadow-lg shadow-rose-600/20 transition-all cursor-pointer active-scale"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Synchronisation...' : 'Synchroniser Maberr'}</span>
        </button>

        {onLogout && (
          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 rounded-xl transition-all cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Se déconnecter</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Top Header */}
      <header className="lg:hidden bg-white/95 backdrop-blur-xl border-b border-slate-200/80 sticky top-0 z-30 px-4 py-3 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsMobileOpen(true)}
            className="p-2 text-slate-600 hover:text-slate-900 rounded-xl hover:bg-slate-100 cursor-pointer transition-colors active-scale"
            aria-label="Ouvrir le menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center text-white shadow-md shadow-rose-500/20 shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <span className="font-black text-base tracking-tight text-slate-900">
              ECO_<span className="text-rose-600">SYSTEM</span>
            </span>
            <span className="px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider bg-rose-50 text-rose-600 rounded-md border border-rose-200">
              PRO
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onSyncAll}
            disabled={syncing}
            className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition-colors active-scale"
            title="Synchroniser"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin text-rose-500' : ''}`} />
          </button>
          {onLogout && (
            <button
              onClick={onLogout}
              className="p-2 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-xl cursor-pointer transition-colors active-scale"
              title="Déconnexion"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Desktop Sidebar (Left side) */}
      <aside className="hidden lg:block w-64 fixed inset-y-0 left-0 z-30">
        {navContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity animate-fade-in"
            onClick={() => setIsMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10 animate-slide-in-left">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}

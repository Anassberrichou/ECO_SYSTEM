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
  Image as ImageIcon,
  TrendingUp,
  Heart,
  Tag,
  LogOut,
  Crown,
  Headphones,
  Menu,
  X,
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
    { id: 'bons', label: 'Bons', icon: FileText },
    {
      id: 'returns',
      label: 'Retours',
      icon: RotateCcw,
      adminOnly: true,
      badge: stuckReturnsCount > 0 ? undefined : (stats?.kpis?.returnedOrders || undefined),
      alertBadge: stuckReturnsCount > 0 ? stuckReturnsCount : null
    },
    { id: 'products', label: 'Produits', icon: Tag, badge: stats?.productsStats?.produitsActifs ?? undefined },
    { id: 'crm', label: 'Clients CRM', icon: Heart },
    {
      id: 'inventory',
      label: 'Inventaire',
      icon: Boxes,
      alertBadge: stats?.lowStockItems?.length > 0 ? stats.lowStockItems.length : null
    },
    { id: 'finance', label: 'Finances', icon: TrendingUp, adminOnly: true },
    { id: 'meta_ads', label: 'Meta Ads', icon: Megaphone, adminOnly: true },
    { id: 'media', label: 'Média', icon: ImageIcon, adminOnly: true },
    { id: 'team', label: 'Équipe', icon: UserCheck, adminOnly: true },
    { id: 'settings', label: 'Paramètres', icon: Settings, adminOnly: true },
  ];

  const visibleTabs = isAdmin ? allTabs : allTabs.filter(t => !t.adminOnly);

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    setIsMobileOpen(false);
  };

  const navContent = (
    <div className="sidebar-premium flex flex-col h-full">
      {/* Brand Header */}
      <div className="px-4 h-14 border-b border-white/[0.07] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            <Truck className="w-4 h-4" />
          </div>
          <span className="font-bold text-sm tracking-tight text-white">ECO_SYSTEM</span>
          <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase bg-white/10 text-zinc-300 rounded">
            PRO
          </span>
        </div>

        <button
          onClick={() => setIsMobileOpen(false)}
          className="lg:hidden p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* User Card */}
      {currentUser && (
        <div className="px-3 pt-3 pb-1">
          <div className="px-2.5 py-2 rounded-lg bg-white/[0.04] border border-white/[0.06] flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-white/10 text-zinc-200 flex items-center justify-center shrink-0">
              {isAdmin ? <Crown className="w-3.5 h-3.5" /> : <Headphones className="w-3.5 h-3.5" />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate leading-tight">
                {currentUser.nom || currentUser.username}
              </p>
              <p className="text-[10px] text-zinc-400 mt-0.5">
                {isAdmin ? 'Administrateur' : 'Agent COD'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 px-3 py-2 space-y-0.5 overflow-y-auto scrollbar-none">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleSelectTab(tab.id)}
              className={`sidebar-nav-item ${isActive ? 'active' : ''}`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" style={{ color: isActive ? 'var(--sidebar-active-fg)' : undefined }} />
                <span className="truncate">{tab.label}</span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {tab.badge !== undefined && (
                  <span
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded tabular-nums"
                    style={
                      isActive
                        ? { backgroundColor: 'rgba(0,0,0,0.18)', color: 'var(--sidebar-active-fg)' }
                        : { backgroundColor: 'rgba(255,255,255,0.06)', color: '#a1a1aa' }
                    }
                  >
                    {tab.badge}
                  </span>
                )}
                {tab.alertBadge && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500 text-white tabular-nums">
                    {tab.alertBadge}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-white/[0.07] space-y-1.5">
        <button
          onClick={onSyncAll}
          disabled={syncing}
          className="btn-primary w-full disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Synchronisation...' : 'Synchroniser'}</span>
        </button>

        {onLogout && (
          <button
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Déconnexion</span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Header */}
      <header className="lg:hidden bg-white/95 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-30 px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsMobileOpen(true)}
            className="p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
            aria-label="Ouvrir le menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-slate-900 flex items-center justify-center text-white shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <span className="font-bold text-sm tracking-tight text-slate-900">ECO_SYSTEM</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={onSyncAll}
            disabled={syncing}
            className="p-2 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            title="Synchroniser"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin text-slate-900' : ''}`} />
          </button>
          {onLogout && (
            <button
              onClick={onLogout}
              className="p-2 text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
              title="Déconnexion"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 fixed inset-y-0 left-0 z-30">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setIsMobileOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}

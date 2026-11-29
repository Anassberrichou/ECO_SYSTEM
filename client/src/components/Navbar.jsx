import React from 'react';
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
  Headphones
} from 'lucide-react';

export function Navbar({
  activeTab,
  setActiveTab,
  stats,
  onSyncAll,
  syncing,
  onOpenImportModal,
  currentUser,
  onLogout
}) {
  const isAdmin = currentUser?.role === 'admin';

  const allTabs = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, adminOnly: true },
    { id: 'leads', label: 'Leads', icon: Users, badge: stats?.kpis?.totalLeads },
    { id: 'orders', label: 'Commandes', icon: PackageCheck, badge: stats?.kpis?.totalOrders },
    { id: 'products', label: 'Produits', icon: Tag, badge: stats?.productsStats?.produitsActifs ?? 4 },
    { id: 'crm', label: 'Clients CRM', icon: Heart },
    {
      id: 'inventory',
      label: 'Inventaire',
      icon: Boxes,
      alertBadge: stats?.lowStockItems?.length > 0 ? stats.lowStockItems.length : null
    },
    { id: 'finance', label: 'Finances', icon: TrendingUp, adminOnly: true },
    { id: 'media', label: 'Média', icon: ImageIcon, badge: stats?.mediaStats?.activeCount ?? 24, adminOnly: true },
    { id: 'team', label: 'Équipe', icon: UserCheck, adminOnly: true },
    { id: 'settings', label: 'Paramètres', icon: Settings, adminOnly: true },
  ];

  const visibleTabs = isAdmin ? allTabs : allTabs.filter(t => !t.adminOnly);

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-40 shadow-xs">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16 gap-2">
          {/* Logo & Branding */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-amber-500 flex items-center justify-center text-white shadow-md shadow-rose-500/20">
              <Truck className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-black text-lg sm:text-xl tracking-tight text-slate-900">
                  Maberr<span className="text-rose-600">COD</span>
                </span>
                <span className="px-1.5 py-0.2 text-[9px] sm:text-[10px] font-extrabold uppercase tracking-wider bg-rose-100 text-rose-700 rounded-md">
                  PRO
                </span>
              </div>
              <p className="text-[10px] sm:text-xs text-slate-500 hidden xl:block">
                Maberr Delivery ↔ WhatsApp
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <nav className="flex space-x-0.5 sm:space-x-1.5 overflow-x-auto scrollbar-none py-1">
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex items-center gap-1.5 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm font-medium rounded-lg transition-all shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-rose-50 text-rose-700 font-semibold shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isActive ? 'text-rose-600' : 'text-slate-500'}`} />
                  <span className="hidden md:inline">{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span className="ml-0.5 text-[10px] sm:text-[11px] font-semibold px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                      {tab.badge}
                    </span>
                  )}
                  {tab.alertBadge && (
                    <span className="ml-0.5 text-[10px] sm:text-[11px] font-bold px-1.5 py-0.2 rounded-full bg-rose-600 text-white animate-pulse">
                      {tab.alertBadge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* User Profile & Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* User Profile Badge */}
            {currentUser && (
              <div
                className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-xl text-xs font-semibold border ${
                  isAdmin
                    ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                    : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                }`}
                title={`Connecté en tant que ${currentUser.nom || currentUser.username} (${currentUser.role})`}
              >
                {isAdmin ? (
                  <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                ) : (
                  <Headphones className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                )}
                <span className="font-bold hidden lg:inline max-w-[120px] truncate">
                  {currentUser.nom || currentUser.username}
                </span>
                <span
                  className={`text-[9px] font-black uppercase px-1 py-0.2 rounded ${
                    isAdmin
                      ? 'bg-amber-200/70 text-amber-800'
                      : 'bg-emerald-200/70 text-emerald-800'
                  }`}
                >
                  {isAdmin ? 'Admin' : 'Agent'}
                </span>
              </div>
            )}

            {/* Sync Maberr */}
            <button
              onClick={onSyncAll}
              disabled={syncing}
              title="Synchroniser tous les statuts Maberr"
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-xl shadow-xs transition-all cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin text-amber-400' : ''}`} />
              <span className="hidden sm:inline">{syncing ? 'Sync...' : 'Sync'}</span>
            </button>

            {/* Logout Button */}
            {onLogout && (
              <button
                onClick={onLogout}
                title="Se déconnecter"
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:text-white bg-rose-50 hover:bg-rose-600 border border-rose-200 rounded-xl shadow-xs transition-all cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sortir</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}

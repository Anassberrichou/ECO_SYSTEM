import React, { useState, useEffect, useMemo, useRef, lazy, Suspense } from 'react';
import { Sidebar } from './components/Sidebar';
import { LoginPage } from './components/LoginPage';

// Code-split heavy tabs so agents/mobile download only what they open
const DashboardTab = lazy(() => import('./components/DashboardTab').then(m => ({ default: m.DashboardTab })));
const AiAdvisorTab = lazy(() => import('./components/AiAdvisorTab').then(m => ({ default: m.AiAdvisorTab })));
const AgentDashboardTab = lazy(() => import('./components/AgentDashboardTab').then(m => ({ default: m.AgentDashboardTab })));
const LeadsTab = lazy(() => import('./components/LeadsTab').then(m => ({ default: m.LeadsTab })));
const OrdersTab = lazy(() => import('./components/OrdersTab').then(m => ({ default: m.OrdersTab })));
const DeliveryNotesTab = lazy(() => import('./components/DeliveryNotesTab').then(m => ({ default: m.DeliveryNotesTab })));
const ReturnsTab = lazy(() => import('./components/ReturnsTab').then(m => ({ default: m.ReturnsTab })));
const ProductsTab = lazy(() => import('./components/ProductsTab').then(m => ({ default: m.ProductsTab })));
const CrmTab = lazy(() => import('./components/CrmTab').then(m => ({ default: m.CrmTab })));
const InventoryTab = lazy(() => import('./components/InventoryTab').then(m => ({ default: m.InventoryTab })));
const FinanceTab = lazy(() => import('./components/FinanceTab').then(m => ({ default: m.FinanceTab })));
const MetaAdsTab = lazy(() => import('./components/MetaAdsTab').then(m => ({ default: m.MetaAdsTab })));
const TeamTab = lazy(() => import('./components/TeamTab').then(m => ({ default: m.TeamTab })));
const SettingsTab = lazy(() => import('./components/SettingsTab').then(m => ({ default: m.SettingsTab })));
const MediaTab = lazy(() => import('./components/MediaTab').then(m => ({ default: m.MediaTab })));

import { NewLeadModal } from './components/NewLeadModal';
import { NewOrderModal } from './components/NewOrderModal';
import { NewProductModal } from './components/NewProductModal';
import { NewAgentModal } from './components/NewAgentModal';
import { NewMediaModal } from './components/NewMediaModal';
import { WhatsAppModal } from './components/WhatsAppModal';
import { ImportModal } from './components/ImportModal';
import { Toast } from './components/Toast';
import { TopHeader } from './components/TopHeader';

import * as api from './api';

const TAB_TO_PATH = {
  dashboard: '/dashboard',
  ai_advisor: '/ai-advisor',
  leads: '/leads',
  orders: '/commandes',
  bons: '/bons',
  returns: '/retours',
  products: '/produits',
  crm: '/clients',
  inventory: '/inventaire',
  finance: '/finances',
  meta_ads: '/meta-ads',
  media: '/media',
  team: '/equipe',
  settings: '/parametres',
};

const PATH_TO_TAB = {
  '/dashboard': 'dashboard',
  '/ai-advisor': 'ai_advisor',
  '/ai': 'ai_advisor',
  '/leads': 'leads',
  '/commandes': 'orders',
  '/orders': 'orders',
  '/bons': 'bons',
  '/retours': 'returns',
  '/returns': 'returns',
  '/produits': 'products',
  '/products': 'products',
  '/clients': 'crm',
  '/crm': 'crm',
  '/inventaire': 'inventory',
  '/inventory': 'inventory',
  '/finances': 'finance',
  '/finance': 'finance',
  '/meta-ads': 'meta_ads',
  '/ads': 'meta_ads',
  '/media': 'media',
  '/equipe': 'team',
  '/team': 'team',
  '/parametres': 'settings',
  '/settings': 'settings',
};

function getTabFromPathname(pathname) {
  const clean = String(pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  return PATH_TO_TAB[clean] || null;
}

export function App() {
  const [currentUser, setCurrentUser] = useState(() => api.getStoredUser());
  const [authChecking, setAuthChecking] = useState(true);
  const [theme, setTheme] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('eco_theme') || 'obsidian-lime';
    }
    return 'obsidian-lime';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
      localStorage.setItem('eco_theme', theme);
    }
  }, [theme]);

  const [activeTab, setActiveTabState] = useState(() => {
    if (typeof window !== 'undefined') {
      return getTabFromPathname(window.location.pathname) || 'dashboard';
    }
    return 'dashboard';
  });

  const setActiveTab = (tab) => {
    setActiveTabState(tab);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_TO_PATH[tab] || '/dashboard';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ tab }, '', targetPath);
      }
    }
  };

  // Sync URL with browser Back/Forward buttons
  useEffect(() => {
    const onPopState = () => {
      const tab = getTabFromPathname(window.location.pathname);
      if (tab) setActiveTabState(tab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keep URL synced with auth state (/login when logged out, /tab when logged in)
  useEffect(() => {
    if (authChecking || typeof window === 'undefined') return;
    if (!currentUser) {
      if (window.location.pathname !== '/login') {
        window.history.replaceState({}, '', '/login');
      }
      return;
    }
    const isAdmin = currentUser.role === 'admin';
    const effectiveTab = !isAdmin && ['returns', 'finance', 'meta_ads', 'team', 'settings', 'media', 'ai_advisor'].includes(activeTab)
      ? 'leads'
      : activeTab;
    const expectedPath = TAB_TO_PATH[effectiveTab] || (isAdmin ? '/dashboard' : '/leads');
    if (window.location.pathname === '/' || window.location.pathname === '/login' || window.location.pathname !== expectedPath) {
      window.history.replaceState({ tab: effectiveTab }, '', expectedPath);
    }
  }, [authChecking, currentUser, activeTab]);

  // Core Data
  const [stats, setStats] = useState(null);
  const [leads, setLeads] = useState([]);
  const [orders, setOrders] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [team, setTeam] = useState([]);
  const [settings, setSettings] = useState({});
  const [cities, setCities] = useState([]);
  const [mediaData, setMediaData] = useState([]);
  const [productAlbums, setProductAlbums] = useState([]);
  const [mediaStats, setMediaStats] = useState({});
  const [aiCriticalCount, setAiCriticalCount] = useState(0);

  // Loading States
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [sendingMaberr, setSendingMaberr] = useState(false);

  // Modals
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isAgentModalOpen, setIsAgentModalOpen] = useState(false);
  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [whatsAppModalTarget, setWhatsAppModalTarget] = useState(null);

  // Toast
  const [toast, setToast] = useState(null);
  const stuckAlertShownRef = useRef(false);

  // Detect parcels stuck in RETURN_REQUESTED / Demande de retour for more than 3 days
  const stuckReturnRequested = useMemo(() => {
    const now = Date.now();
    const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

    return (orders || [])
      .filter((o) => {
        const code = String(o.statut || '').toUpperCase();
        const lbl = norm(`${o.statut || ''} ${o.statutLabel || ''}`);
        const isReq = code === 'RETURN_REQUESTED' || code === 'CLSMM' || lbl.includes('return_requested') || lbl.includes('demande de retour');
        if (!isReq) return false;

        const hist = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
        const reqStep = hist.find((h) => {
          const hs = String(h?.status || '').toUpperCase();
          const hl = norm(`${h?.status || ''} ${h?.label || ''}`);
          return hs === 'RETURN_REQUESTED' || hs === 'CLSMM' || hl.includes('return_requested') || hl.includes('demande de retour');
        });
        const refDate = reqStep?.date || reqStep?.timestamp || o.lastSync || o.date || o.createdAt;
        if (!refDate) return false;
        const t = new Date(refDate).getTime();
        if (isNaN(t)) return false;
        return now - t >= THREE_DAYS_MS;
      })
      .map((o) => {
        const hist = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
        const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        const reqStep = hist.find((h) => {
          const hs = String(h?.status || '').toUpperCase();
          const hl = norm(`${h?.status || ''} ${h?.label || ''}`);
          return hs === 'RETURN_REQUESTED' || hs === 'CLSMM' || hl.includes('return_requested') || hl.includes('demande de retour');
        });
        const refDate = reqStep?.date || reqStep?.timestamp || o.lastSync || o.date || o.createdAt;
        const days = Math.floor((now - new Date(refDate).getTime()) / (1000 * 60 * 60 * 24));
        return { ...o, stuckDays: days };
      });
  }, [orders]);

  // Detect live orders marked "Reçu par client" by carrier but NOT scanned/confirmed by user
  const carrierUnscannedReturns = useMemo(() => {
    const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    return (orders || []).filter((o) => {
      if (!o || o.importedFromSheet || o.echange) return false;
      const code = String(o.statut || '').toUpperCase();
      const lbl = norm(`${o.statut || ''} ${o.statutLabel || ''}`);
      if (!(code === 'RECU_PAR_CLIENT' || lbl.includes('recu par client'))) return false;
      const hist = Array.isArray(o.trackingHistory) ? o.trackingHistory : [];
      const confirmed = hist.some(h => h && (h.locked === true || h.stockRestored === true || h.source === 'return_scan' || h.source === 'manual_confirm'));
      return !confirmed;
    });
  }, [orders]);

  useEffect(() => {
    if (currentUser && stuckReturnRequested.length > 0 && !stuckAlertShownRef.current) {
      stuckAlertShownRef.current = true;
      showToast(
        'error',
        `🚨 Alerte Retour : ${stuckReturnRequested.length} colis en RETURN_REQUESTED depuis plus de 3 jours !`
      );
    }
  }, [currentUser, stuckReturnRequested.length]);

  const showToast = (type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // Silent real-time refresh (no loading spinner, no UI flicker)
  const refreshLiveData = async () => {
    try {
      const [dashRes, leadsRes, ordersRes, invRes] = await Promise.all([
        api.fetchDashboard(),
        api.fetchLeads(),
        api.fetchOrders(),
        api.fetchInventory(),
      ]);
      if (dashRes.success) setStats(dashRes.data);
      if (leadsRes.success) setLeads(leadsRes.data);
      if (ordersRes.success) setOrders(ordersRes.data);
      if (invRes.success) setInventory(invRes.data);
      if (currentUser?.role === 'admin') {
        api.fetchAiOverview(30).then(r => {
          if (r?.success && r?.data?.counts) setAiCriticalCount(r.data.counts.critical || 0);
        }).catch(() => {});
      }
    } catch {
      // Ignore transient network blips during background refresh
    }
  };

  // Real-time SSE subscription + tab focus + gentle fallback poll
  useEffect(() => {
    const token = api.getAuthToken();
    if (!currentUser || !token) return;
    let es = null;
    try {
      es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
      es.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'update') {
            refreshLiveData();
          }
        } catch {}
      };
    } catch {}

    const onVisibility = () => {
      if (!document.hidden) refreshLiveData();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const interval = setInterval(() => {
      if (!document.hidden) refreshLiveData();
    }, 15000);

    return () => {
      if (es) es.close();
      document.removeEventListener('visibilitychange', onVisibility);
      clearInterval(interval);
    };
  }, [currentUser]);

  // Initial Data Fetch
  const loadAllData = async () => {
    setLoading(true);
    try {
      const [dashRes, leadsRes, ordersRes, invRes, teamRes, settRes, citiesRes, mediaRes] =
        await Promise.all([
          api.fetchDashboard(),
          api.fetchLeads(),
          api.fetchOrders(),
          api.fetchInventory(),
          api.fetchTeam(),
          api.fetchSettings(),
          api.fetchCities(),
          api.fetchMedia(),
        ]);

      if (dashRes.success) setStats(dashRes.data);
      if (leadsRes.success) setLeads(leadsRes.data);
      if (ordersRes.success) setOrders(ordersRes.data);
      if (invRes.success) setInventory(invRes.data);
      if (currentUser?.role === 'admin') {
        api.fetchAiOverview(30).then(r => {
          if (r?.success && r?.data?.counts) setAiCriticalCount(r.data.counts.critical || 0);
        }).catch(() => {});
      }
      if (teamRes.success) setTeam(teamRes.data);
      if (settRes.success) setSettings(settRes.data);
      if (citiesRes.success) setCities(citiesRes.data);
      if (mediaRes.success) {
        setMediaData(mediaRes.data);
        setProductAlbums(mediaRes.productAlbums || []);
        setMediaStats(mediaRes.stats || {});
      }
      api.fetchAiOverview(30).then(r => {
        if (r?.success && r?.data?.counts) setAiCriticalCount(r.data.counts.critical || 0);
      }).catch(() => {});
    } catch (e) {
      console.error('Error fetching data:', e);
      showToast('error', 'Erreur de connexion avec le serveur');
    } finally {
      setLoading(false);
    }
  };

  // Auth Initialization
  useEffect(() => {
    const initAuth = async () => {
      const token = api.getAuthToken();
      if (!token) {
        setCurrentUser(null);
        setAuthChecking(false);
        return;
      }

      try {
        const res = await api.fetchCurrentUser();
        if (res.success && res.user) {
          setCurrentUser(res.user);
          if (res.user.role === 'agent') {
            setActiveTab('leads');
          }
          await loadAllData();
        } else {
          api.removeAuthToken();
          setCurrentUser(null);
        }
      } catch (err) {
        console.error('Error verifying auth:', err);
      } finally {
        setAuthChecking(false);
      }
    };

    initAuth();
  }, []);

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
    if (user.role === 'agent') {
      setActiveTab('leads');
    } else {
      setActiveTab('dashboard');
    }
    showToast('success', `Bienvenue, ${user.nom || user.username} !`);
    loadAllData();
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    setActiveTab('dashboard');
    showToast('info', 'Vous avez été déconnecté avec succès.');
  };

  const loadMedia = async () => {
    try {
      const res = await api.fetchMedia();
      if (res.success) {
        setMediaData(res.data);
        setProductAlbums(res.productAlbums || []);
        setMediaStats(res.stats || {});
      }
    } catch (e) {
      console.error('Error fetching media:', e);
    }
  };

  // Handlers for Media
  const handleCreateMedia = async (mediaData) => {
    try {
      const res = await api.createMedia(mediaData);
      if (res.success) {
        showToast('success', `Asset "${res.data.filename}" importé avec succès !`);
        loadMedia();
      }
    } catch (e) {
      showToast('error', "Échec de l'importation du média");
    }
  };

  const handleDeleteMedia = async (id, permanent = false) => {
    try {
      const res = await api.deleteMedia(id, permanent);
      if (res.success) {
        showToast('success', permanent ? 'Média supprimé définitivement' : 'Média déplacé dans la corbeille');
        loadMedia();
      }
    } catch (e) {
      showToast('error', 'Erreur lors de la suppression');
    }
  };

  const handleRestoreMedia = async (id) => {
    try {
      const res = await api.restoreMedia(id);
      if (res.success) {
        showToast('success', 'Média restauré avec succès');
        loadMedia();
      }
    } catch (e) {
      showToast('error', 'Erreur de restauration');
    }
  };

  // Handlers for Leads
  const handleCreateLead = async (leadData) => {
    try {
      const res = await api.createLead(leadData);
      if (res.success) {
        showToast('success', `Lead "${res.data.nom}" ajouté avec succès`);
        loadAllData();
      }
    } catch (e) {
      showToast('error', "Échec de l'ajout du lead");
    }
  };

  const handleUpdateLead = async (id, data) => {
    try {
      const res = await api.updateLead(id, data);
      if (res.success) {
        if (res.converted) {
          const code = res.converted.order?.codeSuivi || '';
          const maberrOk = res.maberr?.success;
          const maberrFail = res.maberr && !res.maberr.success;
          const waOk = res.whatsapp?.success;

          if (maberrFail) {
            showToast('warning', `Lead converti (${code}), mais erreur Maberr: ${res.maberr.message}`);
          } else {
            const parts = [`🎉 Commande ${code}`];
            if (maberrOk) parts.push('🚚 Envoyée à Maberr');
            if (waOk) parts.push('📱 WhatsApp envoyé');
            showToast('success', parts.join(' + '));
          }
          if (res.whatsapp && !res.whatsapp.success) {
            setTimeout(() => showToast('warning', `WhatsApp non envoyé: ${res.whatsapp.message}`), 400);
          }
        } else if (res.whatsapp?.success) {
          showToast('success', `📱 Message WhatsApp automatique envoyé au client !`);
        } else if (res.whatsapp && !res.whatsapp.success) {
          showToast('warning', `Statut mis à jour, mais WhatsApp non envoyé: ${res.whatsapp.message}`);
        } else {
          showToast('success', 'Statut mis à jour');
        }
        loadAllData();
      }
    } catch (e) {
      showToast('error', 'Erreur de mise à jour du lead');
    }
  };

  const handleDeleteLead = async (id) => {
    if (confirm('Voulez-vous vraiment supprimer ce lead ?')) {
      const res = await api.deleteLead(id);
      if (res.success) {
        showToast('success', 'Lead supprimé');
        loadAllData();
      }
    }
  };

  const handleConvertLead = async (id) => {
    const res = await api.convertLead(id);
    if (res.success) {
      showToast('success', `Converti en commande: ${res.data.codeSuivi}`);
      loadAllData();
    } else {
      showToast('error', res.message || 'Erreur lors de la conversion');
    }
  };

  const handleSendLeadWhatsApp = async (leadId, payload) => {
    try {
      const res = await api.sendLeadWhatsApp(leadId, payload);
      if (res.success) {
        showToast('success', 'Message WhatsApp envoyé !');
        setWhatsAppModalTarget(null);
      } else {
        showToast('error', res.message || 'Échec envoi WhatsApp');
      }
    } catch (e) {
      showToast('error', 'Erreur Green API WhatsApp');
    }
  };

  // Handlers for Orders
  const handleCreateOrder = async (orderData) => {
    try {
      const res = await api.createOrder(orderData);
      if (res.success) {
        showToast('success', `Commande ${res.data.codeSuivi} enregistrée !`);
        loadAllData();
      }
    } catch (e) {
      showToast('error', 'Erreur création commande');
    }
  };

  const handleUpdateOrder = async (id, data) => {
    try {
      const res = await api.updateOrder(id, data);
      if (res.success) {
        if (res.movedToLeads) {
          showToast('success', '↩️ Commande remise en Réserve dans Leads');
        } else {
          showToast('success', 'Commande mise à jour');
        }
        loadAllData();
      }
    } catch (e) {
      showToast('error', 'Erreur mise à jour');
    }
  };

  const handleDeleteOrder = async (id) => {
    if (confirm('Voulez-vous supprimer cette commande ?')) {
      const res = await api.deleteOrder(id);
      if (res.success) {
        showToast('success', 'Commande supprimée');
        loadAllData();
      }
    }
  };

  const handleSendToMaberr = async (id) => {
    try {
      showToast('info', 'Envoi du colis à Maberr en cours...');
      const res = await api.sendOrderToMaberr(id);
      if (res.success) {
        showToast('success', `🚀 Colis envoyé à Maberr avec succès ! Suivi: ${res.result.code}`);
        loadAllData();
      } else {
        showToast('error', res.message || 'Erreur API Maberr');
      }
    } catch (e) {
      showToast('error', "Échec de l'envoi à Maberr");
    }
  };

  const handleSyncOrder = async (id) => {
    try {
      const res = await api.syncOrderMaberr(id);
      if (res.success) {
        showToast('success', `Statut Maberr synchronisé : ${res.data.statutLabel}`);
        loadAllData();
      } else {
        showToast('error', res.message || 'Erreur synchronisation');
      }
    } catch (e) {
      showToast('error', 'Erreur API');
    }
  };

  const handleBulkSendMaberr = async () => {
    setSendingMaberr(true);
    try {
      showToast('info', 'Envoi groupé des commandes validées vers Maberr...');
      const res = await api.bulkSendOrdersToMaberr();
      if (res.success) {
        showToast('success', `✅ ${res.sent} colis envoyés à Maberr (${res.errors} erreurs)`);
        loadAllData();
      } else {
        showToast('error', res.message || 'Erreur envoi groupé');
      }
    } catch (e) {
      showToast('error', 'Erreur envoi groupé Maberr');
    } finally {
      setSendingMaberr(false);
    }
  };

  const handleSyncAllMaberr = async () => {
    setSyncing(true);
    try {
      showToast('info', 'Synchronisation avec Maberr en direct...');
      const res = await api.bulkSyncOrdersMaberr();
      if (res.success) {
        showToast('success', `🔄 ${res.updated} statuts mis à jour depuis Maberr !`);
        loadAllData();
      } else {
        showToast('error', 'Erreur synchronisation');
      }
    } catch (e) {
      showToast('error', 'Erreur réseau lors de la synchronisation');
    } finally {
      setSyncing(false);
    }
  };

  // Handlers for Inventory
  const handleAddProduct = async (productData) => {
    try {
      const res = await api.createInventoryItem(productData);
      if (res.success) {
        showToast('success', `Produit "${res.data.produit}" ajouté à l'inventaire !`);
        setInventory((prev) => [res.data, ...prev]);
        loadAllData();
      }
    } catch (e) {
      showToast('error', 'Erreur ajout produit');
    }
  };

  const handleAddProductBatch = async (items) => {
    try {
      const res = await api.createInventoryBatch(items);
      if (res.success) {
        showToast('success', `✅ ${res.count} variantes ajoutées à l'inventaire !`);
        loadAllData();
      } else {
        showToast('error', res.message || 'Erreur ajout en lot');
      }
    } catch (e) {
      showToast('error', 'Erreur ajout série de pointures');
    }
  };

  const handleSaveProductCode = async (productName, codeSpec) => {
    const cleanName = String(productName || '').trim();
    if (!cleanName) return;
    const nextPrefixes = { ...(settings.productCodePrefixes || {}) };
    const cleanCode = String(codeSpec || '').trim().toUpperCase();
    if (cleanCode) {
      nextPrefixes[cleanName] = cleanCode;
    } else {
      delete nextPrefixes[cleanName];
    }
    await handleSaveSettings({ ...settings, productCodePrefixes: nextPrefixes });
  };

  const handleUpdateProduct = async (id, data) => {
    try {
      const res = await api.updateInventoryItem(id, data);
      if (res.success) {
        showToast('success', 'Stock mis à jour');
        loadAllData();
      }
    } catch (e) {
      showToast('error', 'Erreur mise à jour stock');
    }
  };

  const handleDeleteProduct = async (id) => {
    if (confirm('Voulez-vous supprimer ce produit du stock ?')) {
      const res = await api.deleteInventoryItem(id);
      if (res.success) {
        showToast('success', 'Produit supprimé');
        loadAllData();
      }
    }
  };

  const handleConfirmReturnReceived = async (orderId) => {
    try {
      const res = await api.confirmReturnReceived(orderId);
      if (res.success) {
        showToast('success', '📦 Retour confirmé "Reçu par client" ➜ Stock Restant mis à jour & statut verrouillé 🔒');
        loadAllData();
      } else {
        showToast('error', res.message || 'Erreur lors de la confirmation');
      }
    } catch (e) {
      showToast('error', 'Erreur connexion serveur');
    }
  };

  const handleConfirmExchangeReceived = async (orderId, payload) => {
    try {
      const res = await api.confirmExchangeReceived(orderId, payload);
      if (res.success) {
        showToast('success', res.message || '🔄 Échange récupéré ➜ Ancienne pièce remise en Stock Restant 🔒');
        loadAllData();
      } else {
        showToast('error', res.message || "Erreur lors de la confirmation d'échange");
      }
    } catch (e) {
      showToast('error', 'Erreur connexion serveur');
    }
  };

  const handleUndoReturnScan = async (orderId) => {
    try {
      const res = await api.undoReturnScan(orderId);
      if (res.success) {
        showToast('success', `↩️ ${res.message || 'Scan annulé et stock corrigé.'}`);
        loadAllData();
      } else {
        showToast('error', res.message || "Erreur lors de l'annulation");
      }
    } catch (e) {
      showToast('error', 'Erreur connexion serveur');
    }
  };

  // Handlers for Team
  const handleAddTeamMember = async (memberData) => {
    try {
      const res = await api.createUser({
        username: memberData.username,
        password: memberData.password,
        nom: memberData.nom,
        role: memberData.role || memberData.accountRole || 'agent',
        teamRole: memberData.teamRole || 'Confirmation',
        telephone: memberData.telephone || '',
        statut: 'Actif'
      });
      if (res.success) {
        showToast('success', `✅ Agent ${res.data.nom} créé avec login "${res.data.username}" !`);
        loadAllData();
        return true;
      } else {
        showToast('error', res.message || "Erreur lors de la création de l'agent");
        return false;
      }
    } catch (e) {
      showToast('error', "Erreur lors de l'ajout de l'agent");
      return false;
    }
  };

  const handleDeleteTeamMember = async (id, alreadyDeleted = false) => {
    if (alreadyDeleted) {
      loadAllData();
      return;
    }
    if (confirm('Supprimer cet agent ?')) {
      const res = await api.deleteUser(id);
      if (res.success) {
        showToast('success', 'Agent supprimé');
        loadAllData();
      } else {
        showToast('error', res.message || 'Erreur suppression');
      }
    }
  };

  // Handlers for Settings
  const handleSaveSettings = async (newSettings) => {
    try {
      const res = await api.updateSettings(newSettings);
      if (res.success) {
        setSettings(res.data);
        showToast('success', 'Paramètres sauvegardés');
      }
    } catch (e) {
      showToast('error', 'Erreur sauvegarde paramètres');
    }
  };

  // 1. Auth checking loader
  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-white">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-rose-600 to-amber-500 flex items-center justify-center animate-bounce shadow-xl shadow-rose-600/30 text-2xl">
          🚚
        </div>
        <p className="mt-4 font-black tracking-tight text-xl">ECO_SYSTEM PRO</p>
        <p className="text-xs text-slate-400 mt-1">Vérification de la session sécurisée...</p>
      </div>
    );
  }

  // 2. If not logged in, render LoginPage
  if (!currentUser) {
    return (
      <>
        <LoginPage onLoginSuccess={handleLoginSuccess} />
        <Toast toast={toast} onClose={() => setToast(null)} />
      </>
    );
  }

  const isAdmin = currentUser.role === 'admin';

  // 3. Fallback tab for agents if activeTab is admin-only
  const currentTab = !isAdmin && ['returns', 'finance', 'meta_ads', 'team', 'settings', 'media', 'ai_advisor'].includes(activeTab)
    ? 'leads'
    : activeTab;

  return (
    <div className="min-h-screen app-shell flex flex-col lg:flex-row">
      {/* Left Sidebar Navigation */}
      <Sidebar
        activeTab={currentTab}
        setActiveTab={setActiveTab}
        stats={stats}
        stuckReturnsCount={stuckReturnRequested.length + carrierUnscannedReturns.length}
        aiCriticalCount={aiCriticalCount}
        onSyncAll={handleSyncAllMaberr}
        syncing={syncing}
        onOpenImportModal={() => setIsImportModalOpen(true)}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 w-full min-w-0 pb-12">
        <TopHeader
          activeTab={currentTab}
          currentUser={currentUser}
          onLogout={handleLogout}
          onOpenNewOrderModal={() => setIsOrderModalOpen(true)}
          onOpenImportModal={() => setIsImportModalOpen(true)}
          onSyncAll={handleSyncAllMaberr}
          syncing={syncing}
          stats={stats}
          stuckReturnRequested={stuckReturnRequested}
          carrierUnscannedReturns={carrierUnscannedReturns}
          onNavigate={(tab) => setActiveTab(tab)}
          theme={theme}
          onChangeTheme={setTheme}
        />

        <div className="px-4 sm:px-6 lg:px-8">
        <Suspense fallback={<div className="py-16 text-center text-xs font-bold text-slate-400">Chargement...</div>}>
        {isAdmin && currentTab === 'dashboard' && (
          <DashboardTab
            stats={stats}
            orders={orders}
            leads={leads}
            onNavigate={(tab) => setActiveTab(tab)}
            onBulkSendMaberr={handleBulkSendMaberr}
            onSyncAll={handleSyncAllMaberr}
            sendingMaberr={sendingMaberr}
            syncing={syncing}
            onOpenImportModal={() => setIsImportModalOpen(true)}
          />
        )}

        {isAdmin && currentTab === 'ai_advisor' && (
          <AiAdvisorTab
            onNavigate={(tab) => setActiveTab(tab)}
            onShowToast={showToast}
            onCountsChange={(count) => setAiCriticalCount(count)}
          />
        )}

        {!isAdmin && currentTab === 'dashboard' && (
          <AgentDashboardTab
            leads={leads}
            orders={orders}
            inventory={inventory}
            cities={cities}
            team={team}
            currentUser={currentUser}
            onUpdateLead={handleUpdateLead}
            onOpenNewLeadModal={() => setIsLeadModalOpen(true)}
            onShowToast={showToast}
          />
        )}

        {currentTab === 'leads' && (
          <LeadsTab
            leads={leads}
            orders={orders}
            inventory={inventory}
            cities={cities}
            team={team}
            onUpdateLead={handleUpdateLead}
            onDeleteLead={handleDeleteLead}
            onConvertLead={handleConvertLead}
            onOpenNewLeadModal={() => setIsLeadModalOpen(true)}
            onOpenWhatsAppModal={(target) => setWhatsAppModalTarget(target)}
            onSmartRelanceSuccess={(res) => {
              showToast(res?.carrierAccepted ? 'success' : 'info', res?.message || '♻️ Smart Relance effectuée !');
              loadData();
            }}
            currentUser={currentUser}
          />
        )}

        {currentTab === 'orders' && (
          <OrdersTab
            orders={orders}
            onUpdateOrder={handleUpdateOrder}
            onDeleteOrder={handleDeleteOrder}
            onSendToMaberr={handleSendToMaberr}
            onSyncOrder={handleSyncOrder}
            onBulkSendMaberr={handleBulkSendMaberr}
            onSyncAll={handleSyncAllMaberr}
            onOpenNewOrderModal={() => setIsOrderModalOpen(true)}
            sendingMaberr={sendingMaberr}
            syncing={syncing}
            currentUser={currentUser}
            onShowToast={showToast}
            onRefreshData={refreshLiveData}
          />
        )}

        {currentTab === 'bons' && (
          <DeliveryNotesTab
            orders={orders}
            onShowToast={showToast}
            onRefreshData={refreshLiveData}
          />
        )}

        {isAdmin && currentTab === 'returns' && (
          <ReturnsTab
            orders={orders}
            onConfirmReturnReceived={handleConfirmReturnReceived}
            onConfirmExchangeReceived={handleConfirmExchangeReceived}
            onUndoReturnScan={handleUndoReturnScan}
            onRefreshData={refreshLiveData}
            onSyncOrder={handleSyncOrder}
            onAddBlacklist={(entry) => api.addToBlacklist(entry)}
            onShowToast={showToast}
          />
        )}

        {currentTab === 'crm' && (
          <CrmTab
            orders={orders}
            onOpenWhatsApp={(phone, name) => setWhatsAppModalTarget({ telephone: phone, nom: name })}
          />
        )}

        {currentTab === 'products' && (
          <ProductsTab showToast={showToast} currentUser={currentUser} onProductSaved={loadAllData} />
        )}

        {currentTab === 'inventory' && (
          <InventoryTab
            inventory={inventory}
            settings={settings}
            onSaveProductCode={handleSaveProductCode}
            onAddProduct={handleAddProduct}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
            onOpenNewProductModal={() => setIsProductModalOpen(true)}
            currentUser={currentUser}
          />
        )}

        {isAdmin && currentTab === 'finance' && (
          <FinanceTab
            orders={orders}
            inventory={inventory}
            stats={stats}
            settings={settings}
            onOpenMetaAds={() => setActiveTab('meta_ads')}
          />
        )}

        {isAdmin && currentTab === 'meta_ads' && (
          <MetaAdsTab
            leads={leads}
            orders={orders}
            inventory={inventory}
            settings={settings}
            onNavigateSettings={() => setActiveTab('settings')}
            onShowToast={showToast}
          />
        )}

        {isAdmin && currentTab === 'media' && (
          <MediaTab
            mediaData={mediaData}
            productAlbums={productAlbums}
            stats={mediaStats}
            loading={loading}
            onRefresh={loadMedia}
            onOpenNewModal={() => setIsMediaModalOpen(true)}
            onDeleteMedia={handleDeleteMedia}
            onRestoreMedia={handleRestoreMedia}
            showToast={showToast}
            inventory={inventory}
          />
        )}

        {isAdmin && currentTab === 'team' && (
          <TeamTab
            team={team}
            leads={leads}
            orders={orders}
            inventory={inventory}
            stats={stats}
            onAddMember={handleAddTeamMember}
            onDeleteMember={handleDeleteTeamMember}
            onOpenNewAgentModal={() => setIsAgentModalOpen(true)}
            currentUser={currentUser}
            onShowToast={showToast}
          />
        )}

        {isAdmin && currentTab === 'settings' && (
          <SettingsTab
            settings={settings}
            onSaveSettings={handleSaveSettings}
            onShowToast={showToast}
            onDataImported={loadAllData}
          />
        )}
        </Suspense>
        </div>
      </main>

      {/* Modals */}
      <NewLeadModal
        isOpen={isLeadModalOpen}
        onClose={() => setIsLeadModalOpen(false)}
        onSave={handleCreateLead}
        inventory={inventory}
        cities={cities}
        team={team}
      />

      <NewOrderModal
        isOpen={isOrderModalOpen}
        onClose={() => setIsOrderModalOpen(false)}
        onSave={handleCreateOrder}
        inventory={inventory}
        cities={cities}
      />

      <NewProductModal
        isOpen={isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        onSave={handleAddProduct}
        onSaveBatch={handleAddProductBatch}
        onSaveProductCode={handleSaveProductCode}
        existingProducts={[...new Set(inventory.map(i => (i.produit || '').trim()).filter(Boolean))]}
      />

      <NewAgentModal
        isOpen={isAgentModalOpen}
        onClose={() => setIsAgentModalOpen(false)}
        onSave={handleAddTeamMember}
      />

      <NewMediaModal
        isOpen={isMediaModalOpen}
        onClose={() => setIsMediaModalOpen(false)}
        onAddMedia={handleCreateMedia}
        inventory={inventory}
      />

      <WhatsAppModal
        isOpen={Boolean(whatsAppModalTarget)}
        onClose={() => setWhatsAppModalTarget(null)}
        target={whatsAppModalTarget}
        settings={settings}
        onSendWhatsApp={handleSendLeadWhatsApp}
      />

      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportSuccess={loadAllData}
        onShowToast={showToast}
      />

      {/* Floating Toast Notification */}
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

export default App;

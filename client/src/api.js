const API_BASE = '/api';

export function getAuthToken() {
  return localStorage.getItem('maberr_token');
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem('maberr_token', token);
  } else {
    localStorage.removeItem('maberr_token');
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem('maberr_user');
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export function setStoredUser(user) {
  if (user) {
    localStorage.setItem('maberr_user', JSON.stringify(user));
  } else {
    localStorage.removeItem('maberr_user');
  }
}

export function removeAuthToken() {
  localStorage.removeItem('maberr_token');
  localStorage.removeItem('maberr_user');
}

async function authFetch(url, options = {}) {
  const token = getAuthToken();
  const headers = {
    ...(options.headers || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return fetch(url, { ...options, headers });
}

// ─── 🔐 AUTHENTICATION & USERS ────────────────────────────────
export async function login(username, password) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  if (data.success && data.token) {
    setAuthToken(data.token);
    setStoredUser(data.user);
  }
  return data;
}

export async function fetchCurrentUser() {
  const res = await authFetch(`${API_BASE}/auth/me`);
  if (res.status === 401) {
    removeAuthToken();
    return { success: false, message: 'Session expirée' };
  }
  return res.json();
}

export async function logout() {
  try {
    await authFetch(`${API_BASE}/auth/logout`, { method: 'POST' });
  } catch (e) {
    // ignore network errors on logout
  } finally {
    removeAuthToken();
  }
  return { success: true };
}

export async function fetchUsers() {
  const res = await authFetch(`${API_BASE}/users`);
  return res.json();
}

export async function createUser(userData) {
  const res = await authFetch(`${API_BASE}/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(userData),
  });
  return res.json();
}

export async function updateUser(id, userData) {
  const res = await authFetch(`${API_BASE}/users/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(userData),
  });
  return res.json();
}

export async function deleteUser(id) {
  const res = await authFetch(`${API_BASE}/users/${id}`, {
    method: 'DELETE',
  });
  return res.json();
}

// ─── DASHBOARD & METADATA ─────────────────────────────────────
export async function fetchDashboard() {
  const res = await authFetch(`${API_BASE}/dashboard`);
  return res.json();
}

export async function fetchCities() {
  const res = await authFetch(`${API_BASE}/cities`);
  return res.json();
}

export async function fetchStatuses() {
  const res = await authFetch(`${API_BASE}/statuses`);
  return res.json();
}

// ─── LEADS ───────────────────────────────────────────────────
export async function fetchLeads() {
  const res = await authFetch(`${API_BASE}/leads`);
  return res.json();
}

export async function createLead(lead) {
  const res = await authFetch(`${API_BASE}/leads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lead),
  });
  return res.json();
}

export async function updateLead(id, data) {
  const res = await authFetch(`${API_BASE}/leads/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteLead(id) {
  const res = await authFetch(`${API_BASE}/leads/${id}`, { method: 'DELETE' });
  return res.json();
}

export async function convertLead(id) {
  const res = await authFetch(`${API_BASE}/leads/${id}/convert`, { method: 'POST' });
  return res.json();
}

export async function sendLeadWhatsApp(id, payload = {}) {
  const res = await authFetch(`${API_BASE}/leads/${id}/send-whatsapp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

// ─── COMMANDES (ORDERS) ──────────────────────────────────────
export async function fetchOrders() {
  const res = await authFetch(`${API_BASE}/orders`);
  return res.json();
}

export async function createOrder(order) {
  const res = await authFetch(`${API_BASE}/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(order),
  });
  return res.json();
}

export async function updateOrder(id, data) {
  const res = await authFetch(`${API_BASE}/orders/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteOrder(id) {
  const res = await authFetch(`${API_BASE}/orders/${id}`, { method: 'DELETE' });
  return res.json();
}

export async function confirmReturnReceived(orderId) {
  const res = await authFetch(`${API_BASE}/orders/${orderId}/confirm-return-received`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return res.json();
}

export async function scanReturnParcel(code) {
  const res = await authFetch(`${API_BASE}/returns/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  return res.json();
}

export async function undoReturnScan(orderId) {
  const res = await authFetch(`${API_BASE}/returns/scan/${orderId}/undo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return res.json();
}

export async function confirmExchangeReceived(orderId, payload = {}) {
  const res = await authFetch(`${API_BASE}/returns/exchange/${orderId}/receive`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function createForcelogPickup(parcelCodes = []) {
  const res = await authFetch(`${API_BASE}/forcelog/pickup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parcel_codes: parcelCodes }),
  });
  return res.json();
}

export async function createMaberrDeliveryNote(parcelCodes = []) {
  const res = await authFetch(`${API_BASE}/maberr/delivery-note`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ parcel_codes: parcelCodes }),
  });
  return res.json();
}

export async function fetchDeliveryNotes() {
  const res = await authFetch(`${API_BASE}/delivery-notes`);
  return res.json();
}

export async function deleteDeliveryNote(id) {
  const res = await authFetch(`${API_BASE}/delivery-notes/${id}`, { method: 'DELETE' });
  return res.json();
}

export async function sendDailyWhatsAppReportNow() {
  const res = await authFetch(`${API_BASE}/reports/send-daily-whatsapp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  return res.json();
}

export async function sendOrderToMaberr(id) {
  const res = await authFetch(`${API_BASE}/orders/${id}/send-maberr`, { method: 'POST' });
  return res.json();
}

export async function bulkSendOrdersToMaberr() {
  const res = await authFetch(`${API_BASE}/orders/bulk-send-maberr`, { method: 'POST' });
  return res.json();
}

export async function syncOrderMaberr(id) {
  const res = await authFetch(`${API_BASE}/orders/${id}/sync`, { method: 'POST' });
  return res.json();
}

export async function bulkSyncOrdersMaberr() {
  const res = await authFetch(`${API_BASE}/orders/bulk-sync-maberr`, { method: 'POST' });
  return res.json();
}

// ─── INVENTAIRE ──────────────────────────────────────────────
export async function fetchInventory() {
  const res = await authFetch(`${API_BASE}/inventory`);
  return res.json();
}

export async function createInventoryItem(item) {
  const res = await authFetch(`${API_BASE}/inventory`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item),
  });
  return res.json();
}

export async function createInventoryBatch(items) {
  const res = await authFetch(`${API_BASE}/inventory/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  return res.json();
}

export async function updateInventoryItem(id, data) {
  const res = await authFetch(`${API_BASE}/inventory/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteInventoryItem(id) {
  const res = await authFetch(`${API_BASE}/inventory/${id}`, { method: 'DELETE' });
  return res.json();
}

// ─── EQUIPE (TEAM) ───────────────────────────────────────────
export async function fetchTeam() {
  const res = await authFetch(`${API_BASE}/team`);
  return res.json();
}

export async function createTeamMember(member) {
  const res = await authFetch(`${API_BASE}/team`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(member),
  });
  return res.json();
}

export async function updateTeamMember(id, data) {
  const res = await authFetch(`${API_BASE}/team/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteTeamMember(id) {
  const res = await authFetch(`${API_BASE}/team/${id}`, { method: 'DELETE' });
  return res.json();
}

// ─── PARAMÈTRES (SETTINGS) ───────────────────────────────────
export async function fetchSettings() {
  const res = await authFetch(`${API_BASE}/settings`);
  return res.json();
}

export async function updateSettings(settings) {
  const res = await authFetch(`${API_BASE}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  return res.json();
}

export async function testMaberrConnection(settings = {}) {
  const res = await authFetch(`${API_BASE}/settings/test-maberr`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  return res.json();
}

export async function testWhatsApp(payload) {
  const res = await authFetch(`${API_BASE}/settings/test-whatsapp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

// ─── 🟢 WHATSAPP GATEWAY LOCAL (0 DH / 0$) ────────────────────
export async function fetchWhatsAppStatus() {
  const res = await authFetch(`${API_BASE}/whatsapp/status`);
  return res.json();
}

export async function connectWhatsApp() {
  const res = await authFetch(`${API_BASE}/whatsapp/connect`, { method: 'POST' });
  return res.json();
}

export async function disconnectWhatsApp() {
  const res = await authFetch(`${API_BASE}/whatsapp/disconnect`, { method: 'POST' });
  return res.json();
}

export async function sendWhatsAppMessage(phone, message) {
  const res = await authFetch(`${API_BASE}/whatsapp/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone, message }),
  });
  return res.json();
}

export async function importGoogleSheetUrl(sheetUrl) {
  const res = await authFetch(`${API_BASE}/import/google-sheet-url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sheetUrl }),
  });
  return res.json();
}

// ─── E-COMMERCE WEBHOOKS (YOUCAN & SHOPIFY) ───────────────────
export async function importHistoricalOrders({ sheetUrl, csvText }) {
  const res = await authFetch(`${API_BASE}/import/historical-orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sheetUrl, csvText }),
  });
  return res.json();
}

export async function fetchWebhookLogs() {
  const res = await authFetch(`${API_BASE}/webhooks/logs`);
  return res.json();
}

export async function testWebhook(platform = 'youcan') {
  const res = await authFetch(`${API_BASE}/webhooks/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ platform }),
  });
  return res.json();
}

export async function importJSON(data) {
  const res = await authFetch(`${API_BASE}/import/json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function fetchAppsScriptCode() {
  const res = await authFetch(`${API_BASE}/import/apps-script-code`);
  return res.json();
}

// ─── MEDIA ───────────────────────────────────────────────────
export async function fetchMedia(params = {}) {
  const query = new URLSearchParams(params).toString();
  const res = await authFetch(`${API_BASE}/media?${query}`);
  return res.json();
}

export async function createMedia(mediaData) {
  const res = await authFetch(`${API_BASE}/media`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(mediaData),
  });
  if (!res.ok) {
    const errText = await res.text();
    console.error('createMedia HTTP error:', res.status, errText);
    return { success: false, message: `Erreur HTTP ${res.status}: ${errText}` };
  }
  return res.json();
}

export async function updateMedia(id, data) {
  const res = await authFetch(`${API_BASE}/media/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}

export async function deleteMedia(id, permanent = false) {
  const res = await authFetch(`${API_BASE}/media/${id}?permanent=${permanent}`, { method: 'DELETE' });
  return res.json();
}

export async function restoreMedia(id) {
  const res = await authFetch(`${API_BASE}/media/${id}/restore`, { method: 'POST' });
  return res.json();
}

// ─── 🛡️ BLACKLIST & TRUST SCORE ──────────────────────────────
export async function fetchBlacklist() {
  const res = await authFetch(`${API_BASE}/blacklist`);
  return res.json();
}

export async function addToBlacklist(entry) {
  const res = await authFetch(`${API_BASE}/blacklist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  });
  return res.json();
}

export async function deleteFromBlacklist(id) {
  const res = await authFetch(`${API_BASE}/blacklist/${id}`, { method: 'DELETE' });
  return res.json();
}

export async function fetchClientTrustScore(phone) {
  const res = await authFetch(`${API_BASE}/clients/trust-score/${encodeURIComponent(phone)}`);
  return res.json();
}

// ─── 💰 EXPENSES & ADVANCED FINANCE ──────────────────────────
export async function fetchExpenses() {
  const res = await authFetch(`${API_BASE}/expenses`);
  return res.json();
}

export async function createExpense(expense) {
  const res = await authFetch(`${API_BASE}/expenses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(expense),
  });
  return res.json();
}

export async function deleteExpense(id) {
  const res = await authFetch(`${API_BASE}/expenses/${id}`, { method: 'DELETE' });
  return res.json();
}

export async function fetchAdvancedFinance() {
  const res = await authFetch(`${API_BASE}/finance/advanced`);
  return res.json();
}

export async function importViperTransactions(transactions) {
  const res = await authFetch(`${API_BASE}/expenses/import-viper`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transactions }),
  });
  return res.json();
}

export async function executeSmartRelance(payload) {
  const res = await authFetch(`${API_BASE}/smart-relance/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

// ─── 📣 META ADS MARKETING API ────────────────────────────────
export async function testMetaAdsConnection(settingsPayload) {
  const res = await authFetch(`${API_BASE}/meta-ads/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settingsPayload || {}),
  });
  return res.json();
}

export async function syncMetaAds(payload = { days: 30 }) {
  const res = await authFetch(`${API_BASE}/meta-ads/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function fetchMetaAdsSummary() {
  const res = await authFetch(`${API_BASE}/meta-ads/summary`);
  return res.json();
}

export async function fetchMetaTokenStatus() {
  const res = await authFetch(`${API_BASE}/meta-ads/token-status`);
  return res.json();
}

// ─── 🕘 VERSION HISTORY & ROLLBACK ────────────────────────────
export async function fetchVersionHistory() {
  const res = await authFetch(`${API_BASE}/versions`);
  return res.json();
}

export async function updateVersionRetention(retentionDays) {
  const res = await authFetch(`${API_BASE}/versions/retention`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ retentionDays }),
  });
  return res.json();
}

export async function createVersionSnapshot(label = '') {
  const res = await authFetch(`${API_BASE}/versions/snapshot`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  });
  return res.json();
}

export async function restoreVersionRevision(id) {
  const res = await authFetch(`${API_BASE}/versions/restore/${id}`, {
    method: 'POST',
  });
  return res.json();
}

export async function restoreVersionSnapshot(id, scope = 'inventory') {
  const res = await authFetch(`${API_BASE}/versions/snapshot/${id}/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope }),
  });
  return res.json();
}

export async function fetchFullBackup() {
  const res = await authFetch(`${API_BASE}/backup/full`);
  return res.json();
}

export async function mapMetaCampaignProduct(campaignId, produit) {
  const res = await authFetch(`${API_BASE}/meta-ads/map-product`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ campaignId, produit }),
  });
  return res.json();
}

// ─── 🤖 AI ADVISOR & DECISION CENTER (ADMIN ONLY) ─────────────
export async function fetchAiOverview(days = 30) {
  const res = await authFetch(`${API_BASE}/ai/overview?days=${encodeURIComponent(days)}`);
  return res.json();
}

export async function updateAiDecisionStatus(id, status) {
  const res = await authFetch(`${API_BASE}/ai/decisions/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return res.json();
}

export async function generateAiBriefing(payload = {}) {
  const res = await authFetch(`${API_BASE}/ai/briefing`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function sendAiChatMessage(payload = {}) {
  const res = await authFetch(`${API_BASE}/ai/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json();
}

export async function testGeminiApi(apiKey) {
  const res = await authFetch(`${API_BASE}/ai/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  });
  return res.json();
}

export async function sendAiWhatsAppDigestNow(mode = 'daily') {
  const res = await authFetch(`${API_BASE}/ai/whatsapp-digest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  return res.json();
}

// ─── 👟 PRODUITS (PRODUCTS MANAGEMENT) ────────────────────────
export async function fetchProducts() {
  const res = await authFetch(`${API_BASE}/products`);
  return res.json();
}

export async function fetchProductById(id) {
  const res = await authFetch(`${API_BASE}/products/${id}`);
  return res.json();
}

export async function createProduct(productData) {
  const res = await authFetch(`${API_BASE}/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(productData),
  });
  return res.json();
}

export async function updateProduct(id, productData) {
  const res = await authFetch(`${API_BASE}/products/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(productData),
  });
  return res.json();
}

export async function toggleProductStatus(id) {
  const res = await authFetch(`${API_BASE}/products/${id}/toggle-status`, {
    method: 'PATCH',
  });
  return res.json();
}

export async function deleteProduct(id) {
  const res = await authFetch(`${API_BASE}/products/${id}`, {
    method: 'DELETE',
  });
  return res.json();
}

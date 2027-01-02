const crypto = require('crypto');

const TOKEN_SECRET = crypto
  .createHash('sha256')
  .update(process.env.AUTH_SECRET || process.env.DATABASE_URL || 'maberr_cod_pro_fallback_secret')
  .digest();

const revokedTokens = new Set();
const loginAttempts = new Map(); // ip -> { count, resetAt }

const PUBLIC_API_ROUTES = new Set([
  'POST /auth/login',
  'POST /auth/logout',
  'POST /webhooks/youcan',
  'POST /webhooks/shopify',
  'POST /webhooks/maberr',
  'POST /webhooks/forcelog'
]);

function createAuthMiddleware(db) {
  function getPasswordFingerprint(userId) {
    const raw = typeof db._getRawUserById === 'function' ? db._getRawUserById(userId) : null;
    if (!raw || !raw.password) return '';
    return crypto.createHash('sha256').update(String(raw.password)).digest('hex').slice(0, 16);
  }

  function createSessionToken(user) {
    const payload = {
      userId: user.id,
      username: user.username,
      role: user.role,
      nom: user.nom,
      pv: getPasswordFingerprint(user.id),
      iat: Date.now(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
    return `mbt_${body}.${sig}`;
  }

  function verifySessionToken(token) {
    if (!token || !token.startsWith('mbt_') || revokedTokens.has(token)) return null;
    const parts = token.slice(4).split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
      if (!payload.userId || !payload.exp || Date.now() > payload.exp) return null;

      // Live DB check: reject deleted, deactivated, or password-changed accounts immediately
      const liveUser = db.getUserById(payload.userId);
      if (!liveUser || liveUser.statut === 'Inactif') return null;
      if (payload.pv && getPasswordFingerprint(payload.userId) !== payload.pv) return null;

      return {
        id: liveUser.id,
        userId: liveUser.id,
        username: liveUser.username,
        role: liveUser.role,
        nom: liveUser.nom,
        telephone: liveUser.telephone || '',
        allowedProducts: Array.isArray(liveUser.allowedProducts) ? liveUser.allowedProducts : []
      };
    } catch {
      return null;
    }
  }

  function revokeSessionToken(token) {
    if (token) revokedTokens.add(token);
  }

  function extractToken(req) {
    const authHeader = req?.headers?.['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    if (req?.query?.token && typeof req.query.token === 'string') {
      return req.query.token.trim();
    }
    return null;
  }

  // Global fail-closed API authentication gate mounted at app.use('/api', apiAuthGate)
  function apiAuthGate(req, res, next) {
    const normalizedPath = req.path.length > 1 && req.path.endsWith('/')
      ? req.path.slice(0, -1)
      : req.path;
    const routeKey = `${req.method.toUpperCase()} ${normalizedPath}`;
    if (PUBLIC_API_ROUTES.has(routeKey)) {
      return next();
    }
    const token = extractToken(req);
    if (!token) {
      return res.status(401).json({ success: false, message: 'Authentification requise.' });
    }
    const session = verifySessionToken(token);
    if (!session) {
      return res.status(401).json({ success: false, message: 'Session expirée ou compte désactivé. Veuillez vous reconnecter.' });
    }
    req.user = session;
    next();
  }

  function requireAuth(req, res, next) {
    if (req.user) return next();
    const token = extractToken(req);
    if (!token) return res.status(401).json({ success: false, message: 'Authentification requise.' });
    const session = verifySessionToken(token);
    if (!session) {
      return res.status(401).json({ success: false, message: 'Session expirée ou compte désactivé. Veuillez vous reconnecter.' });
    }
    req.user = session;
    next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user) {
      const token = extractToken(req);
      const session = token ? verifySessionToken(token) : null;
      if (!session) return res.status(401).json({ success: false, message: 'Authentification requise.' });
      req.user = session;
    }
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Accès interdit: Réservé à l\'administrateur.' });
    }
    next();
  }

  function getActorName(req) {
    if (req?.user) return req.user.nom || req.user.username || 'admin';
    const token = extractToken(req);
    const s = token ? verifySessionToken(token) : null;
    return s ? (s.nom || s.username || 'admin') : 'admin';
  }

  function getAllowedProductsForReq(req) {
    try {
      const session = req?.user || (() => {
        const t = extractToken(req);
        return t ? verifySessionToken(t) : null;
      })();
      if (!session || session.role === 'admin') return null;
      const uid = session.userId || session.id;
      const perms = db.getSettings()?.agentAllowedProducts || {};
      const list = Array.isArray(session.allowedProducts) && session.allowedProducts.length > 0
        ? session.allowedProducts
        : perms[uid];
      if (!Array.isArray(list) || list.length === 0) return null;
      return list
        .map(p => String(p || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim())
        .filter(Boolean);
    } catch {
      return null;
    }
  }

  function matchesAllowedProducts(productName, allowedLower) {
    if (!allowedLower || allowedLower.length === 0) return true;
    const normP = String(productName || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (!normP) return false;
    return allowedLower.some(a => normP === a || normP.includes(a) || a.includes(normP));
  }

  function checkLoginRateLimit(ip) {
    const now = Date.now();
    const rec = loginAttempts.get(ip);
    if (!rec || now > rec.resetAt) return { allowed: true };
    if (rec.count >= 10) {
      const mins = Math.max(1, Math.ceil((rec.resetAt - now) / 60000));
      return { allowed: false, message: `Trop de tentatives échouées. Réessayez dans ${mins} minute(s).` };
    }
    return { allowed: true };
  }

  function recordFailedLogin(ip) {
    const now = Date.now();
    const rec = loginAttempts.get(ip);
    if (!rec || now > rec.resetAt) {
      loginAttempts.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
    } else {
      rec.count += 1;
    }
  }

  function clearLoginAttempts(ip) {
    loginAttempts.delete(ip);
  }

  return {
    createSessionToken,
    verifySessionToken,
    revokeSessionToken,
    extractToken,
    apiAuthGate,
    requireAuth,
    requireAdmin,
    getActorName,
    getAllowedProductsForReq,
    matchesAllowedProducts,
    checkLoginRateLimit,
    recordFailedLogin,
    clearLoginAttempts
  };
}

module.exports = { createAuthMiddleware, PUBLIC_API_ROUTES };

// ─── ☁️ SUPABASE POSTGRESQL AUTH STATE FOR BAILEYS WHATSAPP ────────────────
// Persists WhatsApp session credentials & Signal keys directly in Supabase
// so Railway redeploys & restarts keep WhatsApp connected 24/7 without a Volume.

const { initAuthCreds, BufferJSON, proto } = require('@whiskeysockets/baileys');

const DEFAULT_STORE_ID = process.env.STORE_ID || 'store_default_primary';
let tableEnsured = false;

async function ensureAuthTable(prisma) {
  if (!prisma || tableEnsured) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "wa_auth_keys" (
      "store_id" TEXT NOT NULL,
      "key" TEXT NOT NULL,
      "value" TEXT NOT NULL,
      "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY ("store_id", "key")
    )
  `);
  tableEnsured = true;
}

async function hasSupabaseAuthSession(prisma, storeId = DEFAULT_STORE_ID) {
  if (!prisma) return false;
  try {
    await ensureAuthTable(prisma);
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "key" FROM "wa_auth_keys" WHERE "store_id" = $1 AND "key" = 'creds' LIMIT 1`,
      storeId
    );
    return Array.isArray(rows) && rows.length > 0;
  } catch (err) {
    console.error('⚠️ [WA Supabase Auth] Erreur vérification session:', err.message);
    return false;
  }
}

async function clearSupabaseAuthState(prisma, storeId = DEFAULT_STORE_ID) {
  if (!prisma) return;
  try {
    await ensureAuthTable(prisma);
    await prisma.$executeRawUnsafe(
      `DELETE FROM "wa_auth_keys" WHERE "store_id" = $1`,
      storeId
    );
    console.log('🧹 [WA Supabase Auth] Session WhatsApp supprimée de Supabase.');
  } catch (err) {
    console.error('⚠️ [WA Supabase Auth] Erreur suppression session:', err.message);
  }
}

async function useSupabaseAuthState(prisma, storeId = DEFAULT_STORE_ID) {
  await ensureAuthTable(prisma);

  // Preload all keys for this store into an in-memory Map for 0ms reads
  const cache = new Map();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT "key", "value" FROM "wa_auth_keys" WHERE "store_id" = $1`,
    storeId
  );
  if (Array.isArray(rows)) {
    for (const row of rows) {
      try {
        cache.set(row.key, JSON.parse(row.value, BufferJSON.reviver));
      } catch {
        // Ignore corrupted single entry
      }
    }
  }

  const writeData = async (key, data) => {
    cache.set(key, data);
    const serialized = JSON.stringify(data, BufferJSON.replacer);
    await prisma.$executeRawUnsafe(
      `INSERT INTO "wa_auth_keys" ("store_id", "key", "value", "updated_at")
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT ("store_id", "key")
       DO UPDATE SET "value" = EXCLUDED."value", "updated_at" = NOW()`,
      storeId,
      key,
      serialized
    );
  };

  const removeData = async (key) => {
    cache.delete(key);
    await prisma.$executeRawUnsafe(
      `DELETE FROM "wa_auth_keys" WHERE "store_id" = $1 AND "key" = $2`,
      storeId,
      key
    );
  };

  const creds = cache.get('creds') || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {};
          for (const id of ids) {
            let value = cache.get(`${type}-${id}`) ?? null;
            if (type === 'app-state-sync-key' && value && proto?.Message?.AppStateSyncKeyData) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            data[id] = value;
          }
          return data;
        },
        set: async (data) => {
          const tasks = [];
          for (const category of Object.keys(data || {})) {
            for (const id of Object.keys(data[category] || {})) {
              const value = data[category][id];
              const key = `${category}-${id}`;
              tasks.push(value ? writeData(key, value) : removeData(key));
            }
          }
          await Promise.all(tasks);
        }
      }
    },
    saveCreds: async () => {
      await writeData('creds', creds);
    }
  };
}

module.exports = {
  useSupabaseAuthState,
  hasSupabaseAuthSession,
  clearSupabaseAuthState
};

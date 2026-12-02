import {JLK_BRAND, JLK_CEO_CODE, PointDeVente} from '../types/jlk';
import {getKinshasaDateDDMMYYYY, getKinshasaDateKey} from './kinshasaTime';

export const JLK_GERANT_LINKS_PERMANENT_DB_KEY = 'JLK_GERANT_LINKS_PERMANENT_DB';
export const JLK_GERANTS_DB_KEY = 'JLK_GERANTS_DB';
export const JLK_POS_DB_KEY = 'JLK_POS_DB';
export const JLK_CA_ARCHIVE_DB_KEY = 'JLK_CA_ARCHIVE_DB';
export const JLK_IMAGES_PERMANENT_DB_KEY = 'JLK_IMAGES_PERMANENT_V10_ANS';
export const JLK_LOGO_ESTHETIQUE_PERMANENT_KEY = 'JLK_LOGO_ESTHETIQUE_PERMANENT';
export const JLK_LAST_MIDNIGHT_RESET_DATE_KEY = 'JLK_LAST_MIDNIGHT_RESET_DATE';
export const JLK_CEO_INSTALL_LINK_KEY = 'JLK_CEO_INSTALL_LINK';

const IDB_NAME = 'JLK_IMAGES_PERMANENT_V10_ANS';
const IDB_STORE = 'images';
const IDB_VERSION = 1;

export interface PermanentGerantLinkRecord {
  posId: string;
  posNom: string;
  posReference: string;
  gerantUsername: string;
  token: string;
  lien: string;
  dateCreation: string;
  dateCreationDisplay: string;
  statut: 'ACTIF' | 'DESACTIVE';
  expire: string;
  expireYear: string;
  expiresAtMs: number;
  installedOnce?: boolean;
  installedAtMs?: number;
  createdAtMs: number;
}

export interface PermanentGerantRecord {
  posId: string;
  posNom: string;
  posReference: string;
  gerantUsername: string;
  gerantEmail: string;
  telephone: string;
  statut: 'ACTIF' | 'INACTIF';
  updatedAtMs: number;
}

export interface CaArchiveEntry {
  dateKey: string;
  archivedAtMs: number;
  totalEmpireFC: number;
  totalEmpireUSD: number;
  byPos: Record<
    string,
    {
      posId: string;
      posNom: string;
      caFC: number;
      depensesFC: number;
      netFC: number;
    }
  >;
}

export interface PermanentImageRecord {
  key: string;
  dataUrl: string;
  label?: string;
  updatedAtMs: number;
}

// ---------------------------------------------------------------------------
// SHA-256 Helper (Web Crypto API + deterministic fallback)
// ---------------------------------------------------------------------------
export async function sha256HexClient(input: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`.repeat(4);
}

// ---------------------------------------------------------------------------
// CEO Secure Install Link Generator
// ---------------------------------------------------------------------------
export async function generateCeoSecureLink(): Promise<{
  token: string;
  lien: string;
  createdAtMs: number;
}> {
  const email = JLK_BRAND.ceoEmail.toLowerCase();
  const digest = await sha256HexClient(`JLK-CEO-EMPIRE|${email}|${JLK_CEO_CODE}|PERMANENT`);
  const token = `JLK_CEO_${digest.slice(0, 32).toUpperCase()}`;
  const lien = `${JLK_BRAND.hostingUrl}/install?role=ceo&token=${encodeURIComponent(
    token
  )}&email=${encodeURIComponent(email)}`;
  const payload = {token, lien, createdAtMs: Date.now()};
  try {
    localStorage.setItem(JLK_CEO_INSTALL_LINK_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota
  }
  return payload;
}

export function loadSavedCeoSecureLink(): {token: string; lien: string; createdAtMs: number} | null {
  try {
    const raw = localStorage.getItem(JLK_CEO_INSTALL_LINK_KEY);
    return raw ? (JSON.parse(raw) as {token: string; lien: string; createdAtMs: number}) : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// 3-BIS: Permanent 10-Year Gérant Links DB (JLK_GERANT_LINKS_PERMANENT_DB)
// NEVER uses today's date in the token hash!
// ---------------------------------------------------------------------------
export function readPermanentGerantLinksDb(): Record<string, PermanentGerantLinkRecord> {
  try {
    const raw = localStorage.getItem(JLK_GERANT_LINKS_PERMANENT_DB_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PermanentGerantLinkRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePermanentGerantLinksDb(db: Record<string, PermanentGerantLinkRecord>): void {
  try {
    localStorage.setItem(JLK_GERANT_LINKS_PERMANENT_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore quota
  }
}

function compute10YearsExpirationDate(baseMs: number): {
  expire: string;
  expireYear: string;
  expiresAtMs: number;
} {
  const todayKey = getKinshasaDateKey(new Date(baseMs));
  const [yStr, mStr, dStr] = todayKey.split('-');
  const nextYear = (Number(yStr) || 2026) + 10;
  const expireYear = String(nextYear);
  const expire = `${expireYear}-${mStr || '01'}-${dStr || '01'}`;
  const expiresAtMs = baseMs + 10 * 365 * 24 * 60 * 60 * 1000;
  return {expire, expireYear, expiresAtMs};
}

export function getActivePermanentLinkForPos(posId: string): PermanentGerantLinkRecord | null {
  const db = readPermanentGerantLinksDb();
  const existing = db[posId];
  if (!existing) return null;
  if (existing.statut !== 'ACTIF') return null;
  if (existing.expiresAtMs && Date.now() > existing.expiresAtMs) return null;
  return existing;
}

export async function getOrCreatePermanentGerantLink(
  pos: Pick<PointDeVente, 'posId' | 'nom' | 'reference' | 'gerantUsername'>,
  options?: {
    forceRegenerate?: boolean;
    ceoPin?: string;
    serverInstallUrl?: string;
    serverToken?: string;
    regenerationNonce?: number;
  }
): Promise<{
  alreadyExists: boolean;
  record: PermanentGerantLinkRecord;
}> {
  const db = readPermanentGerantLinksDb();
  const existing = db[pos.posId];

  // If an ACTIVE link already exists and CEO did not explicitly confirm regeneration with PIN:
  if (
    existing &&
    existing.statut === 'ACTIF' &&
    Date.now() <= existing.expiresAtMs &&
    !options?.forceRegenerate
  ) {
    return {alreadyExists: true, record: existing};
  }

  if (options?.forceRegenerate) {
    if ((options.ceoPin || '').trim() !== JLK_CEO_CODE) {
      throw new Error(`Code PIN CEO invalide. Saisissez ${JLK_CEO_CODE} pour régénérer le lien.`);
    }
    if (existing) {
      db[`${pos.posId}__REVOKED_${Date.now()}`] = {
        ...existing,
        statut: 'DESACTIVE',
      };
    }
  }

  const now = Date.now();
  const dateCreation = getKinshasaDateKey(new Date(now));
  const dateCreationDisplay = getKinshasaDateDDMMYYYY(now);
  const {expire, expireYear, expiresAtMs} = compute10YearsExpirationDate(now);

  // IMPORTANT: Never use today's date in the hash!
  // Only posId + gerantUsername + permanent salt (+ optional regeneration counter)
  const cleanPosKey = pos.posId.replace(/[^A-Z0-9_-]/gi, '').toUpperCase() || 'POS';
  const regenSuffix = options?.forceRegenerate
    ? `|REGEN-${options.regenerationNonce ?? now}`
    : '|V1-PERMANENT-10Y';
  const digest = await sha256HexClient(
    `JLK_GERANT_PERMANENT|${cleanPosKey}|${pos.gerantUsername.toLowerCase()}|${JLK_CEO_CODE}${regenSuffix}`
  );
  const token = options?.serverToken || `JLK_GERANT_${cleanPosKey}_${digest.slice(0, 20).toUpperCase()}`;
  const lien =
    options?.serverInstallUrl ||
    `${JLK_BRAND.hostingUrl}/install?role=gerant&pos=${encodeURIComponent(
      pos.posId
    )}&token=${encodeURIComponent(token)}`;

  const record: PermanentGerantLinkRecord = {
    posId: pos.posId,
    posNom: pos.nom,
    posReference: pos.reference,
    gerantUsername: pos.gerantUsername,
    token,
    lien,
    dateCreation,
    dateCreationDisplay,
    statut: 'ACTIF',
    expire,
    expireYear,
    expiresAtMs,
    installedOnce: false,
    createdAtMs: now,
  };

  db[pos.posId] = record;
  writePermanentGerantLinksDb(db);
  return {alreadyExists: false, record};
}

export function markPermanentGerantLinkInstalled(posId: string, token?: string): void {
  const db = readPermanentGerantLinksDb();
  const rec = db[posId];
  if (rec && (!token || rec.token === token)) {
    db[posId] = {
      ...rec,
      installedOnce: true,
      installedAtMs: Date.now(),
    };
    writePermanentGerantLinksDb(db);
  }
}

export function verifyPermanentGerantLinkLocal(
  posId: string,
  token: string
): PermanentGerantLinkRecord | null {
  const db = readPermanentGerantLinksDb();
  const byPos = posId ? db[posId] : undefined;
  const candidate =
    byPos || Object.values(db).find((item) => item.token === token && item.statut === 'ACTIF');
  if (!candidate) return null;
  if (candidate.statut !== 'ACTIF') return null;
  if (candidate.token !== token) return null;
  if (candidate.expiresAtMs && Date.now() > candidate.expiresAtMs) return null;
  return candidate;
}

// ---------------------------------------------------------------------------
// Persistent JLK_POS_DB & JLK_GERANTS_DB (survives server restarts)
// ---------------------------------------------------------------------------
export function syncPosAndGerantsToLocalDb(posList: PointDeVente[]): void {
  if (!Array.isArray(posList)) return;
  try {
    const existingPos = readPosFromLocalDb();
    const posMap: Record<string, PointDeVente> = {...existingPos};
    const gerantMap: Record<string, PermanentGerantRecord> = {...readGerantsFromLocalDb()};

    for (const p of posList) {
      if (!p.posId) continue;
      posMap[p.posId] = p;
      gerantMap[p.posId] = {
        posId: p.posId,
        posNom: p.nom,
        posReference: p.reference,
        gerantUsername: p.gerantUsername,
        gerantEmail: p.gerantEmail || '',
        telephone: p.telephone,
        statut: p.actif ? 'ACTIF' : 'INACTIF',
        updatedAtMs: p.updatedAtMs || Date.now(),
      };
    }

    localStorage.setItem(JLK_POS_DB_KEY, JSON.stringify(posMap));
    localStorage.setItem(JLK_GERANTS_DB_KEY, JSON.stringify(gerantMap));
  } catch {
    // ignore storage quota
  }
}

export function readPosFromLocalDb(): Record<string, PointDeVente> {
  try {
    const raw = localStorage.getItem(JLK_POS_DB_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PointDeVente>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function readGerantsFromLocalDb(): Record<string, PermanentGerantRecord> {
  try {
    const raw = localStorage.getItem(JLK_GERANTS_DB_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PermanentGerantRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

// ---------------------------------------------------------------------------
// 5. checkMidnightReset() — Africa/Kinshasa
// Archives daily CA into JLK_CA_ARCHIVE_DB and resets ONLY daily CA cache.
// NEVER touches JLK_GERANT_LINKS_PERMANENT_DB, JLK_POS_DB, JLK_GERANTS_DB, or images!
// ---------------------------------------------------------------------------
export function readCaArchiveDb(): Record<string, CaArchiveEntry> {
  try {
    const raw = localStorage.getItem(JLK_CA_ARCHIVE_DB_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CaArchiveEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const JLK_DAILY_CA_SNAPSHOT_KEY = 'jlk_daily_ca_latest_snapshot';

export function saveDailyCaSnapshot(snapshot: {
  totalEmpireFC: number;
  totalEmpireUSD: number;
  byPos: Record<
    string,
    {posId: string; posNom: string; caFC: number; depensesFC: number; netFC: number}
  >;
}): void {
  try {
    const payload = {
      dateKey: getKinshasaDateKey(),
      updatedAtMs: Date.now(),
      ...snapshot,
    };
    localStorage.setItem(JLK_DAILY_CA_SNAPSHOT_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota
  }
}

export function checkMidnightReset(snapshot?: {
  totalEmpireFC?: number;
  totalEmpireUSD?: number;
  byPos?: Record<
    string,
    {posId: string; posNom: string; caFC: number; depensesFC: number; netFC: number}
  >;
}): {resetTriggered: boolean; currentDateKey: string; archivedDateKey?: string} {
  const currentDateKey = getKinshasaDateKey();
  try {
    const previousDateKey = localStorage.getItem(JLK_LAST_MIDNIGHT_RESET_DATE_KEY);
    if (!previousDateKey) {
      localStorage.setItem(JLK_LAST_MIDNIGHT_RESET_DATE_KEY, currentDateKey);
      return {resetTriggered: false, currentDateKey};
    }

    if (previousDateKey === currentDateKey) {
      return {resetTriggered: false, currentDateKey};
    }

    let fallbackSnapshot: typeof snapshot = snapshot;
    if (!fallbackSnapshot) {
      try {
        const rawSnap = localStorage.getItem(JLK_DAILY_CA_SNAPSHOT_KEY);
        if (rawSnap) {
          const parsedSnap = JSON.parse(rawSnap) as {
            dateKey?: string;
            totalEmpireFC?: number;
            totalEmpireUSD?: number;
            byPos?: Record<
              string,
              {posId: string; posNom: string; caFC: number; depensesFC: number; netFC: number}
            >;
          };
          if (parsedSnap.dateKey === previousDateKey) {
            fallbackSnapshot = parsedSnap;
          }
        }
      } catch {
        // ignore parse error
      }
    }

    // Midnight Africa/Kinshasa crossed! Archive previous day's CA for CEO
    const archive = readCaArchiveDb();
    archive[previousDateKey] = {
      dateKey: previousDateKey,
      archivedAtMs: Date.now(),
      totalEmpireFC:
        fallbackSnapshot?.totalEmpireFC ?? archive[previousDateKey]?.totalEmpireFC ?? 0,
      totalEmpireUSD:
        fallbackSnapshot?.totalEmpireUSD ?? archive[previousDateKey]?.totalEmpireUSD ?? 0,
      byPos: fallbackSnapshot?.byPos ?? archive[previousDateKey]?.byPos ?? {},
    };
    localStorage.setItem(JLK_CA_ARCHIVE_DB_KEY, JSON.stringify(archive));

    // Clear ONLY ephemeral daily Gérant CA cache keys (NEVER clear permanent DBs or images!)
    const keysToDelete: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('jlk_daily_ca_')) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      localStorage.removeItem(k);
    }

    localStorage.setItem(JLK_LAST_MIDNIGHT_RESET_DATE_KEY, currentDateKey);
    return {resetTriggered: true, currentDateKey, archivedDateKey: previousDateKey};
  } catch {
    return {resetTriggered: false, currentDateKey};
  }
}

// ---------------------------------------------------------------------------
// 8. Permanent Images (10 Years): IndexedDB JLK_IMAGES_PERMANENT_V10_ANS + localStorage
// Triple backup, max 800px compressed base64
// ---------------------------------------------------------------------------
function openPermanentImagesIdb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, {keyPath: 'key'});
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalImageBackupMap(): Record<string, PermanentImageRecord> {
  try {
    const raw = localStorage.getItem(JLK_IMAGES_PERMANENT_DB_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PermanentImageRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function savePermanentImage(
  key: string,
  dataUrl: string,
  label?: string
): Promise<void> {
  if (!key || !dataUrl) return;
  const record: PermanentImageRecord = {
    key,
    dataUrl,
    label,
    updatedAtMs: Date.now(),
  };

  // Backup 1: IndexedDB JLK_IMAGES_PERMANENT_V10_ANS
  const idb = await openPermanentImagesIdb();
  if (idb) {
    await new Promise<void>((resolve) => {
      try {
        const tx = idb.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  // Backup 2: localStorage JLK_IMAGES_PERMANENT_V10_ANS map
  try {
    const map = readLocalImageBackupMap();
    map[key] = record;
    localStorage.setItem(JLK_IMAGES_PERMANENT_DB_KEY, JSON.stringify(map));
  } catch {
    // ignore quota if huge
  }

  // Backup 3: direct localStorage key (especially JLK_LOGO_ESTHETIQUE_PERMANENT)
  try {
    localStorage.setItem(key, dataUrl);
  } catch {
    // ignore quota
  }
}

export async function loadPermanentImage(
  key: string,
  fallbackUrl?: string
): Promise<string> {
  // Always try IndexedDB first
  const idb = await openPermanentImagesIdb();
  if (idb) {
    const fromIdb = await new Promise<string | null>((resolve) => {
      try {
        const tx = idb.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => {
          const val = req.result as PermanentImageRecord | undefined;
          resolve(val?.dataUrl || null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromIdb) return fromIdb;
  }

  // Fallback to localStorage backup 2 & 3
  try {
    const map = readLocalImageBackupMap();
    if (map[key]?.dataUrl) return map[key].dataUrl;
    const direct = localStorage.getItem(key);
    if (direct) return direct;
  } catch {
    // ignore
  }

  return fallbackUrl || '';
}

export async function compressImageUrlToBase64(
  url: string,
  maxDimension = 800
): Promise<string | null> {
  if (typeof window === 'undefined' || !url) return null;
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await compressBlobToMax800Base64(blob, maxDimension);
  } catch {
    return null;
  }
}

export function compressBlobToMax800Base64(
  blob: Blob,
  maxDimension = 800
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Lecture image impossible'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('Données image vides'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const isPng = blob.type === 'image/png';
        const compressed = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.82);
        resolve(compressed);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(blob);
  });
}

let brandImagesInitialized = false;

export async function initPermanentBrandImages(): Promise<void> {
  if (brandImagesInitialized || typeof window === 'undefined') return;
  brandImagesInitialized = true;

  // 1. Load /logo-jlk-esthetique.png into JLK_LOGO_ESTHETIQUE_PERMANENT (IndexedDB + localStorage)
  const existingLogo = await loadPermanentImage(JLK_LOGO_ESTHETIQUE_PERMANENT_KEY);
  if (!existingLogo) {
    const b64Logo =
      (await compressImageUrlToBase64('/logo-jlk-esthetique.png', 800)) ||
      (await compressImageUrlToBase64(JLK_BRAND.logos.esthetique, 800));
    if (b64Logo) {
      await savePermanentImage(
        JLK_LOGO_ESTHETIQUE_PERMANENT_KEY,
        b64Logo,
        'Logo JLK Service Esthétique'
      );
    }
  }

  // 2. Cache showcase images (Modèles Enfants, Salon Homme, etc.) permanently in IndexedDB
  for (let i = 0; i < JLK_BRAND.showcaseMedia.length; i++) {
    const item = JLK_BRAND.showcaseMedia[i];
    const cacheKey = `JLK_SHOWCASE_${i}`;
    const existing = await loadPermanentImage(cacheKey);
    if (!existing) {
      const b64 = await compressImageUrlToBase64(item.src, 800);
      if (b64) {
        await savePermanentImage(cacheKey, b64, item.title);
      }
    }
  }
}

import Dexie, {type Table} from 'dexie';
import {CurrencyCode, TauxChangeConfig} from '../types/jlk';

export type OfflineOpKind =
  | 'VENTE_ARTICLE'
  | 'VENTE_SERVICE'
  | 'CONSOMMER_CHARGE'
  | 'VENTE_CATALOGUE'
  | 'DEPENSE'
  | 'ENTREE_STOCK';

export interface OfflinePendingOp {
  id?: number;
  opId: string;
  posId: string;
  kind: OfflineOpKind;
  endpoint: string;
  payload: Record<string, unknown>;
  label: string;
  montantFC: number;
  montantSaisi?: number;
  deviseSaisie?: CurrencyCode;
  montantUSD?: number;
  createdAtMs: number;
  attempts: number;
  lastError?: string;
}

export interface OfflineWorkspaceCache {
  posId: string;
  snapshotJson: string;
  iv?: string;
  encrypted?: boolean;
  updatedAtMs: number;
}

export interface OfflineTauxCache {
  id: string;
  snapshotJson: string;
  iv?: string;
  encrypted?: boolean;
  updatedAtMs: number;
}

export interface OfflineKeyRecord {
  id: string;
  key: CryptoKey;
  createdAtMs: number;
}

class JlkOfflineDatabase extends Dexie {
  pendingOps!: Table<OfflinePendingOp, number>;
  workspaceCache!: Table<OfflineWorkspaceCache, string>;
  tauxCache!: Table<OfflineTauxCache, string>;
  configTaux!: Table<OfflineTauxCache, string>;
  cryptoKeys!: Table<OfflineKeyRecord, string>;

  constructor() {
    super('jlk-services-offline-v41');
    this.version(1).stores({
      pendingOps: '++id, opId, posId, kind, createdAtMs',
      workspaceCache: 'posId, updatedAtMs',
    });
    this.version(2).stores({
      pendingOps: '++id, opId, posId, kind, createdAtMs',
      workspaceCache: 'posId, updatedAtMs',
      tauxCache: 'id, updatedAtMs',
    });
    this.version(3).stores({
      pendingOps: '++id, opId, posId, kind, createdAtMs',
      workspaceCache: 'posId, updatedAtMs',
      tauxCache: 'id, updatedAtMs',
      configTaux: 'id, updatedAtMs',
      cryptoKeys: 'id',
    });
  }
}

export const jlkOfflineDb = new JlkOfflineDatabase();

let cachedAesKey: CryptoKey | null = null;

async function getDeviceAesKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  if (cachedAesKey) return cachedAesKey;
  try {
    const existing = await jlkOfflineDb.cryptoKeys.get('jlk-aes-gcm-v1');
    if (existing?.key) {
      cachedAesKey = existing.key;
      return existing.key;
    }
    const generated = await window.crypto.subtle.generateKey(
      {name: 'AES-GCM', length: 256},
      false,
      ['encrypt', 'decrypt']
    );
    await jlkOfflineDb.cryptoKeys.put({
      id: 'jlk-aes-gcm-v1',
      key: generated,
      createdAtMs: Date.now(),
    });
    cachedAesKey = generated;
    return generated;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function sealPayload(data: unknown): Promise<{payload: string; iv?: string; encrypted: boolean}> {
  const json = JSON.stringify(data);
  const key = await getDeviceAesKey();
  if (!key) {
    return {payload: json, encrypted: false};
  }
  try {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(json);
    const cipherBuf = await window.crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, encoded);
    return {
      payload: bytesToBase64(new Uint8Array(cipherBuf)),
      iv: bytesToBase64(iv),
      encrypted: true,
    };
  } catch {
    return {payload: json, encrypted: false};
  }
}

async function openPayload<T>(payload: string, iv?: string, encrypted?: boolean): Promise<T | null> {
  if (!encrypted || !iv) {
    return JSON.parse(payload) as T;
  }
  const key = await getDeviceAesKey();
  if (!key) return null;
  try {
    const ivBytes = base64ToBytes(iv);
    const cipherBytes = base64ToBytes(payload);
    const plainBuf = await window.crypto.subtle.decrypt(
      {name: 'AES-GCM', iv: new Uint8Array(ivBytes)},
      key,
      new Uint8Array(cipherBytes)
    );
    const json = new TextDecoder().decode(plainBuf);
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

type QueueListener = () => void;
const listeners = new Set<QueueListener>();

export function subscribeOfflineQueue(listener: QueueListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyQueueListeners(): void {
  for (const fn of listeners) {
    fn();
  }
}

export async function enqueueOfflineOperation(
  op: Omit<OfflinePendingOp, 'id' | 'attempts'>
): Promise<void> {
  await jlkOfflineDb.pendingOps.add({
    ...op,
    attempts: 0,
  });
  notifyQueueListeners();
}

export async function getPendingOpsCount(posId?: string): Promise<number> {
  if (posId) {
    return jlkOfflineDb.pendingOps.where('posId').equals(posId).count();
  }
  return jlkOfflineDb.pendingOps.count();
}

export async function getPendingOpsForPos(posId: string): Promise<OfflinePendingOp[]> {
  return jlkOfflineDb.pendingOps.where('posId').equals(posId).sortBy('createdAtMs');
}

export async function cacheWorkspaceSnapshot(posId: string, data: unknown): Promise<void> {
  try {
    const sealed = await sealPayload(data);
    await jlkOfflineDb.workspaceCache.put({
      posId,
      snapshotJson: sealed.payload,
      iv: sealed.iv,
      encrypted: sealed.encrypted,
      updatedAtMs: Date.now(),
    });
  } catch {
    // Ignore cache quota issues silently
  }
}

export async function loadCachedWorkspaceSnapshot<T>(posId: string): Promise<T | null> {
  try {
    const row = await jlkOfflineDb.workspaceCache.get(posId);
    if (!row) return null;
    return await openPayload<T>(row.snapshotJson, row.iv, row.encrypted);
  } catch {
    return null;
  }
}

export async function saveCachedTauxChange(config: TauxChangeConfig): Promise<void> {
  if (!config || !(config.tauxFCpour1USD > 0)) return;
  try {
    const sealed = await sealPayload(config);
    const record: OfflineTauxCache = {
      id: 'tauxChange',
      snapshotJson: sealed.payload,
      iv: sealed.iv,
      encrypted: sealed.encrypted,
      updatedAtMs: Date.now(),
    };
    await jlkOfflineDb.tauxCache.put(record);
    await jlkOfflineDb.configTaux.put(record);
  } catch {
    // Ignore storage quota issues silently
  }
}

export async function loadCachedTauxChange(): Promise<TauxChangeConfig | null> {
  try {
    const primary = await jlkOfflineDb.configTaux.get('tauxChange');
    const row = primary || (await jlkOfflineDb.tauxCache.get('tauxChange'));
    if (!row) return null;
    return await openPayload<TauxChangeConfig>(row.snapshotJson, row.iv, row.encrypted);
  } catch {
    return null;
  }
}

let isFlushing = false;

export async function flushOfflineQueue(
  posId: string,
  executor: (op: OfflinePendingOp) => Promise<void>
): Promise<{synced: number; failed: number; remaining: number}> {
  if (isFlushing) {
    const remaining = await getPendingOpsCount(posId);
    return {synced: 0, failed: 0, remaining};
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const remaining = await getPendingOpsCount(posId);
    return {synced: 0, failed: 0, remaining};
  }

  isFlushing = true;
  let synced = 0;
  let failed = 0;

  try {
    const ops = await getPendingOpsForPos(posId);
    if (ops.length === 0) {
      return {synced: 0, failed: 0, remaining: 0};
    }

    for (const op of ops) {
      if (op.id == null) continue;
      try {
        await executor(op);
        await jlkOfflineDb.pendingOps.delete(op.id);
        synced++;
      } catch (err) {
        await jlkOfflineDb.pendingOps.update(op.id, {
          attempts: op.attempts + 1,
          lastError: err instanceof Error ? err.message : 'Erreur synchronisation locale',
        });
        failed++;
      }
    }
  } finally {
    isFlushing = false;
    notifyQueueListeners();
  }

  const remaining = await getPendingOpsCount(posId);
  return {synced, failed, remaining};
}

export async function removeOfflineOperation(id: number): Promise<void> {
  await jlkOfflineDb.pendingOps.delete(id);
  notifyQueueListeners();
}

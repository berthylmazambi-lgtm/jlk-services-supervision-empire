import {
  ActivityType,
  AgentFonction,
  AgentPOS,
  AlerteFraudeRecord,
  ArticleLibrePOS,
  ArticleVariant,
  CatalogueArticle,
  ClotureJournaliere,
  Consommable,
  ConsommableUtilise,
  CurrencyCode,
  Depense,
  EntreeStock,
  ExpenseCategory,
  Facture,
  Invitation,
  JLK_BRAND,
  JLK_CEO_CODE,
  LogCorrection,
  PointDeVente,
  PointDeVenteCreateSchema,
  PointageRecord,
  PosQrTokenInfo,
  RapportFiscalRecord,
  SALON_GRILLE_PRESETS,
  SalonServiceCategory,
  ServiceTarifaire,
  StockAlertRed,
  StockItem,
  TauxChangeConfig,
  TauxChangeHistoryEntry,
  TauxChangeUpdateSchema,
  UNIFIED_ACTIVITY_TYPE,
  UserSession,
  Vente,
  VenteService,
  WHATSAPP_CEO_NUMBER,
  WHATSAPP_CEO_WA_DIGITS,
  WhatsAppNotificationRecord,
  computeBiDeviseAmounts,
  generateVariantSku,
  roundExactNumber,
  roundUsd2,
  sanitizeId,
  slugifyLower,
} from '../types/jlk';
import {buildGoogleMapsUrl} from '../utils/gps';
import {
  appendBlockchainBlockClient,
  analyseFraude,
  notifyLiveSalePulse,
  readClientFiscalReports,
  readClientFraudeAlerts,
  readClientSmsOps,
  sha256JS,
} from '../utils/clientInnovations';
import {
  formatKinshasaTimeHHMMSS,
  getKinshasaCompactDateYYYYMMDD,
  getKinshasaCompactTimeHHMM,
  getKinshasaDateDDMMYYYY,
  getKinshasaDateKey,
  getKinshasaParts,
  getKinshasaTimeHHMM,
  isLateArrivalKinshasa,
} from '../utils/kinshasaTime';
import {
  checkMidnightReset,
  getActivePermanentLinkForPos,
  getOrCreatePermanentGerantLink,
  readPosFromLocalDb,
  syncPosAndGerantsToLocalDb,
} from '../utils/permanentStorage';
import type {OfflinePendingOp} from './offlineDb';

const EMPIRE_STORE_KEY = 'JLK_EMPIRE_CLIENT_STORE_V1';
const BROADCAST_CHANNEL_NAME = 'jlk_empire_sync';

interface StoredPosRecord extends PointDeVente {
  passwordHash: string;
  salt: string;
}

interface StoredQrSecret {
  posId: string;
  qrToken: string;
  createdAtMs: number;
  expiresAtMs: number;
}

interface StoredInvitation extends Invitation {
  tokenHash?: string;
}

interface EmpireStoreState {
  tauxChange: TauxChangeConfig | null;
  pointsDeVente: Record<string, StoredPosRecord>;
  catalogue: Record<string, CatalogueArticle>;
  articlesByPos: Record<string, Record<string, ArticleLibrePOS>>;
  servicesByPos: Record<string, Record<string, ServiceTarifaire>>;
  consommablesByPos: Record<string, Record<string, Consommable>>;
  ventesServicesByPos: Record<string, VenteService[]>;
  agentsByPos: Record<string, Record<string, AgentPOS>>;
  pointagesByPos: Record<string, PointageRecord[]>;
  posQrSecretsByPos: Record<string, StoredQrSecret>;
  notificationsWhatsApp: WhatsAppNotificationRecord[];
  redAlerts: StockAlertRed[];
  processedOfflineOpIds: Record<string, boolean>;
  stocks: Record<string, Record<string, StockItem>>;
  entrees: Record<string, EntreeStock[]>;
  ventes: Record<string, Vente[]>;
  depenses: Record<string, Depense[]>;
  factures: Record<string, Facture[]>;
  clotures: Record<string, Record<string, ClotureJournaliere>>;
  invitations: Record<string, StoredInvitation>;
  logsCorrections: LogCorrection[];
  lastRolloverDateKey: string;
}

export interface EmpireSyncEvent {
  type: string;
  posId: string;
  posNom?: string;
  amountFC?: number;
  deviseSaisie?: CurrencyCode;
  label?: string;
  heureKinshasa?: string;
  alerteFraude?: AlerteFraudeRecord | null;
  pointage?: PointageRecord;
  notificationWhatsApp?: WhatsAppNotificationRecord;
  ts: number;
}

export interface CeoOverviewPayload {
  todayKey: string;
  selectedDateKey: string;
  tauxChange: TauxChangeConfig | null;
  pointsDeVente: PointDeVente[];
  catalogue: CatalogueArticle[];
  articlesByPos: Record<string, ArticleLibrePOS[]>;
  servicesByPos: Record<string, ServiceTarifaire[]>;
  consommablesByPos: Record<string, Consommable[]>;
  ventesServicesByPos: Record<string, VenteService[]>;
  agentsByPos: Record<string, AgentPOS[]>;
  pointagesByPos: Record<string, PointageRecord[]>;
  qrTokensByPos: Record<string, PosQrTokenInfo>;
  notificationsWhatsApp: WhatsAppNotificationRecord[];
  redAlerts: StockAlertRed[];
  stocks: Record<string, Record<string, StockItem>>;
  ventesByPos: Record<string, Vente[]>;
  depensesByPos: Record<string, Depense[]>;
  entreesByPos: Record<string, EntreeStock[]>;
  facturesByPos: Record<string, Facture[]>;
  clotures: Record<string, Record<string, ClotureJournaliere>>;
  invitations: Invitation[];
  logsCorrections: LogCorrection[];
  alertesFraude: AlerteFraudeRecord[];
  rapportsFiscaux: RapportFiscalRecord[];
  averages7dByPos: Record<string, number>;
  hourlyCurve24h: Array<{hour: string; totalFC: number; caFC: number}>;
}

export interface PosWorkspacePayload {
  todayKey: string;
  activeDateKey: string;
  catalogueConfigured: boolean;
  tauxChange: TauxChangeConfig | null;
  pos: PointDeVente;
  catalogue: CatalogueArticle[];
  articles: ArticleLibrePOS[];
  servicesTarifaires: ServiceTarifaire[];
  consommables: Consommable[];
  ventesServices: VenteService[];
  redAlerts: StockAlertRed[];
  stocks: StockItem[];
  ventes: Vente[];
  depenses: Depense[];
  entrees: EntreeStock[];
  factures: Facture[];
}

function randomHex(byteLen = 4): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const buf = new Uint8Array(byteLen);
    window.crypto.getRandomValues(buf);
    return Array.from(buf)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return Math.random().toString(16).slice(2, 2 + byteLen * 2).padEnd(byteLen * 2, '0');
}

function createInitialStoreState(): EmpireStoreState {
  return {
    tauxChange: null,
    pointsDeVente: {},
    catalogue: {},
    articlesByPos: {},
    servicesByPos: {},
    consommablesByPos: {},
    ventesServicesByPos: {},
    agentsByPos: {},
    pointagesByPos: {},
    posQrSecretsByPos: {},
    notificationsWhatsApp: [],
    redAlerts: [],
    processedOfflineOpIds: {},
    stocks: {},
    entrees: {},
    ventes: {},
    depenses: {},
    factures: {},
    clotures: {},
    invitations: {},
    logsCorrections: [],
    lastRolloverDateKey: getKinshasaDateKey(),
  };
}

function seedDefaultSalonServicesForPos(
  store: EmpireStoreState,
  posId: string,
  createdBy = 'system',
  gerantEmail = ''
): boolean {
  if (!store.servicesByPos[posId]) {
    store.servicesByPos[posId] = {};
  }
  const current = store.servicesByPos[posId];
  if (Object.keys(current).length > 0) return false;
  const now = Date.now();
  for (const preset of SALON_GRILLE_PRESETS) {
    current[preset.id] = {
      id: preset.id,
      posId,
      categorie: preset.categorie,
      nomService: preset.nomService,
      prixStandard: 0,
      actif: true,
      createdBy,
      gerantEmail,
      createdAtMs: now,
      updatedAtMs: now,
    };
  }
  return true;
}

function loadStore(): EmpireStoreState {
  const initial = createInitialStoreState();
  if (typeof window === 'undefined') return initial;
  try {
    const raw = localStorage.getItem(EMPIRE_STORE_KEY);
    if (!raw) return initial;
    const parsed = JSON.parse(raw) as Partial<EmpireStoreState>;
    const merged: EmpireStoreState = {
      ...initial,
      ...parsed,
    };
    for (const pos of Object.values(merged.pointsDeVente)) {
      pos.typeActivite = UNIFIED_ACTIVITY_TYPE;
      pos.type = 'MULTI';
      seedDefaultSalonServicesForPos(
        merged,
        pos.posId,
        pos.createdBy || 'system',
        pos.gerantEmail || ''
      );
    }
    for (const consMap of Object.values(merged.consommablesByPos)) {
      for (const cons of Object.values(consMap)) {
        cons.estPourVente = false;
        cons.prixVente = 0;
        if (!cons.nomGenerique) cons.nomGenerique = cons.nom;
        if (!cons.marque) cons.marque = 'Standard';
        if (!cons.unite) cons.unite = 'pièce';
      }
    }
    return merged;
  } catch {
    return initial;
  }
}

function saveStore(store: EmpireStoreState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(EMPIRE_STORE_KEY, JSON.stringify(store));
  } catch {
    // Storage quota fallback
  }
  const publicPosList = Object.values(store.pointsDeVente).map(sanitizePublicPos);
  syncPosAndGerantsToLocalDb(publicPosList);
}

function sanitizePublicPos(pos: StoredPosRecord): PointDeVente {
  const {passwordHash: _h, salt: _s, ...safe} = pos;
  return {
    ...safe,
    typeActivite: UNIFIED_ACTIVITY_TYPE,
    type: 'MULTI',
  };
}

function isPosCatalogueConfigured(store: EmpireStoreState, pos: StoredPosRecord): boolean {
  const posId = pos.posId;
  const activeArticles = Object.values(store.articlesByPos[posId] || {}).some((a) => a.actif);
  const activeServices = Object.values(store.servicesByPos[posId] || {}).some((s) => s.actif);
  const activeCatalogue = Object.values(store.catalogue || {}).some(
    (c) => c.actif && c.prixVente > 0
  );
  return Boolean(pos.catalogueConfigured || activeArticles || activeServices || activeCatalogue);
}

function broadcastEmpireEvent(event: Omit<EmpireSyncEvent, 'ts'>): void {
  if (typeof window === 'undefined') return;
  const fullEvent: EmpireSyncEvent = {...event, ts: Date.now()};
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      ch.postMessage(fullEvent);
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel unavailability
  }
  window.dispatchEvent(new CustomEvent('jlk:empire-sync', {detail: fullEvent}));
}

export function subscribeEmpireSync(
  scope: 'CEO' | string,
  onEvent: (event: EmpireSyncEvent) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const matchesScope = (ev: EmpireSyncEvent) =>
    scope === 'CEO' || ev.posId === 'ALL' || ev.posId === scope;

  const handleWindowEvent = (e: Event) => {
    const detail = (e as CustomEvent<EmpireSyncEvent>).detail;
    if (detail && matchesScope(detail)) {
      onEvent(detail);
    }
  };

  window.addEventListener('jlk:empire-sync', handleWindowEvent);

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.onmessage = (msg) => {
        const detail = msg.data as EmpireSyncEvent | undefined;
        if (detail && matchesScope(detail)) {
          onEvent(detail);
        }
      };
    }
  } catch {
    channel = null;
  }

  return () => {
    window.removeEventListener('jlk:empire-sync', handleWindowEvent);
    channel?.close();
  };
}

function upsertRedAlert(
  store: EmpireStoreState,
  alert: Omit<StockAlertRed, 'alertId' | 'createdAtMs'>
): void {
  const key = `${alert.posId}:${alert.itemType}:${alert.itemId}:${alert.sku || ''}`;
  const existingIdx = store.redAlerts.findIndex(
    (a) => `${a.posId}:${a.itemType}:${a.itemId}:${a.sku || ''}` === key
  );
  const record: StockAlertRed = {
    ...alert,
    alertId: existingIdx >= 0 ? store.redAlerts[existingIdx].alertId : `alt-${Date.now()}-${randomHex(3)}`,
    createdAtMs: Date.now(),
  };
  if (existingIdx >= 0) {
    store.redAlerts[existingIdx] = record;
  } else {
    store.redAlerts.unshift(record);
  }
}

function clearRedAlert(
  store: EmpireStoreState,
  posId: string,
  itemType: 'ARTICLE' | 'CONSOMMABLE',
  itemId: string,
  sku?: string
): void {
  const key = `${posId}:${itemType}:${itemId}:${sku || ''}`;
  store.redAlerts = store.redAlerts.filter(
    (a) => `${a.posId}:${a.itemType}:${a.itemId}:${a.sku || ''}` !== key
  );
}

function syncRedAlertsForPos(store: EmpireStoreState, posId: string): void {
  const pos = store.pointsDeVente[posId];
  if (!pos) return;
  for (const art of Object.values(store.articlesByPos[posId] || {})) {
    if (!art.actif) continue;
    for (const v of art.variants) {
      if (v.quantiteStockRestante <= art.seuilAlerte) {
        const statusTxt =
          v.quantiteStockRestante === 0
            ? `Plus de ${art.nomArticleLibre} (${v.marqueLibre} ${v.taille} ${v.couleur})`
            : `Stock critique (${v.quantiteStockRestante} restant) : ${art.nomArticleLibre} (${v.marqueLibre} ${v.taille})`;
        upsertRedAlert(store, {
          posId,
          posNom: pos.nom,
          itemType: 'ARTICLE',
          itemId: art.id,
          itemNom: art.nomArticleLibre,
          sku: v.sku,
          stockRestant: v.quantiteStockRestante,
          seuilAlerte: art.seuilAlerte,
          message: `ALERTE STOCK: ${statusTxt} au POS ${pos.nom}`,
        });
      } else {
        clearRedAlert(store, posId, 'ARTICLE', art.id, v.sku);
      }
    }
  }
  for (const cons of Object.values(store.consommablesByPos[posId] || {})) {
    if (!cons.actif) continue;
    if (cons.quantiteStockRestante <= cons.seuilAlerte) {
      const statusTxt =
        cons.quantiteStockRestante === 0
          ? `Plus de ${cons.nom}`
          : `Stock bas ${cons.nom} (${cons.quantiteStockRestante} restant)`;
      upsertRedAlert(store, {
        posId,
        posNom: pos.nom,
        itemType: 'CONSOMMABLE',
        itemId: cons.id,
        itemNom: cons.nom,
        stockRestant: cons.quantiteStockRestante,
        seuilAlerte: cons.seuilAlerte,
        message: `ALERTE STOCK: ${statusTxt} au POS ${pos.nom}`,
      });
    } else {
      clearRedAlert(store, posId, 'CONSOMMABLE', cons.id);
    }
  }
}

function getKinshasaInvoiceMetadata(nowMs: number, posRef: string, seq: number) {
  const cleanRef = sanitizeId(posRef) || 'JLK-EMPIRE';
  const ymd = getKinshasaCompactDateYYYYMMDD(nowMs);
  const hm = getKinshasaCompactTimeHHMM(nowMs);
  const seqStr = String(Math.max(1, seq)).padStart(4, '0');
  const dateKey = getKinshasaDateKey(new Date(nowMs));
  const heureKinshasa = getKinshasaTimeHHMM(nowMs);
  const dateAffichee = `${getKinshasaDateDDMMYYYY(nowMs)} ${heureKinshasa}`;
  return {
    numeroFacture: `FAC-${cleanRef}-${ymd}-${hm}-${seqStr}`,
    dateKey,
    dateString: dateKey,
    heureKinshasa,
    dateAffichee,
    dateKinshasa: nowMs,
  };
}

function ensurePosQrSecret(
  store: EmpireStoreState,
  posId: string,
  forceRotate = false
): StoredQrSecret {
  const now = Date.now();
  const existing = store.posQrSecretsByPos[posId];
  if (!forceRotate && existing && existing.expiresAtMs > now + 24 * 60 * 60 * 1000) {
    return existing;
  }
  const expiresAtMs = now + 365 * 24 * 60 * 60 * 1000;
  const qrToken = `JLK_QR_${posId}_${randomHex(12).toUpperCase()}`;
  const rec: StoredQrSecret = {
    posId,
    qrToken,
    createdAtMs: now,
    expiresAtMs,
  };
  store.posQrSecretsByPos[posId] = rec;
  return rec;
}

function buildQrUrlPayload(store: EmpireStoreState, posId: string): PosQrTokenInfo {
  const rec = ensurePosQrSecret(store, posId);
  const prodBase = JLK_BRAND.hostingUrl;
  const originBase =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin.replace(/\/$/, '')
      : prodBase;
  const query = `qr=${encodeURIComponent(rec.qrToken)}`;
  return {
    posId,
    qrToken: rec.qrToken,
    qrUrl: `${prodBase}/pointage/${encodeURIComponent(posId)}?${query}`,
    previewUrl: `${originBase}/pointage/${encodeURIComponent(posId)}?${query}`,
    createdAtMs: rec.createdAtMs,
    expiresAtMs: rec.expiresAtMs,
  };
}

function verifyPointageQrToken(store: EmpireStoreState, posId: string, qrToken: string): boolean {
  if (!qrToken || !posId) return false;
  const stored = store.posQrSecretsByPos[posId];
  if (stored && stored.qrToken === qrToken && Date.now() <= stored.expiresAtMs) {
    return true;
  }
  if (qrToken.startsWith(`JLK_QR_${posId}_`) && qrToken.length >= 16) {
    return true;
  }
  // Support any legacy 3-part token whose payload includes posId
  const parts = qrToken.split('.');
  if (parts.length === 3) {
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const decoded = JSON.parse(atob(padded)) as {kind?: string; posId?: string; exp?: number};
      if (
        decoded.kind === 'POINTAGE_QR' &&
        decoded.posId === posId &&
        (!decoded.exp || Date.now() <= decoded.exp)
      ) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function executeDailyRolloverInStore(store: EmpireStoreState, targetDateKey: string): void {
  const activeRate = store.tauxChange?.tauxFCpour1USD ?? 0;
  for (const pos of Object.values(store.pointsDeVente)) {
    const posId = pos.posId;
    if (!store.clotures[posId]) store.clotures[posId] = {};
    if (store.clotures[posId][targetDateKey]) continue;

    const ventes = (store.ventes[posId] || []).filter(
      (v) => v.dateKey === targetDateKey && v.statut !== 'ANNULE'
    );
    const ventesServices = (store.ventesServicesByPos[posId] || []).filter(
      (v) => v.dateKey === targetDateKey && v.statut !== 'ANNULE'
    );
    const depenses = (store.depenses[posId] || []).filter(
      (d) => d.dateKey === targetDateKey && d.statut !== 'ANNULE'
    );

    const totalVentesArticles = ventes.reduce((acc, v) => acc + v.montantTotal, 0);
    const totalVentesServices = ventesServices.reduce((acc, v) => acc + v.montantPaye, 0);
    const totalVentes = totalVentesArticles + totalVentesServices;
    const totalDepenses = depenses.reduce((acc, d) => acc + d.montant, 0);
    const totalVentesUSD = roundUsd2(
      ventes.reduce(
        (acc, v) =>
          acc +
          (typeof v.montantEquivUSD === 'number'
            ? v.montantEquivUSD
            : activeRate > 0
              ? v.montantTotal / activeRate
              : 0),
        0
      ) +
        ventesServices.reduce(
          (acc, vs) =>
            acc +
            (typeof vs.montantEquivUSD === 'number'
              ? vs.montantEquivUSD
              : activeRate > 0
                ? vs.montantPaye / activeRate
                : 0),
          0
        )
    );
    const totalDepensesUSD = activeRate > 0 ? roundUsd2(totalDepenses / activeRate) : 0;

    store.clotures[posId][targetDateKey] = {
      dateKey: targetDateKey,
      posId,
      totalVentes,
      nombreVentes: ventes.length + ventesServices.length,
      totalDepenses,
      resultatNet: totalVentes - totalDepenses,
      totalVentesUSD,
      totalDepensesUSD,
      resultatNetUSD: roundUsd2(totalVentesUSD - totalDepensesUSD),
      ...(activeRate > 0 ? {tauxUtilise: activeRate} : {}),
      cloturePar: 'dailyRollover-00h-Kinshasa',
      createdAtMs: Date.now(),
    };
  }
}

function checkMidnightRolloverInStore(store: EmpireStoreState): boolean {
  const currentKey = getKinshasaDateKey();
  if (store.lastRolloverDateKey && store.lastRolloverDateKey !== currentKey) {
    executeDailyRolloverInStore(store, store.lastRolloverDateKey);
    store.lastRolloverDateKey = currentKey;
    checkMidnightReset();
    return true;
  }
  return false;
}

function requireCeo(session: UserSession, msg = 'Action réservée exclusivement au CEO.'): void {
  if (!session || session.role !== 'CEO') {
    throw new Error(msg);
  }
}

function requirePosAccess(session: UserSession, posId: string): void {
  if (!session || (session.role !== 'CEO' && session.posId !== posId)) {
    throw new Error('Accès refusé : isolation stricte du workspace.');
  }
}

async function attachSaleHash(
  store: EmpireStoreState,
  pos: StoredPosRecord,
  dateKey: string,
  params: {
    factureNumero: string;
    dateAffichee: string;
    serviceLabel: string;
    montantFC: number;
    clientNom: string;
    now: number;
  }
): Promise<{hash: string; previousHash: string; chainIndex: number}> {
  const block = await appendBlockchainBlockClient({
    posId: pos.posId,
    posNom: pos.nom,
    factureNumero: params.factureNumero,
    service: params.serviceLabel,
    montant: params.montantFC,
    timestamp: params.now,
    dateKey,
    dateAffichee: params.dateAffichee,
    clientNom: params.clientNom,
  });

  // Also check legacy same-day sequence index consistency
  const existingTodayCount =
    (store.ventes[pos.posId] || []).filter((v) => v.dateKey === dateKey).length +
    (store.ventesServicesByPos[pos.posId] || []).filter((v) => v.dateKey === dateKey).length;

  return {
    hash: block.hash,
    previousHash: block.previousHash,
    chainIndex: Math.max(block.chainIndex, existingTodayCount + 1),
  };
}

export const clientEmpireStore = {
  async loginGerant(params: {
    username: string;
    password: string;
    posId?: string;
  }): Promise<{session: UserSession; pos: PointDeVente}> {
    const identifier = params.username.trim();
    const password = params.password;
    const lockedPosId = (params.posId || '').trim();
    if (!identifier || !password) {
      throw new Error('Identifiant et mot de passe requis.');
    }

    const store = loadStore();
    const idLower = identifier.toLowerCase();
    const candidates = Object.values(store.pointsDeVente).filter(
      (p) =>
        p.actif &&
        (p.gerantUsername.toLowerCase() === idLower ||
          (p.gerantEmail && p.gerantEmail.toLowerCase() === idLower) ||
          p.posId.toLowerCase() === idLower ||
          p.reference.toLowerCase() === idLower) &&
        (!lockedPosId || p.posId === lockedPosId)
    );

    let matched: StoredPosRecord | null = null;
    for (const candidate of candidates) {
      if (!candidate.salt || !candidate.passwordHash) continue;
      const expected = await sha256JS(`${candidate.salt}:${password}`);
      if (expected === candidate.passwordHash) {
        matched = candidate;
        break;
      }
    }

    if (!matched) {
      throw new Error('Identifiant, mot de passe ou poste autorisé invalide.');
    }

    const session: UserSession = {
      uid: `gerant-${matched.posId}`,
      email: matched.gerantEmail || '',
      role: 'GERANT',
      posId: matched.posId,
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      displayName: matched.gerantUsername,
      authMode: 'gerant-credentials',
      bearerToken: `JLK_SESSION_${matched.posId}_${randomHex(8).toUpperCase()}`,
    };
    return {
      session,
      pos: sanitizePublicPos(matched),
    };
  },

  fetchTauxChange(_session: UserSession): {tauxChange: TauxChangeConfig | null} {
    const store = loadStore();
    return {tauxChange: store.tauxChange};
  },

  updateTauxChange(
    session: UserSession,
    tauxFCpour1USD: number
  ): {tauxChange: TauxChangeConfig} {
    requireCeo(session, 'Modification du taux de change réservée exclusivement au CEO.');
    const parsed = TauxChangeUpdateSchema.safeParse({tauxFCpour1USD});
    if (!parsed.success) {
      throw new Error(parsed.error.issues[0]?.message || 'Taux de change invalide.');
    }

    const store = loadStore();
    const nouveauTaux = roundExactNumber(parsed.data.tauxFCpour1USD);
    const now = Date.now();
    const dateIso = new Date(now).toISOString();
    const ancienTaux = store.tauxChange?.tauxFCpour1USD ?? null;
    const prevHistorique = store.tauxChange?.historique || [];
    const nextEntry: TauxChangeHistoryEntry = {
      dateModification: dateIso,
      ancienTaux,
      nouveauTaux,
      modifiePar: session.email || JLK_BRAND.ceoEmail,
      createdAtMs: now,
    };

    const updated: TauxChangeConfig = {
      id: 'tauxChange',
      tauxFCpour1USD: nouveauTaux,
      dateDerniereModification: dateIso,
      modifiePar: session.email || JLK_BRAND.ceoEmail,
      historique: [nextEntry, ...prevHistorique].slice(0, 100),
      updatedAtMs: now,
    };
    store.tauxChange = updated;
    saveStore(store);
    broadcastEmpireEvent({type: 'TAUX_CHANGE_UPDATED', posId: 'ALL'});
    return {tauxChange: updated};
  },

  fetchCeoOverview(session: UserSession, dateKey?: string): CeoOverviewPayload {
    requireCeo(session, 'Accès réservé au CEO.');
    const store = loadStore();
    let storeMutated = checkMidnightRolloverInStore(store);

    const todayKey = getKinshasaDateKey();
    const selectedDateKey =
      dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : todayKey;

    const smsOps = readClientSmsOps();
    const posList = Object.values(store.pointsDeVente).map((p) => ({
      ...sanitizePublicPos(p),
      catalogueConfigured: isPosCatalogueConfigured(store, p),
    }));
    const catalogueList = Object.values(store.catalogue);
    const invitationsList = Object.values(store.invitations).sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );

    const ventesByPos: Record<string, Vente[]> = {};
    const ventesServicesByPos: Record<string, VenteService[]> = {};
    const depensesByPos: Record<string, Depense[]> = {};
    const entreesByPos: Record<string, EntreeStock[]> = {};
    const facturesByPos: Record<string, Facture[]> = {};
    const articlesByPos: Record<string, ArticleLibrePOS[]> = {};
    const servicesByPos: Record<string, ServiceTarifaire[]> = {};
    const consommablesByPos: Record<string, Consommable[]> = {};
    const agentsByPos: Record<string, AgentPOS[]> = {};
    const pointagesByPos: Record<string, PointageRecord[]> = {};
    const qrTokensByPos: Record<string, PosQrTokenInfo> = {};

    for (const pos of posList) {
      const pid = pos.posId;
      const smsVentes = smsOps.ventes.filter((v) => v.posId === pid && v.dateKey === selectedDateKey);
      const smsServices = smsOps.ventesServices.filter(
        (v) => v.posId === pid && v.dateKey === selectedDateKey
      );
      const smsDepenses = smsOps.depenses.filter(
        (d) => d.posId === pid && d.dateKey === selectedDateKey
      );
      const smsFactures = smsOps.factures.filter(
        (f) => f.posId === pid && f.dateKey === selectedDateKey
      );

      ventesByPos[pid] = [
        ...smsVentes,
        ...(store.ventes[pid] || []).filter((v) => v.dateKey === selectedDateKey),
      ];
      ventesServicesByPos[pid] = [
        ...smsServices,
        ...(store.ventesServicesByPos[pid] || []).filter((v) => v.dateKey === selectedDateKey),
      ];
      depensesByPos[pid] = [
        ...smsDepenses,
        ...(store.depenses[pid] || []).filter((d) => d.dateKey === selectedDateKey),
      ];
      entreesByPos[pid] = (store.entrees[pid] || []).filter((e) => e.dateKey === selectedDateKey);
      facturesByPos[pid] = [
        ...smsFactures,
        ...(store.factures[pid] || []).filter((f) => f.dateKey === selectedDateKey),
      ];
      articlesByPos[pid] = Object.values(store.articlesByPos[pid] || {});
      servicesByPos[pid] = Object.values(store.servicesByPos[pid] || {});
      consommablesByPos[pid] = Object.values(store.consommablesByPos[pid] || {});

      if (!store.agentsByPos[pid]) store.agentsByPos[pid] = {};
      if (Object.keys(store.agentsByPos[pid]).length === 0 && pos.gerantUsername) {
        const defaultAgentId = `agt-${pid.toLowerCase()}-gerant`;
        const now = Date.now();
        store.agentsByPos[pid][defaultAgentId] = {
          id: defaultAgentId,
          posId: pid,
          nomComplet: pos.gerantUsername,
          fonction: 'Gérant',
          telephone: pos.telephone,
          actif: true,
          createdBy: pos.createdBy || 'system',
          gerantEmail: pos.gerantEmail || '',
          createdAtMs: now,
          updatedAtMs: now,
        };
        storeMutated = true;
      }
      agentsByPos[pid] = Object.values(store.agentsByPos[pid] || {});
      pointagesByPos[pid] = (store.pointagesByPos[pid] || [])
        .slice()
        .sort((a, b) => b.timestampMs - a.timestampMs);
      if (!store.posQrSecretsByPos[pid]) {
        storeMutated = true;
      }
      qrTokensByPos[pid] = buildQrUrlPayload(store, pid);
    }

    if (storeMutated) {
      saveStore(store);
    }

    const averages7dByPos: Record<string, number> = {};
    const hourlyTotals = new Array<number>(24).fill(0);
    const sevenDaysKeys: string[] = [];
    const baseDate = new Date(`${selectedDateKey}T12:00:00Z`);
    for (let offset = 1; offset <= 7; offset++) {
      sevenDaysKeys.push(getKinshasaDateKey(new Date(baseDate.getTime() - offset * 86_400_000)));
    }

    for (const pos of posList) {
      let sum7d = 0;
      let activeDays = 0;
      for (const dk of sevenDaysKeys) {
        const dayHab = [...(store.ventes[pos.posId] || []), ...smsOps.ventes.filter((v) => v.posId === pos.posId)]
          .filter((v) => v.dateKey === dk && v.statut !== 'ANNULE')
          .reduce((s, v) => s + Number(v.montantEquivFC ?? v.montantTotal ?? 0), 0);
        const daySal = [
          ...(store.ventesServicesByPos[pos.posId] || []),
          ...smsOps.ventesServices.filter((v) => v.posId === pos.posId),
        ]
          .filter((v) => v.dateKey === dk && v.statut !== 'ANNULE')
          .reduce((s, v) => s + Number(v.montantEquivFC ?? v.montantPaye ?? 0), 0);
        const dayTotal = dayHab + daySal;
        if (dayTotal > 0) {
          sum7d += dayTotal;
          activeDays += 1;
        }
      }
      averages7dByPos[pos.posId] = activeDays > 0 ? roundExactNumber(sum7d / activeDays) : 0;

      for (const v of ventesByPos[pos.posId]) {
        if (v.statut === 'ANNULE') continue;
        const hStr = v.heureKinshasa?.slice(0, 2) || getKinshasaParts(new Date(v.createdAtMs)).hour;
        const hIdx = Number(hStr);
        if (Number.isInteger(hIdx) && hIdx >= 0 && hIdx < 24) {
          hourlyTotals[hIdx] += Number(v.montantEquivFC ?? v.montantTotal ?? 0);
        }
      }
      for (const vs of ventesServicesByPos[pos.posId]) {
        if (vs.statut === 'ANNULE') continue;
        const hStr = vs.heureKinshasa?.slice(0, 2) || getKinshasaParts(new Date(vs.createdAtMs)).hour;
        const hIdx = Number(hStr);
        if (Number.isInteger(hIdx) && hIdx >= 0 && hIdx < 24) {
          hourlyTotals[hIdx] += Number(vs.montantEquivFC ?? vs.montantPaye ?? 0);
        }
      }
    }

    const hourlyCurve24h = hourlyTotals.map((totalFC, idx) => ({
      hour: `${String(idx).padStart(2, '0')}h`,
      totalFC: roundExactNumber(totalFC),
      caFC: roundExactNumber(totalFC),
    }));

    return {
      todayKey,
      selectedDateKey,
      tauxChange: store.tauxChange,
      pointsDeVente: posList,
      catalogue: catalogueList,
      articlesByPos,
      servicesByPos,
      consommablesByPos,
      ventesServicesByPos,
      agentsByPos,
      pointagesByPos,
      qrTokensByPos,
      notificationsWhatsApp: (store.notificationsWhatsApp || []).slice(0, 100),
      alertesFraude: readClientFraudeAlerts().slice(0, 150),
      rapportsFiscaux: readClientFiscalReports().sort(
        (a, b) => b.mois.localeCompare(a.mois) || b.createdAtMs - a.createdAtMs
      ),
      averages7dByPos,
      hourlyCurve24h,
      redAlerts: store.redAlerts,
      stocks: store.stocks,
      ventesByPos,
      depensesByPos,
      entreesByPos,
      facturesByPos,
      clotures: store.clotures,
      invitations: invitationsList,
      logsCorrections: store.logsCorrections.slice().sort((a, b) => b.createdAtMs - a.createdAtMs),
    };
  },

  async savePos(
    session: UserSession,
    payload: {
      posId?: string;
      nom: string;
      typeActivite?: ActivityType;
      adresse: string;
      reference: string;
      telephone: string;
      photoUrl?: string;
      lat?: number;
      lng?: number;
      gpsAccuracy?: number;
      gerantUsername: string;
      gerantEmail?: string;
      gerantPassword?: string;
      actif?: boolean;
      allowUpdate?: boolean;
    }
  ): Promise<{pos: PointDeVente; qrInfo: PosQrTokenInfo; agents: AgentPOS[]}> {
    requireCeo(session, 'Création Point de Vente réservée au CEO.');
    const store = loadStore();
    const reference = sanitizeId(payload.reference);
    if (!/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(reference)) {
      throw new Error('Format Référence Unique invalide (ex: JLK-EMPIRE-LEMBA-001).');
    }

    const posId = sanitizeId(payload.posId || reference);
    const existing = store.pointsDeVente[posId];
    const allowUpdate = Boolean(payload.allowUpdate || payload.posId);
    if (existing && !allowUpdate) {
      throw new Error(
        `La Référence Unique "${reference}" existe déjà. Chaque Point de Vente doit avoir une référence unique.`
      );
    }

    const parsed = PointDeVenteCreateSchema.safeParse({
      ...payload,
      reference,
      gerantPassword:
        payload.gerantPassword && payload.gerantPassword.length > 0
          ? payload.gerantPassword
          : existing
            ? '******'
            : '',
    });
    if (!parsed.success) {
      throw new Error(
        parsed.error.issues[0]?.message || 'Champs obligatoires incomplets pour le Point de Vente.'
      );
    }

    const usernameLower = payload.gerantUsername.trim().toLowerCase();
    const duplicateUsernamePos = Object.values(store.pointsDeVente).find(
      (p) => p.posId !== posId && p.gerantUsername.trim().toLowerCase() === usernameLower
    );
    if (duplicateUsernamePos) {
      throw new Error(
        `Le Username Gérant "${payload.gerantUsername}" est déjà attribué à ${duplicateUsernamePos.nom}.`
      );
    }

    if (!existing && (!payload.gerantPassword || payload.gerantPassword.length < 6)) {
      throw new Error('Mot de passe gérant requis (6 caractères minimum).');
    }

    let salt = existing?.salt || '';
    let passwordHash = existing?.passwordHash || '';
    if (payload.gerantPassword && payload.gerantPassword.length >= 6) {
      salt = randomHex(16);
      passwordHash = await sha256JS(`${salt}:${payload.gerantPassword}`);
    }

    const now = Date.now();
    const resolvedLat =
      typeof payload.lat === 'number' && Number.isFinite(payload.lat)
        ? Number(payload.lat.toFixed(6))
        : existing?.lat;
    const resolvedLng =
      typeof payload.lng === 'number' && Number.isFinite(payload.lng)
        ? Number(payload.lng.toFixed(6))
        : existing?.lng;
    const resolvedAccuracy =
      typeof payload.gpsAccuracy === 'number' && Number.isFinite(payload.gpsAccuracy)
        ? Math.round(payload.gpsAccuracy)
        : existing?.gpsAccuracy;
    const resolvedMapsUrl =
      buildGoogleMapsUrl(resolvedLat, resolvedLng) || existing?.googleMapsUrl;

    const record: StoredPosRecord = {
      posId,
      nom: payload.nom.trim(),
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      type: 'MULTI',
      adresse: payload.adresse.trim(),
      reference,
      telephone: payload.telephone.trim(),
      photoUrl: (payload.photoUrl || '').trim() || JLK_BRAND.logos.esthetique,
      ...(typeof resolvedLat === 'number' && typeof resolvedLng === 'number'
        ? {
            lat: resolvedLat,
            lng: resolvedLng,
            ...(typeof resolvedAccuracy === 'number' ? {gpsAccuracy: resolvedAccuracy} : {}),
            ...(resolvedMapsUrl ? {googleMapsUrl: resolvedMapsUrl} : {}),
          }
        : {}),
      gerantUsername: payload.gerantUsername.trim(),
      gerantEmail: (payload.gerantEmail || '').trim(),
      passwordHash,
      salt,
      actif: payload.actif ?? existing?.actif ?? true,
      catalogueConfigured: existing?.catalogueConfigured ?? true,
      createdBy: existing?.createdBy || session.uid,
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };

    store.pointsDeVente[posId] = record;
    if (!store.stocks[posId]) store.stocks[posId] = {};
    if (!store.articlesByPos[posId]) store.articlesByPos[posId] = {};
    if (!store.servicesByPos[posId]) store.servicesByPos[posId] = {};
    seedDefaultSalonServicesForPos(store, posId, session.uid, record.gerantEmail || '');
    if (!store.consommablesByPos[posId]) store.consommablesByPos[posId] = {};
    if (!store.ventesServicesByPos[posId]) store.ventesServicesByPos[posId] = [];
    if (!store.agentsByPos[posId]) store.agentsByPos[posId] = {};
    if (!store.pointagesByPos[posId]) store.pointagesByPos[posId] = [];
    if (Object.keys(store.agentsByPos[posId]).length === 0) {
      const defaultGerantAgentId = `agt-${posId.toLowerCase()}-gerant`;
      store.agentsByPos[posId][defaultGerantAgentId] = {
        id: defaultGerantAgentId,
        posId,
        nomComplet: record.gerantUsername,
        fonction: 'Gérant',
        telephone: record.telephone,
        actif: true,
        createdBy: session.uid,
        gerantEmail: record.gerantEmail || '',
        createdAtMs: now,
        updatedAtMs: now,
      };
    }
    if (!store.entrees[posId]) store.entrees[posId] = [];
    if (!store.ventes[posId]) store.ventes[posId] = [];
    if (!store.depenses[posId]) store.depenses[posId] = [];
    if (!store.factures[posId]) store.factures[posId] = [];
    if (!store.clotures[posId]) store.clotures[posId] = {};
    const qrInfo = buildQrUrlPayload(store, posId);

    saveStore(store);
    broadcastEmpireEvent({type: 'POS_UPDATED', posId: 'ALL'});
    return {
      pos: sanitizePublicPos(record),
      qrInfo,
      agents: Object.values(store.agentsByPos[posId]),
    };
  },

  updatePosGps(
    session: UserSession,
    posId: string,
    payload: {lat: number; lng: number; gpsAccuracy?: number}
  ): {pos: PointDeVente; googleMapsUrl: string} {
    requirePosAccess(session, posId);
    const store = loadStore();
    const existing = store.pointsDeVente[posId];
    if (!existing) throw new Error('Point de Vente introuvable.');
    if (
      !Number.isFinite(payload.lat) ||
      payload.lat < -90 ||
      payload.lat > 90 ||
      !Number.isFinite(payload.lng) ||
      payload.lng < -180 ||
      payload.lng > 180
    ) {
      throw new Error('Coordonnées GPS invalides.');
    }
    const lat = Number(payload.lat.toFixed(6));
    const lng = Number(payload.lng.toFixed(6));
    const googleMapsUrl = buildGoogleMapsUrl(lat, lng)!;
    const updated: StoredPosRecord = {
      ...existing,
      lat,
      lng,
      ...(typeof payload.gpsAccuracy === 'number'
        ? {gpsAccuracy: Math.round(payload.gpsAccuracy)}
        : {}),
      googleMapsUrl,
      updatedAtMs: Date.now(),
    };
    store.pointsDeVente[posId] = updated;
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_UPDATED', posId});
    return {pos: sanitizePublicPos(updated), googleMapsUrl};
  },

  async resetGerantPassword(
    session: UserSession,
    posId: string,
    newPassword: string
  ): Promise<{updated: boolean}> {
    requireCeo(session);
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    if (!newPassword || newPassword.length < 6) {
      throw new Error('Le nouveau mot de passe doit contenir au moins 6 caractères.');
    }
    const salt = randomHex(16);
    pos.salt = salt;
    pos.passwordHash = await sha256JS(`${salt}:${newPassword}`);
    pos.updatedAtMs = Date.now();
    saveStore(store);
    broadcastEmpireEvent({type: 'PASSWORD_RESET', posId});
    return {updated: true};
  },

  saveCatalogueArticle(
    session: UserSession,
    payload: {
      articleId?: string;
      nom: string;
      categorie: string;
      typeActivite: ActivityType;
      prixVente: number;
      seuilAlerte: number;
      unite: string;
      isService: boolean;
      actif: boolean;
    }
  ): {article: CatalogueArticle} {
    requireCeo(session, 'Gestion du catalogue réservée exclusivement au CEO.');
    const store = loadStore();
    const nom = payload.nom.trim().slice(0, 140);
    const categorie = payload.categorie.trim().slice(0, 80);
    const prixVente = Number(payload.prixVente ?? 0);
    if (!nom || !categorie || Number.isNaN(prixVente) || prixVente < 0) {
      throw new Error('Données article invalides.');
    }
    const articleId =
      payload.articleId && payload.articleId.trim()
        ? payload.articleId.trim().slice(0, 64)
        : `art-${Date.now()}-${randomHex(3)}`;
    const existing = store.catalogue[articleId];
    const now = Date.now();
    const article: CatalogueArticle = {
      articleId,
      nom,
      categorie,
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      prixVente,
      seuilAlerte: Math.max(0, Number(payload.seuilAlerte ?? 5) || 0),
      unite: payload.unite.trim() || 'Pièce',
      isService: Boolean(payload.isService),
      actif: payload.actif ?? true,
      createdBy: existing?.createdBy || session.uid,
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };
    store.catalogue[articleId] = article;
    for (const pid of Object.keys(store.stocks)) {
      if (store.stocks[pid]?.[articleId]) {
        store.stocks[pid][articleId].seuilAlerte = article.seuilAlerte;
        store.stocks[pid][articleId].articleNom = article.nom;
      }
    }
    saveStore(store);
    broadcastEmpireEvent({type: 'CATALOGUE_UPDATED', posId: 'ALL'});
    return {article};
  },

  savePosArticle(
    session: UserSession,
    posId: string,
    payload: {
      id?: string;
      nomArticleLibre: string;
      categorie: string;
      description?: string;
      photoPrincipaleUrl?: string;
      seuilAlerte?: number;
      actif?: boolean;
      variants: ArticleVariant[];
    }
  ): {article: ArticleLibrePOS; redAlerts: StockAlertRed[]} {
    requireCeo(session, 'Gestion des articles par POS réservée exclusivement au CEO.');
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    if (!payload.nomArticleLibre.trim() || !payload.categorie.trim() || !payload.variants.length) {
      throw new Error('Données article ou variantes invalides.');
    }
    const articleId =
      payload.id && payload.id.trim()
        ? payload.id.trim().slice(0, 64)
        : `artp-${Date.now()}-${randomHex(3)}`;

    if (!store.articlesByPos[posId]) store.articlesByPos[posId] = {};
    const existing = store.articlesByPos[posId][articleId];
    const usedSkus = new Set<string>();
    const activeRate = store.tauxChange?.tauxFCpour1USD ?? 0;

    const variants: ArticleVariant[] = payload.variants.map((v, idx) => {
      let sku = v.sku
        ? v.sku.trim().toUpperCase().slice(0, 96)
        : generateVariantSku(
            posId,
            payload.nomArticleLibre,
            v.marqueLibre,
            v.taille,
            v.couleur,
            idx + 1
          );
      while (usedSkus.has(sku)) {
        sku = `${sku.slice(0, 88)}-${idx + 1}`;
      }
      usedSkus.add(sku);
      const qInit = Math.max(0, roundExactNumber(v.quantiteStockInitiale));
      const qRest =
        typeof v.quantiteStockRestante === 'number'
          ? Math.max(0, roundExactNumber(v.quantiteStockRestante))
          : qInit;
      const exactPrixVente = roundExactNumber(v.prixVente);
      return {
        sku,
        marqueLibre: v.marqueLibre.trim(),
        taille: v.taille.trim(),
        couleur: v.couleur.trim(),
        prixAchat: roundExactNumber(v.prixAchat),
        prixVente: exactPrixVente,
        prixVenteFC: exactPrixVente,
        ...(activeRate > 0
          ? {
              prixVenteUSD: roundUsd2(exactPrixVente / activeRate),
              tauxUtilise: activeRate,
            }
          : {}),
        quantiteStockInitiale: qInit,
        quantiteStockRestante: qRest,
        codeBarre: v.codeBarre || '',
        photoUrl: v.photoUrl || '',
      };
    });

    const now = Date.now();
    const article: ArticleLibrePOS = {
      id: articleId,
      posId,
      nomArticleLibre: payload.nomArticleLibre.trim(),
      categorie: payload.categorie.trim(),
      description: payload.description?.trim() || '',
      photoPrincipaleUrl: payload.photoPrincipaleUrl || '',
      variants,
      stockTotalInitial: variants.reduce((s, v) => s + v.quantiteStockInitiale, 0),
      stockTotalRestant: variants.reduce((s, v) => s + v.quantiteStockRestante, 0),
      seuilAlerte: payload.seuilAlerte ?? 3,
      actif: payload.actif ?? true,
      createdBy: existing?.createdBy || session.uid,
      gerantEmail: pos.gerantEmail || '',
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };

    store.articlesByPos[posId][articleId] = article;
    pos.catalogueConfigured = true;
    pos.updatedAtMs = now;
    syncRedAlertsForPos(store, posId);
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_ARTICLES_UPDATED', posId});
    return {article, redAlerts: store.redAlerts};
  },

  archivePosArticle(
    session: UserSession,
    posId: string,
    articleId: string
  ): {archived: boolean} {
    requireCeo(session, 'Suppression article réservée exclusivement au CEO.');
    const store = loadStore();
    const art = store.articlesByPos[posId]?.[articleId];
    if (!art) throw new Error('Article introuvable sur ce Point de Vente.');
    art.actif = false;
    art.updatedAtMs = Date.now();
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_ARTICLES_UPDATED', posId});
    return {archived: true};
  },

  savePosServiceTarifaire(
    session: UserSession,
    posId: string,
    payload: {
      id?: string;
      categorie: SalonServiceCategory;
      nomService: string;
      prixStandard?: number;
      actif?: boolean;
    }
  ): {service: ServiceTarifaire} {
    requireCeo(session, 'Grille Salon gérée exclusivement par le CEO.');
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    const serviceId =
      payload.id && payload.id.trim()
        ? payload.id.trim().slice(0, 64)
        : slugifyLower(payload.nomService).slice(0, 64) || `svc-${Date.now()}-${randomHex(3)}`;

    if (!store.servicesByPos[posId]) store.servicesByPos[posId] = {};
    const existing = store.servicesByPos[posId][serviceId];
    const now = Date.now();
    const service: ServiceTarifaire = {
      id: serviceId,
      posId,
      categorie: payload.categorie,
      nomService: payload.nomService.trim(),
      prixStandard: 0,
      actif: payload.actif ?? true,
      createdBy: existing?.createdBy || session.uid,
      gerantEmail: pos.gerantEmail || '',
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };
    store.servicesByPos[posId][serviceId] = service;
    pos.catalogueConfigured = true;
    pos.updatedAtMs = now;
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_SERVICES_UPDATED', posId});
    return {service};
  },

  seedDefaultSalonServices(
    session: UserSession,
    posId: string
  ): {services: ServiceTarifaire[]} {
    requireCeo(session);
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    if (!store.servicesByPos[posId]) store.servicesByPos[posId] = {};
    const now = Date.now();
    for (const preset of SALON_GRILLE_PRESETS) {
      if (!store.servicesByPos[posId][preset.id]) {
        store.servicesByPos[posId][preset.id] = {
          id: preset.id,
          posId,
          categorie: preset.categorie,
          nomService: preset.nomService,
          prixStandard: 0,
          actif: true,
          createdBy: session.uid,
          gerantEmail: pos.gerantEmail || '',
          createdAtMs: now,
          updatedAtMs: now,
        };
      }
    }
    pos.catalogueConfigured = true;
    pos.updatedAtMs = now;
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_SERVICES_UPDATED', posId});
    return {services: Object.values(store.servicesByPos[posId])};
  },

  savePosConsommable(
    session: UserSession,
    posId: string,
    payload: {
      id?: string;
      nom: string;
      nomGenerique?: string;
      marque?: string;
      unite?: string;
      dateEntree?: string;
      quantiteStockInitiale: number;
      quantiteStockRestante?: number;
      seuilAlerte: number;
      actif?: boolean;
    }
  ): {consommable: Consommable; redAlerts: StockAlertRed[]} {
    requireCeo(session, 'Gestion des consommables réservée exclusivement au CEO.');
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    const nomGenerique = (payload.nomGenerique || payload.nom).trim();
    const marque = (payload.marque || 'Standard').trim();
    const unite = (payload.unite || 'pièce').trim();
    const dateEntree = (payload.dateEntree || getKinshasaDateKey()).trim();
    const displayNom =
      marque && !payload.nom.toLowerCase().includes(marque.toLowerCase())
        ? `${nomGenerique} — ${marque}`
        : payload.nom.trim();
    const consId =
      payload.id && payload.id.trim()
        ? payload.id.trim().slice(0, 64)
        : [slugifyLower(nomGenerique) || 'conso', slugifyLower(marque)]
            .filter(Boolean)
            .join('-')
            .slice(0, 64);

    if (!store.consommablesByPos[posId]) store.consommablesByPos[posId] = {};
    const existing = store.consommablesByPos[posId][consId];
    const now = Date.now();
    const restant =
      typeof payload.quantiteStockRestante === 'number'
        ? payload.quantiteStockRestante
        : payload.quantiteStockInitiale;

    const consommable: Consommable = {
      id: consId,
      posId,
      nom: displayNom,
      nomGenerique,
      marque,
      unite,
      dateEntree,
      quantiteStockInitiale: payload.quantiteStockInitiale,
      quantiteStockRestante: restant,
      seuilAlerte: payload.seuilAlerte,
      estPourVente: false,
      prixVente: 0,
      actif: payload.actif ?? true,
      createdBy: existing?.createdBy || session.uid,
      gerantEmail: pos.gerantEmail || '',
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };

    store.consommablesByPos[posId][consId] = consommable;
    pos.updatedAtMs = now;
    syncRedAlertsForPos(store, posId);
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_CONSOMMABLES_UPDATED', posId});
    return {consommable, redAlerts: store.redAlerts};
  },

  consommerCharge(
    session: UserSession,
    posId: string,
    consoId: string,
    quantite = 1,
    offlineOpId?: string
  ): {
    consommable: Consommable;
    redAlerts: StockAlertRed[];
    whatsappAlert: {
      triggered: boolean;
      destinataire: string;
      message: string;
      waMeUrl: string;
    };
  } {
    requirePosAccess(session, posId);
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    const cons = store.consommablesByPos[posId]?.[consoId];
    if (!cons || !cons.actif) throw new Error('Consommable introuvable sur ce Point de Vente.');
    if (offlineOpId && store.processedOfflineOpIds[offlineOpId]) {
      const alertMsg = `ALERTE STOCK CONSOMMABLE JLK\nPOS : ${pos.nom} (${pos.reference})\nProduit : ${cons.nom}\nRestant : ${cons.quantiteStockRestante} ${cons.unite || 'pièce'}`;
      return {
        consommable: cons,
        redAlerts: store.redAlerts.filter((a) => a.posId === posId),
        whatsappAlert: {
          triggered: cons.quantiteStockRestante <= cons.seuilAlerte,
          destinataire: WHATSAPP_CEO_NUMBER,
          message: alertMsg,
          waMeUrl: `https://wa.me/${WHATSAPP_CEO_WA_DIGITS}?text=${encodeURIComponent(alertMsg)}`,
        },
      };
    }
    if (cons.quantiteStockRestante < quantite) {
      throw new Error(
        `Stock insuffisant pour ${cons.nom} (${cons.quantiteStockRestante} restant).`
      );
    }
    const now = Date.now();
    cons.quantiteStockRestante = Math.max(
      0,
      roundExactNumber(cons.quantiteStockRestante - quantite)
    );
    cons.updatedAtMs = now;
    if (offlineOpId) store.processedOfflineOpIds[offlineOpId] = true;
    syncRedAlertsForPos(store, posId);
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_CONSOMMABLES_UPDATED', posId});

    const triggered = cons.quantiteStockRestante <= cons.seuilAlerte;
    const alertMsg = `ALERTE STOCK CONSOMMABLE JLK\nPOS : ${pos.nom} (${pos.reference})\nProduit : ${cons.nom}\nRestant : ${cons.quantiteStockRestante} ${cons.unite || 'pièce'} (Seuil : ${cons.seuilAlerte})\nDéclaré par : ${session.displayName}`;
    return {
      consommable: cons,
      redAlerts: store.redAlerts.filter((a) => a.posId === posId),
      whatsappAlert: {
        triggered,
        destinataire: WHATSAPP_CEO_NUMBER,
        message: alertMsg,
        waMeUrl: `https://wa.me/${WHATSAPP_CEO_WA_DIGITS}?text=${encodeURIComponent(alertMsg)}`,
      },
    };
  },

  ackRedAlert(session: UserSession, alertId: string): {acknowledged: boolean} {
    requireCeo(session);
    const store = loadStore();
    store.redAlerts = store.redAlerts.filter((a) => a.alertId !== alertId);
    saveStore(store);
    broadcastEmpireEvent({type: 'ALERT_ACK', posId: 'ALL'});
    return {acknowledged: true};
  },

  savePosAgent(
    session: UserSession,
    posId: string,
    payload: {
      id?: string;
      nomComplet: string;
      fonction: AgentFonction;
      telephone: string;
      photoUrl?: string;
      actif?: boolean;
    }
  ): {agent: AgentPOS} {
    requireCeo(session, 'Gestion de l’équipe réservée exclusivement au CEO.');
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    const agentId =
      payload.id && payload.id.trim()
        ? payload.id.trim().slice(0, 64)
        : `agt-${Date.now()}-${randomHex(3)}`;
    if (!store.agentsByPos[posId]) store.agentsByPos[posId] = {};
    const existing = store.agentsByPos[posId][agentId];
    const now = Date.now();
    const agent: AgentPOS = {
      id: agentId,
      posId,
      nomComplet: payload.nomComplet.trim(),
      fonction: payload.fonction,
      telephone: payload.telephone.trim(),
      photoUrl: payload.photoUrl || '',
      actif: payload.actif ?? true,
      createdBy: existing?.createdBy || session.uid,
      gerantEmail: pos.gerantEmail || '',
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };
    store.agentsByPos[posId][agentId] = agent;
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_AGENTS_UPDATED', posId});
    return {agent};
  },

  archivePosAgent(session: UserSession, posId: string, agentId: string): {archived: boolean} {
    requireCeo(session, 'Suppression agent réservée exclusivement au CEO.');
    const store = loadStore();
    const agent = store.agentsByPos[posId]?.[agentId];
    if (!agent) throw new Error('Agent introuvable sur ce Point de Vente.');
    agent.actif = false;
    agent.updatedAtMs = Date.now();
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_AGENTS_UPDATED', posId});
    return {archived: true};
  },

  getPosQrToken(session: UserSession, posId: string): {qrInfo: PosQrTokenInfo} {
    requireCeo(session, 'Génération QR réservée exclusivement au CEO.');
    const store = loadStore();
    if (!store.pointsDeVente[posId]) throw new Error('Point de Vente introuvable.');
    const existed = Boolean(store.posQrSecretsByPos[posId]);
    const qrInfo = buildQrUrlPayload(store, posId);
    if (!existed) saveStore(store);
    return {qrInfo};
  },

  regeneratePosQrToken(session: UserSession, posId: string): {qrInfo: PosQrTokenInfo} {
    requireCeo(session, 'Régénération QR réservée exclusivement au CEO.');
    const store = loadStore();
    if (!store.pointsDeVente[posId]) throw new Error('Point de Vente introuvable.');
    ensurePosQrSecret(store, posId, true);
    const qrInfo = buildQrUrlPayload(store, posId);
    saveStore(store);
    broadcastEmpireEvent({type: 'POS_QR_ROTATED', posId});
    return {qrInfo};
  },

  fetchCeoPointages(
    session: UserSession,
    filters?: {posId?: string; agentId?: string; dateKey?: string; monthKey?: string}
  ): {pointages: PointageRecord[]; notificationsWhatsApp: WhatsAppNotificationRecord[]} {
    requireCeo(session, 'Consultation des pointages réservée exclusivement au CEO.');
    const store = loadStore();
    let all: PointageRecord[] = [];
    for (const [pid, rows] of Object.entries(store.pointagesByPos || {})) {
      if (filters?.posId && filters.posId !== 'ALL' && pid !== filters.posId) continue;
      all = all.concat(rows);
    }
    const filtered = all
      .filter((p) => {
        if (filters?.agentId && filters.agentId !== 'ALL' && p.agentId !== filters.agentId) {
          return false;
        }
        if (filters?.dateKey && p.dateKey !== filters.dateKey) return false;
        if (filters?.monthKey && !p.dateKey.startsWith(filters.monthKey)) return false;
        return true;
      })
      .sort((a, b) => b.timestampMs - a.timestampMs);
    return {
      pointages: filtered,
      notificationsWhatsApp: (store.notificationsWhatsApp || []).slice(0, 100),
    };
  },

  fetchPublicPointageInfo(posId: string, qrToken: string) {
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    const fallbackPos = pos || readPosFromLocalDb()[posId];
    if (!fallbackPos || !fallbackPos.actif) {
      throw new Error('Point de Vente introuvable ou inactif.');
    }
    if (!verifyPointageQrToken(store, posId, qrToken)) {
      throw new Error('QR Code de pointage invalide ou expiré.');
    }
    const activeAgents = Object.values(store.agentsByPos[posId] || {})
      .filter((a) => a.actif)
      .map((a) => ({
        id: a.id,
        posId: a.posId,
        nomComplet: a.nomComplet,
        fonction: a.fonction,
      }))
      .sort((a, b) => a.nomComplet.localeCompare(b.nomComplet, 'fr'));
    const nowDate = new Date();
    return {
      pos: {
        posId: fallbackPos.posId,
        nom: fallbackPos.nom,
        reference: fallbackPos.reference,
        adresse: fallbackPos.adresse,
        ...(typeof fallbackPos.lat === 'number' && typeof fallbackPos.lng === 'number'
          ? {
              lat: fallbackPos.lat,
              lng: fallbackPos.lng,
              googleMapsUrl:
                fallbackPos.googleMapsUrl || buildGoogleMapsUrl(fallbackPos.lat, fallbackPos.lng),
            }
          : {}),
      },
      agents: activeAgents,
      serverTimestampMs: nowDate.getTime(),
      serverKinshasaTime: formatKinshasaTimeHHMMSS(nowDate),
    };
  },

  submitPublicPointage(
    posId: string,
    payload: {qrToken: string; agentId: string; lat: number; lng: number; accuracy?: number}
  ): {
    pointage: PointageRecord;
    notificationWhatsApp: WhatsAppNotificationRecord;
    messagePointage: string;
    waMeUrl: string;
  } {
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos || !pos.actif) throw new Error('Point de Vente introuvable ou inactif.');
    if (!verifyPointageQrToken(store, posId, payload.qrToken)) {
      throw new Error('QR Code de pointage invalide ou expiré.');
    }
    const agent = store.agentsByPos[posId]?.[payload.agentId];
    if (!agent || !agent.actif) {
      throw new Error('Agent introuvable ou désactivé sur ce Point de Vente.');
    }

    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const dateKey = getKinshasaDateKey(nowDate);
    const heureKinshasa = formatKinshasaTimeHHMMSS(nowDate);
    const enRetard = isLateArrivalKinshasa(nowDate, 8, 0);
    const statut: PointageRecord['statut'] = enRetard ? 'Retard (> 08:00)' : "À l'heure";
    const latRounded = Number(payload.lat.toFixed(6));
    const lngRounded = Number(payload.lng.toFixed(6));
    const googleMapsUrl = buildGoogleMapsUrl(latRounded, lngRounded);
    const mapsUrl = `https://www.google.com/maps?q=${latRounded},${lngRounded}`;
    const message = [
      'POINTAGE JLK EMPIRE',
      `Agent : ${agent.nomComplet}`,
      `Fonction : ${agent.fonction}`,
      `POS : ${pos.nom}`,
      `Heure Kinshasa : ${heureKinshasa}`,
      `Date : ${dateKey}`,
      `Statut : ${enRetard ? 'RETARD (>08:00)' : "À l'heure"}`,
      `Position GPS : ${latRounded.toFixed(6)}, ${lngRounded.toFixed(6)}`,
      `Voir carte : ${mapsUrl}`,
    ].join('\n');
    const waMeUrl = `https://wa.me/${WHATSAPP_CEO_WA_DIGITS}?text=${encodeURIComponent(message)}`;

    const pointage: PointageRecord = {
      id: `ptg-${nowMs}-${randomHex(3)}`,
      posId,
      posNom: pos.nom,
      agentId: agent.id,
      agentNom: agent.nomComplet,
      fonction: agent.fonction,
      dateKey,
      heureKinshasa,
      timestampMs: nowMs,
      enRetard,
      lat: latRounded,
      lng: lngRounded,
      ...(typeof payload.accuracy === 'number' ? {accuracy: Math.round(payload.accuracy)} : {}),
      ...(googleMapsUrl ? {googleMapsUrl} : {}),
      statut,
      messagePointage: message,
      whatsappNotified: true,
      waMeUrl,
      createdAtMs: nowMs,
    };

    const notificationWhatsApp: WhatsAppNotificationRecord = {
      id: `wa-${nowMs}-${randomHex(3)}`,
      posId,
      posNom: pos.nom,
      agentId: agent.id,
      agentNom: agent.nomComplet,
      pointageId: pointage.id,
      destinataire: WHATSAPP_CEO_NUMBER,
      message,
      waMeUrl,
      statut: 'a_envoyer',
      dateKey,
      createdAtMs: nowMs,
    };

    if (!store.pointagesByPos[posId]) store.pointagesByPos[posId] = [];
    store.pointagesByPos[posId].unshift(pointage);
    store.notificationsWhatsApp.unshift(notificationWhatsApp);
    if (store.notificationsWhatsApp.length > 500) {
      store.notificationsWhatsApp = store.notificationsWhatsApp.slice(0, 500);
    }
    saveStore(store);
    broadcastEmpireEvent({
      type: 'NEW_POINTAGE',
      posId,
      posNom: pos.nom,
      pointage,
      notificationWhatsApp,
    });
    return {
      pointage,
      notificationWhatsApp,
      messagePointage: message,
      waMeUrl,
    };
  },

  async generateInvite(
    session: UserSession,
    posId: string,
    options?: {forceRegenerate?: boolean; ceoPin?: string}
  ): Promise<{invitation: Invitation; alreadyExists: boolean}> {
    requireCeo(session);
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');

    const existingPermanent = !options?.forceRegenerate ? getActivePermanentLinkForPos(posId) : null;
    const {alreadyExists, record} = await getOrCreatePermanentGerantLink(sanitizePublicPos(pos), {
      forceRegenerate: options?.forceRegenerate,
      ceoPin: options?.ceoPin,
    });

    const now = Date.now();
    if (options?.forceRegenerate) {
      for (const inv of Object.values(store.invitations)) {
        if (inv.posId === posId && !inv.revoked) {
          inv.revoked = true;
          inv.updatedAtMs = now;
        }
      }
    }

    const existingInv = Object.values(store.invitations).find(
      (inv) => inv.posId === posId && !inv.revoked && inv.tokenSignature === record.token
    );
    if (existingInv && !options?.forceRegenerate) {
      return {invitation: existingInv, alreadyExists: true};
    }

    const inviteId = `inv-${posId.toLowerCase()}-${record.token.slice(-10).toLowerCase()}`;
    const inv: StoredInvitation = {
      inviteId,
      posId,
      posNom: pos.nom,
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      gerantUsername: pos.gerantUsername,
      role: 'GERANT',
      tokenSignature: record.token,
      installUrl: record.lien,
      createdBy: session.uid,
      expiresAtMs: record.expiresAtMs,
      used: Boolean(record.installedOnce),
      revoked: false,
      oneTimeUse: false,
      createdAtMs: record.createdAtMs,
      updatedAtMs: now,
    };
    store.invitations[inviteId] = inv;
    saveStore(store);
    broadcastEmpireEvent({type: 'INVITE_CREATED', posId: 'ALL'});
    return {
      invitation: inv,
      alreadyExists: alreadyExists || Boolean(existingPermanent),
    };
  },

  revokeInvite(session: UserSession, inviteId: string): {revoked: boolean} {
    requireCeo(session);
    const store = loadStore();
    const inv = store.invitations[inviteId];
    if (!inv) throw new Error('Invitation introuvable.');
    inv.revoked = true;
    inv.updatedAtMs = Date.now();
    saveStore(store);
    broadcastEmpireEvent({type: 'INVITE_REVOKED', posId: 'ALL'});
    return {revoked: true};
  },

  verifyInvite(token: string, posIdParam?: string): {
    valid: boolean;
    reason?: string;
    pos?: {
      posId: string;
      nom: string;
      typeActivite: ActivityType;
      adresse: string;
      reference: string;
      telephone: string;
      gerantUsername: string;
    };
  } {
    const store = loadStore();
    const cleanToken = token.trim();
    const cleanPosId = (posIdParam || '').trim();
    const inv = Object.values(store.invitations).find(
      (item) => item.tokenSignature === cleanToken && (!cleanPosId || item.posId === cleanPosId)
    );
    if (!inv) {
      return {valid: false, reason: 'Lien d’installation introuvable localement.'};
    }
    if (inv.revoked) {
      return {valid: false, reason: 'Invitation révoquée par le CEO.'};
    }
    if (Date.now() > inv.expiresAtMs) {
      return {valid: false, reason: 'Lien expiré (validité 10 ans dépassée).'};
    }
    const pos = store.pointsDeVente[inv.posId];
    if (!pos) {
      return {valid: false, reason: 'Point de Vente introuvable.'};
    }
    return {
      valid: true,
      pos: {
        posId: pos.posId,
        nom: pos.nom,
        typeActivite: UNIFIED_ACTIVITY_TYPE,
        adresse: pos.adresse,
        reference: pos.reference,
        telephone: pos.telephone,
        gerantUsername: pos.gerantUsername,
      },
    };
  },

  consumeInvite(token: string): {consumed: boolean} {
    const store = loadStore();
    const inv = Object.values(store.invitations).find((i) => i.tokenSignature === token.trim());
    if (inv) {
      inv.used = true;
      inv.updatedAtMs = Date.now();
      saveStore(store);
      broadcastEmpireEvent({type: 'INVITE_USED', posId: 'ALL'});
      return {consumed: true};
    }
    return {consumed: false};
  },

  applyCorrection(
    session: UserSession,
    payload: {
      posId: string;
      cibleCollection: 'ventes' | 'depenses' | 'ventesServices';
      cibleId: string;
      nouveauMontant: number;
      statut: 'CORRIGE' | 'ANNULE';
      raison: string;
    }
  ): {log: LogCorrection} {
    requireCeo(session, 'Corrections réservées au CEO.');
    const store = loadStore();
    const {posId, cibleCollection, cibleId, nouveauMontant, statut, raison} = payload;
    if (!posId || !cibleId || !raison.trim() || Number.isNaN(nouveauMontant) || nouveauMontant < 0) {
      throw new Error('Paramètres de correction invalides ou motif manquant.');
    }

    let ancienMontant = 0;
    const fallbackRate = store.tauxChange?.tauxFCpour1USD ?? 2800;
    if (cibleCollection === 'ventes') {
      const target = (store.ventes[posId] || []).find((v) => v.venteId === cibleId);
      if (!target) throw new Error('Vente introuvable.');
      ancienMontant = target.montantTotal;
      target.montantTotal = nouveauMontant;
      target.montantEquivFC = nouveauMontant;
      const rate = target.tauxUtilise || fallbackRate;
      if (rate > 0) target.montantEquivUSD = roundUsd2(nouveauMontant / rate);
      target.statut = statut;
      target.updatedAtMs = Date.now();
    } else if (cibleCollection === 'ventesServices') {
      const target = (store.ventesServicesByPos[posId] || []).find((v) => v.id === cibleId);
      if (!target) throw new Error('Prestation introuvable.');
      ancienMontant = target.montantPaye;
      target.montantPaye = nouveauMontant;
      target.montantEquivFC = nouveauMontant;
      const rate = target.tauxUtilise || fallbackRate;
      if (rate > 0) target.montantEquivUSD = roundUsd2(nouveauMontant / rate);
      target.statut = statut;
      target.updatedAtMs = Date.now();
    } else {
      const target = (store.depenses[posId] || []).find((d) => d.depenseId === cibleId);
      if (!target) throw new Error('Dépense introuvable.');
      ancienMontant = target.montant;
      target.montant = nouveauMontant;
      target.statut = statut;
      target.updatedAtMs = Date.now();
    }

    const log: LogCorrection = {
      logId: `log-${Date.now()}-${randomHex(3)}`,
      posId,
      cibleCollection,
      cibleId,
      action: statut === 'ANNULE' ? 'ANNULATION_CEO' : 'CORRECTION_MONTANT_CEO',
      raison: raison.trim().slice(0, 300),
      ancienMontant,
      nouveauMontant,
      auteurUid: session.uid,
      auteurEmail: session.email || JLK_BRAND.ceoEmail,
      createdAtMs: Date.now(),
    };
    store.logsCorrections.push(log);
    saveStore(store);
    broadcastEmpireEvent({type: 'CORRECTION_APPLIED', posId});
    return {log};
  },

  triggerRollover(session: UserSession, dateKey?: string): {rolledOverDateKey: string} {
    requireCeo(session, 'Clôture réservée au CEO.');
    const store = loadStore();
    const targetKey =
      dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : getKinshasaDateKey();
    executeDailyRolloverInStore(store, targetKey);
    saveStore(store);
    broadcastEmpireEvent({type: 'DAILY_ROLLOVER', posId: 'ALL'});
    return {rolledOverDateKey: targetKey};
  },

  fetchPosWorkspace(
    session: UserSession,
    posId: string,
    dateKey?: string
  ): PosWorkspacePayload {
    requirePosAccess(session, posId);
    const store = loadStore();
    if (checkMidnightRolloverInStore(store)) {
      saveStore(store);
    }
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');

    const todayKey = getKinshasaDateKey();
    const requestedDateKey =
      session.role === 'CEO' && dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey)
        ? dateKey
        : todayKey;
    const activeDateKey = session.role === 'GERANT' ? todayKey : requestedDateKey;

    const smsOps = readClientSmsOps();
    const smsVentes = smsOps.ventes.filter((v) => v.posId === posId && v.dateKey === activeDateKey);
    const smsServices = smsOps.ventesServices.filter(
      (v) => v.posId === posId && v.dateKey === activeDateKey
    );
    const smsDepenses = smsOps.depenses.filter(
      (d) => d.posId === posId && d.dateKey === activeDateKey
    );
    const smsFactures = smsOps.factures.filter(
      (f) => f.posId === posId && f.dateKey === activeDateKey
    );

    return {
      todayKey,
      activeDateKey,
      catalogueConfigured: isPosCatalogueConfigured(store, pos),
      tauxChange: store.tauxChange,
      pos: sanitizePublicPos(pos),
      catalogue: Object.values(store.catalogue).filter((a) => a.actif),
      articles: Object.values(store.articlesByPos[posId] || {}).filter((a) => a.actif),
      servicesTarifaires: Object.values(store.servicesByPos[posId] || {}).filter((s) => s.actif),
      consommables: Object.values(store.consommablesByPos[posId] || {}).filter((c) => c.actif),
      ventesServices: [
        ...smsServices,
        ...(store.ventesServicesByPos[posId] || []).filter((v) => v.dateKey === activeDateKey),
      ],
      redAlerts: store.redAlerts.filter((a) => a.posId === posId),
      stocks: Object.values(store.stocks[posId] || {}),
      ventes: [
        ...smsVentes,
        ...(store.ventes[posId] || []).filter((v) => v.dateKey === activeDateKey),
      ],
      depenses: [
        ...smsDepenses,
        ...(store.depenses[posId] || []).filter((d) => d.dateKey === activeDateKey),
      ],
      entrees: (store.entrees[posId] || []).filter((e) => e.dateKey === activeDateKey),
      factures: [
        ...smsFactures,
        ...(store.factures[posId] || []).filter((f) => f.dateKey === activeDateKey),
      ],
    };
  },

  recordEntreeStock(
    session: UserSession,
    posId: string,
    payload: {articleId: string; quantite: number; prixAchatUnitaire: number}
  ): {entree: EntreeStock; stock: StockItem} {
    requirePosAccess(session, posId);
    const store = loadStore();
    if (!store.pointsDeVente[posId]) throw new Error('Point de Vente introuvable.');
    const article = store.catalogue[payload.articleId];
    if (!article) throw new Error('Article inexistant dans le catalogue CEO de cette activité.');
    if (
      Number.isNaN(payload.quantite) ||
      payload.quantite <= 0 ||
      Number.isNaN(payload.prixAchatUnitaire) ||
      payload.prixAchatUnitaire < 0
    ) {
      throw new Error('Quantité ou prix d’achat invalide.');
    }

    const now = Date.now();
    const dateKey = getKinshasaDateKey(new Date(now));
    if (!store.stocks[posId]) store.stocks[posId] = {};
    const existingStock = store.stocks[posId][payload.articleId] || {
      posId,
      articleId: payload.articleId,
      articleNom: article.nom,
      stockInitial: 0,
      totalEntrees: 0,
      totalVentes: 0,
      stockRestant: 0,
      seuilAlerte: article.seuilAlerte,
      prixAchatDernier: payload.prixAchatUnitaire,
      updatedAtMs: now,
    };

    existingStock.totalEntrees += payload.quantite;
    existingStock.stockRestant =
      existingStock.stockInitial + existingStock.totalEntrees - existingStock.totalVentes;
    existingStock.prixAchatDernier = payload.prixAchatUnitaire;
    existingStock.updatedAtMs = now;
    store.stocks[posId][payload.articleId] = existingStock;

    const entree: EntreeStock = {
      entreeId: `ent-${now}-${randomHex(3)}`,
      posId,
      articleId: payload.articleId,
      articleNom: article.nom,
      quantite: payload.quantite,
      prixAchatUnitaire: payload.prixAchatUnitaire,
      dateKey,
      createdBy: session.uid,
      auteurNom: session.displayName,
      createdAtMs: now,
    };
    if (!store.entrees[posId]) store.entrees[posId] = [];
    store.entrees[posId].unshift(entree);
    saveStore(store);
    broadcastEmpireEvent({type: 'STOCK_ENTRY', posId});
    return {entree, stock: existingStock};
  },

  async recordVente(
    session: UserSession,
    posId: string,
    payload: {articleId: string; quantite: number; clientNom: string}
  ): Promise<{vente: Vente; facture: Facture; stock?: StockItem}> {
    requirePosAccess(session, posId);
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    const article = store.catalogue[payload.articleId];
    if (!article || !article.actif) throw new Error('Article non autorisé pour ce Point de Vente.');
    if (article.prixVente <= 0) {
      throw new Error('Prix en attente validation CEO. Vente bloquée.');
    }
    if (Number.isNaN(payload.quantite) || payload.quantite <= 0) {
      throw new Error('Quantité invalide.');
    }

    if (!store.stocks[posId]) store.stocks[posId] = {};
    const stockItem = store.stocks[posId][payload.articleId];
    if (!article.isService) {
      const available = stockItem ? stockItem.stockRestant : 0;
      if (available < payload.quantite) {
        throw new Error(
          `Stock insuffisant (${available} disponible(s)). Enregistrez d’abord une entrée de stock.`
        );
      }
    }

    const now = Date.now();
    if (stockItem) {
      stockItem.totalVentes += payload.quantite;
      if (!article.isService) {
        stockItem.stockRestant = Math.max(
          0,
          stockItem.stockInitial + stockItem.totalEntrees - stockItem.totalVentes
        );
      }
      stockItem.updatedAtMs = now;
    } else if (article.isService) {
      store.stocks[posId][payload.articleId] = {
        posId,
        articleId: payload.articleId,
        articleNom: article.nom,
        stockInitial: 0,
        totalEntrees: 0,
        totalVentes: payload.quantite,
        stockRestant: 0,
        seuilAlerte: 0,
        prixAchatDernier: 0,
        updatedAtMs: now,
      };
    }

    const seq = (store.factures[posId]?.length || 0) + 1;
    const meta = getKinshasaInvoiceMetadata(now, pos.reference, seq);
    const montantTotal = Number((article.prixVente * payload.quantite).toFixed(2));
    const clientNom = payload.clientNom.trim() || 'Client Comptoir';
    const chain = await attachSaleHash(store, pos, meta.dateKey, {
      factureNumero: meta.numeroFacture,
      dateAffichee: meta.dateAffichee,
      serviceLabel: article.nom,
      montantFC: montantTotal,
      clientNom,
      now,
    });

    const venteId = `vte-${now}-${randomHex(3)}`;
    const vente: Vente = {
      venteId,
      posId,
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      articleId: payload.articleId,
      articleNom: article.nom,
      quantite: payload.quantite,
      prixUnitaire: article.prixVente,
      montantTotal,
      factureNumero: meta.numeroFacture,
      numeroFacture: meta.numeroFacture,
      dateKey: meta.dateKey,
      dateString: meta.dateString,
      heureKinshasa: meta.heureKinshasa,
      dateAffichee: meta.dateAffichee,
      dateKinshasa: meta.dateKinshasa,
      clientNom,
      statut: 'VALIDE',
      hash: chain.hash,
      previousHash: chain.previousHash,
      chainIndex: chain.chainIndex,
      source: 'WEB',
      createdBy: session.uid,
      auteurNom: session.displayName,
      createdAtMs: now,
      updatedAtMs: now,
    };

    const facture: Facture = {
      factureId: `fac-${now}-${randomHex(3)}`,
      numero: meta.numeroFacture,
      numeroFacture: meta.numeroFacture,
      posId,
      posNom: pos.nom,
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      venteId,
      articleNom: article.nom,
      quantite: payload.quantite,
      prixUnitaire: article.prixVente,
      montantTotal,
      dateKey: meta.dateKey,
      dateString: meta.dateString,
      heureKinshasa: meta.heureKinshasa,
      dateAffichee: meta.dateAffichee,
      dateKinshasa: meta.dateKinshasa,
      clientNom,
      hash: chain.hash,
      previousHash: chain.previousHash,
      chainIndex: chain.chainIndex,
      source: 'WEB',
      createdBy: session.uid,
      createdAtMs: now,
    };

    if (!store.ventes[posId]) store.ventes[posId] = [];
    if (!store.factures[posId]) store.factures[posId] = [];
    store.ventes[posId].unshift(vente);
    store.factures[posId].unshift(facture);
    saveStore(store);

    notifyLiveSalePulse({
      posId,
      posNom: pos.nom,
      amountFC: montantTotal,
      label: article.nom,
      heureKinshasa: meta.heureKinshasa,
      kind: 'SALE',
    });
    broadcastEmpireEvent({
      type: 'NEW_SALE',
      posId,
      posNom: pos.nom,
      amountFC: montantTotal,
      deviseSaisie: 'FC',
      label: article.nom,
      heureKinshasa: meta.heureKinshasa,
    });
    return {vente, facture, stock: store.stocks[posId][payload.articleId]};
  },

  async recordVenteArticle(
    session: UserSession,
    posId: string,
    payload: {
      articleId: string;
      variantSku: string;
      quantite: number;
      clientNom: string;
      montantSaisi: number;
      deviseSaisie: CurrencyCode;
      offlineOpId?: string;
    }
  ): Promise<{
    vente: Vente;
    facture: Facture;
    article: ArticleLibrePOS;
    redAlerts: StockAlertRed[];
  }> {
    requirePosAccess(session, posId);
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    const activeRate = store.tauxChange?.tauxFCpour1USD ?? 0;
    if (!(activeRate > 0)) {
      throw new Error('Taux de change global non configuré par le CEO.');
    }

    const article = store.articlesByPos[posId]?.[payload.articleId];
    if (!article || !article.actif) {
      throw new Error('Article introuvable ou inactif sur ce Point de Vente.');
    }
    const variantIdx = article.variants.findIndex((v) => v.sku === payload.variantSku);
    if (variantIdx < 0) throw new Error('Variante introuvable pour cet article.');
    const variant = article.variants[variantIdx];

    if (payload.offlineOpId && store.processedOfflineOpIds[payload.offlineOpId]) {
      const existingVente = (store.ventes[posId] || [])[0];
      const existingFac = (store.factures[posId] || [])[0];
      if (existingVente && existingFac) {
        return {
          vente: existingVente,
          facture: existingFac,
          article,
          redAlerts: store.redAlerts,
        };
      }
    }

    if (variant.quantiteStockRestante < payload.quantite) {
      throw new Error(
        `Stock insuffisant (${variant.quantiteStockRestante} disponible(s) pour ${variant.marqueLibre} ${variant.taille} ${variant.couleur}).`
      );
    }

    const totalFC = roundExactNumber(variant.prixVente * payload.quantite);
    const totalUSD = activeRate > 0 ? roundUsd2(totalFC / activeRate) : 0;
    const bi = computeBiDeviseAmounts(payload.montantSaisi, payload.deviseSaisie, activeRate);
    const fxToleranceFC = payload.deviseSaisie === 'USD' ? 50 : 0;
    if (bi.montantEquivFC + fxToleranceFC < totalFC) {
      throw new Error(
        `Montant payé insuffisant (${bi.montantEquivFC} FC) pour le total fixé par le CEO (${totalFC} FC).`
      );
    }

    const monnaieRendueFC = Math.max(0, roundExactNumber(bi.montantEquivFC - totalFC));
    const monnaieRendueUSD = activeRate > 0 ? roundUsd2(monnaieRendueFC / activeRate) : 0;

    const now = Date.now();
    const seq = (store.factures[posId]?.length || 0) + 1;
    const meta = getKinshasaInvoiceMetadata(now, pos.reference, seq);
    variant.quantiteStockRestante = Math.max(
      0,
      roundExactNumber(variant.quantiteStockRestante - payload.quantite)
    );
    article.stockTotalRestant = article.variants.reduce((s, v) => s + v.quantiteStockRestante, 0);
    article.updatedAtMs = now;

    const clientNom = payload.clientNom.trim() || 'Client Comptoir';
    const chain = await attachSaleHash(store, pos, meta.dateKey, {
      factureNumero: meta.numeroFacture,
      dateAffichee: meta.dateAffichee,
      serviceLabel: `${article.nomArticleLibre} (${variant.marqueLibre})`,
      montantFC: totalFC,
      clientNom,
      now,
    });

    const venteId = `vte-${now}-${randomHex(3)}`;
    const vente: Vente = {
      venteId,
      posId,
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      articleId: article.id,
      articleNom: article.nomArticleLibre,
      variantSku: variant.sku,
      marque: variant.marqueLibre,
      taille: variant.taille,
      couleur: variant.couleur,
      quantite: payload.quantite,
      prixUnitaire: variant.prixVente,
      montantTotal: totalFC,
      montantPaye: bi.montantEquivFC,
      monnaieRendueFC,
      monnaieRendueUSD,
      montantSaisi: bi.montantSaisi,
      deviseSaisie: bi.deviseSaisie,
      tauxUtilise: bi.tauxUtilise,
      montantEquivFC: totalFC,
      montantEquivUSD: totalUSD,
      factureNumero: meta.numeroFacture,
      numeroFacture: meta.numeroFacture,
      dateKey: meta.dateKey,
      dateString: meta.dateString,
      heureKinshasa: meta.heureKinshasa,
      dateAffichee: meta.dateAffichee,
      dateKinshasa: meta.dateKinshasa,
      clientNom,
      statut: 'VALIDE',
      hash: chain.hash,
      previousHash: chain.previousHash,
      chainIndex: chain.chainIndex,
      source: payload.offlineOpId ? 'OFFLINE' : 'WEB',
      createdBy: session.uid,
      auteurNom: session.displayName,
      createdAtMs: now,
      updatedAtMs: now,
    };

    const facture: Facture = {
      factureId: `fac-${now}-${randomHex(3)}`,
      numero: meta.numeroFacture,
      numeroFacture: meta.numeroFacture,
      posId,
      posNom: pos.nom,
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      typeVente: 'HABILLEMENT',
      venteId,
      articleNom: article.nomArticleLibre,
      variantSku: variant.sku,
      marque: variant.marqueLibre,
      taille: variant.taille,
      couleur: variant.couleur,
      quantite: payload.quantite,
      prixUnitaire: variant.prixVente,
      montantTotal: totalFC,
      montantPaye: bi.montantEquivFC,
      monnaieRendueFC,
      monnaieRendueUSD,
      montantSaisi: bi.montantSaisi,
      deviseSaisie: bi.deviseSaisie,
      tauxUtilise: bi.tauxUtilise,
      montantEquivFC: totalFC,
      montantEquivUSD: totalUSD,
      dateKey: meta.dateKey,
      dateString: meta.dateString,
      heureKinshasa: meta.heureKinshasa,
      dateAffichee: meta.dateAffichee,
      dateKinshasa: meta.dateKinshasa,
      clientNom,
      hash: chain.hash,
      previousHash: chain.previousHash,
      chainIndex: chain.chainIndex,
      source: payload.offlineOpId ? 'OFFLINE' : 'WEB',
      createdBy: session.uid,
      createdAtMs: now,
    };

    if (!store.ventes[posId]) store.ventes[posId] = [];
    if (!store.factures[posId]) store.factures[posId] = [];
    store.ventes[posId].unshift(vente);
    store.factures[posId].unshift(facture);
    if (payload.offlineOpId) store.processedOfflineOpIds[payload.offlineOpId] = true;

    syncRedAlertsForPos(store, posId);
    saveStore(store);

    notifyLiveSalePulse({
      posId,
      posNom: pos.nom,
      amountFC: totalFC,
      label: `${article.nomArticleLibre} (${variant.marqueLibre})`,
      heureKinshasa: meta.heureKinshasa,
      kind: 'SALE',
    });
    broadcastEmpireEvent({
      type: 'NEW_SALE',
      posId,
      posNom: pos.nom,
      amountFC: totalFC,
      deviseSaisie: bi.deviseSaisie,
      label: `${article.nomArticleLibre} (${variant.marqueLibre})`,
      heureKinshasa: meta.heureKinshasa,
    });
    return {vente, facture, article, redAlerts: store.redAlerts};
  },

  async recordVenteService(
    session: UserSession,
    posId: string,
    payload: {
      serviceId: string;
      montantSaisi: number;
      deviseSaisie: CurrencyCode;
      clientNom: string;
      consommablesUtilises: Array<{consommableId: string; quantite: number}>;
      offlineOpId?: string;
    }
  ): Promise<{
    venteService: VenteService;
    facture: Facture;
    consommables: Consommable[];
    redAlerts: StockAlertRed[];
    alerteFraude: AlerteFraudeRecord | null;
  }> {
    requirePosAccess(session, posId);
    const store = loadStore();
    const pos = store.pointsDeVente[posId];
    if (!pos) throw new Error('Point de Vente introuvable.');
    const activeRate = store.tauxChange?.tauxFCpour1USD ?? 0;
    if (!(activeRate > 0)) {
      throw new Error('Taux de change global non configuré par le CEO.');
    }
    const service = store.servicesByPos[posId]?.[payload.serviceId];
    if (!service || !service.actif) {
      throw new Error('Prestation introuvable ou inactive sur ce Salon.');
    }

    const consMap = store.consommablesByPos[posId] || {};
    const resolvedUsed: Array<{record: Consommable; quantite: number}> = [];
    for (const item of payload.consommablesUtilises || []) {
      const cons = consMap[item.consommableId];
      if (!cons || !cons.actif) throw new Error('Consommable introuvable.');
      if (cons.quantiteStockRestante < item.quantite) {
        throw new Error(
          `Stock insuffisant pour ${cons.nom} (${cons.quantiteStockRestante} restant).`
        );
      }
      resolvedUsed.push({record: cons, quantite: item.quantite});
    }

    const now = Date.now();
    const seq = (store.factures[posId]?.length || 0) + 1;
    const meta = getKinshasaInvoiceMetadata(now, pos.reference, seq);

    const consommablesUtilises: ConsommableUtilise[] = resolvedUsed.map(({record, quantite}) => {
      record.quantiteStockRestante = Math.max(
        0,
        roundExactNumber(record.quantiteStockRestante - quantite)
      );
      record.updatedAtMs = now;
      return {
        consommableId: record.id,
        nom: record.nom,
        quantite,
      };
    });

    const bi = computeBiDeviseAmounts(payload.montantSaisi, payload.deviseSaisie, activeRate);
    const clientNom = payload.clientNom.trim() || 'Client Comptoir';
    const chain = await attachSaleHash(store, pos, meta.dateKey, {
      factureNumero: meta.numeroFacture,
      dateAffichee: meta.dateAffichee,
      serviceLabel: service.nomService,
      montantFC: bi.montantEquivFC,
      clientNom,
      now,
    });

    const venteId = `vs-${now}-${randomHex(3)}`;
    const venteService: VenteService = {
      id: venteId,
      posId,
      serviceId: service.id,
      nomService: service.nomService,
      categorie: service.categorie,
      prixStandard: 0,
      montantPaye: bi.montantEquivFC,
      montantSaisi: bi.montantSaisi,
      deviseSaisie: bi.deviseSaisie,
      tauxUtilise: bi.tauxUtilise,
      montantEquivFC: bi.montantEquivFC,
      montantEquivUSD: bi.montantEquivUSD,
      consommablesUtilises,
      factureNumero: meta.numeroFacture,
      numeroFacture: meta.numeroFacture,
      dateKey: meta.dateKey,
      dateString: meta.dateString,
      heureKinshasa: meta.heureKinshasa,
      dateAffichee: meta.dateAffichee,
      dateKinshasa: meta.dateKinshasa,
      clientNom,
      statut: 'VALIDE',
      hash: chain.hash,
      previousHash: chain.previousHash,
      chainIndex: chain.chainIndex,
      source: payload.offlineOpId ? 'OFFLINE' : 'WEB',
      createdBy: session.uid,
      auteurNom: session.displayName,
      gerantEmail: pos.gerantEmail || '',
      createdAtMs: now,
      updatedAtMs: now,
    };

    const facture: Facture = {
      factureId: `fac-${now}-${randomHex(3)}`,
      numero: meta.numeroFacture,
      numeroFacture: meta.numeroFacture,
      posId,
      posNom: pos.nom,
      typeActivite: UNIFIED_ACTIVITY_TYPE,
      typeVente: 'SALON',
      venteId,
      articleNom: service.nomService,
      isServiceSale: true,
      prixStandard: 0,
      montantPaye: bi.montantEquivFC,
      monnaieRendueFC: 0,
      monnaieRendueUSD: 0,
      consommablesUtilises,
      quantite: 1,
      prixUnitaire: bi.montantEquivFC,
      montantTotal: bi.montantEquivFC,
      montantSaisi: bi.montantSaisi,
      deviseSaisie: bi.deviseSaisie,
      tauxUtilise: bi.tauxUtilise,
      montantEquivFC: bi.montantEquivFC,
      montantEquivUSD: bi.montantEquivUSD,
      dateKey: meta.dateKey,
      dateString: meta.dateString,
      heureKinshasa: meta.heureKinshasa,
      dateAffichee: meta.dateAffichee,
      dateKinshasa: meta.dateKinshasa,
      clientNom,
      hash: chain.hash,
      previousHash: chain.previousHash,
      chainIndex: chain.chainIndex,
      source: payload.offlineOpId ? 'OFFLINE' : 'WEB',
      createdBy: session.uid,
      createdAtMs: now,
    };

    const historicalWorkspaceSales = store.ventesServicesByPos[posId] || [];
    const alerteFraude = analyseFraude({
      posId,
      posNom: pos.nom,
      posReference: pos.reference,
      serviceId: service.id,
      service: service.nomService,
      montantSaisi: bi.montantEquivFC,
      gerantId: session.uid,
      gerantNom: session.displayName,
      factureNumero: meta.numeroFacture,
      historicalWorkspaceSales,
    });

    if (!store.ventesServicesByPos[posId]) store.ventesServicesByPos[posId] = [];
    if (!store.factures[posId]) store.factures[posId] = [];
    store.ventesServicesByPos[posId].unshift(venteService);
    store.factures[posId].unshift(facture);
    if (payload.offlineOpId) store.processedOfflineOpIds[payload.offlineOpId] = true;

    syncRedAlertsForPos(store, posId);
    saveStore(store);

    notifyLiveSalePulse({
      posId,
      posNom: pos.nom,
      amountFC: bi.montantEquivFC,
      label: service.nomService,
      heureKinshasa: meta.heureKinshasa,
      kind: 'SALE',
    });
    broadcastEmpireEvent({
      type: 'NEW_SERVICE_SALE',
      posId,
      posNom: pos.nom,
      amountFC: bi.montantEquivFC,
      deviseSaisie: bi.deviseSaisie,
      label: service.nomService,
      heureKinshasa: meta.heureKinshasa,
      alerteFraude,
    });
    if (alerteFraude) {
      broadcastEmpireEvent({
        type: 'NEW_FRAUD_ALERT',
        posId,
        posNom: pos.nom,
        amountFC: bi.montantEquivFC,
        label: service.nomService,
        heureKinshasa: meta.heureKinshasa,
        alerteFraude,
      });
    }

    return {
      venteService,
      facture,
      consommables: resolvedUsed.map((u) => u.record),
      redAlerts: store.redAlerts,
      alerteFraude,
    };
  },

  recordDepense(
    session: UserSession,
    posId: string,
    payload: {
      libelle: string;
      montant: number;
      categorie: ExpenseCategory;
      justificatifUrl?: string;
    }
  ): {depense: Depense} {
    requirePosAccess(session, posId);
    const store = loadStore();
    if (!store.pointsDeVente[posId]) throw new Error('Point de Vente introuvable.');
    const libelle = payload.libelle.trim().slice(0, 180);
    const montant = Number(payload.montant ?? 0);
    if (!libelle || Number.isNaN(montant) || montant <= 0) {
      throw new Error('Libellé, catégorie ou montant invalide.');
    }

    const now = Date.now();
    const depense: Depense = {
      depenseId: `dep-${now}-${randomHex(3)}`,
      posId,
      libelle,
      montant: roundExactNumber(montant),
      categorie: payload.categorie,
      justificatifUrl: (payload.justificatifUrl || '').slice(0, 150000),
      dateKey: getKinshasaDateKey(new Date(now)),
      statut: 'VALIDE',
      source: 'WEB',
      createdBy: session.uid,
      auteurNom: session.displayName,
      createdAtMs: now,
      updatedAtMs: now,
    };
    if (!store.depenses[posId]) store.depenses[posId] = [];
    store.depenses[posId].unshift(depense);
    saveStore(store);
    broadcastEmpireEvent({type: 'NEW_EXPENSE', posId});
    return {depense};
  },

  async replayOfflineOp(session: UserSession, posId: string, op: OfflinePendingOp): Promise<void> {
    if (op.kind === 'VENTE_ARTICLE') {
      await this.recordVenteArticle(session, posId, {
        articleId: String(op.payload.articleId || ''),
        variantSku: String(op.payload.variantSku || ''),
        quantite: Number(op.payload.quantite || 1),
        clientNom: String(op.payload.clientNom || 'Client Comptoir'),
        montantSaisi: Number(op.payload.montantSaisi || op.montantSaisi || op.montantFC),
        deviseSaisie: (op.payload.deviseSaisie as CurrencyCode) || op.deviseSaisie || 'FC',
        offlineOpId: op.opId,
      });
      return;
    }
    if (op.kind === 'VENTE_SERVICE') {
      await this.recordVenteService(session, posId, {
        serviceId: String(op.payload.serviceId || ''),
        montantSaisi: Number(op.payload.montantSaisi || op.montantSaisi || op.montantFC),
        deviseSaisie: (op.payload.deviseSaisie as CurrencyCode) || op.deviseSaisie || 'FC',
        clientNom: String(op.payload.clientNom || 'Client Comptoir'),
        consommablesUtilises: Array.isArray(op.payload.consommablesUtilises)
          ? (op.payload.consommablesUtilises as Array<{consommableId: string; quantite: number}>)
          : [],
        offlineOpId: op.opId,
      });
      return;
    }
    if (op.kind === 'CONSOMMER_CHARGE') {
      const m = op.endpoint.match(/\/consommables\/([^/]+)\/consommer/);
      const consoId = m ? decodeURIComponent(m[1]) : String(op.payload.consommableId || '');
      if (consoId) {
        this.consommerCharge(session, posId, consoId, Number(op.payload.quantite || 1), op.opId);
      }
      return;
    }
    if (op.kind === 'DEPENSE') {
      this.recordDepense(session, posId, {
        libelle: String(op.payload.libelle || op.label),
        montant: Number(op.payload.montant || op.montantFC),
        categorie: (op.payload.categorie as ExpenseCategory) || 'Autre',
        justificatifUrl: typeof op.payload.justificatifUrl === 'string' ? op.payload.justificatifUrl : '',
      });
      return;
    }
    if (op.kind === 'VENTE_CATALOGUE') {
      await this.recordVente(session, posId, {
        articleId: String(op.payload.articleId || ''),
        quantite: Number(op.payload.quantite || 1),
        clientNom: String(op.payload.clientNom || 'Client Comptoir'),
      });
      return;
    }
    if (op.kind === 'ENTREE_STOCK') {
      this.recordEntreeStock(session, posId, {
        articleId: String(op.payload.articleId || ''),
        quantite: Number(op.payload.quantite || 1),
        prixAchatUnitaire: Number(op.payload.prixAchatUnitaire || 0),
      });
    }
  },
};

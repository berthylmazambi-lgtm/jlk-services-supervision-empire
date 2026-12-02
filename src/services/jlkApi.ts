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
  LogCorrection,
  PointDeVente,
  PointageRecord,
  PosQrTokenInfo,
  RapportFiscalRecord,
  SalonServiceCategory,
  ServiceTarifaire,
  StockAlertRed,
  StockItem,
  TauxChangeConfig,
  UserSession,
  Vente,
  VenteService,
  WhatsAppNotificationRecord,
} from '../types/jlk';
import {clientEmpireStore, subscribeEmpireSync} from './localEmpireStore';
import {
  cacheWorkspaceSnapshot,
  enqueueOfflineOperation,
  flushOfflineQueue,
  loadCachedWorkspaceSnapshot,
} from './offlineDb';

const LOCKED_POS_KEY = 'jlk_locked_pos_meta';

export {subscribeEmpireSync};

export interface LockedPosMeta {
  posId: string;
  nom: string;
  typeActivite: ActivityType;
  adresse: string;
  reference: string;
  gerantUsername: string;
  lat?: number;
  lng?: number;
  googleMapsUrl?: string;
}

export function getLockedPosMeta(): LockedPosMeta | null {
  try {
    const raw = localStorage.getItem(LOCKED_POS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LockedPosMeta;
    if (!parsed.posId || !parsed.typeActivite) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function setLockedPosMeta(meta: LockedPosMeta): void {
  localStorage.setItem(LOCKED_POS_KEY, JSON.stringify(meta));
}

export function saveWorkspaceCache<T>(posId: string, key: string, data: T): void {
  try {
    localStorage.setItem(`jlk_ws_${posId}_${key}`, JSON.stringify(data));
  } catch {
    // Storage quota fallback
  }
}

export function loadWorkspaceCache<T>(posId: string, key: string): T | null {
  try {
    const raw = localStorage.getItem(`jlk_ws_${posId}_${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export interface CeoOverviewResponse {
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
  alertesFraude?: AlerteFraudeRecord[];
  rapportsFiscaux?: RapportFiscalRecord[];
  averages7dByPos?: Record<string, number>;
  hourlyCurve24h?: Array<{hour: string; caFC: number; totalFC?: number}>;
}

export interface PosWorkspaceResponse {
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

export const jlkApi = {
  async loginGerant(params: {
    username: string;
    password: string;
    posId?: string;
  }): Promise<{session: UserSession; pos: PointDeVente}> {
    return clientEmpireStore.loginGerant(params);
  },

  async fetchTauxChange(session: UserSession): Promise<{tauxChange: TauxChangeConfig | null}> {
    return clientEmpireStore.fetchTauxChange(session);
  },

  async updateTauxChange(
    session: UserSession,
    tauxFCpour1USD: number
  ): Promise<{tauxChange: TauxChangeConfig}> {
    return clientEmpireStore.updateTauxChange(session, tauxFCpour1USD);
  },

  async fetchCeoOverview(session: UserSession, dateKey?: string): Promise<CeoOverviewResponse> {
    const data = clientEmpireStore.fetchCeoOverview(session, dateKey);
    saveWorkspaceCache('CEO_GLOBAL', `overview_${data.selectedDateKey}`, data);
    return data;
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
  ): Promise<{pos: PointDeVente; qrInfo?: PosQrTokenInfo; agents?: AgentPOS[]}> {
    return clientEmpireStore.savePos(session, payload);
  },

  async updatePosGps(
    session: UserSession,
    posId: string,
    payload: {lat: number; lng: number; gpsAccuracy?: number}
  ): Promise<{pos: PointDeVente; googleMapsUrl: string}> {
    return clientEmpireStore.updatePosGps(session, posId, payload);
  },

  async resetGerantPassword(
    session: UserSession,
    posId: string,
    newPassword: string
  ): Promise<{updated: boolean}> {
    return clientEmpireStore.resetGerantPassword(session, posId, newPassword);
  },

  async saveCatalogueArticle(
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
  ): Promise<{article: CatalogueArticle}> {
    return clientEmpireStore.saveCatalogueArticle(session, payload);
  },

  async savePosArticle(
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
  ): Promise<{article: ArticleLibrePOS; redAlerts: StockAlertRed[]}> {
    return clientEmpireStore.savePosArticle(session, posId, payload);
  },

  async archivePosArticle(
    session: UserSession,
    posId: string,
    articleId: string
  ): Promise<{archived: boolean}> {
    return clientEmpireStore.archivePosArticle(session, posId, articleId);
  },

  async savePosServiceTarifaire(
    session: UserSession,
    posId: string,
    payload: {
      id?: string;
      categorie: SalonServiceCategory;
      nomService: string;
      prixStandard?: number;
      actif?: boolean;
    }
  ): Promise<{service: ServiceTarifaire}> {
    return clientEmpireStore.savePosServiceTarifaire(session, posId, payload);
  },

  async seedDefaultSalonServices(
    session: UserSession,
    posId: string
  ): Promise<{services: ServiceTarifaire[]}> {
    return clientEmpireStore.seedDefaultSalonServices(session, posId);
  },

  async savePosConsommable(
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
      estPourVente?: boolean;
      prixVente?: number;
      actif?: boolean;
    }
  ): Promise<{consommable: Consommable; redAlerts: StockAlertRed[]}> {
    return clientEmpireStore.savePosConsommable(session, posId, payload);
  },

  async consommerCharge(
    session: UserSession,
    posId: string,
    _pos: PointDeVente,
    consommable: Consommable,
    quantite = 1
  ): Promise<{
    consommable: Consommable;
    redAlerts?: StockAlertRed[];
    whatsappAlert?: {
      triggered: boolean;
      destinataire: string;
      message: string;
      waMeUrl: string;
    };
    queuedOffline?: boolean;
  }> {
    const res = clientEmpireStore.consommerCharge(session, posId, consommable.id, quantite);
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const now = Date.now();
      await enqueueOfflineOperation({
        opId: `op-${now}-${Math.random().toString(36).slice(2, 7)}`,
        posId,
        kind: 'CONSOMMER_CHARGE',
        endpoint: `local://pos/${encodeURIComponent(posId)}/consommables/${encodeURIComponent(
          consommable.id
        )}/consommer`,
        payload: {consommableId: consommable.id, quantite},
        label: `Charge -${quantite} ${consommable.nom}`,
        montantFC: 0,
        createdAtMs: now,
      });
    }
    return res;
  },

  async ackRedAlert(session: UserSession, alertId: string): Promise<{acknowledged: boolean}> {
    return clientEmpireStore.ackRedAlert(session, alertId);
  },

  async savePosAgent(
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
  ): Promise<{agent: AgentPOS}> {
    return clientEmpireStore.savePosAgent(session, posId, payload);
  },

  async archivePosAgent(
    session: UserSession,
    posId: string,
    agentId: string
  ): Promise<{archived: boolean}> {
    return clientEmpireStore.archivePosAgent(session, posId, agentId);
  },

  async getPosQrToken(session: UserSession, posId: string): Promise<{qrInfo: PosQrTokenInfo}> {
    return clientEmpireStore.getPosQrToken(session, posId);
  },

  async regeneratePosQrToken(
    session: UserSession,
    posId: string
  ): Promise<{qrInfo: PosQrTokenInfo}> {
    return clientEmpireStore.regeneratePosQrToken(session, posId);
  },

  async fetchCeoPointages(
    session: UserSession,
    filters?: {posId?: string; agentId?: string; dateKey?: string; monthKey?: string}
  ): Promise<{pointages: PointageRecord[]; notificationsWhatsApp: WhatsAppNotificationRecord[]}> {
    return clientEmpireStore.fetchCeoPointages(session, filters);
  },

  async fetchPublicPointageInfo(
    posId: string,
    qrToken: string
  ): Promise<{
    pos: {
      posId: string;
      nom: string;
      reference: string;
      adresse: string;
      lat?: number;
      lng?: number;
      googleMapsUrl?: string;
    };
    agents: Array<{id: string; posId: string; nomComplet: string; fonction: string}>;
    serverTimestampMs?: number;
    serverKinshasaTime?: string;
  }> {
    return clientEmpireStore.fetchPublicPointageInfo(posId, qrToken);
  },

  async submitPublicPointage(
    posId: string,
    payload: {qrToken: string; agentId: string; lat: number; lng: number; accuracy?: number}
  ): Promise<{
    pointage: PointageRecord;
    notificationWhatsApp: WhatsAppNotificationRecord;
    messagePointage: string;
    waMeUrl: string;
  }> {
    return clientEmpireStore.submitPublicPointage(posId, payload);
  },

  async generateInvite(
    session: UserSession,
    posId: string,
    options?: {forceRegenerate?: boolean; ceoPin?: string}
  ): Promise<{invitation: Invitation; alreadyExists?: boolean}> {
    return clientEmpireStore.generateInvite(session, posId, options);
  },

  async revokeInvite(session: UserSession, inviteId: string): Promise<{revoked: boolean}> {
    return clientEmpireStore.revokeInvite(session, inviteId);
  },

  async verifyInvite(
    token: string,
    posId?: string
  ): Promise<{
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
  }> {
    return clientEmpireStore.verifyInvite(token, posId);
  },

  async consumeInvite(token: string): Promise<{consumed: boolean}> {
    return clientEmpireStore.consumeInvite(token);
  },

  async applyCorrection(
    session: UserSession,
    payload: {
      posId: string;
      cibleCollection: 'ventes' | 'depenses' | 'ventesServices';
      cibleId: string;
      nouveauMontant: number;
      statut: 'CORRIGE' | 'ANNULE';
      raison: string;
    }
  ): Promise<{log: LogCorrection}> {
    return clientEmpireStore.applyCorrection(session, payload);
  },

  async triggerRollover(session: UserSession, dateKey?: string): Promise<{rolledOverDateKey: string}> {
    return clientEmpireStore.triggerRollover(session, dateKey);
  },

  async fetchPosWorkspace(
    session: UserSession,
    posId: string,
    dateKey?: string
  ): Promise<PosWorkspaceResponse> {
    try {
      const data = clientEmpireStore.fetchPosWorkspace(session, posId, dateKey);
      saveWorkspaceCache(posId, 'workspace', data);
      await cacheWorkspaceSnapshot(posId, data);
      return data;
    } catch (err) {
      const cachedDexie = await loadCachedWorkspaceSnapshot<PosWorkspaceResponse>(posId);
      if (cachedDexie) return cachedDexie;
      const cachedLocal = loadWorkspaceCache<PosWorkspaceResponse>(posId, 'workspace');
      if (cachedLocal) return cachedLocal;
      throw err;
    }
  },

  async recordEntreeStock(
    session: UserSession,
    posId: string,
    payload: {articleId: string; quantite: number; prixAchatUnitaire: number}
  ): Promise<{entree: EntreeStock; stock: StockItem}> {
    return clientEmpireStore.recordEntreeStock(session, posId, payload);
  },

  async recordVente(
    session: UserSession,
    posId: string,
    payload: {articleId: string; quantite: number; clientNom: string}
  ): Promise<{vente: Vente; facture: Facture; stock?: StockItem}> {
    return clientEmpireStore.recordVente(session, posId, payload);
  },

  async recordVenteArticle(
    session: UserSession,
    posId: string,
    _pos: PointDeVente,
    article: ArticleLibrePOS,
    variant: ArticleVariant,
    payload: {
      quantite: number;
      clientNom: string;
      montantSaisi: number;
      deviseSaisie: CurrencyCode;
      tauxUtilise: number;
    }
  ): Promise<{
    vente: Vente;
    facture: Facture;
    article?: ArticleLibrePOS;
    redAlerts?: StockAlertRed[];
    queuedOffline?: boolean;
  }> {
    const res = await clientEmpireStore.recordVenteArticle(session, posId, {
      articleId: article.id,
      variantSku: variant.sku,
      quantite: payload.quantite,
      clientNom: payload.clientNom || 'Client Comptoir',
      montantSaisi: payload.montantSaisi,
      deviseSaisie: payload.deviseSaisie,
    });
    return res;
  },

  async recordVenteService(
    session: UserSession,
    posId: string,
    _pos: PointDeVente,
    service: ServiceTarifaire,
    payload: {
      montantSaisi: number;
      deviseSaisie: CurrencyCode;
      tauxUtilise: number;
      clientNom: string;
      consommablesUtilises: ConsommableUtilise[];
    }
  ): Promise<{
    venteService: VenteService;
    facture: Facture;
    consommables?: Consommable[];
    redAlerts?: StockAlertRed[];
    alerteFraude?: AlerteFraudeRecord | null;
    queuedOffline?: boolean;
  }> {
    const res = await clientEmpireStore.recordVenteService(session, posId, {
      serviceId: service.id,
      montantSaisi: payload.montantSaisi,
      deviseSaisie: payload.deviseSaisie,
      clientNom: payload.clientNom || 'Client Comptoir',
      consommablesUtilises: payload.consommablesUtilises.map((c) => ({
        consommableId: c.consommableId,
        quantite: c.quantite,
      })),
    });
    return res;
  },

  async recordDepense(
    session: UserSession,
    posId: string,
    payload: {
      libelle: string;
      montant: number;
      categorie: ExpenseCategory;
      justificatifUrl?: string;
    }
  ): Promise<{depense?: Depense; queuedOffline?: boolean}> {
    return clientEmpireStore.recordDepense(session, posId, payload);
  },

  async syncOfflineQueueForPos(
    session: UserSession,
    posId: string
  ): Promise<{synced: number; failed: number; remaining: number}> {
    return flushOfflineQueue(posId, (op) => clientEmpireStore.replayOfflineOp(session, posId, op));
  },
};

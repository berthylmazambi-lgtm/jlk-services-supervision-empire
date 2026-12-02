import React, {useCallback, useEffect, useMemo, useState} from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BellRing,
  Building2,
  Calendar,
  Check,
  Clock,
  Coins,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  History,
  KeyRound,
  Layers,
  Link2,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  Package,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Scissors,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {usePermanentLogoEsthetique} from '../hooks/usePermanentImage';
import {usePWAInstall} from '../hooks/usePWAInstall';
import {
  ensureEntrepriseAndCeoProfile,
  subscribeCeoFirestoreChanges,
  syncAgentToFirestore,
  syncAlerteFraudeToFirestore,
  syncArticleLibreToFirestore,
  syncCatalogueToFirestore,
  syncConsommableToFirestore,
  syncInvitationToFirestore,
  syncPointageToFirestore,
  syncPosToFirestore,
  syncRapportFiscalToFirestore,
  syncServiceTarifaireToFirestore,
  syncWhatsAppNotificationToFirestore,
} from '../services/firestoreSync';
import {
  CeoOverviewResponse,
  jlkApi,
  loadWorkspaceCache,
  subscribeEmpireSync,
} from '../services/jlkApi';
import {
  AGENT_FONCTIONS,
  ActivityType,
  AgentCreateSchema,
  AgentFonction,
  AgentPOS,
  AlerteFraudeRecord,
  ArticleLibreCreateSchema,
  ArticleLibrePOS,
  ArticleVariant,
  BlockchainVerifyResult,
  CONSUMABLE_BRAND_PRESETS,
  CONSUMABLE_UNITS,
  CatalogueArticle,
  Consommable,
  ConsommableCreateSchema,
  HABILLEMENT_CATEGORY_SUGGESTIONS,
  HABILLEMENT_QUICK_EXAMPLES,
  Invitation,
  JLK_BRAND,
  JLK_CEO_CODE,
  PointDeVente,
  PointDeVenteCreateSchema,
  PointageRecord,
  PosQrTokenInfo,
  RapportFiscalRecord,
  SALON_GRILLE_PRESETS,
  SALON_SERVICE_CATEGORIES,
  SalonServiceCategory,
  ServiceTarifaire,
  ServiceTarifaireCreateSchema,
  TauxChangeConfig,
  UNIFIED_ACTIVITY_LABEL,
  UNIFIED_ACTIVITY_TYPE,
  UserSession,
  WHATSAPP_CEO_NUMBER,
  WHATSAPP_CEO_WA_DIGITS,
  formatActivityLabel,
  generateConsumableId,
  generateVariantSku,
  roundExactNumber,
  roundUsd2,
  sanitizeId,
} from '../types/jlk';
import {
  formatCurrencyFC,
  formatCurrencyUSD,
  formatDualCurrency,
  getKinshasaDateKey,
  getKinshasaDateTimeDisplay,
  getKinshasaTimeDisplay,
} from '../utils/kinshasaTime';
import {buildGoogleMapsUrl, requestBrowserGps} from '../utils/gps';
import {generateFiscalReportPdf} from '../utils/pdfFiscalReport';
import {
  PermanentGerantLinkRecord,
  checkMidnightReset,
  compressBlobToMax800Base64,
  generateCeoSecureLink,
  getActivePermanentLinkForPos,
  getOrCreatePermanentGerantLink,
  loadSavedCeoSecureLink,
  readPermanentGerantLinksDb,
  saveDailyCaSnapshot,
  savePermanentImage,
  syncPosAndGerantsToLocalDb,
} from '../utils/permanentStorage';
import {
  JLK_BLOCKCHAIN_LEDGER_KEY,
  JLK_CLIENT_SMS_OPS_KEY,
  JLK_FISCAL_REPORTS_KEY,
  JLK_FRAUDE_ALERTS_KEY,
  JLK_LAST_SALE_PULSE_KEY,
  checkEndOfMonthFiscalAutoClient,
  generateFiscalReportClient,
  readBlockchainLedgerDb,
  readClientFraudeAlerts,
  readClientFiscalReports,
  readClientSmsOps,
  resolveClientFraudeAlert,
  verifyBlockchainClient,
} from '../utils/clientInnovations';
import {CeoBloombergMap, LivePushToast, PosHeatmapMetric} from './CeoBloombergMap';
import {CeoQuickContactActions} from './CeoQuickContactActions';

interface CeoDashboardProps {
  session: UserSession;
  isOnline: boolean;
  tauxChange: TauxChangeConfig | null;
  tauxRate: number;
  savingRate: boolean;
  onSaveTauxChange: (nouveauTaux: number) => Promise<TauxChangeConfig>;
  onRefreshTauxChange: () => Promise<void>;
  onInspectPos: (posId: string) => void;
  onSoftLock: () => void;
  onSignOut: () => void;
}

type CeoTab =
  | 'supervision'
  | 'pos'
  | 'catalogue'
  | 'pointages'
  | 'fraudes'
  | 'integrite'
  | 'historique';
type SalonConfigSubTab = 'services' | 'articles_consommables' | 'equipe_qr';

interface EditableVariantRow {
  sku: string;
  marqueLibre: string;
  taille: string;
  couleur: string;
  prixAchat: string;
  prixVente: string;
  quantiteStockInitiale: string;
  quantiteStockRestante?: number;
  codeBarre: string;
}

const createEmptyVariantRow = (): EditableVariantRow => ({
  sku: '',
  marqueLibre: '',
  taille: '',
  couleur: '',
  prixAchat: '0',
  prixVente: '',
  quantiteStockInitiale: '10',
  codeBarre: '',
});

export const CeoDashboard: React.FC<CeoDashboardProps> = ({
  session,
  isOnline,
  tauxChange,
  tauxRate,
  savingRate,
  onSaveTauxChange,
  onRefreshTauxChange,
  onInspectPos,
  onSoftLock,
  onSignOut,
}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const permanentLogo = usePermanentLogoEsthetique();
  const [activeTab, setActiveTab] = useState<CeoTab>('supervision');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getKinshasaDateKey());
  const [filterPosId, setFilterPosId] = useState<string>('ALL');

  const [overview, setOverview] = useState<CeoOverviewResponse | null>(() =>
    loadWorkspaceCache<CeoOverviewResponse>('CEO_GLOBAL', `overview_${getKinshasaDateKey()}`)
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [kinshasaTime, setKinshasaTime] = useState(() => getKinshasaTimeDisplay());
  const [showInstallModal, setShowInstallModal] = useState(false);

  // V4.2 Global Exchange Rate Editor State
  const [rateEditOpen, setRateEditOpen] = useState(false);
  const [rateInput, setRateInput] = useState('');
  const [showRateHistory, setShowRateHistory] = useState(false);

  // Create/Edit POS State (V6.2 Unified Multi-Activity)
  const [posFormOpen, setPosFormOpen] = useState(false);
  const [posNom, setPosNom] = useState('');
  const [posType, setPosType] = useState<ActivityType>(UNIFIED_ACTIVITY_TYPE);
  const [posAdresse, setPosAdresse] = useState('');
  const [posRef, setPosRef] = useState('JLK-EMPIRE-LEMBA-001');
  const [posTel, setPosTel] = useState('+243 897 094 806');
  const [posPhoto, setPosPhoto] = useState('');
  const [uploadingPosPhoto, setUploadingPosPhoto] = useState(false);
  const [posUsername, setPosUsername] = useState('');
  const [posEmail, setPosEmail] = useState('');
  const [posPassword, setPosPassword] = useState('');
  const [posFormError, setPosFormError] = useState<string | null>(null);
  const [posFieldErrors, setPosFieldErrors] = useState<Record<string, string>>({});
  const [savingPos, setSavingPos] = useState(false);
  const [posLatInput, setPosLatInput] = useState('');
  const [posLngInput, setPosLngInput] = useState('');
  const [posGpsAccuracy, setPosGpsAccuracy] = useState<number | undefined>(undefined);
  const [capturingFormGps, setCapturingFormGps] = useState(false);
  const [updatingPosGpsId, setUpdatingPosGpsId] = useState<string | null>(null);

  // Reset Password Modal
  const [resetPosTarget, setResetPosTarget] = useState<PointDeVente | null>(null);
  const [newGerantPwd, setNewGerantPwd] = useState('');

  // Permanent 10-Year Gérant Links & CEO Secure Link State
  const [permanentLinksDb, setPermanentLinksDb] = useState<
    Record<string, PermanentGerantLinkRecord>
  >(() => readPermanentGerantLinksDb());
  const [activePermanentModal, setActivePermanentModal] = useState<{
    pos: PointDeVente;
    record: PermanentGerantLinkRecord;
    alreadyExists: boolean;
  } | null>(null);
  const [regenModalTarget, setRegenModalTarget] = useState<PointDeVente | null>(null);
  const [regenPinInput, setRegenPinInput] = useState('');
  const [regenError, setRegenError] = useState<string | null>(null);
  const [regeneratingLink, setRegeneratingLink] = useState(false);
  const [ceoInstallLink, setCeoInstallLink] = useState<{
    token: string;
    lien: string;
    createdAtMs: number;
  } | null>(() => loadSavedCeoSecureLink());
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Per-POS Catalogue Configuration Target
  const [configPosId, setConfigPosId] = useState<string>('');
  const [salonConfigSubTab, setSalonConfigSubTab] = useState<SalonConfigSubTab>('services');
  const [showMasterLegacy, setShowMasterLegacy] = useState(false);

  // Free-Form Article + Variant Matrix State (Habillement)
  const [artEditId, setArtEditId] = useState<string | undefined>(undefined);
  const [artNomLibre, setArtNomLibre] = useState('');
  const [artCategorie, setArtCategorie] = useState('Vêtements Femmes');
  const [artDescription, setArtDescription] = useState('');
  const [artPhotoUrl, setArtPhotoUrl] = useState('');
  const [artSeuil, setArtSeuil] = useState('3');
  const [artVariants, setArtVariants] = useState<EditableVariantRow[]>([createEmptyVariantRow()]);
  const [savingArtPos, setSavingArtPos] = useState(false);

  // V6.2 Salon Grille Services (SANS prix fixe)
  const [svcEditId, setSvcEditId] = useState<string | undefined>(undefined);
  const [svcCategorie, setSvcCategorie] = useState<SalonServiceCategory>('HOMME/MASCULIN');
  const [svcNom, setSvcNom] = useState('');
  const [savingSvc, setSavingSvc] = useState(false);
  const [seedingServices, setSeedingServices] = useState(false);

  // V6.2 Salon Consumables / Unit Charges with Brands (NEVER sold)
  const [conEditId, setConEditId] = useState<string | undefined>(undefined);
  const [conNomGenerique, setConNomGenerique] = useState('Champion');
  const [conMarque, setConMarque] = useState('Classic');
  const [conUnite, setConUnite] = useState('boîte');
  const [conDateEntree, setConDateEntree] = useState(() => getKinshasaDateKey());
  const [conStockInit, setConStockInit] = useState('20');
  const [conSeuil, setConSeuil] = useState('3');
  const [savingCon, setSavingCon] = useState(false);

  // Legacy Master Catalogue Form State (preserved under toggle)
  const [catEditId, setCatEditId] = useState<string | undefined>(undefined);
  const [catNom, setCatNom] = useState('');
  const [catCategory, setCatCategory] = useState('Coiffure Homme');
  const [catType, setCatType] = useState<ActivityType>(UNIFIED_ACTIVITY_TYPE);
  const [catPrice, setCatPrice] = useState('0');
  const [catAlert, setCatAlert] = useState('5');
  const [catUnit, setCatUnit] = useState('Prestation');
  const [catIsService, setCatIsService] = useState(true);
  const [savingCat, setSavingCat] = useState(false);

  // V5.0 Team Agents & QR Attendance State
  const [agentNom, setAgentNom] = useState('');
  const [agentFonction, setAgentFonction] = useState<AgentFonction>('Coiffeur');
  const [agentTel, setAgentTel] = useState('+243 ');
  const [agentPhoto, setAgentPhoto] = useState('');
  const [savingAgent, setSavingAgent] = useState(false);
  const [qrInfo, setQrInfo] = useState<PosQrTokenInfo | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [regeneratingQr, setRegeneratingQr] = useState(false);
  const [copiedQrUrl, setCopiedQrUrl] = useState(false);

  // V5.0 Pointages Temps Réel Filters
  const [pointagePosFilter, setPointagePosFilter] = useState<string>('ALL');
  const [pointageAgentFilter, setPointageAgentFilter] = useState<string>('ALL');
  const [pointageDateFilter, setPointageDateFilter] = useState<string>(() => getKinshasaDateKey());
  const [pointageMonthFilter, setPointageMonthFilter] = useState<string>(() =>
    getKinshasaDateKey().slice(0, 7)
  );

  // PARTIE 3/3: Bloomberg Heatmap SSE Pulses, Blockchain Integrity, IA Fraude & Fiscal Reports
  const [pulsingPosSales, setPulsingPosSales] = useState<
    Record<string, {amountFC: number; label: string; heureKinshasa: string; ts: number}>
  >({});
  const [livePushFeed, setLivePushFeed] = useState<LivePushToast[]>([]);
  const [blockchainResult, setBlockchainResult] = useState<BlockchainVerifyResult | null>(null);
  const [verifyingChain, setVerifyingChain] = useState(false);
  const [resolvingFraudeId, setResolvingFraudeId] = useState<string | null>(null);
  const [generatingFiscal, setGeneratingFiscal] = useState(false);
  const [fiscalMonthInput, setFiscalMonthInput] = useState(() =>
    getKinshasaDateKey().slice(0, 7)
  );
  const [clientInnovTick, setClientInnovTick] = useState(0);
  const [certQrModal, setCertQrModal] = useState<{
    title: string;
    subtitle: string;
    hash: string;
    previousHash?: string;
    qrDataUrl: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await jlkApi.fetchCeoOverview(session, selectedDateKey);
      setOverview(data);
      syncPosAndGerantsToLocalDb(data.pointsDeVente || []);
      checkMidnightReset();
      setPermanentLinksDb(readPermanentGerantLinksDb());
      setErrorMsg(null);
    } catch (err) {
      if (!overview) {
        setErrorMsg(err instanceof Error ? err.message : 'Erreur chargement supervision CEO');
      }
    } finally {
      setLoading(false);
    }
  }, [session, selectedDateKey, overview]);

  useEffect(() => {
    void ensureEntrepriseAndCeoProfile(session).catch(() => {});
    void loadOverview();
  }, [selectedDateKey]);

  useEffect(() => {
    const clockId = window.setInterval(() => setKinshasaTime(getKinshasaTimeDisplay()), 1000);
    return () => window.clearInterval(clockId);
  }, []);

  // Auto-select first POS for V4.1 catalogue configuration when list loads
  useEffect(() => {
    const allPos = overview?.pointsDeVente || [];
    if (allPos.length > 0 && (!configPosId || !allPos.some((p) => p.posId === configPosId))) {
      setConfigPosId(allPos[0].posId);
    }
  }, [overview?.pointsDeVente, configPosId]);

  // Real-time BroadcastChannel + Firestore Listeners (100% static client-side)
  useEffect(() => {
    const unsubFirestore = subscribeCeoFirestoreChanges(() => {
      void loadOverview();
    });

    const unsubSync = subscribeEmpireSync('CEO', (msg) => {
      const targetPosId = msg.posId && msg.posId !== 'ALL' ? msg.posId : '';
      const matchedPosNom =
        msg.posNom ||
        (overview?.pointsDeVente || []).find((p) => p.posId === targetPosId)?.nom ||
        targetPosId ||
        'POS';

      if (
        (msg.type === 'NEW_SALE' ||
          msg.type === 'NEW_SERVICE_SALE' ||
          msg.type === 'NEW_SMS_OPERATION') &&
        targetPosId &&
        typeof msg.amountFC === 'number' &&
        msg.amountFC > 0
      ) {
        const flashTs = Date.now();
        setPulsingPosSales((prev) => ({
          ...prev,
          [targetPosId]: {
            amountFC: msg.amountFC || 0,
            label: msg.label || 'Vente',
            heureKinshasa: msg.heureKinshasa || '',
            ts: flashTs,
          },
        }));
        window.setTimeout(() => {
          setPulsingPosSales((prev) => {
            if (prev[targetPosId]?.ts !== flashTs) return prev;
            const copy = {...prev};
            delete copy[targetPosId];
            return copy;
          });
        }, 2200);

        const pushText = `${matchedPosNom} vient de vendre ${formatCurrencyFC(
          msg.amountFC
        )}${msg.label ? ` (${msg.label})` : ''}`;
        setToastMsg(pushText);
        setLivePushFeed((prev) =>
          [
            {
              id: `ev-${flashTs}-${Math.random().toString(36).slice(2, 6)}`,
              posId: targetPosId,
              posNom: matchedPosNom,
              text: pushText,
              kind: (msg.type === 'NEW_SMS_OPERATION' ? 'SMS' : 'SALE') as 'SMS' | 'SALE',
              ts: flashTs,
            },
            ...prev,
          ].slice(0, 15)
        );
      }

      if (msg.alerteFraude) {
        const af = msg.alerteFraude;
        void syncAlerteFraudeToFirestore(af).catch(() => {});
        const alertText = `ANOMALIE PRIX ${af.posReference} : ${af.service} à ${formatCurrencyFC(
          af.montantSaisi
        )} (Moy 7j : ${formatCurrencyFC(af.moyenne7j)})`;
        setToastMsg(alertText);
        setLivePushFeed((prev) =>
          [
            {
              id: `fr-${af.alerteId}`,
              posId: af.posId,
              posNom: af.posNom,
              text: alertText,
              kind: 'FRAUD' as const,
              ts: Date.now(),
            },
            ...prev,
          ].slice(0, 15)
        );
      }

      if (msg.type === 'NEW_POINTAGE' && msg.pointage) {
        const p = msg.pointage;
        const text = `Pointage ${p.statut} : ${p.agentNom} (${p.fonction}) à ${p.heureKinshasa} — ${p.posNom}`;
        setToastMsg(text);
        setLivePushFeed((prev) =>
          [
            {
              id: `pt-${p.id}`,
              posId: p.posId,
              posNom: p.posNom,
              text,
              kind: 'POINTAGE' as const,
              ts: Date.now(),
            },
            ...prev,
          ].slice(0, 15)
        );
        void syncPointageToFirestore(p).catch(() => {});
        if (msg.notificationWhatsApp) {
          void syncWhatsAppNotificationToFirestore(msg.notificationWhatsApp).catch(() => {});
        }
      }

      void loadOverview();
      void onRefreshTauxChange();
    });

    return () => {
      unsubSync();
      unsubFirestore();
    };
  }, [session, onRefreshTauxChange]);

  // 100% Client-JS Live Listeners (2s Bloomberg flash, IA Fraude WhatsApp simulation, SMS cross-tab, Month-end 23:59 Fiscal)
  useEffect(() => {
    const triggerPosFlash = (payload: {
      posId?: string;
      posNom?: string;
      amountFC?: number;
      label?: string;
      heureKinshasa?: string;
      kind?: 'SALE' | 'SMS';
    }) => {
      if (!payload.posId || typeof payload.amountFC !== 'number') return;
      const pid = payload.posId;
      const flashTs = Date.now();
      setPulsingPosSales((prev) => ({
        ...prev,
        [pid]: {
          amountFC: payload.amountFC || 0,
          label: payload.label || 'Vente',
          heureKinshasa: payload.heureKinshasa || getKinshasaTimeDisplay(),
          ts: flashTs,
        },
      }));
      window.setTimeout(() => {
        setPulsingPosSales((prev) => {
          if (prev[pid]?.ts !== flashTs) return prev;
          const copy = {...prev};
          delete copy[pid];
          return copy;
        });
      }, 2000);

      const pushText = `${payload.posNom || pid} vient de vendre ${formatCurrencyFC(
        payload.amountFC
      )}${payload.label ? ` (${payload.label})` : ''}`;
      setToastMsg(pushText);
      setLivePushFeed((prev) =>
        [
          {
            id: `js-${flashTs}-${Math.random().toString(36).slice(2, 6)}`,
            posId: pid,
            posNom: payload.posNom || pid,
            text: pushText,
            kind: (payload.kind === 'SMS' ? 'SMS' : 'SALE') as 'SMS' | 'SALE',
            ts: flashTs,
          },
          ...prev,
        ].slice(0, 15)
      );
      setClientInnovTick((t) => t + 1);
    };

    const handleSaleEvent = (ev: Event) => {
      const detail = (ev as CustomEvent).detail || {};
      triggerPosFlash(detail);
    };

    const handleFraudeEvent = (ev: Event) => {
      const af = (ev as CustomEvent<AlerteFraudeRecord>).detail;
      if (!af) return;
      const alertText = `🚨 ANOMALIE PRIX ${af.posId} ${af.service} (${formatCurrencyFC(
        af.moyenne7j
      )} -> ${formatCurrencyFC(af.montantSaisi)})`;
      setToastMsg(alertText);
      setLivePushFeed((prev) =>
        [
          {
            id: `fr-js-${af.alerteId}`,
            posId: af.posId,
            posNom: af.posNom,
            text: alertText,
            kind: 'FRAUD' as const,
            ts: Date.now(),
          },
          ...prev,
        ].slice(0, 15)
      );
      setClientInnovTick((t) => t + 1);
    };

    const handleStorage = (ev: StorageEvent) => {
      if (
        ev.key === JLK_BLOCKCHAIN_LEDGER_KEY ||
        ev.key === JLK_FRAUDE_ALERTS_KEY ||
        ev.key === JLK_CLIENT_SMS_OPS_KEY ||
        ev.key === JLK_FISCAL_REPORTS_KEY
      ) {
        setClientInnovTick((t) => t + 1);
      }
      if (ev.key === JLK_LAST_SALE_PULSE_KEY && ev.newValue) {
        try {
          triggerPosFlash(JSON.parse(ev.newValue));
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('jlk:sale-recorded', handleSaleEvent);
    window.addEventListener('jlk:fraude-alert', handleFraudeEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('jlk:sale-recorded', handleSaleEvent);
      window.removeEventListener('jlk:fraude-alert', handleFraudeEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const activeTauxConfig = tauxChange ?? overview?.tauxChange ?? null;
  const effectiveRate =
    tauxRate > 0 ? tauxRate : activeTauxConfig?.tauxFCpour1USD || 0;

  useEffect(() => {
    if (effectiveRate > 0 && !rateEditOpen) {
      setRateInput(String(effectiveRate));
    }
  }, [effectiveRate, rateEditOpen]);

  const handleUpdateGlobalRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(rateInput);
    if (!Number.isFinite(val) || val <= 0) {
      setErrorMsg('Le taux de change doit être strictement supérieur à 0 FC.');
      return;
    }
    setErrorMsg(null);
    try {
      const updated = await onSaveTauxChange(val);
      setRateEditOpen(false);
      setToastMsg(
        `Taux global mis à jour : 1 USD = ${formatCurrencyFC(updated.tauxFCpour1USD)}. Toutes les caisses sont synchronisées.`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour taux global');
    }
  };

  const posList = useMemo(() => {
    const all = overview?.pointsDeVente || [];
    return all.filter((p) => (filterPosId !== 'ALL' && p.posId !== filterPosId ? false : true));
  }, [overview?.pointsDeVente, filterPosId]);

  const selectedConfigPos = useMemo(
    () => (overview?.pointsDeVente || []).find((p) => p.posId === configPosId) || null,
    [overview?.pointsDeVente, configPosId]
  );

  // V5.0 Load & render QR Code PNG data URL for selectedConfigPos
  useEffect(() => {
    let active = true;
    if (!selectedConfigPos) {
      setQrInfo(null);
      setQrDataUrl('');
      return;
    }
    const cached = overview?.qrTokensByPos?.[selectedConfigPos.posId] || null;
    const renderQr = async (info: PosQrTokenInfo) => {
      try {
        const dataUrl = await QRCode.toDataURL(info.qrUrl, {
          width: 560,
          margin: 2,
          errorCorrectionLevel: 'H',
          color: {dark: '#0A0A0A', light: '#FAF7F2'},
        });
        if (active) {
          setQrInfo(info);
          setQrDataUrl(dataUrl);
        }
      } catch {
        if (active) setQrInfo(info);
      }
    };

    if (cached) {
      void renderQr(cached);
    } else {
      void jlkApi
        .getPosQrToken(session, selectedConfigPos.posId)
        .then((res) => renderQr(res.qrInfo))
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [selectedConfigPos, overview?.qrTokensByPos, session]);

  const metrics = useMemo(() => {
    let caGlobal = 0;
    let caGlobalUSD = 0;
    let depGlobal = 0;
    let depGlobalUSD = 0;
    let receivedUSD = 0;
    let receivedFC = 0;
    let lowStockCount = 0;

    const smsOps = readClientSmsOps();
    const perPos = posList.map((pos) => {
      const serverVentes = (overview?.ventesByPos[pos.posId] || []).filter(
        (v) => v.statut !== 'ANNULE'
      );
      const seenV = new Set(serverVentes.map((v) => v.venteId));
      const smsVentes = smsOps.ventes.filter(
        (v) => v.posId === pos.posId && v.dateKey === selectedDateKey && !seenV.has(v.venteId)
      );
      const ventes = [...smsVentes, ...serverVentes];

      const serverVs = (overview?.ventesServicesByPos?.[pos.posId] || []).filter(
        (v) => v.statut !== 'ANNULE'
      );
      const seenVs = new Set(serverVs.map((v) => v.id));
      const smsVs = smsOps.ventesServices.filter(
        (v) => v.posId === pos.posId && v.dateKey === selectedDateKey && !seenVs.has(v.id)
      );
      const ventesServices = [...smsVs, ...serverVs];

      const serverDep = (overview?.depensesByPos[pos.posId] || []).filter(
        (d) => d.statut !== 'ANNULE'
      );
      const seenDep = new Set(serverDep.map((d) => d.depenseId));
      const smsDep = smsOps.depenses.filter(
        (d) => d.posId === pos.posId && d.dateKey === selectedDateKey && !seenDep.has(d.depenseId)
      );
      const depenses = [...smsDep, ...serverDep];

      const ca =
        ventes.reduce((sum, v) => sum + v.montantTotal, 0) +
        ventesServices.reduce((sum, vs) => sum + vs.montantPaye, 0);
      const caUsdVentes = ventes.reduce(
        (sum, v) =>
          sum +
          (typeof v.montantEquivUSD === 'number'
            ? v.montantEquivUSD
            : effectiveRate > 0
              ? v.montantTotal / effectiveRate
              : 0),
        0
      );
      const caUsdServices = ventesServices.reduce(
        (sum, vs) =>
          sum +
          (typeof vs.montantEquivUSD === 'number'
            ? vs.montantEquivUSD
            : effectiveRate > 0
              ? vs.montantPaye / effectiveRate
              : 0),
        0
      );
      const caUSD = roundUsd2(caUsdVentes + caUsdServices);

      for (const v of ventes) {
        if (v.deviseSaisie === 'USD') {
          receivedUSD += v.montantSaisi ?? v.montantEquivUSD ?? 0;
        } else {
          receivedFC += v.montantSaisi ?? v.montantTotal;
        }
      }
      for (const vs of ventesServices) {
        if (vs.deviseSaisie === 'USD') {
          receivedUSD += vs.montantSaisi ?? vs.montantEquivUSD ?? 0;
        } else {
          receivedFC += vs.montantSaisi ?? vs.montantPaye;
        }
      }

      const dep = depenses.reduce((sum, d) => sum + d.montant, 0);
      const depUSD = effectiveRate > 0 ? roundUsd2(dep / effectiveRate) : 0;
      const stocks = Object.values(overview?.stocks[pos.posId] || {});
      const lowLegacy = stocks.filter((s) => s.stockRestant <= s.seuilAlerte).length;
      const posAlerts = (overview?.redAlerts || []).filter((a) => a.posId === pos.posId);

      caGlobal += ca;
      caGlobalUSD += caUSD;
      depGlobal += dep;
      depGlobalUSD += depUSD;
      lowStockCount += lowLegacy + posAlerts.length;

      return {
        pos,
        ca,
        caUSD,
        dep,
        depUSD,
        net: ca - dep,
        netUSD: roundUsd2(caUSD - depUSD),
        nbVentes: ventes.length + ventesServices.length,
        lowCount: lowLegacy + posAlerts.length,
      };
    });

    return {
      caGlobal,
      caGlobalUSD: roundUsd2(caGlobalUSD),
      depGlobal,
      depGlobalUSD: roundUsd2(depGlobalUSD),
      netGlobal: caGlobal - depGlobal,
      netGlobalUSD: roundUsd2(caGlobalUSD - depGlobalUSD),
      receivedUSD: roundUsd2(receivedUSD),
      receivedFC: roundExactNumber(receivedFC),
      lowStockCount,
      perPos,
    };
  }, [posList, overview, effectiveRate, selectedDateKey, clientInnovTick]);

  useEffect(() => {
    if (selectedDateKey !== getKinshasaDateKey() || metrics.perPos.length === 0) return;
    const byPos: Record<
      string,
      {posId: string; posNom: string; caFC: number; depensesFC: number; netFC: number}
    > = {};
    for (const item of metrics.perPos) {
      byPos[item.pos.posId] = {
        posId: item.pos.posId,
        posNom: item.pos.nom,
        caFC: item.ca,
        depensesFC: item.dep,
        netFC: item.net,
      };
    }
    saveDailyCaSnapshot({
      totalEmpireFC: metrics.caGlobal,
      totalEmpireUSD: metrics.caGlobalUSD,
      byPos,
    });
  }, [selectedDateKey, metrics]);

  // PARTIE 3/3 Computed Datasets: Heatmap, Fraudes IA & Fiscal Reports
  const heatmapMetrics = useMemo<PosHeatmapMetric[]>(() => {
    const avgMap = overview?.averages7dByPos || {};
    return metrics.perPos.map((item) => {
      const moyenne7jFC = avgMap[item.pos.posId] || 0;
      const perfRatio = moyenne7jFC > 0 ? item.ca / moyenne7jFC : 1;
      return {
        pos: item.pos,
        caJourFC: item.ca,
        caJourUSD: item.caUSD,
        depJourFC: item.dep,
        netJourFC: item.net,
        ventesCount: item.nbVentes,
        moyenne7jFC,
        perfRatio,
        lastSaleFlash: pulsingPosSales[item.pos.posId] || null,
      };
    });
  }, [metrics.perPos, overview?.averages7dByPos, pulsingPosSales]);

  const hourlyCurve24h = useMemo(
    () => (overview?.hourlyCurve24h || []).map((pt) => ({hour: pt.hour, totalFC: pt.caFC})),
    [overview?.hourlyCurve24h]
  );

  // Auto month-end 23:59 Kinshasa fiscal check (100% client JS)
  useEffect(() => {
    const runCheck = async () => {
      if (!overview?.pointsDeVente?.length) return;
      const generated = await checkEndOfMonthFiscalAutoClient({
        posList: overview.pointsDeVente,
        ventesByPos: overview.ventesByPos,
        ventesServicesByPos: overview.ventesServicesByPos || {},
        depensesByPos: overview.depensesByPos,
        facturesByPos: overview.facturesByPos || {},
        tauxRate: effectiveRate,
      });
      if (generated.length > 0) {
        setClientInnovTick((t) => t + 1);
        setToastMsg(
          `Clôture 23:59 Kinshasa : ${generated.length} rapport(s) fiscal(aux) généré(s) automatiquement.`
        );
      }
    };
    void runCheck();
    const id = window.setInterval(() => void runCheck(), 30_000);
    return () => window.clearInterval(id);
  }, [overview, effectiveRate]);

  const allFraudes = useMemo(() => {
    const clientAlerts = readClientFraudeAlerts();
    const serverAlerts = overview?.alertesFraude || [];
    const byId = new Map<string, AlerteFraudeRecord>();
    for (const a of serverAlerts) byId.set(a.alerteId, a);
    for (const a of clientAlerts) byId.set(a.alerteId, a);
    return Array.from(byId.values()).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [overview?.alertesFraude, clientInnovTick]);

  const unresolvedFraudes = useMemo(
    () => allFraudes.filter((a) => !a.resolved),
    [allFraudes]
  );

  const fiscalReports = useMemo(() => {
    const clientReports = readClientFiscalReports();
    const serverReports = overview?.rapportsFiscaux || [];
    const byId = new Map<string, RapportFiscalRecord>();
    for (const r of serverReports) byId.set(r.rapportId, r);
    for (const r of clientReports) byId.set(r.rapportId, r);
    return Array.from(byId.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }, [overview?.rapportsFiscaux, clientInnovTick]);

  const clientCertificatesList = useMemo(() => {
    const ledger = readBlockchainLedgerDb();
    const items: Array<{
      id: string;
      numero: string;
      posNom: string;
      montantTotal: number;
      hash: string;
      previousHash?: string;
      chainIndex: number;
    }> = [];
    const seenHash = new Set<string>();
    for (const p of posList) {
      const blocks = (ledger[p.posId] || []).filter((b) => b.dateKey === selectedDateKey);
      for (const b of blocks) {
        if (seenHash.has(b.hash)) continue;
        seenHash.add(b.hash);
        items.push({
          id: b.blockId,
          numero: b.factureNumero,
          posNom: b.posNom,
          montantTotal: b.montant,
          hash: b.hash,
          previousHash: b.previousHash,
          chainIndex: b.chainIndex,
        });
      }
      const srvFacs = overview?.facturesByPos?.[p.posId] || [];
      for (const f of srvFacs) {
        if (!f.hash || seenHash.has(f.hash)) continue;
        seenHash.add(f.hash);
        items.push({
          id: f.factureId,
          numero: f.numero,
          posNom: f.posNom,
          montantTotal: f.montantTotal,
          hash: f.hash,
          previousHash: f.previousHash,
          chainIndex: f.chainIndex ?? 1,
        });
      }
    }
    return items.slice(0, 15);
  }, [posList, selectedDateKey, overview?.facturesByPos, clientInnovTick]);

  const liveActivityFeed = useMemo(() => {
    const items: Array<{
      id: string;
      posNom: string;
      typeActivite: ActivityType;
      label: string;
      amountFC: number;
      amountUSD: number;
      deviseSaisie?: 'FC' | 'USD';
      montantSaisi?: number;
      tauxUtilise?: number;
      kind: 'vente' | 'depense';
      createdAtMs: number;
    }> = [];

    for (const pos of posList) {
      for (const v of overview?.ventesByPos[pos.posId] || []) {
        const variantBadge = v.marque ? ` · ${v.marque} ${v.taille || ''}` : '';
        items.push({
          id: v.venteId,
          posNom: pos.nom,
          typeActivite: pos.typeActivite,
          label: `${v.articleNom}${variantBadge} ×${v.quantite} (${v.factureNumero})`,
          amountFC: v.montantTotal,
          amountUSD:
            typeof v.montantEquivUSD === 'number'
              ? v.montantEquivUSD
              : effectiveRate > 0
                ? roundUsd2(v.montantTotal / effectiveRate)
                : 0,
          deviseSaisie: v.deviseSaisie,
          montantSaisi: v.montantSaisi,
          tauxUtilise: v.tauxUtilise,
          kind: 'vente',
          createdAtMs: v.createdAtMs,
        });
      }
      for (const vs of overview?.ventesServicesByPos?.[pos.posId] || []) {
        items.push({
          id: vs.id,
          posNom: pos.nom,
          typeActivite: pos.typeActivite,
          label: `Service : ${vs.nomService} (${vs.factureNumero})`,
          amountFC: vs.montantPaye,
          amountUSD:
            typeof vs.montantEquivUSD === 'number'
              ? vs.montantEquivUSD
              : effectiveRate > 0
                ? roundUsd2(vs.montantPaye / effectiveRate)
                : 0,
          deviseSaisie: vs.deviseSaisie,
          montantSaisi: vs.montantSaisi,
          tauxUtilise: vs.tauxUtilise,
          kind: 'vente',
          createdAtMs: vs.createdAtMs,
        });
      }
      for (const d of overview?.depensesByPos[pos.posId] || []) {
        items.push({
          id: d.depenseId,
          posNom: pos.nom,
          typeActivite: pos.typeActivite,
          label: `${d.libelle} (${d.categorie})`,
          amountFC: d.montant,
          amountUSD: effectiveRate > 0 ? roundUsd2(d.montant / effectiveRate) : 0,
          kind: 'depense',
          createdAtMs: d.createdAtMs,
        });
      }
    }
    return items.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 25);
  }, [posList, overview, effectiveRate]);

  const biDeviseSalesHistory = useMemo(() => {
    const rows: Array<{
      id: string;
      dateMs: number;
      posNom: string;
      label: string;
      factureNumero: string;
      deviseSaisie: 'FC' | 'USD';
      montantSaisi: number;
      montantEquivFC: number;
      montantEquivUSD: number;
      tauxUtilise: number;
      statut: string;
    }> = [];

    for (const pos of posList) {
      for (const v of overview?.ventesByPos[pos.posId] || []) {
        const devise = v.deviseSaisie || 'FC';
        const equivFc = v.montantEquivFC ?? v.montantTotal;
        const rate = v.tauxUtilise || effectiveRate;
        const equivUsd =
          v.montantEquivUSD ?? (rate > 0 ? roundUsd2(equivFc / rate) : 0);
        const saisi =
          v.montantSaisi ?? (devise === 'USD' ? equivUsd : equivFc);
        rows.push({
          id: v.venteId,
          dateMs: v.createdAtMs,
          posNom: pos.nom,
          label: `${v.articleNom}${v.marque ? ` (${v.marque} ${v.taille || ''})` : ''} ×${v.quantite}`,
          factureNumero: v.factureNumero,
          deviseSaisie: devise,
          montantSaisi: saisi,
          montantEquivFC: equivFc,
          montantEquivUSD: equivUsd,
          tauxUtilise: rate,
          statut: v.statut,
        });
      }
      for (const vs of overview?.ventesServicesByPos?.[pos.posId] || []) {
        const devise = vs.deviseSaisie || 'FC';
        const equivFc = vs.montantEquivFC ?? vs.montantPaye;
        const rate = vs.tauxUtilise || effectiveRate;
        const equivUsd =
          vs.montantEquivUSD ?? (rate > 0 ? roundUsd2(equivFc / rate) : 0);
        const saisi =
          vs.montantSaisi ?? (devise === 'USD' ? equivUsd : equivFc);
        rows.push({
          id: vs.id,
          dateMs: vs.createdAtMs,
          posNom: pos.nom,
          label: `Service : ${vs.nomService}`,
          factureNumero: vs.factureNumero,
          deviseSaisie: devise,
          montantSaisi: saisi,
          montantEquivFC: equivFc,
          montantEquivUSD: equivUsd,
          tauxUtilise: rate,
          statut: vs.statut,
        });
      }
    }
    return rows.sort((a, b) => b.dateMs - a.dateMs);
  }, [posList, overview, effectiveRate]);

  const handleInstallCeoApp = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        setToastMsg('Application CEO JLK Services installée sur votre appareil.');
        return;
      }
    }
    setShowInstallModal(true);
  };

  const handleCaptureFormGps = async () => {
    setCapturingFormGps(true);
    setPosFormError(null);
    try {
      const gps = await requestBrowserGps();
      setPosLatInput(String(gps.lat));
      setPosLngInput(String(gps.lng));
      setPosGpsAccuracy(gps.accuracy);
      setToastMsg(`Position GPS capturée (${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}).`);
    } catch (err) {
      setPosFormError(err instanceof Error ? err.message : 'Erreur capture GPS.');
    } finally {
      setCapturingFormGps(false);
    }
  };

  const handleCaptureExistingPosGps = async (pos: PointDeVente) => {
    setUpdatingPosGpsId(pos.posId);
    setErrorMsg(null);
    try {
      const gps = await requestBrowserGps();
      const res = await jlkApi.updatePosGps(session, pos.posId, {
        lat: gps.lat,
        lng: gps.lng,
        gpsAccuracy: gps.accuracy,
      });
      await syncPosToFirestore(res.pos).catch(() => {});
      setToastMsg(`Position GPS enregistrée pour ${pos.nom} et lien Google Maps généré.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour GPS du POS.');
    } finally {
      setUpdatingPosGpsId(null);
    }
  };

  const handleSavePos = async (e: React.FormEvent) => {
    e.preventDefault();
    setPosFormError(null);
    setPosFieldErrors({});
    setErrorMsg(null);

    const parsedLat = posLatInput.trim() ? Number(posLatInput.trim()) : undefined;
    const parsedLng = posLngInput.trim() ? Number(posLngInput.trim()) : undefined;
    if (
      (posLatInput.trim() && !Number.isFinite(parsedLat)) ||
      (posLngInput.trim() && !Number.isFinite(parsedLng))
    ) {
      setPosFormError('Coordonnées GPS invalides (latitude / longitude).');
      return;
    }

    const refSanitized = sanitizeId(posRef);
    const parsed = PointDeVenteCreateSchema.safeParse({
      posId: refSanitized,
      nom: posNom,
      typeActivite: posType,
      adresse: posAdresse,
      reference: refSanitized,
      telephone: posTel,
      photoUrl: posPhoto.trim(),
      gerantUsername: posUsername,
      emailGoogleGerant: posEmail.trim(),
      gerantEmail: posEmail.trim(),
      gerantPassword: posPassword,
      ...(typeof parsedLat === 'number' && typeof parsedLng === 'number'
        ? {lat: parsedLat, lng: parsedLng, gpsAccuracy: posGpsAccuracy}
        : {}),
    });

    if (!parsed.success) {
      const fieldErrs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] || 'form');
        if (!fieldErrs[key]) fieldErrs[key] = issue.message;
      }
      setPosFieldErrors(fieldErrs);
      const firstMsg = parsed.error.issues[0]?.message || 'Veuillez remplir tous les champs obligatoires (*).';
      setPosFormError(firstMsg);
      setErrorMsg(firstMsg);
      return;
    }

    const existingPosList = overview?.pointsDeVente || [];
    if (existingPosList.some((p) => p.posId === refSanitized || p.reference === refSanitized)) {
      const msg = `La Référence Unique "${refSanitized}" existe déjà. Chaque Point de Vente doit être unique.`;
      setPosFieldErrors({reference: msg});
      setPosFormError(msg);
      setErrorMsg(msg);
      return;
    }
    const usernameLower = parsed.data.gerantUsername.trim().toLowerCase();
    if (existingPosList.some((p) => p.gerantUsername.trim().toLowerCase() === usernameLower)) {
      const msg = `Le Username Gérant "${parsed.data.gerantUsername}" est déjà utilisé par un autre Point de Vente.`;
      setPosFieldErrors({gerantUsername: msg});
      setPosFormError(msg);
      setErrorMsg(msg);
      return;
    }

    setSavingPos(true);
    try {
      const res = await jlkApi.savePos(session, {
        posId: refSanitized,
        nom: parsed.data.nom,
        typeActivite: UNIFIED_ACTIVITY_TYPE,
        adresse: parsed.data.adresse,
        reference: refSanitized,
        telephone: parsed.data.telephone,
        photoUrl: posPhoto.trim() || '',
        ...(typeof parsed.data.lat === 'number' && typeof parsed.data.lng === 'number'
          ? {
              lat: parsed.data.lat,
              lng: parsed.data.lng,
              gpsAccuracy: parsed.data.gpsAccuracy,
            }
          : {}),
        gerantUsername: parsed.data.gerantUsername,
        gerantEmail: posEmail.trim() || '',
        gerantPassword: parsed.data.gerantPassword,
        actif: true,
      });
      await syncPosToFirestore(res.pos).catch(() => {});
      if (res.agents?.length) {
        for (const ag of res.agents) {
          await syncAgentToFirestore(ag).catch(() => {});
        }
      }
      setPosFormOpen(false);
      setPosNom('');
      setPosType(UNIFIED_ACTIVITY_TYPE);
      setPosRef('JLK-EMPIRE-LEMBA-001');
      setPosAdresse('');
      setPosPhoto('');
      setPosLatInput('');
      setPosLngInput('');
      setPosGpsAccuracy(undefined);
      setPosUsername('');
      setPosEmail('');
      setPosPassword('');
      setPosFormError(null);
      setPosFieldErrors({});
      setConfigPosId(res.pos.posId);
      setShowMasterLegacy(false);
      setToastMsg(
        `Point de vente unifié "${res.pos.nom}" créé avec succès (+ Agent Gérant & QR Code 1 an générés).`
      );
      await loadOverview();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur création Point de Vente';
      setPosFormError(msg);
      setErrorMsg(msg);
    } finally {
      setSavingPos(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPosTarget) return;
    try {
      await jlkApi.resetGerantPassword(session, resetPosTarget.posId, newGerantPwd);
      setToastMsg(`Mot de passe Gérant réinitialisé pour ${resetPosTarget.nom}.`);
      setResetPosTarget(null);
      setNewGerantPwd('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur réinitialisation mot de passe');
    }
  };

  const handleGenerateCeoLink = async () => {
    try {
      const generated = await generateCeoSecureLink();
      setCeoInstallLink(generated);
      setToastMsg('Lien CEO Sécurisé généré et sauvegardé.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur génération lien CEO');
    }
  };

  const handlePosPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPosPhoto(true);
    setErrorMsg(null);
    try {
      const base64 = await compressBlobToMax800Base64(file, 800);
      const storageKey = `JLK_POS_PHOTO_${(posRef || posNom || Date.now()).toString().replace(/[^A-Z0-9_-]/gi, '_')}`;
      await savePermanentImage(storageKey, base64, posNom || 'Photo POS JLK');
      setPosPhoto(base64);
      setToastMsg('Photo compressée (max 800px) et enregistrée en Stockage Permanent 10 ans.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur traitement photo');
    } finally {
      setUploadingPosPhoto(false);
    }
  };

  const handleGenerateInvite = async (posId: string) => {
    setErrorMsg(null);
    const pos = (overview?.pointsDeVente || []).find((p) => p.posId === posId);
    if (!pos) {
      setErrorMsg('Point de Vente introuvable.');
      return;
    }

    // 3-BIS: Vérifier D'ABORD dans JLK_GERANT_LINKS_PERMANENT_DB si un lien ACTIF existe déjà
    const existingPermanent = getActivePermanentLinkForPos(posId);
    if (existingPermanent) {
      setActivePermanentModal({
        pos,
        record: existingPermanent,
        alreadyExists: true,
      });
      setToastMsg(
        `Lien déjà envoyé à ${pos.nom} — Actif depuis le ${existingPermanent.dateCreationDisplay} (Expire en ${existingPermanent.expireYear}).`
      );
      return;
    }

    try {
      const res = await jlkApi.generateInvite(session, posId);
      await syncInvitationToFirestore(res.invitation).catch(() => {});
      const {alreadyExists, record} = await getOrCreatePermanentGerantLink(pos, {
        serverInstallUrl: res.invitation.installUrl,
        serverToken: res.invitation.tokenSignature,
      });
      setPermanentLinksDb(readPermanentGerantLinksDb());
      setActivePermanentModal({
        pos,
        record,
        alreadyExists: alreadyExists || Boolean(res.alreadyExists),
      });
      setToastMsg(
        alreadyExists || res.alreadyExists
          ? `Lien permanent existant récupéré pour ${pos.nom}.`
          : `Lien permanent (validité 10 ans) généré pour ${pos.nom}.`
      );
      await loadOverview();
    } catch {
      // Fallback offline / local permanent DB if API unreachable
      try {
        const {alreadyExists, record} = await getOrCreatePermanentGerantLink(pos);
        setPermanentLinksDb(readPermanentGerantLinksDb());
        setActivePermanentModal({pos, record, alreadyExists});
      } catch (innerErr) {
        setErrorMsg(innerErr instanceof Error ? innerErr.message : 'Erreur génération lien');
      }
    }
  };

  const handleConfirmRegenerateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regenModalTarget) return;
    if (regenPinInput.trim() !== JLK_CEO_CODE) {
      setRegenError(`Code PIN CEO incorrect. Saisissez ${JLK_CEO_CODE} pour confirmer.`);
      return;
    }
    setRegeneratingLink(true);
    setRegenError(null);
    setErrorMsg(null);
    const pos = regenModalTarget;
    try {
      let serverInstallUrl: string | undefined;
      let serverToken: string | undefined;
      try {
        const res = await jlkApi.generateInvite(session, pos.posId, {
          forceRegenerate: true,
          ceoPin: regenPinInput.trim(),
        });
        await syncInvitationToFirestore(res.invitation).catch(() => {});
        serverInstallUrl = res.invitation.installUrl;
        serverToken = res.invitation.tokenSignature;
      } catch {
        // Proceed with local permanent regeneration if offline
      }

      const {record} = await getOrCreatePermanentGerantLink(pos, {
        forceRegenerate: true,
        ceoPin: regenPinInput.trim(),
        serverInstallUrl,
        serverToken,
        regenerationNonce: Date.now(),
      });
      setPermanentLinksDb(readPermanentGerantLinksDb());
      setRegenModalTarget(null);
      setRegenPinInput('');
      setActivePermanentModal({pos, record, alreadyExists: false});
      setToastMsg(
        `Ancien lien désactivé. Nouveau lien permanent (10 ans) généré pour ${pos.nom}.`
      );
      await loadOverview();
    } catch (err) {
      setRegenError(err instanceof Error ? err.message : 'Erreur régénération lien');
    } finally {
      setRegeneratingLink(false);
    }
  };

  const handleRevokeInvite = async (inv: Invitation) => {
    try {
      await jlkApi.revokeInvite(session, inv.inviteId);
      await syncInvitationToFirestore({...inv, revoked: true}).catch(() => {});
      setToastMsg('Lien d’installation révoqué.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur révocation');
    }
  };

  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInviteId(id);
      window.setTimeout(() => setCopiedInviteId(null), 2000);
    } catch {
      setErrorMsg('Copie presse-papiers bloquée par le navigateur.');
    }
  };

  // V4.1 Save Free-Form Article + Variant Matrix for Selected POS
  const handleSavePosArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConfigPos) return;
    setSavingArtPos(true);
    setErrorMsg(null);
    try {
      const builtVariants: ArticleVariant[] = artVariants.map((row, idx) => {
        const sku =
          row.sku.trim() ||
          generateVariantSku(
            selectedConfigPos.posId,
            artNomLibre,
            row.marqueLibre,
            row.taille,
            row.couleur,
            idx + 1
          );
        const qInit = Number(row.quantiteStockInitiale || 0);
        return {
          sku,
          marqueLibre: row.marqueLibre.trim(),
          taille: row.taille.trim(),
          couleur: row.couleur.trim(),
          prixAchat: Number(row.prixAchat || 0),
          prixVente: Number(row.prixVente || 0),
          quantiteStockInitiale: qInit,
          quantiteStockRestante:
            typeof row.quantiteStockRestante === 'number' ? row.quantiteStockRestante : qInit,
          codeBarre: row.codeBarre.trim(),
          photoUrl: '',
        };
      });

      const parsed = ArticleLibreCreateSchema.safeParse({
        id: artEditId,
        nomArticleLibre: artNomLibre,
        categorie: artCategorie,
        description: artDescription,
        photoPrincipaleUrl: artPhotoUrl,
        seuilAlerte: Number(artSeuil || 3),
        actif: true,
        variants: builtVariants,
      });

      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Veuillez vérifier les champs article.');
      }

      const res = await jlkApi.savePosArticle(session, selectedConfigPos.posId, {
        ...parsed.data,
        variants: parsed.data.variants,
      });
      await syncArticleLibreToFirestore(res.article).catch(() => {});

      setArtEditId(undefined);
      setArtNomLibre('');
      setArtDescription('');
      setArtPhotoUrl('');
      setArtVariants([createEmptyVariantRow()]);
      setToastMsg(
        `Article "${res.article.nomArticleLibre}" (${res.article.variants.length} variante(s)) enregistré sur ${selectedConfigPos.nom}.`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur sauvegarde article');
    } finally {
      setSavingArtPos(false);
    }
  };

  const startEditPosArticle = (art: ArticleLibrePOS) => {
    setArtEditId(art.id);
    setArtNomLibre(art.nomArticleLibre);
    setArtCategorie(art.categorie);
    setArtDescription(art.description || '');
    setArtPhotoUrl(art.photoPrincipaleUrl || '');
    setArtSeuil(String(art.seuilAlerte));
    setArtVariants(
      art.variants.map((v) => ({
        sku: v.sku,
        marqueLibre: v.marqueLibre,
        taille: v.taille,
        couleur: v.couleur,
        prixAchat: String(v.prixAchat),
        prixVente: String(v.prixVente),
        quantiteStockInitiale: String(v.quantiteStockInitiale),
        quantiteStockRestante: v.quantiteStockRestante,
        codeBarre: v.codeBarre || '',
      }))
    );
  };

  const handleArchivePosArticle = async (articleId: string) => {
    if (!selectedConfigPos) return;
    try {
      await jlkApi.archivePosArticle(session, selectedConfigPos.posId, articleId);
      setToastMsg('Article archivé du catalogue actif de ce POS.');
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur archivage');
    }
  };

  // V6.2 Save Salon Service for Selected POS (Grille SANS PRIX FIXE)
  const handleSaveSalonService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConfigPos) return;
    setSavingSvc(true);
    setErrorMsg(null);
    try {
      const parsed = ServiceTarifaireCreateSchema.safeParse({
        id: svcEditId,
        categorie: svcCategorie,
        nomService: svcNom,
        prixStandard: 0,
        actif: true,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Données prestation invalides.');
      }
      const res = await jlkApi.savePosServiceTarifaire(session, selectedConfigPos.posId, {
        ...parsed.data,
        prixStandard: 0,
      });
      await syncServiceTarifaireToFirestore(res.service).catch(() => {});
      setSvcEditId(undefined);
      setSvcNom('');
      setToastMsg(
        `Prestation "${res.service.nomService}" ajoutée à ${selectedConfigPos.nom} (montant libre saisi par Gérant).`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur enregistrement service');
    } finally {
      setSavingSvc(false);
    }
  };

  const handleSeedDefaultSalonServices = async () => {
    if (!selectedConfigPos) return;
    setSeedingServices(true);
    setErrorMsg(null);
    try {
      const res = await jlkApi.seedDefaultSalonServices(session, selectedConfigPos.posId);
      for (const svc of res.services) {
        await syncServiceTarifaireToFirestore(svc).catch(() => {});
      }
      setToastMsg(
        `${res.services.length} prestations officielles Salon (sans prix fixe) synchronisées sur ${selectedConfigPos.nom}.`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur initialisation grille Salon');
    } finally {
      setSeedingServices(false);
    }
  };

  // V6.2 Save Salon Consumable Charge with Brand (NEVER sold)
  const handleSaveConsommable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConfigPos) return;
    setSavingCon(true);
    setErrorMsg(null);
    try {
      const cleanGen = conNomGenerique.trim();
      const cleanBrand = conMarque.trim() || 'Standard';
      const fullName = cleanBrand ? `${cleanGen} — ${cleanBrand}` : cleanGen;
      const resolvedId = conEditId || generateConsumableId(cleanGen, cleanBrand);

      const parsed = ConsommableCreateSchema.safeParse({
        id: resolvedId,
        nom: fullName,
        nomGenerique: cleanGen,
        marque: cleanBrand,
        unite: conUnite.trim() || 'pièce',
        dateEntree: conDateEntree || getKinshasaDateKey(),
        quantiteStockInitiale: Number(conStockInit || 0),
        seuilAlerte: Number(conSeuil || 3),
        estPourVente: false,
        prixVente: 0,
        actif: true,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Données consommable invalides.');
      }
      const res = await jlkApi.savePosConsommable(session, selectedConfigPos.posId, parsed.data);
      await syncConsommableToFirestore(res.consommable).catch(() => {});
      setConEditId(undefined);
      setConNomGenerique('Champion');
      setConMarque('Classic');
      setConUnite('boîte');
      setConDateEntree(getKinshasaDateKey());
      setConStockInit('20');
      setConSeuil('3');
      setToastMsg(
        `Charge consommable "${res.consommable.nom}" enregistrée sur ${selectedConfigPos.nom}.`
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur enregistrement consommable');
    } finally {
      setSavingCon(false);
    }
  };

  const handleAckAlert = async (alertId: string) => {
    try {
      await jlkApi.ackRedAlert(session, alertId);
      await loadOverview();
    } catch {
      // Ignore
    }
  };

  const handleSaveCatalogue = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCat(true);
    setErrorMsg(null);
    try {
      const res = await jlkApi.saveCatalogueArticle(session, {
        articleId: catEditId,
        nom: catNom.trim(),
        categorie: catCategory.trim(),
        typeActivite: catType,
        prixVente: Number(catPrice || 0),
        seuilAlerte: Number(catAlert || 5),
        unite: catUnit.trim() || 'Pièce',
        isService: catIsService,
        actif: true,
      });
      await syncCatalogueToFirestore(res.article).catch(() => {});
      setCatEditId(undefined);
      setCatNom('');
      setCatPrice('0');
      setToastMsg(`Article "${res.article.nom}" enregistré dans le catalogue maître.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur sauvegarde catalogue');
    } finally {
      setSavingCat(false);
    }
  };

  const startEditArticle = (art: CatalogueArticle) => {
    setCatEditId(art.articleId);
    setCatNom(art.nom);
    setCatCategory(art.categorie);
    setCatType(art.typeActivite);
    setCatPrice(String(art.prixVente));
    setCatAlert(String(art.seuilAlerte));
    setCatUnit(art.unite);
    setCatIsService(art.isService);
    setShowMasterLegacy(true);
    setActiveTab('catalogue');
  };

  const handleManualRollover = async () => {
    try {
      const res = await jlkApi.triggerRollover(session, selectedDateKey);
      setToastMsg(`Clôture journalière archivée pour le ${res.rolledOverDateKey}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur clôture');
    }
  };

  const filteredCatalogue = useMemo(() => {
    return overview?.catalogue || [];
  }, [overview?.catalogue]);

  const posArticles = useMemo(() => {
    if (!selectedConfigPos) return [];
    return (overview?.articlesByPos?.[selectedConfigPos.posId] || []).filter((a) => a.actif);
  }, [overview?.articlesByPos, selectedConfigPos]);

  const posServices = useMemo(() => {
    if (!selectedConfigPos) return [];
    return (overview?.servicesByPos?.[selectedConfigPos.posId] || []).filter((s) => s.actif);
  }, [overview?.servicesByPos, selectedConfigPos]);

  const posConsommables = useMemo(() => {
    if (!selectedConfigPos) return [];
    return (overview?.consommablesByPos?.[selectedConfigPos.posId] || []).filter((c) => c.actif);
  }, [overview?.consommablesByPos, selectedConfigPos]);

  const posAgents = useMemo<AgentPOS[]>(() => {
    if (!selectedConfigPos) return [];
    return (overview?.agentsByPos?.[selectedConfigPos.posId] || []).filter((a) => a.actif);
  }, [overview?.agentsByPos, selectedConfigPos]);

  const allPointages = useMemo<PointageRecord[]>(() => {
    const all: PointageRecord[] = [];
    for (const list of Object.values(overview?.pointagesByPos || {})) {
      all.push(...list);
    }
    return all.sort((a, b) => b.timestampMs - a.timestampMs);
  }, [overview?.pointagesByPos]);

  const allAgentsOptions = useMemo<AgentPOS[]>(() => {
    const out: AgentPOS[] = [];
    const map = overview?.agentsByPos || {};
    for (const [pId, list] of Object.entries(map)) {
      if (pointagePosFilter !== 'ALL' && pId !== pointagePosFilter) continue;
      out.push(...list.filter((a) => a.actif));
    }
    return out;
  }, [overview?.agentsByPos, pointagePosFilter]);

  const filteredPointages = useMemo<PointageRecord[]>(() => {
    return allPointages.filter((p) => {
      if (pointagePosFilter !== 'ALL' && p.posId !== pointagePosFilter) return false;
      if (pointageAgentFilter !== 'ALL' && p.agentId !== pointageAgentFilter) return false;
      if (pointageDateFilter && p.dateKey !== pointageDateFilter) return false;
      if (!pointageDateFilter && pointageMonthFilter && !p.dateKey.startsWith(pointageMonthFilter)) {
        return false;
      }
      return true;
    });
  }, [allPointages, pointagePosFilter, pointageAgentFilter, pointageDateFilter, pointageMonthFilter]);

  const pointageSummary = useMemo(() => {
    const total = filteredPointages.length;
    const onTime = filteredPointages.filter((p) => !p.enRetard).length;
    const late = filteredPointages.filter((p) => p.enRetard).length;
    return {total, onTime, late};
  }, [filteredPointages]);

  const monthCalendarDays = useMemo(() => {
    const [yearStr, monthStr] = (pointageMonthFilter || getKinshasaDateKey().slice(0, 7)).split('-');
    const year = Number(yearStr) || new Date().getFullYear();
    const month = Number(monthStr) || new Date().getMonth() + 1;
    const daysInMonth = new Date(year, month, 0).getDate();
    const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7; // Monday = 0
    const cells: Array<{
      dateKey: string;
      dayNum: number;
      onTime: number;
      late: number;
    } | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dk = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayRecords = allPointages.filter((p) => {
        if (p.dateKey !== dk) return false;
        if (pointagePosFilter !== 'ALL' && p.posId !== pointagePosFilter) return false;
        if (pointageAgentFilter !== 'ALL' && p.agentId !== pointageAgentFilter) return false;
        return true;
      });
      cells.push({
        dateKey: dk,
        dayNum: d,
        onTime: dayRecords.filter((r) => !r.enRetard).length,
        late: dayRecords.filter((r) => r.enRetard).length,
      });
    }
    return cells;
  }, [allPointages, pointageMonthFilter, pointagePosFilter, pointageAgentFilter]);

  const handleSaveAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConfigPos) return;
    setSavingAgent(true);
    setErrorMsg(null);
    try {
      const parsed = AgentCreateSchema.safeParse({
        nomComplet: agentNom,
        fonction: agentFonction,
        telephone: agentTel,
        photoUrl: agentPhoto.trim(),
        actif: true,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message || 'Données agent invalides.');
      }
      const res = await jlkApi.savePosAgent(session, selectedConfigPos.posId, parsed.data);
      await syncAgentToFirestore(res.agent).catch(() => {});
      setAgentNom('');
      setAgentTel('+243 ');
      setAgentPhoto('');
      setToastMsg(`Agent "${res.agent.nomComplet}" (${res.agent.fonction}) ajouté à ${selectedConfigPos.nom}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur création agent');
    } finally {
      setSavingAgent(false);
    }
  };

  const handleArchiveAgent = async (agent: AgentPOS) => {
    if (!selectedConfigPos) return;
    try {
      await jlkApi.archivePosAgent(session, selectedConfigPos.posId, agent.id);
      await syncAgentToFirestore({...agent, actif: false}).catch(() => {});
      setToastMsg(`Agent "${agent.nomComplet}" archivé.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur archivage agent');
    }
  };

  const handleRegenerateQr = async () => {
    if (!selectedConfigPos) return;
    setRegeneratingQr(true);
    setErrorMsg(null);
    try {
      const res = await jlkApi.regeneratePosQrToken(session, selectedConfigPos.posId);
      setQrInfo(res.qrInfo);
      const dataUrl = await QRCode.toDataURL(res.qrInfo.qrUrl, {
        width: 560,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: {dark: '#0A0A0A', light: '#FAF7F2'},
      });
      setQrDataUrl(dataUrl);
      setToastMsg(`Nouveau QR Code généré (valide 1 an) pour ${selectedConfigPos.nom}.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur régénération QR Code');
    } finally {
      setRegeneratingQr(false);
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl || !selectedConfigPos) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `QR-${selectedConfigPos.reference}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setToastMsg(`QR-${selectedConfigPos.reference}.png téléchargé.`);
  };

  const handlePrintQrA4 = () => {
    if (!qrDataUrl || !selectedConfigPos) return;
    window.print();
  };

  const handleOpenCertQr = async (params: {
    title: string;
    subtitle: string;
    hash: string;
    previousHash?: string;
  }) => {
    try {
      const verifyUrl = `${JLK_BRAND.hostingUrl}/verify/${encodeURIComponent(params.hash)}`;
      const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
        width: 320,
        margin: 2,
        color: {dark: '#0A0A0A', light: '#FAF7F2'},
      });
      setCertQrModal({...params, qrDataUrl});
    } catch {
      setErrorMsg('Impossible de générer le QR Code SHA-256.');
    }
  };

  const handleVerifyBlockchain = async () => {
    setVerifyingChain(true);
    setErrorMsg(null);
    try {
      const result = await verifyBlockchainClient(overview?.facturesByPos);
      setBlockchainResult(result);
      setToastMsg(
        result.intact
          ? `CHAÎNE INTACTE 100% — ${result.totalChecked} transaction(s) vérifiée(s) (sha256JS).`
          : `ALERTE INTÉGRITÉ : ${result.brokenLinks.length} rupture(s) détectée(s).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur vérification SHA-256');
    } finally {
      setVerifyingChain(false);
    }
  };

  const handleResolveFraude = async (alerteId: string) => {
    setResolvingFraudeId(alerteId);
    setErrorMsg(null);
    try {
      const updatedLocal = resolveClientFraudeAlert(alerteId, session.displayName);
      setClientInnovTick((t) => t + 1);
      if (updatedLocal) {
        await syncAlerteFraudeToFirestore(updatedLocal).catch(() => {});
      }
      setToastMsg('Alerte anomalie prix marquée comme vérifiée par le CEO.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur résolution alerte fraude');
    } finally {
      setResolvingFraudeId(null);
    }
  };

  const handleGenerateFiscalReports = async () => {
    setGeneratingFiscal(true);
    setErrorMsg(null);
    try {
      const allPos = overview?.pointsDeVente || [];
      const targets =
        filterPosId && filterPosId !== 'ALL'
          ? allPos.filter((p) => p.posId === filterPosId)
          : allPos;
      const generated: RapportFiscalRecord[] = [];
      for (const p of targets) {
        const rep = await generateFiscalReportClient({
          pos: p,
          mois: fiscalMonthInput,
          ventes: overview?.ventesByPos?.[p.posId] || [],
          ventesServices: overview?.ventesServicesByPos?.[p.posId] || [],
          depenses: overview?.depensesByPos?.[p.posId] || [],
          factures: overview?.facturesByPos?.[p.posId] || [],
          tauxRate: effectiveRate,
          generatedBy: session.email || session.displayName,
        });
        generated.push(rep);
        await syncRapportFiscalToFirestore(rep).catch(() => {});
      }
      setClientInnovTick((t) => t + 1);
      setToastMsg(
        `${generated.length} rapport(s) fiscal(aux) certifié(s) généré(s) pour ${fiscalMonthInput} (/rapportsFiscaux/{posId}/${fiscalMonthInput}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur génération rapports fiscaux');
    } finally {
      setGeneratingFiscal(false);
    }
  };

  const handleDownloadFiscalPdf = async (report: RapportFiscalRecord) => {
    try {
      const pos = (overview?.pointsDeVente || []).find((p) => p.posId === report.posId);
      await generateFiscalReportPdf(report, pos);
      setToastMsg(`PDF Rapport Fiscal téléchargé (${report.posReference} · ${report.mois}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur export PDF fiscal');
    }
  };

  const openPosCatalogueConfig = (posId: string) => {
    setConfigPosId(posId);
    setShowMasterLegacy(false);
    setActiveTab('catalogue');
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-[#FAF7F2] print:bg-white print:text-black">
      {/* Top Bar Contract (3 zones, gap-8, single-line controls) */}
      <header className="sticky top-0 z-30 border-b border-[#D4AF37]/25 bg-[#0A0A0A]/92 backdrop-blur-xl print:hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 shrink-0">
            <img
              src={permanentLogo}
              alt="JLK Services"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-full border border-[#D4AF37]/70 object-cover"
            />
            <div className="flex flex-col">
              <span className="font-display text-lg leading-tight text-[#D4AF37] whitespace-nowrap">
                JLK Services
              </span>
              <span className="text-[10px] font-semibold text-emerald-400 whitespace-nowrap">
                Stockage Permanent
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-4 text-xs lg:text-sm font-medium overflow-x-auto">
            {(
              [
                ['supervision', 'Supervision'],
                ['pos', 'Points de Vente'],
                ['catalogue', 'Catalogue & QR'],
                ['pointages', 'Pointages'],
                ['fraudes', 'Fraudes IA'],
                ['integrite', 'Intégrité & Fiscal'],
                ['historique', 'Historique'],
              ] as Array<[CeoTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  activeTab === key
                    ? 'border-[#D4AF37] text-[#D4AF37]'
                    : 'border-transparent text-[#FAF7F2]/65 hover:text-[#FAF7F2]'
                }`}
              >
                <span>{label}</span>
                {key === 'fraudes' && unresolvedFraudes.length > 0 && (
                  <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white leading-none tabular-nums">
                    {unresolvedFraudes.length}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!isInstalled ? (
              <button
                type="button"
                onClick={handleInstallCeoApp}
                className="jlk-gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>INSTALLER MON APP CEO EN 1 CLIC</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSoftLock}
                className="jlk-gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Verrouiller</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Nav Row */}
        <div className="md:hidden flex items-center gap-2 overflow-x-auto px-4 pb-3">
          {(
            [
              ['supervision', 'Supervision'],
              ['pos', 'Points de Vente'],
              ['catalogue', 'Catalogue & QR'],
              ['pointages', 'Pointages'],
              ['fraudes', 'Fraudes IA'],
              ['integrite', 'Intégrité'],
              ['historique', 'Historique'],
            ] as Array<[CeoTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === key ? 'bg-[#D4AF37] text-[#0A0A0A]' : 'bg-white/5 text-[#FAF7F2]/75'
              }`}
            >
              <span>{label}</span>
              {key === 'fraudes' && unresolvedFraudes.length > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white leading-none tabular-nums">
                  {unresolvedFraudes.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-6 print:hidden">
        {/* Executive Workspace Switcher & Filter Toolbar */}
        <section className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D4AF37]/15 pb-5">
          <div className="space-y-1">
            <h1 className="font-display text-2xl sm:text-3xl text-[#FAF7F2]">
              Direction Générale · Supervision Empire
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#FAF7F2]/65 tabular-nums">
              <span>
                {session.email} · Africa/Kinshasa{' '}
                <strong className="font-mono text-[#D4AF37]">{kinshasaTime}</strong>
                {!isOnline && ' · Mode Hors-Ligne (Cache)'}
              </span>
              <CeoQuickContactActions compact showNumberLabel />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab('supervision');
                if (effectiveRate > 0) setRateInput(String(effectiveRate));
                setRateEditOpen(true);
              }}
              className="flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-2 text-xs font-mono font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
            >
              <Coins className="w-3.5 h-3.5 shrink-0" />
              <span>
                1 USD = {effectiveRate > 0 ? formatCurrencyFC(effectiveRate) : 'Non configuré'}
              </span>
            </button>

            <div className="flex items-center gap-2 rounded-xl border border-[#D4AF37]/35 bg-black/60 px-3 py-2 text-xs">
              <Store className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <select
                aria-label="Choisir Point de Vente"
                value=""
                onChange={(e) => {
                  if (e.target.value) onInspectPos(e.target.value);
                }}
                className="bg-transparent text-[#FAF7F2] focus:outline-none cursor-pointer"
              >
                <option value="">Choisir Point de Vente…</option>
                {(overview?.pointsDeVente || []).map((p) => (
                  <option key={p.posId} value={p.posId} className="bg-[#121214]">
                    {p.nom} ({p.reference})
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-black/60 px-3 py-2 text-xs">
              <Calendar className="w-3.5 h-3.5 text-[#D4AF37]" />
              <input
                type="date"
                value={selectedDateKey}
                max={getKinshasaDateKey()}
                onChange={(e) => setSelectedDateKey(e.target.value)}
                className="bg-transparent text-[#FAF7F2] focus:outline-none tabular-nums"
              />
            </label>

            <button
              type="button"
              onClick={onSoftLock}
              className="rounded-xl border border-white/15 px-3 py-2 text-xs text-[#FAF7F2]/75 hover:bg-white/5 cursor-pointer inline-flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>Veille</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="rounded-xl border border-white/15 px-3 py-2 text-xs text-[#FAF7F2]/75 hover:bg-white/5 cursor-pointer inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Quitter</span>
            </button>
          </div>
        </section>

        {/* Real-Time RED Stock Alerts Banner */}
        {(overview?.redAlerts || []).length > 0 && (
          <section
            aria-label="Alertes stock critiques"
            className="rounded-2xl border border-red-500/60 bg-red-950/55 p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-red-200 font-semibold text-xs uppercase tracking-wider">
                <BellRing className="w-4 h-4 text-red-400 animate-pulse" />
                <span>
                  Alertes Stock Critiques Temps Réel ({overview?.redAlerts.length})
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {(overview?.redAlerts || []).map((alert) => (
                <div
                  key={alert.alertId}
                  className="rounded-xl bg-black/50 border border-red-500/35 px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-red-200">{alert.message}</p>
                    <p className="text-[11px] text-red-300/75 tabular-nums">
                      Restant : {alert.stockRestant} · Seuil alerte : {alert.seuilAlerte}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAckAlert(alert.alertId)}
                    className="shrink-0 rounded-lg border border-red-400/40 px-2.5 py-1 text-[11px] text-red-200 hover:bg-red-500/20 cursor-pointer"
                  >
                    Lu
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {toastMsg && (
          <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-3 text-xs text-[#F4E3A3] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>{toastMsg}</span>
            </div>
            <button type="button" onClick={() => setToastMsg(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 1: SUPERVISION TEMPS REEL */}
        {activeTab === 'supervision' && (
          <div className="space-y-6">
            {/* V4.2 Global Exchange Rate Control Bar */}
            <section className="jlk-glass rounded-2xl p-5 border border-[#D4AF37]/35 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/15 flex items-center justify-center shrink-0">
                    <Coins className="w-5 h-5 text-[#D4AF37]" />
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#D4AF37] font-semibold">
                      Taux de Change Global JLK Services
                    </p>
                    <p className="font-mono text-lg sm:text-xl font-bold text-[#FAF7F2] tabular-nums">
                      {effectiveRate > 0
                        ? `1 USD = ${formatCurrencyFC(effectiveRate)}`
                        : 'Non configuré'}
                    </p>
                    {activeTauxConfig?.dateDerniereModification && (
                      <p className="text-[11px] text-[#FAF7F2]/60">
                        Mis à jour le{' '}
                        {getKinshasaDateTimeDisplay(
                          new Date(activeTauxConfig.dateDerniereModification).getTime() ||
                            activeTauxConfig.updatedAtMs
                        )}{' '}
                        par {activeTauxConfig.modifiePar}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (effectiveRate > 0) setRateInput(String(effectiveRate));
                      setRateEditOpen((v) => !v);
                    }}
                    className="jlk-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>{rateEditOpen ? 'Fermer' : 'Modifier le Taux'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRateHistory((v) => !v)}
                    className="rounded-xl border border-[#D4AF37]/35 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>
                      Historique des taux ({activeTauxConfig?.historique?.length || 0})
                    </span>
                  </button>
                </div>
              </div>

              {rateEditOpen && (
                <form
                  onSubmit={handleUpdateGlobalRate}
                  className="pt-3 border-t border-white/10 flex flex-wrap items-end gap-3"
                >
                  <div>
                    <label className="block text-[11px] text-[#FAF7F2]/75 mb-1">
                      Nouveau Taux (1 USD = ? FC)
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      inputMode="decimal"
                      required
                      value={rateInput}
                      onChange={(e) => setRateInput(e.target.value)}
                      className="w-44 rounded-xl bg-black/80 border border-[#D4AF37]/50 px-3 py-2 text-sm font-mono font-bold text-[#D4AF37] tabular-nums"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 pb-0.5">
                    {[2800, 2850, 2900].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setRateInput(String(preset))}
                        className="rounded-lg border border-[#D4AF37]/30 bg-black/50 px-2.5 py-2 text-[11px] font-mono text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer"
                      >
                        {formatCurrencyFC(preset)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={savingRate}
                    className="jlk-gold-btn rounded-xl px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingRate ? 'Application...' : 'Appliquer à Tout l’Empire'}
                  </button>
                </form>
              )}

              {showRateHistory && (
                <div className="pt-3 border-t border-white/10 overflow-x-auto">
                  {(activeTauxConfig?.historique || []).length === 0 ? (
                    <p className="text-xs text-[#FAF7F2]/55">
                      Aucune modification enregistrée.
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 text-[#FAF7F2]/60">
                        <tr>
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 px-2 text-right">Ancien Taux</th>
                          <th className="py-2 px-2 text-right">Nouveau Taux</th>
                          <th className="py-2 pl-2">Modifié Par</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {(activeTauxConfig?.historique || []).slice(0, 15).map((h, idx) => (
                          <tr key={`${h.createdAtMs}-${idx}`}>
                            <td className="py-2 pr-3 font-mono tabular-nums text-[#FAF7F2]/75">
                              {getKinshasaDateTimeDisplay(h.createdAtMs)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-[#FAF7F2]/60">
                              {h.ancienTaux ? formatCurrencyFC(h.ancienTaux) : 'Initial'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-semibold text-[#D4AF37] tabular-nums">
                              {formatCurrencyFC(h.nouveauTaux)}
                            </td>
                            <td className="py-2 pl-2 text-[#FAF7F2]/75">{h.modifiePar}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </section>

            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="jlk-glass rounded-2xl p-5">
                <div className="flex items-center justify-between text-xs text-[#FAF7F2]/65">
                  <span>CA Global ({selectedDateKey})</span>
                  <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold text-[#D4AF37] tabular-nums">
                  {formatCurrencyFC(metrics.caGlobal)}
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-[#FAF7F2]/85 tabular-nums">
                  ≈ {formatCurrencyUSD(metrics.caGlobalUSD)}
                </p>
                {(metrics.receivedUSD > 0 || metrics.receivedFC > 0) && (
                  <p className="mt-1.5 text-[11px] font-mono text-[#FAF7F2]/60 tabular-nums">
                    Reçu : {formatCurrencyUSD(metrics.receivedUSD)} +{' '}
                    {formatCurrencyFC(metrics.receivedFC)}
                  </p>
                )}
              </div>

              <div className="jlk-glass rounded-2xl p-5">
                <div className="flex items-center justify-between text-xs text-[#FAF7F2]/65">
                  <span>Résultat Net Global</span>
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold text-[#FAF7F2] tabular-nums">
                  {formatCurrencyFC(metrics.netGlobal)}
                </p>
                <p className="mt-0.5 font-mono text-xs font-semibold text-[#D4AF37] tabular-nums">
                  ≈ {formatCurrencyUSD(metrics.netGlobalUSD)}
                </p>
              </div>

              <div className="jlk-glass rounded-2xl p-5">
                <div className="flex items-center justify-between text-xs text-[#FAF7F2]/65">
                  <span>Dépenses Totales</span>
                  <Building2 className="w-4 h-4 text-amber-400" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold text-[#FAF7F2] tabular-nums">
                  {formatCurrencyFC(metrics.depGlobal)}
                </p>
                <p className="mt-0.5 font-mono text-xs text-amber-300/90 tabular-nums">
                  ≈ {formatCurrencyUSD(metrics.depGlobalUSD)}
                </p>
              </div>

              <div className="jlk-glass rounded-2xl p-5">
                <div className="flex items-center justify-between text-xs text-[#FAF7F2]/65">
                  <span>Alertes Stock Critiques</span>
                  <AlertTriangle
                    className={`w-4 h-4 ${
                      metrics.lowStockCount > 0 ? 'text-red-400' : 'text-[#D4AF37]'
                    }`}
                  />
                </div>
                <p
                  className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                    metrics.lowStockCount > 0 ? 'text-red-400' : 'text-[#D4AF37]'
                  }`}
                >
                  {metrics.lowStockCount}
                </p>
              </div>
            </section>

            {/* Bloomberg Noir & Or Kinshasa Live Heatmap (OpenStreetMap + Leaflet) */}
            <CeoBloombergMap
              metrics={heatmapMetrics}
              tauxRate={effectiveRate}
              empireTotalFC={metrics.caGlobal}
              empireTotalUSD={metrics.caGlobalUSD}
              hourlyCurve24h={hourlyCurve24h}
              liveFeed={livePushFeed}
              onInspectPos={onInspectPos}
            />

            {/* Unified Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2 rounded-xl bg-white/5 border border-[#D4AF37]/25 px-3.5 py-2 text-xs font-semibold text-[#D4AF37]">
                <Store className="w-3.5 h-3.5" />
                <span>{UNIFIED_ACTIVITY_LABEL}</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('pos');
                  setPosFormOpen(true);
                }}
                className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Créer un Point de Vente</span>
              </button>
            </div>

            {loading && !overview ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {[1, 2].map((k) => (
                  <div key={k} className="h-44 rounded-2xl bg-white/5 animate-pulse" />
                ))}
              </div>
            ) : metrics.perPos.length === 0 ? (
              <div className="jlk-glass rounded-3xl p-12 text-center space-y-4">
                <img
                  src={permanentLogo}
                  alt="JLK Services"
                  referrerPolicy="no-referrer"
                  className="jlk-pulse-gold w-20 h-20 mx-auto rounded-full border border-[#D4AF37]/60 object-cover"
                />
                <h2 className="font-display text-2xl text-[#FAF7F2]">
                  Déployez votre premier Point de Vente JLK
                </h2>
                <p className="text-xs text-[#FAF7F2]/65 max-w-md mx-auto leading-relaxed">
                  Créez vos Points de Vente unifiés JLK Empire (Salon Homme & Enfant + Habillement) à
                  Kinshasa, configurez leur catalogue dédié, puis générez le lien permanent (10 ans).
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('pos');
                    setPosFormOpen(true);
                  }}
                  className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-6 py-3 text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Créer un Point de Vente</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {metrics.perPos.map(({pos, ca, caUSD, dep, depUSD, net, netUSD, nbVentes, lowCount}) => {
                    return (
                      <div
                        key={pos.posId}
                        className="jlk-glass rounded-2xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={pos.photoUrl || permanentLogo}
                              alt={pos.nom}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-full border border-[#D4AF37]/60 object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <h3 className="font-display text-lg text-[#FAF7F2] truncate">
                                {pos.nom}
                              </h3>
                              <p className="text-[11px] text-[#D4AF37] truncate">
                                {formatActivityLabel(pos.typeActivite)} · {pos.reference}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 border-y border-white/10 py-3 text-xs">
                          <div>
                            <p className="text-[11px] text-[#FAF7F2]/55">CA Jour</p>
                            <p className="font-mono font-semibold text-[#D4AF37] tabular-nums">
                              {formatCurrencyFC(ca)}
                            </p>
                            <p className="font-mono text-[10px] text-[#FAF7F2]/60 tabular-nums">
                              ≈ {formatCurrencyUSD(caUSD)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#FAF7F2]/55">Dépenses</p>
                            <p className="font-mono font-semibold text-amber-300 tabular-nums">
                              {formatCurrencyFC(dep)}
                            </p>
                            <p className="font-mono text-[10px] text-amber-200/60 tabular-nums">
                              ≈ {formatCurrencyUSD(depUSD)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#FAF7F2]/55">Net ({nbVentes})</p>
                            <p className="font-mono font-semibold text-[#FAF7F2] tabular-nums">
                              {formatCurrencyFC(net)}
                            </p>
                            <p className="font-mono text-[10px] text-[#FAF7F2]/60 tabular-nums">
                              ≈ {formatCurrencyUSD(netUSD)}
                            </p>
                          </div>
                        </div>

                        {(pos.googleMapsUrl || buildGoogleMapsUrl(pos.lat, pos.lng)) && (
                          <div className="text-[11px]">
                            <a
                              href={pos.googleMapsUrl || buildGoogleMapsUrl(pos.lat, pos.lng)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[#D4AF37] hover:underline font-mono"
                            >
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>
                                Google Maps ({pos.lat?.toFixed(4)}, {pos.lng?.toFixed(4)})
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          </div>
                        )}

                        {!pos.catalogueConfigured && (
                          <p className="text-[11px] text-amber-300 font-medium">
                            Catalogue non configuré — le Gérant ne peut pas encore vendre.
                          </p>
                        )}
                        {lowCount > 0 && (
                          <p className="text-[11px] text-red-300 font-semibold">
                            Alerte Rouge : {lowCount} rupture(s) ou stock bas
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openPosCatalogueConfig(pos.posId)}
                            className={`rounded-xl py-2 px-3 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 border ${
                              pos.catalogueConfigured
                                ? 'border-[#D4AF37]/30 text-[#D4AF37] hover:bg-[#D4AF37]/10'
                                : 'border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                            }`}
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>Catalogue POS</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onInspectPos(pos.posId)}
                            className="flex-1 rounded-xl bg-white/5 border border-[#D4AF37]/30 py-2 px-3 text-xs font-semibold text-[#FAF7F2] hover:bg-[#D4AF37]/15 cursor-pointer inline-flex items-center justify-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
                            <span>Workspace</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleGenerateInvite(pos.posId)}
                            title="Générer Lien d'Installation One-Click"
                            className="jlk-gold-btn rounded-xl py-2 px-3 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Lien</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live Activity Stream */}
                <div className="jlk-glass rounded-2xl p-5 space-y-4 h-fit">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg text-[#FAF7F2]">Flux Temps Réel</h2>
                    <button
                      type="button"
                      onClick={() => void loadOverview()}
                      aria-label="Actualiser"
                      className="p-1.5 rounded-lg text-[#D4AF37] hover:bg-white/5 cursor-pointer"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>

                  {liveActivityFeed.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#FAF7F2]/55">
                      En attente d’opérations sur vos points de vente.
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                      {liveActivityFeed.map((item) => {
                        const isUsdPaid = item.deviseSaisie === 'USD' && item.montantSaisi;
                        return (
                          <div
                            key={item.id}
                            className="border-b border-white/10 pb-2.5 flex items-start justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#FAF7F2] truncate">{item.posNom}</p>
                              <p className="text-[11px] text-[#FAF7F2]/65 truncate">{item.label}</p>
                              <p className="text-[10px] text-[#FAF7F2]/45 tabular-nums">
                                {getKinshasaDateTimeDisplay(item.createdAtMs)}
                              </p>
                            </div>
                            <div className="text-right font-mono shrink-0 tabular-nums">
                              <span
                                className={`block font-semibold ${
                                  item.kind === 'vente' ? 'text-[#D4AF37]' : 'text-amber-300'
                                }`}
                              >
                                {item.kind === 'vente' ? '+' : '−'}
                                {isUsdPaid
                                  ? formatCurrencyUSD(item.montantSaisi!)
                                  : formatCurrencyFC(item.amountFC)}
                              </span>
                              <span className="block text-[10px] text-[#FAF7F2]/55">
                                {isUsdPaid
                                  ? `≈ ${formatCurrencyFC(item.amountFC)}`
                                  : `≈ ${formatCurrencyUSD(item.amountUSD)}`}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: POINTS DE VENTE & LIENS ONE-CLICK */}
        {activeTab === 'pos' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl text-[#FAF7F2]">
                  Points de Vente & Déploiement One-Click
                </h2>
                <p className="text-xs text-[#FAF7F2]/65">
                  Créez chaque POS, configurez obligatoirement son catalogue dédié en FC, puis
                  envoyez le lien d’installation One-Click au gérant.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPosFormOpen((v) => !v)}
                className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{posFormOpen ? 'Fermer Formulaire' : 'Nouveau Point de Vente'}</span>
              </button>
            </div>

            {posFormOpen && (
              <form
                onSubmit={handleSavePos}
                noValidate
                className="jlk-glass rounded-2xl p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-xl text-[#D4AF37]">
                    Créer un Point de Vente Isolé
                  </h3>
                  <span className="text-[11px] text-[#FAF7F2]/60">
                    * Champs obligatoires · Photo & Email facultatifs
                  </span>
                </div>

                {posFormError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-500/60 bg-red-950/60 px-4 py-3 text-xs text-red-200 flex items-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>{posFormError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                      Nom Point de Vente *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={120}
                      value={posNom}
                      onChange={(e) => setPosNom(e.target.value)}
                      placeholder="ex. JLK Salon Lemba"
                      className={`w-full rounded-xl bg-black/70 border px-3 py-2 text-sm text-[#FAF7F2] ${
                        posFieldErrors.nom ? 'border-red-500' : 'border-[#D4AF37]/30'
                      }`}
                    />
                    {posFieldErrors.nom && (
                      <p className="mt-1 text-[11px] text-red-400">{posFieldErrors.nom}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                      Type Activité *
                    </label>
                    <div className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/45 px-3 py-2 text-xs font-semibold text-[#D4AF37] flex items-center justify-between gap-2">
                      <span>{UNIFIED_ACTIVITY_LABEL}</span>
                      <span className="font-mono text-[10px] text-[#FAF7F2]/70">JLK-MULTI</span>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                      Référence Unique Obligatoire *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={64}
                      value={posRef}
                      onChange={(e) => setPosRef(e.target.value.toUpperCase())}
                      placeholder="JLK-EMPIRE-LEMBA-001"
                      className={`w-full rounded-xl bg-black/70 border px-3 py-2 text-sm font-mono text-[#FAF7F2] ${
                        posFieldErrors.reference ? 'border-red-500' : 'border-[#D4AF37]/30'
                      }`}
                    />
                    {posFieldErrors.reference && (
                      <p className="mt-1 text-[11px] text-red-400">{posFieldErrors.reference}</p>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                      Adresse complète *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={250}
                      value={posAdresse}
                      onChange={(e) => setPosAdresse(e.target.value)}
                      placeholder="Av. Université N°12, Commune de Lemba, Kinshasa"
                      className={`w-full rounded-xl bg-black/70 border px-3 py-2 text-sm text-[#FAF7F2] ${
                        posFieldErrors.adresse ? 'border-red-500' : 'border-[#D4AF37]/30'
                      }`}
                    />
                    {posFieldErrors.adresse && (
                      <p className="mt-1 text-[11px] text-red-400">{posFieldErrors.adresse}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">Téléphone *</label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={posTel}
                      onChange={(e) => setPosTel(e.target.value)}
                      placeholder="+243 897 094 806"
                      className={`w-full rounded-xl bg-black/70 border px-3 py-2 text-sm font-mono text-[#FAF7F2] ${
                        posFieldErrors.telephone ? 'border-red-500' : 'border-[#D4AF37]/30'
                      }`}
                    />
                    {posFieldErrors.telephone && (
                      <p className="mt-1 text-[11px] text-red-400">{posFieldErrors.telephone}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                      Username Gérant *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={64}
                      value={posUsername}
                      onChange={(e) => setPosUsername(e.target.value)}
                      placeholder="gerant-lemba"
                      className={`w-full rounded-xl bg-black/70 border px-3 py-2 text-sm text-[#FAF7F2] ${
                        posFieldErrors.gerantUsername ? 'border-red-500' : 'border-[#D4AF37]/30'
                      }`}
                    />
                    {posFieldErrors.gerantUsername && (
                      <p className="mt-1 text-[11px] text-red-400">
                        {posFieldErrors.gerantUsername}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                      Mot de passe Gérant (min. 6 car.) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={posPassword}
                      onChange={(e) => setPosPassword(e.target.value)}
                      placeholder="••••••"
                      className={`w-full rounded-xl bg-black/70 border px-3 py-2 text-sm text-[#FAF7F2] ${
                        posFieldErrors.gerantPassword ? 'border-red-500' : 'border-[#D4AF37]/30'
                      }`}
                    />
                    {posFieldErrors.gerantPassword && (
                      <p className="mt-1 text-[11px] text-red-400">
                        {posFieldErrors.gerantPassword}
                      </p>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs text-[#FAF7F2]/80">
                        Photo du local (Optionnel)
                      </label>
                      <span className="rounded-md bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        Stockage Permanent
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={350000}
                        value={posPhoto}
                        onChange={(e) => setPosPhoto(e.target.value)}
                        placeholder="https://... ou upload max 800px"
                        className={`flex-1 rounded-xl bg-black/70 border px-3 py-2 text-sm text-[#FAF7F2] ${
                          posFieldErrors.photoUrl ? 'border-red-500' : 'border-[#D4AF37]/30'
                        }`}
                      />
                      <label className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer inline-flex items-center gap-1 shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingPosPhoto ? '...' : 'Photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handlePosPhotoUpload(e)}
                          className="sr-only"
                        />
                      </label>
                    </div>
                    {posFieldErrors.photoUrl && (
                      <p className="mt-1 text-[11px] text-red-400">{posFieldErrors.photoUrl}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                      Email Google Gérant (Optionnel)
                    </label>
                    <input
                      type="email"
                      maxLength={160}
                      value={posEmail}
                      onChange={(e) => setPosEmail(e.target.value)}
                      placeholder="gerant@exemple.com (facultatif)"
                      className={`w-full rounded-xl bg-black/70 border px-3 py-2 text-sm text-[#FAF7F2] ${
                        posFieldErrors.emailGoogleGerant || posFieldErrors.gerantEmail
                          ? 'border-red-500'
                          : 'border-[#D4AF37]/30'
                      }`}
                    />
                    {(posFieldErrors.emailGoogleGerant || posFieldErrors.gerantEmail) && (
                      <p className="mt-1 text-[11px] text-red-400">
                        {posFieldErrors.emailGoogleGerant || posFieldErrors.gerantEmail}
                      </p>
                    )}
                  </div>
                    <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#D4AF37]/25 bg-black/50 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[#D4AF37] flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5" />
                            <span>Position GPS du Point de Vente & Lien Google Maps (Optionnel)</span>
                          </p>
                          <p className="text-[11px] text-[#FAF7F2]/60">
                            Capturez la position GPS réelle pour générer automatiquement le lien Google Maps cliquable du posId.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCaptureFormGps()}
                          disabled={capturingFormGps}
                          className="rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/25 cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          <span>{capturingFormGps ? 'Capture GPS...' : 'Capturer GPS réel'}</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                        <input
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={posLatInput}
                          onChange={(e) => setPosLatInput(e.target.value)}
                          placeholder="Latitude (ex. -4.327580)"
                          className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-xs font-mono text-[#FAF7F2]"
                        />
                        <input
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={posLngInput}
                          onChange={(e) => setPosLngInput(e.target.value)}
                          placeholder="Longitude (ex. 15.313570)"
                          className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-xs font-mono text-[#FAF7F2]"
                        />
                        <div className="text-xs">
                          {buildGoogleMapsUrl(
                            posLatInput.trim() ? Number(posLatInput) : undefined,
                            posLngInput.trim() ? Number(posLngInput) : undefined
                          ) ? (
                            <a
                              href={buildGoogleMapsUrl(
                                Number(posLatInput),
                                Number(posLngInput)
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-[#D4AF37] hover:underline font-semibold"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              <span>Voir sur Google Maps</span>
                            </a>
                          ) : (
                            <span className="text-[11px] text-[#FAF7F2]/45">
                              Lien Google Maps généré automatiquement
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingPos}
                    className="jlk-gold-btn rounded-xl px-6 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingPos ? 'Création...' : 'Créer POS & Enregistrer'}
                  </button>
                </div>
              </form>
            )}

            {/* Panneau Direction Générale — Générateur Lien CEO */}
            <div className="jlk-glass rounded-2xl p-6 space-y-4 border border-[#D4AF37]/40">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-xl text-[#D4AF37]">
                    Direction Générale — Générateur Lien CEO
                  </h3>
                  <p className="text-xs text-[#FAF7F2]/70">
                    Lien sécurisé exclusif pour {JLK_BRAND.ceoEmail} · Installation PWA CEO en 1 clic
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleGenerateCeoLink()}
                    className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>GÉNÉRER LIEN CEO SÉCURISÉ</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleInstallCeoApp}
                    className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-4 py-2.5 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/25 cursor-pointer inline-flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>INSTALLER MON APP CEO EN 1 CLIC</span>
                  </button>
                </div>
              </div>

              {ceoInstallLink && (
                <div className="rounded-xl border border-[#D4AF37]/30 bg-black/60 p-4 space-y-3">
                  <div className="font-mono text-[11px] text-[#FAF7F2]/90 break-all">
                    {ceoInstallLink.lien}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyToClipboard(ceoInstallLink.lien, 'CEO_LINK')}
                      className="jlk-gold-btn inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold cursor-pointer"
                    >
                      {copiedInviteId === 'CEO_LINK' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedInviteId === 'CEO_LINK' ? 'COPIÉ' : 'COPIER'}</span>
                    </button>
                    <a
                      href={`https://wa.me/${WHATSAPP_CEO_WA_DIGITS}?text=${encodeURIComponent(
                        `JLK Services — Lien CEO Sécurisé (${JLK_BRAND.ceoEmail}) : ${ceoInstallLink.lien}`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 px-3.5 py-2 text-xs font-bold text-white"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>PARTAGER WHATSAPP {WHATSAPP_CEO_NUMBER}</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* POS Directory */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(overview?.pointsDeVente || []).map((pos) => {
                const posMapsUrl = pos.googleMapsUrl || buildGoogleMapsUrl(pos.lat, pos.lng);
                const permLink = permanentLinksDb[pos.posId];
                const hasActivePerm = Boolean(permLink && permLink.statut === 'ACTIF');
                return (
                <div
                  key={pos.posId}
                  className="jlk-glass rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={pos.photoUrl || permanentLogo}
                        alt={pos.nom}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/50"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-lg text-[#FAF7F2]">{pos.nom}</h3>
                          <span className="rounded-md bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                            Stockage Permanent
                          </span>
                        </div>
                        <p className="text-xs text-[#D4AF37]">
                          {formatActivityLabel(pos.typeActivite)} · {pos.reference}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="text-xs text-[#FAF7F2]/75 space-y-1.5">
                    <p>{pos.adresse}</p>
                    <p className="tabular-nums">
                      Tél : {pos.telephone} · Gérant : <strong>{pos.gerantUsername}</strong>
                    </p>
                    {hasActivePerm && permLink && (
                      <p className="text-[11px] font-semibold text-emerald-300">
                        ✅ Lien déjà envoyé à {pos.nom} - Actif depuis le {permLink.dateCreationDisplay} - Expire en {permLink.expireYear}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-0.5">
                      {posMapsUrl ? (
                        <a
                          href={posMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#D4AF37] hover:underline"
                        >
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Voir sur Google Maps - {pos.lat?.toFixed(5)}, {pos.lng?.toFixed(5)}
                          </span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      ) : (
                        <span className="text-[11px] text-[#FAF7F2]/45">
                          GPS non enregistré sur ce POS
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCaptureExistingPosGps(pos)}
                        disabled={updatingPosGpsId === pos.posId}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer disabled:opacity-50"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>
                          {updatingPosGpsId === pos.posId
                            ? 'Capture GPS...'
                            : posMapsUrl
                              ? 'Actualiser GPS'
                              : 'Capturer GPS POS'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openPosCatalogueConfig(pos.posId)}
                      className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Configurer Catalogue de ce POS</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleGenerateInvite(pos.posId)}
                      className="jlk-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{hasActivePerm ? 'Voir Lien Permanent' : 'Lien Permanent (10 ans)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setResetPosTarget(pos)}
                      className="rounded-xl border border-white/20 px-3 py-2 text-xs text-[#FAF7F2]/80 hover:bg-white/5 cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Reset MDP</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onInspectPos(pos.posId)}
                      className="rounded-xl border border-[#D4AF37]/30 px-3 py-2 text-xs text-[#FAF7F2] hover:bg-white/5 cursor-pointer"
                    >
                      Superviser
                    </button>
                  </div>
                </div>
                );
              })}
            </div>

            {/* Active Permanent Gérant Links Tracking (10 ans) */}
            <div className="jlk-glass rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-xl text-[#FAF7F2]">
                Suivi des Gérants & Liens Permanents (Validité 10 Ans)
              </h3>
              {(overview?.pointsDeVente || []).length === 0 ? (
                <p className="text-xs text-[#FAF7F2]/60">
                  Aucun Point de Vente créé pour le moment.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/60">
                      <tr>
                        <th className="py-2 pr-3">Point de Vente</th>
                        <th className="py-2 px-2">Gérant</th>
                        <th className="py-2 px-2">Lien</th>
                        <th className="py-2 px-2">Expiration</th>
                        <th className="py-2 pl-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(overview?.pointsDeVente || []).map((pos) => {
                        const perm = permanentLinksDb[pos.posId];
                        const isPermActive = Boolean(perm && perm.statut === 'ACTIF');
                        const serverInv = (overview?.invitations || []).find(
                          (i) => i.posId === pos.posId && !i.revoked
                        );
                        const activeUrl = perm?.lien || serverInv?.installUrl || '';
                        const waText = encodeURIComponent(
                          `JLK Services — Installez votre application POS "${pos.nom}" en 1 clic (Lien permanent valide 10 ans, installation unique) : ${activeUrl}`
                        );
                        return (
                          <tr key={pos.posId}>
                            <td className="py-3 pr-3 font-medium text-[#FAF7F2]">
                              {pos.nom} ({pos.posId})
                            </td>
                            <td className="py-3 px-2">{pos.gerantUsername}</td>
                            <td className="py-3 px-2">
                              {isPermActive || serverInv ? (
                                <span className="inline-flex items-center rounded-md bg-emerald-500/20 border border-emerald-500/45 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                                  PERMANENT - Envoyé 1x
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-[#FAF7F2]/70">
                                  Prêt à envoyer
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-2 tabular-nums text-[#FAF7F2]/70">
                              {perm ? `${perm.expire} (${perm.expireYear})` : '2036 (10 ans)'}
                            </td>
                            <td className="py-3 pl-2 text-right whitespace-nowrap">
                              <div className="inline-flex flex-wrap items-center justify-end gap-2">
                                {activeUrl ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void copyToClipboard(activeUrl, pos.posId)}
                                      className="rounded-md border border-[#D4AF37]/40 px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer inline-flex items-center gap-1"
                                    >
                                      {copiedInviteId === pos.posId ? (
                                        <Check className="w-3 h-3" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                      <span>COPIER LE LIEN EXISTANT</span>
                                    </button>
                                    <a
                                      href={`https://wa.me/?text=${waText}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="rounded-md border border-emerald-500/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/15 inline-flex items-center gap-1"
                                    >
                                      <Share2 className="w-3 h-3" />
                                      <span>PARTAGER WHATSAPP</span>
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRegenError(null);
                                        setRegenPinInput('');
                                        setRegenModalTarget(pos);
                                      }}
                                      className="rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/15 cursor-pointer"
                                    >
                                      RÉGÉNÉRER LIEN (Désactive l&apos;ancien)
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => void handleGenerateInvite(pos.posId)}
                                    className="jlk-gold-btn rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <Link2 className="w-3 h-3" />
                                    <span>Créer Lien Permanent</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: V4.1 CATALOGUE & STOCK PAR POS (EXCLUSIF CEO) */}
        {activeTab === 'catalogue' && (
          <div className="space-y-6">
            {/* POS Target Selector Bar */}
            <div className="jlk-glass rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-2xl text-[#FAF7F2]">
                  Catalogue & Stock Par Point de Vente (FC)
                </h2>
                <p className="text-xs text-[#FAF7F2]/65">
                  Chaque Point de Vente possède ses propres articles libres, variantes, prix en FC,
                  tarifs salon et consommables isolés.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Sélectionner le Point de Vente à configurer"
                  value={configPosId}
                  onChange={(e) => {
                    setConfigPosId(e.target.value);
                    setShowMasterLegacy(false);
                    setArtEditId(undefined);
                    setSvcEditId(undefined);
                    setConEditId(undefined);
                  }}
                  className="rounded-xl bg-black/80 border border-[#D4AF37]/40 px-4 py-2.5 text-xs font-semibold text-[#FAF7F2]"
                >
                  {(overview?.pointsDeVente || []).length === 0 && (
                    <option value="">Aucun POS créé</option>
                  )}
                  {(overview?.pointsDeVente || []).map((p) => (
                    <option key={p.posId} value={p.posId}>
                      {p.nom} ({formatActivityLabel(p.typeActivite)})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowMasterLegacy((v) => !v)}
                  className="rounded-xl border border-white/15 px-3 py-2.5 text-xs text-[#FAF7F2]/75 hover:bg-white/5 cursor-pointer"
                >
                  {showMasterLegacy ? 'Vue POS Ciblé' : 'Catalogue Maître Global'}
                </button>
              </div>
            </div>

            {!showMasterLegacy && !selectedConfigPos ? (
              <div className="jlk-glass rounded-2xl p-10 text-center space-y-3">
                <p className="text-sm text-[#FAF7F2]/75">
                  Créez d’abord un Point de Vente pour configurer son catalogue et ses stocks.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('pos');
                    setPosFormOpen(true);
                  }}
                  className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Créer un Point de Vente</span>
                </button>
              </div>
            ) : !showMasterLegacy && selectedConfigPos ? (
              <div className="space-y-6">
                {/* V5.0 Unified 3-Tab Config for EVERY POS */}
                <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-xl bg-white/5 border border-[#D4AF37]/25">
                  <button
                    type="button"
                    onClick={() => setSalonConfigSubTab('services')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                      salonConfigSubTab === 'services'
                        ? 'bg-[#D4AF37] text-[#0A0A0A]'
                        : 'text-[#FAF7F2]/75 hover:text-[#FAF7F2]'
                    }`}
                  >
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Grille Services Coiffure ({posServices.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalonConfigSubTab('articles_consommables')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                      salonConfigSubTab === 'articles_consommables'
                        ? 'bg-[#D4AF37] text-[#0A0A0A]'
                        : 'text-[#FAF7F2]/75 hover:text-[#FAF7F2]'
                    }`}
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>
                      Articles Habillement & Consommables ({posArticles.length + posConsommables.length})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSalonConfigSubTab('equipe_qr')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                      salonConfigSubTab === 'equipe_qr'
                        ? 'bg-[#D4AF37] text-[#0A0A0A]'
                        : 'text-[#FAF7F2]/75 hover:text-[#FAF7F2]'
                    }`}
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Équipe & Pointage QR ({posAgents.length})</span>
                  </button>
                </div>

                {/* SUB-TAB 1: FORMULAIRE A1 — GRILLE SERVICES SALON SANS PRIX FIXE */}
                {salonConfigSubTab === 'services' && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      <form
                        onSubmit={handleSaveSalonService}
                        className="jlk-glass rounded-2xl p-6 space-y-4 h-fit"
                      >
                        <div className="flex items-center gap-2">
                          <Scissors className="w-5 h-5 text-[#D4AF37]" />
                          <h3 className="font-display text-xl text-[#FAF7F2]">
                            {svcEditId ? 'Modifier Prestation' : 'Ajouter Prestation Salon'}
                          </h3>
                        </div>

                        <div className="rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 py-2 text-[11px] text-[#F4E3A3]">
                          Grille officielle <strong>sans prix fixe</strong> : le tarif affiche{' '}
                          <span className="font-mono">........................</span> et le Gérant saisit
                          librement le montant perçu (FC ou USD) après chaque service.
                        </div>

                        <div>
                          <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                            Catégorie *
                          </label>
                          <select
                            value={svcCategorie}
                            onChange={(e) =>
                              setSvcCategorie(e.target.value as SalonServiceCategory)
                            }
                            className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                          >
                            {SALON_SERVICE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                            Nom du Service (Saisie Libre) *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={140}
                            value={svcNom}
                            onChange={(e) => setSvcNom(e.target.value)}
                            placeholder="ex. COUPE CHEVEUX HOMME..."
                            className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                          />
                        </div>

                        {/* Quick Service Templates */}
                        <div className="space-y-1.5">
                          <p className="text-[11px] text-[#FAF7F2]/55">
                            Prestations officielles JLK :
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {SALON_GRILLE_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  setSvcCategorie(preset.categorie);
                                  setSvcNom(preset.nomService);
                                }}
                                className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10px] text-[#FAF7F2]/80 hover:border-[#D4AF37]/50 cursor-pointer"
                              >
                                {preset.nomService}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="submit"
                            disabled={savingSvc}
                            className="jlk-gold-btn flex-1 py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            {savingSvc
                              ? 'Enregistrement...'
                              : svcEditId
                                ? 'Mettre à jour Service'
                                : 'Enregistrer Service'}
                          </button>
                          {svcEditId && (
                            <button
                              type="button"
                              onClick={() => {
                                setSvcEditId(undefined);
                                setSvcNom('');
                              }}
                              className="px-3 py-2.5 rounded-xl border border-white/20 text-xs text-[#FAF7F2]/75 cursor-pointer"
                            >
                              Annuler
                            </button>
                          )}
                        </div>
                      </form>

                      <div className="jlk-glass lg:col-span-2 rounded-2xl p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <h3 className="font-display text-xl text-[#FAF7F2]">
                            Grille Services Salon (Sans Prix Fixe) — {selectedConfigPos.nom} ({posServices.length})
                          </h3>
                          <button
                            type="button"
                            disabled={seedingServices}
                            onClick={() => void handleSeedDefaultSalonServices()}
                            className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-3 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/25 cursor-pointer disabled:opacity-50"
                          >
                            {seedingServices
                              ? 'Synchronisation...'
                              : 'Initialiser les 8 prestations officielles'}
                          </button>
                        </div>

                        {posServices.length === 0 ? (
                          <p className="py-10 text-center text-xs text-[#FAF7F2]/60">
                            Aucune prestation configurée pour ce salon. Cliquez sur « Initialiser les
                            8 prestations officielles » ou ajoutez une prestation ci-contre.
                          </p>
                        ) : (
                          <div className="space-y-4">
                            {SALON_SERVICE_CATEGORIES.map((cat) => {
                              const items = posServices.filter((s) => s.categorie === cat);
                              if (items.length === 0) return null;
                              return (
                                <div key={cat} className="space-y-2">
                                  <h4 className="text-xs font-bold text-[#D4AF37] uppercase tracking-wider border-b border-[#D4AF37]/20 pb-1">
                                    {cat}
                                  </h4>
                                  <div className="divide-y divide-white/5">
                                    {items.map((svc) => (
                                      <div
                                        key={svc.id}
                                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                                      >
                                        <span className="font-medium text-[#FAF7F2]">
                                          {svc.nomService}
                                        </span>
                                        <div className="flex items-center gap-3">
                                          <span
                                            title="Tarif libre saisi par le Gérant après prestation"
                                            className="font-mono font-semibold text-[#D4AF37] tracking-widest"
                                          >
                                            ........................
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSvcEditId(svc.id);
                                              setSvcCategorie(svc.categorie);
                                              setSvcNom(svc.nomService);
                                            }}
                                            className="rounded-md border border-[#D4AF37]/35 px-2.5 py-1 text-[11px] text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer"
                                          >
                                            Éditer
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                {/* SUB-TAB 2A: FORMULAIRE A2 — CONSOMMABLES CHARGES AVEC MARQUES (JAMAIS VENDUS) */}
                {salonConfigSubTab === 'articles_consommables' && (
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                      <form
                        onSubmit={handleSaveConsommable}
                        className="jlk-glass rounded-2xl p-6 space-y-4 h-fit"
                      >
                        <h3 className="font-display text-xl text-[#FAF7F2]">
                          {conEditId
                            ? 'Modifier Charge Consommable'
                            : 'Ajouter Consommable Charge (Avec Marque)'}
                        </h3>

                        <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-200">
                          Charges internes Salon uniquement — <strong>ne se vend jamais</strong>. Le
                          Gérant déclare <strong>-1 unité</strong> lors de l’utilisation.
                        </div>

                        <div>
                          <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                            Nom Générique *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={conNomGenerique}
                            onChange={(e) => setConNomGenerique(e.target.value)}
                            placeholder="ex. Champion, Pommade, Gillette, Peigne..."
                            className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                          />
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {CONSUMABLE_BRAND_PRESETS.map((preset) => (
                              <button
                                key={preset.nomGenerique}
                                type="button"
                                onClick={() => {
                                  setConNomGenerique(preset.nomGenerique);
                                  setConMarque(preset.marques[0] || 'Standard');
                                  setConUnite(preset.uniteDefaut);
                                  setConSeuil(String(preset.seuilDefaut));
                                }}
                                className={`rounded-lg border px-2 py-0.5 text-[10px] cursor-pointer ${
                                  conNomGenerique.toLowerCase() === preset.nomGenerique.toLowerCase()
                                    ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#D4AF37]'
                                    : 'border-white/15 bg-white/5 text-[#FAF7F2]/80 hover:border-[#D4AF37]/50'
                                }`}
                              >
                                {preset.nomGenerique}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Marque / Type *
                            </label>
                            <input
                              type="text"
                              required
                              maxLength={80}
                              value={conMarque}
                              onChange={(e) => setConMarque(e.target.value)}
                              placeholder="ex. Classic, Dark, Bic, Olive..."
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                            />
                            {(() => {
                              const match = CONSUMABLE_BRAND_PRESETS.find(
                                (p) =>
                                  p.nomGenerique.toLowerCase() ===
                                  conNomGenerique.trim().toLowerCase()
                              );
                              if (!match) return null;
                              return (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  {match.marques.map((m) => (
                                    <button
                                      key={m}
                                      type="button"
                                      onClick={() => setConMarque(m)}
                                      className={`rounded border px-1.5 py-0.5 text-[10px] cursor-pointer ${
                                        conMarque === m
                                          ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#D4AF37]'
                                          : 'border-white/15 text-[#FAF7F2]/70'
                                      }`}
                                    >
                                      {m}
                                    </button>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>

                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Unité *
                            </label>
                            <select
                              value={conUnite}
                              onChange={(e) => setConUnite(e.target.value)}
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                            >
                              {CONSUMABLE_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Stock Initial *
                            </label>
                            <input
                              type="number"
                              required
                              min="0"
                              step="any"
                              inputMode="decimal"
                              value={conStockInit}
                              onChange={(e) => setConStockInit(e.target.value)}
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Seuil Rouge
                            </label>
                            <input
                              type="number"
                              required
                              min="0"
                              step="any"
                              inputMode="decimal"
                              value={conSeuil}
                              onChange={(e) => setConSeuil(e.target.value)}
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Date Entrée
                            </label>
                            <input
                              type="date"
                              value={conDateEntree}
                              onChange={(e) => setConDateEntree(e.target.value)}
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-2 py-2 text-xs font-mono text-[#FAF7F2]"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={savingCon}
                            className="jlk-gold-btn flex-1 py-2.5 px-4 rounded-xl text-xs font-bold cursor-pointer"
                          >
                            {savingCon
                              ? 'Enregistrement...'
                              : conEditId
                                ? 'Mettre à jour Charge'
                                : 'Enregistrer Consommable Charge'}
                          </button>
                          {conEditId && (
                            <button
                              type="button"
                              onClick={() => {
                                setConEditId(undefined);
                                setConNomGenerique('Champion');
                                setConMarque('Classic');
                                setConUnite('boîte');
                              }}
                              className="px-3 py-2.5 rounded-xl border border-white/20 text-xs text-[#FAF7F2]/75 cursor-pointer"
                            >
                              Annuler
                            </button>
                          )}
                        </div>
                      </form>

                      <div className="jlk-glass lg:col-span-2 rounded-2xl p-6 space-y-4">
                        <h3 className="font-display text-xl text-[#FAF7F2]">
                          Stock Consommables Charges — {selectedConfigPos.nom} (
                          {posConsommables.length})
                        </h3>
                        {posConsommables.length === 0 ? (
                          <p className="py-8 text-center text-xs text-[#FAF7F2]/60">
                            Aucun consommable configuré. Ajoutez Champion (Classic/Dark), Pommade
                            (Sport/Olive), Gillette (Bic/Bleu/Jaune), Peigne (Petit/Grand), etc.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {posConsommables.map((c) => {
                              const pct =
                                c.quantiteStockInitiale > 0
                                  ? Math.min(
                                      100,
                                      Math.round(
                                        (c.quantiteStockRestante / c.quantiteStockInitiale) * 100
                                      )
                                    )
                                  : 0;
                              const isLow = c.quantiteStockRestante <= c.seuilAlerte;
                              return (
                                <div
                                  key={c.id}
                                  className="rounded-xl bg-black/50 border border-white/10 p-3.5 space-y-2 text-xs"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <p className="font-semibold text-[#FAF7F2]">{c.nom}</p>
                                      <p className="text-[11px] text-[#FAF7F2]/60">
                                        Charge interne Salon · Unité : {c.unite || 'pièce'}
                                        {c.dateEntree ? ` · Entrée : ${c.dateEntree}` : ''} · Seuil :{' '}
                                        {c.seuilAlerte}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <span
                                        className={`font-mono font-bold tabular-nums ${
                                          isLow ? 'text-red-400' : 'text-[#D4AF37]'
                                        }`}
                                      >
                                        {c.quantiteStockRestante} / {c.quantiteStockInitiale}{' '}
                                        {c.unite || ''}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setConEditId(c.id);
                                          setConNomGenerique(c.nomGenerique || c.nom);
                                          setConMarque(c.marque || 'Standard');
                                          setConUnite(c.unite || 'pièce');
                                          setConDateEntree(c.dateEntree || getKinshasaDateKey());
                                          setConStockInit(String(c.quantiteStockInitiale));
                                          setConSeuil(String(c.seuilAlerte));
                                        }}
                                        className="rounded-md border border-[#D4AF37]/35 px-2.5 py-1 text-[11px] text-[#D4AF37] cursor-pointer"
                                      >
                                        Éditer
                                      </button>
                                    </div>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                                    <div
                                      className={`h-full transition-all ${
                                        isLow ? 'bg-red-500' : 'bg-[#D4AF37]'
                                      }`}
                                      style={{width: `${pct}%`}}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                {/* SUB-TAB 2B: FREE-FORM ARTICLE + NOTION-STYLE VARIANTS MATRIX (AVAILABLE FOR EVERY POS) */}
                {salonConfigSubTab === 'articles_consommables' && (
                  <div className="space-y-6">
                    <form
                      onSubmit={handleSavePosArticle}
                      className="jlk-glass-bordeaux rounded-2xl p-6 space-y-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <Package className="w-5 h-5 text-[#D4AF37]" />
                          <h3 className="font-display text-xl text-[#FAF7F2]">
                            {artEditId
                              ? 'Modifier Article & Variantes'
                              : `Ajouter un Nouvel Article Libre — ${selectedConfigPos.nom}`}
                          </h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {!artEditId && (
                            <button
                              type="button"
                              onClick={() => {
                                const ex = HABILLEMENT_QUICK_EXAMPLES[0];
                                setArtNomLibre(ex.nomArticleLibre);
                                setArtCategorie(ex.categorie);
                                setArtVariants(
                                  ex.variants.map((v) => ({
                                    sku: '',
                                    marqueLibre: v.marqueLibre,
                                    taille: v.taille,
                                    couleur: v.couleur,
                                    prixAchat: String(v.prixAchat),
                                    prixVente: String(v.prixVente),
                                    quantiteStockInitiale: String(v.quantiteStockInitiale),
                                    codeBarre: '',
                                  }))
                                );
                              }}
                              className="rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
                            >
                              Exemple Rapide (Robe Zara / H&M)
                            </button>
                          )}
                          {artEditId && (
                            <button
                              type="button"
                              onClick={() => {
                                setArtEditId(undefined);
                                setArtNomLibre('');
                                setArtDescription('');
                                setArtVariants([createEmptyVariantRow()]);
                              }}
                              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs text-[#FAF7F2]/80 cursor-pointer"
                            >
                              Nouvel Article
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                            Nom Article Libre *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={140}
                            value={artNomLibre}
                            onChange={(e) => setArtNomLibre(e.target.value)}
                            placeholder="ex. Robe Soirée, iPhone 15 Pro Max, Dior Sauvage..."
                            className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                            Catégorie *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={artCategorie}
                            onChange={(e) => setArtCategorie(e.target.value)}
                            placeholder="Vêtements Femmes, Smartphones..."
                            className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                            Seuil Alerte Stock (Rouge)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            inputMode="decimal"
                            value={artSeuil}
                            onChange={(e) => setArtSeuil(e.target.value)}
                            className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {HABILLEMENT_CATEGORY_SUGGESTIONS.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setArtCategorie(cat)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                              artCategorie === cat
                                ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#D4AF37]'
                                : 'border-white/15 bg-black/40 text-[#FAF7F2]/75'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>

                      {/* Notion-Style Editable Variants Matrix */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                            Matrice de Variantes (Prix en FC & Stock Initial)
                          </h4>
                          <button
                            type="button"
                            onClick={() =>
                              setArtVariants((prev) => [...prev, createEmptyVariantRow()])
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Ajouter une variante</span>
                          </button>
                        </div>

                        <div className="overflow-x-auto rounded-xl border border-[#D4AF37]/25 bg-black/55">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/65">
                              <tr>
                                <th className="py-2.5 px-2.5">Marque Libre *</th>
                                <th className="py-2.5 px-2">Taille / Capacité *</th>
                                <th className="py-2.5 px-2">Couleur *</th>
                                <th className="py-2.5 px-2">Prix Achat (FC)</th>
                                <th className="py-2.5 px-2">Prix Vente (FC) *</th>
                                <th className="py-2.5 px-2">Stock Initial *</th>
                                <th className="py-2.5 px-2">Code Barre</th>
                                <th className="py-2.5 px-2">SKU Auto</th>
                                <th className="py-2.5 px-2 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/10">
                              {artVariants.map((row, idx) => {
                                const previewSku =
                                  row.sku.trim() ||
                                  generateVariantSku(
                                    selectedConfigPos.posId,
                                    artNomLibre || 'ART',
                                    row.marqueLibre || 'MRQ',
                                    row.taille || 'STD',
                                    row.couleur || 'CLR',
                                    idx + 1
                                  );
                                return (
                                  <tr key={idx}>
                                    <td className="p-2">
                                      <input
                                        type="text"
                                        required
                                        maxLength={80}
                                        value={row.marqueLibre}
                                        onChange={(e) =>
                                          setArtVariants((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? {...r, marqueLibre: e.target.value} : r
                                            )
                                          )
                                        }
                                        placeholder="Zara / Apple"
                                        className="w-28 rounded-lg bg-black/70 border border-white/15 px-2 py-1.5 text-xs text-[#FAF7F2]"
                                      />
                                    </td>
                                    <td className="p-2">
                                      <input
                                        type="text"
                                        required
                                        maxLength={40}
                                        value={row.taille}
                                        onChange={(e) =>
                                          setArtVariants((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? {...r, taille: e.target.value} : r
                                            )
                                          )
                                        }
                                        placeholder="M / 256Go"
                                        className="w-24 rounded-lg bg-black/70 border border-white/15 px-2 py-1.5 text-xs text-[#FAF7F2]"
                                      />
                                    </td>
                                    <td className="p-2">
                                      <input
                                        type="text"
                                        required
                                        maxLength={60}
                                        value={row.couleur}
                                        onChange={(e) =>
                                          setArtVariants((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? {...r, couleur: e.target.value} : r
                                            )
                                          )
                                        }
                                        placeholder="Noir / Or"
                                        className="w-24 rounded-lg bg-black/70 border border-white/15 px-2 py-1.5 text-xs text-[#FAF7F2]"
                                      />
                                    </td>
                                    <td className="p-2">
                                      <input
                                        type="number"
                                        min="0"
                                        step="any"
                                        inputMode="decimal"
                                        value={row.prixAchat}
                                        onChange={(e) =>
                                          setArtVariants((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? {...r, prixAchat: e.target.value} : r
                                            )
                                          )
                                        }
                                        className="w-24 rounded-lg bg-black/70 border border-white/15 px-2 py-1.5 text-xs font-mono text-[#FAF7F2]"
                                      />
                                    </td>
                                    <td className="p-2">
                                      <input
                                        type="number"
                                        required
                                        min="0.01"
                                        step="any"
                                        inputMode="decimal"
                                        value={row.prixVente}
                                        onChange={(e) =>
                                          setArtVariants((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? {...r, prixVente: e.target.value} : r
                                            )
                                          )
                                        }
                                        placeholder="25000"
                                        className="w-28 rounded-lg bg-black/70 border border-[#D4AF37]/40 px-2 py-1.5 text-xs font-mono text-[#D4AF37]"
                                      />
                                      {Number(row.prixVente) > 0 && effectiveRate > 0 && (
                                        <p className="mt-0.5 text-[10px] font-mono text-[#FAF7F2]/60 tabular-nums whitespace-nowrap">
                                          ≈ {formatCurrencyUSD(Number(row.prixVente) / effectiveRate)}
                                        </p>
                                      )}
                                    </td>
                                    <td className="p-2">
                                      <input
                                        type="number"
                                        required
                                        min="0"
                                        step="any"
                                        inputMode="decimal"
                                        value={row.quantiteStockInitiale}
                                        onChange={(e) =>
                                          setArtVariants((prev) =>
                                            prev.map((r, i) =>
                                              i === idx
                                                ? {...r, quantiteStockInitiale: e.target.value}
                                                : r
                                            )
                                          )
                                        }
                                        className="w-20 rounded-lg bg-black/70 border border-white/15 px-2 py-1.5 text-xs font-mono text-[#FAF7F2]"
                                      />
                                    </td>
                                    <td className="p-2">
                                      <input
                                        type="text"
                                        maxLength={80}
                                        value={row.codeBarre}
                                        onChange={(e) =>
                                          setArtVariants((prev) =>
                                            prev.map((r, i) =>
                                              i === idx ? {...r, codeBarre: e.target.value} : r
                                            )
                                          )
                                        }
                                        placeholder="Optionnel"
                                        className="w-24 rounded-lg bg-black/70 border border-white/15 px-2 py-1.5 text-xs font-mono text-[#FAF7F2]"
                                      />
                                    </td>
                                    <td className="p-2 font-mono text-[10px] text-[#FAF7F2]/60 whitespace-nowrap">
                                      {previewSku}
                                    </td>
                                    <td className="p-2 text-right">
                                      {artVariants.length > 1 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setArtVariants((prev) =>
                                              prev.filter((_, i) => i !== idx)
                                            )
                                          }
                                          className="p-1 text-red-400 hover:bg-red-500/15 rounded cursor-pointer"
                                          aria-label="Supprimer variante"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={savingArtPos}
                          className="jlk-gold-btn rounded-xl px-6 py-2.5 text-xs font-bold cursor-pointer"
                        >
                          {savingArtPos
                            ? 'Enregistrement...'
                            : artEditId
                              ? 'Mettre à jour Article & Variantes'
                              : 'Enregistrer Article dans ce POS'}
                        </button>
                      </div>
                    </form>

                    {/* Exhaustive List of Configured POS Articles */}
                    <div className="jlk-glass rounded-2xl p-6 space-y-4">
                      <h3 className="font-display text-xl text-[#FAF7F2]">
                        Articles & Stocks Actifs — {selectedConfigPos.nom} ({posArticles.length})
                      </h3>
                      {posArticles.length === 0 ? (
                        <p className="py-8 text-center text-xs text-[#FAF7F2]/60">
                          Aucun article enregistré sur ce POS. Utilisez le formulaire ci-dessus pour
                          ajouter vos articles libres et variantes.
                        </p>
                      ) : (
                        <div className="space-y-4">
                          {posArticles.map((art) => {
                            const pct =
                              art.stockTotalInitial > 0
                                ? Math.min(
                                    100,
                                    Math.round(
                                      (art.stockTotalRestant / art.stockTotalInitial) * 100
                                    )
                                  )
                                : 0;
                            const isLow = art.stockTotalRestant <= art.seuilAlerte;
                            return (
                              <div
                                key={art.id}
                                className="rounded-xl border border-white/10 bg-black/50 p-4 space-y-3"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div>
                                    <h4 className="font-display text-lg text-[#FAF7F2]">
                                      {art.nomArticleLibre}
                                    </h4>
                                    <p className="text-xs text-[#D4AF37]">
                                      {art.categorie} · {art.variants.length} variante(s)
                                    </p>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`font-mono text-xs font-bold tabular-nums ${
                                        isLow ? 'text-red-400' : 'text-[#D4AF37]'
                                      }`}
                                    >
                                      Stock : {art.stockTotalRestant} / {art.stockTotalInitial}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => startEditPosArticle(art)}
                                      className="rounded-lg border border-[#D4AF37]/40 px-2.5 py-1 text-[11px] text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer"
                                    >
                                      Éditer
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleArchivePosArticle(art.id)}
                                      className="rounded-lg border border-red-500/40 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-500/15 cursor-pointer"
                                    >
                                      Archiver
                                    </button>
                                  </div>
                                </div>

                                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                                  <div
                                    className={`h-full ${isLow ? 'bg-red-500' : 'bg-[#D4AF37]'}`}
                                    style={{width: `${pct}%`}}
                                  />
                                </div>

                                <div className="overflow-x-auto">
                                  <table className="w-full text-left text-[11px]">
                                    <thead className="text-[#FAF7F2]/55 border-b border-white/10">
                                      <tr>
                                        <th className="py-1.5 pr-2">SKU</th>
                                        <th className="py-1.5 px-2">Marque</th>
                                        <th className="py-1.5 px-2">Taille</th>
                                        <th className="py-1.5 px-2">Couleur</th>
                                        <th className="py-1.5 px-2 text-right">Prix Vente</th>
                                        <th className="py-1.5 pl-2 text-right">Restant</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                      {art.variants.map((v) => (
                                        <tr key={v.sku}>
                                          <td className="py-1.5 pr-2 font-mono text-[#FAF7F2]/65">
                                            {v.sku}
                                          </td>
                                          <td className="py-1.5 px-2">{v.marqueLibre}</td>
                                          <td className="py-1.5 px-2">{v.taille}</td>
                                          <td className="py-1.5 px-2">{v.couleur}</td>
                                          <td className="py-1.5 px-2 text-right font-mono text-[#D4AF37] tabular-nums">
                                            {formatDualCurrency(v.prixVente, effectiveRate, v.prixVenteUSD)}
                                          </td>
                                          <td
                                            className={`py-1.5 pl-2 text-right font-mono font-semibold tabular-nums ${
                                              v.quantiteStockRestante <= art.seuilAlerte
                                                ? 'text-red-400'
                                                : 'text-[#FAF7F2]'
                                            }`}
                                          >
                                            {v.quantiteStockRestante} / {v.quantiteStockInitiale}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* SUB-TAB 3: V5.0 ÉQUIPE & POINTAGE QR CODE (PNG + A4 PRINT) */}
                {salonConfigSubTab === 'equipe_qr' && (
                  <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                    {/* Left: Team Agents Form + Active Directory */}
                    <div className="lg:col-span-3 space-y-6">
                      <form
                        onSubmit={handleSaveAgent}
                        className="jlk-glass rounded-2xl p-6 space-y-4"
                      >
                        <div className="flex items-center gap-2.5">
                          <Users className="w-5 h-5 text-[#D4AF37]" />
                          <h3 className="font-display text-xl text-[#FAF7F2]">
                            Ajouter un Agent — {selectedConfigPos.nom}
                          </h3>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Nom Complet *
                            </label>
                            <input
                              type="text"
                              required
                              minLength={2}
                              maxLength={140}
                              value={agentNom}
                              onChange={(e) => setAgentNom(e.target.value)}
                              placeholder="ex. Grace Kabongo"
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Fonction *
                            </label>
                            <select
                              value={agentFonction}
                              onChange={(e) => setAgentFonction(e.target.value as AgentFonction)}
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                            >
                              {AGENT_FONCTIONS.map((fn) => (
                                <option key={fn} value={fn}>
                                  {fn}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Téléphone *
                            </label>
                            <input
                              type="text"
                              required
                              minLength={6}
                              maxLength={40}
                              value={agentTel}
                              onChange={(e) => setAgentTel(e.target.value)}
                              placeholder="+243 897 094 806"
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                              Photo (URL Optionnelle)
                            </label>
                            <input
                              type="url"
                              maxLength={2000}
                              value={agentPhoto}
                              onChange={(e) => setAgentPhoto(e.target.value)}
                              placeholder="https://... (facultatif)"
                              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={savingAgent}
                            className="jlk-gold-btn rounded-xl px-5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
                          >
                            <Plus className="w-4 h-4" />
                            <span>{savingAgent ? 'Enregistrement...' : 'Ajouter à l’Équipe'}</span>
                          </button>
                        </div>
                      </form>

                      <div className="jlk-glass rounded-2xl p-6 space-y-4">
                        <h3 className="font-display text-xl text-[#FAF7F2]">
                          Équipe Active ({posAgents.length})
                        </h3>
                        {posAgents.length === 0 ? (
                          <p className="text-xs text-[#FAF7F2]/60 py-6 text-center">
                            Aucun agent actif enregistré sur ce point de vente.
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {posAgents.map((ag) => (
                              <div
                                key={ag.id}
                                className="rounded-xl border border-white/10 bg-black/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <img
                                    src={ag.photoUrl || permanentLogo}
                                    alt={ag.nomComplet}
                                    referrerPolicy="no-referrer"
                                    className="w-10 h-10 rounded-full object-cover border border-[#D4AF37]/40 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p className="font-semibold text-[#FAF7F2] truncate">
                                      {ag.nomComplet}
                                    </p>
                                    <p className="text-[11px] text-[#D4AF37]">
                                      {ag.fonction} · <span className="font-mono">{ag.telephone}</span>
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleArchiveAgent(ag)}
                                  className="rounded-lg border border-red-500/40 px-2.5 py-1 text-[11px] text-red-300 hover:bg-red-500/15 cursor-pointer"
                                >
                                  Archiver
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: QR Code Pointage POS Card (Download PNG + Print A4) */}
                    <div className="lg:col-span-2 jlk-glass rounded-2xl p-6 space-y-4 h-fit border border-[#D4AF37]/40">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <QrCode className="w-5 h-5 text-[#D4AF37]" />
                          <h3 className="font-display text-xl text-[#FAF7F2]">
                            QR Pointage Officiel
                          </h3>
                        </div>
                        <span className="text-[10px] font-mono text-[#D4AF37] uppercase">
                          Valide 1 an
                        </span>
                      </div>

                      <p className="text-xs text-[#FAF7F2]/70 leading-relaxed">
                        Affichez ce QR Code à l’entrée de{' '}
                        <strong className="text-[#FAF7F2]">{selectedConfigPos.nom}</strong> (
                        {selectedConfigPos.reference}). Chaque agent le scanne à son arrivée avec
                        sa position GPS.
                      </p>

                      {qrDataUrl ? (
                        <div className="rounded-2xl bg-[#FAF7F2] p-4 flex flex-col items-center justify-center border-2 border-[#D4AF37]">
                          <img
                            src={qrDataUrl}
                            alt={`QR Code Pointage ${selectedConfigPos.reference}`}
                            className="w-56 h-56 object-contain"
                          />
                          <p className="mt-2 font-mono text-[11px] font-bold text-[#0A0A0A]">
                            {selectedConfigPos.reference}
                          </p>
                        </div>
                      ) : (
                        <div className="h-56 rounded-2xl bg-black/50 border border-white/10 flex items-center justify-center text-xs text-[#FAF7F2]/50">
                          Génération du QR Code…
                        </div>
                      )}

                      {qrInfo && (
                        <div className="rounded-xl bg-black/60 border border-white/10 p-3 space-y-1">
                          <p className="text-[10px] uppercase tracking-wider text-[#FAF7F2]/55">
                            URL Embarquée (Production)
                          </p>
                          <p className="font-mono text-[10px] text-[#D4AF37] break-all">
                            {qrInfo.qrUrl}
                          </p>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={handleDownloadQrPng}
                          disabled={!qrDataUrl}
                          className="jlk-gold-btn rounded-xl py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Télécharger PNG</span>
                        </button>
                        <button
                          type="button"
                          onClick={handlePrintQrA4}
                          disabled={!qrDataUrl}
                          className="rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 py-2.5 px-3 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Imprimer A4</span>
                        </button>
                      </div>

                      {qrInfo && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(qrInfo.qrUrl);
                                setCopiedQrUrl(true);
                                window.setTimeout(() => setCopiedQrUrl(false), 2000);
                              } catch {
                                setErrorMsg('Copie bloquée par le navigateur.');
                              }
                            }}
                            className="flex-1 rounded-xl border border-white/20 px-3 py-2 text-xs text-[#FAF7F2]/85 hover:bg-white/5 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {copiedQrUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedQrUrl ? 'Lien Copié' : 'Copier Lien QR'}</span>
                          </button>

                          <a
                            href={qrInfo.previewUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 inline-flex items-center justify-center gap-1.5"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Tester Scan</span>
                          </a>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleRegenerateQr()}
                        disabled={regeneratingQr}
                        className="w-full rounded-xl border border-white/15 py-2 px-3 text-[11px] text-[#FAF7F2]/70 hover:text-[#FAF7F2] hover:bg-white/5 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${regeneratingQr ? 'animate-spin' : ''}`} />
                        <span>{regeneratingQr ? 'Régénération...' : 'Régénérer QR (Nouveau Jeton 1 an)'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Legacy Master Catalogue Fallback View */
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={handleSaveCatalogue}
                  className="jlk-glass rounded-2xl p-6 space-y-4 h-fit"
                >
                  <div className="flex items-center gap-2.5">
                    <Package className="w-5 h-5 text-[#D4AF37]" />
                    <h2 className="font-display text-xl text-[#FAF7F2]">
                      {catEditId ? 'Modifier Article Maître' : 'Catalogue Maître Global'}
                    </h2>
                  </div>
                  <div>
                    <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                      Nom de l’article *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={catNom}
                      onChange={(e) => setCatNom(e.target.value)}
                      className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#FAF7F2]/80 mb-1">Univers *</label>
                      <select
                        value={catType}
                        onChange={(e) => setCatType(e.target.value as ActivityType)}
                        className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                      >
                        <option value="JLK-MULTI">JLK EMPIRE UNIFIÉ</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#FAF7F2]/80 mb-1">Catégorie *</label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={catCategory}
                        onChange={(e) => setCatCategory(e.target.value)}
                        className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                        Prix Vente (FC)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        required
                        value={catPrice}
                        onChange={(e) => setCatPrice(e.target.value)}
                        className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#FAF7F2]/80 mb-1">Seuil</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        required
                        value={catAlert}
                        onChange={(e) => setCatAlert(e.target.value)}
                        className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#FAF7F2]/80 mb-1">Unité</label>
                      <input
                        type="text"
                        required
                        maxLength={32}
                        value={catUnit}
                        onChange={(e) => setCatUnit(e.target.value)}
                        className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-[#FAF7F2]/80 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={catIsService}
                      onChange={(e) => setCatIsService(e.target.checked)}
                      className="accent-[#D4AF37]"
                    />
                    <span>Prestation de service</span>
                  </label>
                  <button
                    type="submit"
                    disabled={savingCat}
                    className="jlk-gold-btn w-full py-3 px-4 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    {savingCat ? 'Enregistrement...' : 'Enregistrer'}
                  </button>
                </form>

                <div className="jlk-glass lg:col-span-2 rounded-2xl p-6 space-y-4">
                  <h2 className="font-display text-xl text-[#FAF7F2]">
                    Catalogue Maître Global ({filteredCatalogue.length})
                  </h2>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/60">
                        <tr>
                          <th className="py-2 pr-3">Désignation</th>
                          <th className="py-2 px-2">Univers</th>
                          <th className="py-2 px-2 text-right">Prix Vente</th>
                          <th className="py-2 pl-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {filteredCatalogue.map((art) => (
                          <tr key={art.articleId}>
                            <td className="py-3 pr-3 font-medium text-[#FAF7F2]">{art.nom}</td>
                            <td className="py-3 px-2 text-[#FAF7F2]/75">{art.typeActivite}</td>
                            <td className="py-3 px-2 text-right font-mono text-[#D4AF37] tabular-nums">
                              {art.prixVente > 0
                                ? formatDualCurrency(art.prixVente, effectiveRate)
                                : 'En attente CEO'}
                            </td>
                            <td className="py-3 pl-2 text-right">
                              <button
                                type="button"
                                onClick={() => startEditArticle(art)}
                                className="rounded-md border border-[#D4AF37]/35 px-2.5 py-1 text-[11px] text-[#D4AF37] cursor-pointer"
                              >
                                Éditer
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: V5.0 POINTAGES EN TEMPS RÉEL (SANS CARTE PAYANTE, LIENS MAPS GRATUITS + WHATSAPP CEO) */}
        {activeTab === 'pointages' && (
          <div className="space-y-6">
            <div className="jlk-glass rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5">
                <h2 className="font-display text-2xl text-[#FAF7F2]">
                  Pointages en Temps Réel · Kinshasa (Seuil 08:00)
                </h2>
                <p className="text-xs text-[#FAF7F2]/65">
                  Suivi GPS gratuit via Google Maps et notifications directes WhatsApp / Appel vers Direction.
                </p>
                <CeoQuickContactActions compact showNumberLabel />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="rounded-xl border border-[#D4AF37]/45 bg-black/70 px-4 py-2 text-right">
                  <p className="text-[10px] uppercase tracking-wider text-[#FAF7F2]/55 flex items-center justify-end gap-1">
                    <Clock className="w-3 h-3 text-[#D4AF37]" />
                    <span>Africa/Kinshasa</span>
                  </p>
                  <p className="font-mono text-lg font-bold text-[#D4AF37] tabular-nums">
                    {kinshasaTime}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadOverview()}
                  className="rounded-xl border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Actualiser</span>
                </button>
              </div>
            </div>

            {/* KPI Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="jlk-glass rounded-2xl p-5">
                <p className="text-xs text-[#FAF7F2]/65">Total Pointages Filtrés</p>
                <p className="mt-2 font-mono text-2xl font-bold text-[#FAF7F2] tabular-nums">
                  {pointageSummary.total}
                </p>
              </div>
              <div className="jlk-glass rounded-2xl p-5 border border-emerald-500/30">
                <p className="text-xs text-emerald-300/80">À l’heure (≤ 08:00)</p>
                <p className="mt-2 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  {pointageSummary.onTime}
                </p>
              </div>
              <div className="jlk-glass rounded-2xl p-5 border border-red-500/30">
                <p className="text-xs text-red-300/80">Retards (&gt; 08:00 Kinshasa)</p>
                <p className="mt-2 font-mono text-2xl font-bold text-red-400 tabular-nums">
                  {pointageSummary.late}
                </p>
              </div>
            </section>

            {/* Filters Bar */}
            <div className="jlk-glass rounded-2xl p-4 flex flex-wrap items-center gap-3">
              <select
                value={pointagePosFilter}
                onChange={(e) => {
                  setPointagePosFilter(e.target.value);
                  setPointageAgentFilter('ALL');
                }}
                className="rounded-xl bg-black/75 border border-[#D4AF37]/30 px-3 py-2 text-xs text-[#FAF7F2]"
              >
                <option value="ALL">Tous les Points de Vente</option>
                {(overview?.pointsDeVente || []).map((p) => (
                  <option key={p.posId} value={p.posId}>
                    {p.nom}
                  </option>
                ))}
              </select>

              <select
                value={pointageAgentFilter}
                onChange={(e) => setPointageAgentFilter(e.target.value)}
                className="rounded-xl bg-black/75 border border-[#D4AF37]/30 px-3 py-2 text-xs text-[#FAF7F2]"
              >
                <option value="ALL">Tous les Agents</option>
                {allAgentsOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nomComplet} ({a.fonction})
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-2">
                <label className="text-xs text-[#FAF7F2]/65">Jour :</label>
                <input
                  type="date"
                  value={pointageDateFilter}
                  onChange={(e) => setPointageDateFilter(e.target.value)}
                  className="rounded-xl bg-black/75 border border-[#D4AF37]/30 px-3 py-2 text-xs text-[#FAF7F2] tabular-nums"
                />
                {pointageDateFilter && (
                  <button
                    type="button"
                    onClick={() => setPointageDateFilter('')}
                    className="rounded-lg border border-white/15 px-2.5 py-2 text-[11px] text-[#FAF7F2]/75 hover:bg-white/5 cursor-pointer"
                  >
                    Tout le mois
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <label className="text-xs text-[#FAF7F2]/65">Calendrier Mois :</label>
                <input
                  type="month"
                  value={pointageMonthFilter}
                  onChange={(e) => setPointageMonthFilter(e.target.value)}
                  className="rounded-xl bg-black/75 border border-[#D4AF37]/30 px-3 py-2 text-xs text-[#FAF7F2] tabular-nums"
                />
              </div>
            </div>

            {/* Real-time Pointages Table (Free Direct Google Maps Links + WhatsApp CEO) */}
            <div className="jlk-glass rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-xl text-[#FAF7F2]">
                  Journal des Pointages ({filteredPointages.length})
                </h3>
                <span className="text-xs text-[#FAF7F2]/60">
                  {pointageDateFilter ? `Date : ${pointageDateFilter}` : `Mois : ${pointageMonthFilter}`}
                </span>
              </div>

              {filteredPointages.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#FAF7F2]/60">
                  Aucun pointage enregistré pour cette sélection. Scannez le QR Code d’un Point de
                  Vente pour tester l’enregistrement en temps réel.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/60">
                      <tr>
                        <th className="py-2.5 pr-3">Heure (Kinshasa)</th>
                        <th className="py-2.5 px-2">Agent</th>
                        <th className="py-2.5 px-2">Fonction</th>
                        <th className="py-2.5 px-2">POS</th>
                        <th className="py-2.5 px-2">Statut</th>
                        <th className="py-2.5 px-2">Lien Maps</th>
                        <th className="py-2.5 pl-2 text-right">WhatsApp CEO</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {filteredPointages.map((p) => {
                        const mapsUrl = `https://www.google.com/maps?q=${p.lat},${p.lng}`;
                        const waUrl =
                          p.waMeUrl ||
                          `https://wa.me/${WHATSAPP_CEO_WA_DIGITS}?text=${encodeURIComponent(
                            p.messagePointage ||
                              `Pointage ${p.agentNom} (${p.fonction}) à ${p.heureKinshasa} — ${p.posNom}\n${mapsUrl}`
                          )}`;
                        return (
                          <tr key={p.id} className="hover:bg-white/[0.02]">
                            <td className="py-3 pr-3 font-mono tabular-nums whitespace-nowrap">
                              <span className="font-bold text-[#FAF7F2]">{p.heureKinshasa}</span>
                              <span className="block text-[10px] text-[#FAF7F2]/55">{p.dateKey}</span>
                            </td>
                            <td className="py-3 px-2 font-semibold text-[#FAF7F2]">
                              {p.agentNom}
                            </td>
                            <td className="py-3 px-2 text-[#D4AF37]">{p.fonction}</td>
                            <td className="py-3 px-2 text-[#FAF7F2]/80">{p.posNom}</td>
                            <td className="py-3 px-2 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                  p.enRetard
                                    ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                    : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                <span>{p.statut}</span>
                              </span>
                            </td>
                            <td className="py-3 px-2 whitespace-nowrap">
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#D4AF37] hover:underline font-mono text-[11px]"
                              >
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  Voir sur Google Maps - {p.lat.toFixed(5)}, {p.lng.toFixed(5)}
                                </span>
                              </a>
                            </td>
                            <td className="py-3 pl-2 text-right whitespace-nowrap">
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                              >
                                <Share2 className="w-3 h-3" />
                                <span>WhatsApp CEO</span>
                              </a>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Monthly Attendance Calendar */}
            <div className="jlk-glass rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-display text-xl text-[#FAF7F2]">
                  Calendrier Mensuel des Présences ({pointageMonthFilter})
                </h3>
                <div className="flex items-center gap-4 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" /> À l’heure
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-red-300">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-400" /> Retard (&gt; 08:00)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 text-center text-[11px] text-[#FAF7F2]/55 font-semibold">
                {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-2">
                {monthCalendarDays.map((cell, idx) =>
                  !cell ? (
                    <div key={`empty-${idx}`} className="h-16 rounded-xl bg-white/[0.02]" />
                  ) : (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setPointageDateFilter(cell.dateKey)}
                      className={`h-16 rounded-xl border p-2 text-left flex flex-col justify-between cursor-pointer transition-colors ${
                        pointageDateFilter === cell.dateKey
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15'
                          : 'border-white/10 bg-black/45 hover:border-[#D4AF37]/40'
                      }`}
                    >
                      <span className="font-mono text-xs font-bold text-[#FAF7F2] tabular-nums">
                        {cell.dayNum}
                      </span>
                      <div className="flex items-center gap-1.5 font-mono text-[10px] tabular-nums">
                        {cell.onTime > 0 && (
                          <span className="text-emerald-400 font-bold">{cell.onTime}✓</span>
                        )}
                        {cell.late > 0 && (
                          <span className="text-red-400 font-bold">{cell.late}!</span>
                        )}
                      </div>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: HISTORIQUE, CLOTURES & LOGS CORRECTIONS */}
        {activeTab === 'historique' && (
          <div className="space-y-6">
            <div className="jlk-glass rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="font-display text-2xl text-[#FAF7F2]">
                  Historique Confidentiel CEO & Clôtures 00:00 Kinshasa
                </h2>
                <p className="text-xs text-[#FAF7F2]/65">
                  Les tableaux des jours passés et clôtures journalières sont strictement cachés
                  aux gérants.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={filterPosId}
                  onChange={(e) => setFilterPosId(e.target.value)}
                  className="rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-xs text-[#FAF7F2]"
                >
                  <option value="ALL">Tous les Points de Vente</option>
                  {(overview?.pointsDeVente || []).map((p) => (
                    <option key={p.posId} value={p.posId}>
                      {p.nom}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleManualRollover()}
                  className="rounded-xl border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer"
                >
                  Clôturer Date ({selectedDateKey})
                </button>
              </div>
            </div>

            {/* V4.3 Historique des Ventes (Bi-Devise) */}
            <div className="jlk-glass rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-xl text-[#FAF7F2]">
                  Historique des Ventes Bi-Devise ({selectedDateKey})
                </h3>
                <span className="text-xs font-mono text-[#D4AF37] tabular-nums">
                  {biDeviseSalesHistory.length} opération(s)
                </span>
              </div>
              {biDeviseSalesHistory.length === 0 ? (
                <p className="text-xs text-[#FAF7F2]/60">
                  Aucune vente enregistrée pour cette sélection.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/60">
                      <tr>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 px-2">POS</th>
                        <th className="py-2 px-2">Article / Prestation</th>
                        <th className="py-2 px-2 text-right">Montant Reçu</th>
                        <th className="py-2 px-2 text-right">Équivalent</th>
                        <th className="py-2 pl-2 text-right">Taux Utilisé</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {biDeviseSalesHistory.map((row) => (
                        <tr key={row.id} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-[#FAF7F2]/70 whitespace-nowrap">
                            {getKinshasaDateTimeDisplay(row.dateMs)}
                          </td>
                          <td className="py-2.5 px-2 text-[#FAF7F2]/85">{row.posNom}</td>
                          <td className="py-2.5 px-2">
                            <p className="font-medium text-[#FAF7F2]">{row.label}</p>
                            <p className="text-[10px] text-[#FAF7F2]/55">
                              {row.factureNumero}
                              {row.statut !== 'VALIDE' ? ` · ${row.statut}` : ''}
                            </p>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono font-bold text-[#D4AF37] tabular-nums whitespace-nowrap">
                            {row.deviseSaisie === 'USD'
                              ? formatCurrencyUSD(row.montantSaisi)
                              : formatCurrencyFC(row.montantSaisi)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono text-[#FAF7F2]/80 tabular-nums whitespace-nowrap">
                            {row.deviseSaisie === 'USD'
                              ? `≈ ${formatCurrencyFC(row.montantEquivFC)}`
                              : `≈ ${formatCurrencyUSD(row.montantEquivUSD)}`}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono text-[#FAF7F2]/65 tabular-nums whitespace-nowrap">
                            {row.tauxUtilise > 0 ? `1 USD = ${formatCurrencyFC(row.tauxUtilise)}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="jlk-glass rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-[#D4AF37]" />
                <h3 className="font-display text-xl text-[#FAF7F2]">
                  Archives Clôtures Journalières (dailyRollover)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/60">
                    <tr>
                      <th className="py-2 pr-3">Date (Kinshasa)</th>
                      <th className="py-2 px-2">Point de Vente</th>
                      <th className="py-2 px-2 text-right">Ventes</th>
                      <th className="py-2 px-2 text-right">Dépenses</th>
                      <th className="py-2 pl-2 text-right">Résultat Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {posList.flatMap((pos) => {
                      const map = overview?.clotures[pos.posId] || {};
                      return Object.values(map).map((c) => {
                        const r = c.tauxUtilise || effectiveRate;
                        return (
                          <tr key={`${pos.posId}-${c.dateKey}`}>
                            <td className="py-2.5 pr-3 font-mono tabular-nums">{c.dateKey}</td>
                            <td className="py-2.5 px-2 font-medium text-[#FAF7F2]">{pos.nom}</td>
                            <td className="py-2.5 px-2 text-right font-mono text-[#D4AF37] tabular-nums">
                              {formatDualCurrency(c.totalVentes, r, c.totalVentesUSD)} ({c.nombreVentes})
                            </td>
                            <td className="py-2.5 px-2 text-right font-mono text-amber-300 tabular-nums">
                              {formatDualCurrency(c.totalDepenses, r, c.totalDepensesUSD)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums">
                              {formatDualCurrency(c.resultatNet, r, c.resultatNetUSD)}
                            </td>
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="jlk-glass rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-xl text-[#FAF7F2]">
                Journal Immuable des Corrections CEO (/logs_corrections)
              </h3>
              {(overview?.logsCorrections || []).length === 0 ? (
                <p className="text-xs text-[#FAF7F2]/60">
                  Aucune correction enregistrée à ce jour.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/60">
                      <tr>
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 px-2">POS</th>
                        <th className="py-2 px-2">Action & Motif</th>
                        <th className="py-2 px-2 text-right">Ancien</th>
                        <th className="py-2 pl-2 text-right">Nouveau</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {(overview?.logsCorrections || []).map((log) => (
                        <tr key={log.logId}>
                          <td className="py-2.5 pr-3 tabular-nums text-[#FAF7F2]/65">
                            {getKinshasaDateTimeDisplay(log.createdAtMs)}
                          </td>
                          <td className="py-2.5 px-2 font-mono">{log.posId}</td>
                          <td className="py-2.5 px-2">
                            <p className="font-semibold text-[#D4AF37]">{log.action}</p>
                            <p className="text-[#FAF7F2]/75">{log.raison}</p>
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                            {formatCurrencyFC(log.ancienMontant)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono text-[#D4AF37] tabular-nums">
                            {formatCurrencyFC(log.nouveauMontant)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 6: IA DÉTECTION FRAUDE PRIX */}
        {activeTab === 'fraudes' && (
          <div className="space-y-6">
            <div className="jlk-glass rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 border border-red-500/35">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-red-600/20 border border-red-500/50 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5 text-red-400" />
                </div>
                <div>
                  <h2 className="font-display text-2xl text-[#FAF7F2]">
                    IA Détection Fraude Prix (Salon 7 jours)
                  </h2>
                  <p className="text-xs text-[#FAF7F2]/65">
                    Surveillance statistique automatique (moyenne 7j ± 2×écart-type &amp; seuil
                    &lt; 50%) avec alerte WhatsApp CEO instantanée.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={`rounded-xl px-3.5 py-2 text-xs font-mono font-bold tabular-nums border ${
                    unresolvedFraudes.length > 0
                      ? 'border-red-500/60 bg-red-600/25 text-red-200'
                      : 'border-emerald-500/45 bg-emerald-950/35 text-emerald-300'
                  }`}
                >
                  {unresolvedFraudes.length} anomalie(s) ouverte(s)
                </span>
              </div>
            </div>

            {allFraudes.length === 0 ? (
              <div className="jlk-glass rounded-2xl p-12 text-center space-y-3">
                <ShieldCheck className="w-12 h-12 mx-auto text-emerald-400" />
                <h3 className="font-display text-xl text-[#FAF7F2]">
                  Aucune anomalie de prix détectée
                </h3>
                <p className="text-xs text-[#FAF7F2]/60 max-w-md mx-auto">
                  Toutes les prestations Salon facturées sur vos Points de Vente respectent
                  l’historique statistique des 7 derniers jours.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {allFraudes.map((af) => {
                  const maxScale = Math.max(1, af.moyenne7j, af.montantSaisi);
                  const avgWidthPct = Math.round((af.moyenne7j / maxScale) * 100);
                  const actualWidthPct = Math.round((af.montantSaisi / maxScale) * 100);
                  return (
                    <div
                      key={af.alerteId}
                      className={`jlk-glass rounded-2xl p-5 space-y-4 border ${
                        af.resolved ? 'border-white/10 opacity-75' : 'border-red-500/55'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                                af.resolved
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-red-600/30 text-red-200'
                              }`}
                            >
                              {af.resolved ? 'Vérifiée CEO' : af.type.replace(/_/g, ' ')}
                            </span>
                            <span className="font-mono text-xs text-[#D4AF37]">
                              {af.posNom} ({af.posReference})
                            </span>
                            <span className="text-xs text-[#FAF7F2]/55 font-mono">
                              {af.dateKey} · {af.heure}
                            </span>
                          </div>
                          <h3 className="font-display text-lg text-[#FAF7F2]">
                            {af.service} — Gérant : {af.gerantNom}
                          </h3>
                          <p className="text-xs text-[#FAF7F2]/75">
                            Facture <strong className="font-mono">{af.factureNumero}</strong> ·
                            Moyenne 7j :{' '}
                            <strong className="font-mono text-[#D4AF37]">
                              {formatCurrencyFC(af.moyenne7j)}
                            </strong>{' '}
                            (σ = {formatCurrencyFC(af.ecartType)}) → Montant saisi :{' '}
                            <strong className="font-mono text-red-300">
                              {formatCurrencyFC(af.montantSaisi)}
                            </strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <a
                            href={af.waMeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 px-3.5 py-2 text-xs font-bold text-white"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>WhatsApp CEO ({WHATSAPP_CEO_NUMBER})</span>
                          </a>
                          {!af.resolved && (
                            <button
                              type="button"
                              disabled={resolvingFraudeId === af.alerteId}
                              onClick={() => void handleResolveFraude(af.alerteId)}
                              className="jlk-gold-btn rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {resolvingFraudeId === af.alerteId
                                ? 'Validation...'
                                : 'Marquer Traitée'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 7-Day Average vs Actual Price Comparison SVG Bar */}
                      <div className="rounded-xl bg-black/55 border border-white/10 p-3 space-y-1.5">
                        <p className="text-[11px] text-[#FAF7F2]/65 font-semibold">
                          Comparatif Visuel Prix (Historique 7 jours vs Montant Facturé)
                        </p>
                        <svg viewBox="0 0 400 44" className="w-full h-11" role="img" aria-label="Comparatif prix fraude">
                          <rect x="0" y="4" width="400" height="14" rx="4" fill="#1F1F23" />
                          <rect
                            x="0"
                            y="4"
                            width={Math.max(8, Math.round((avgWidthPct / 100) * 400))}
                            height="14"
                            rx="4"
                            fill="#D4AF37"
                          />
                          <rect x="0" y="24" width="400" height="14" rx="4" fill="#1F1F23" />
                          <rect
                            x="0"
                            y="24"
                            width={Math.max(8, Math.round((actualWidthPct / 100) * 400))}
                            height="14"
                            rx="4"
                            fill={af.montantSaisi < af.moyenne7j ? '#EF4444' : '#F59E0B'}
                          />
                        </svg>
                        <div className="flex flex-wrap items-center justify-between text-[11px] font-mono tabular-nums">
                          <span className="text-[#D4AF37]">
                            Moyenne 7j : {formatCurrencyFC(af.moyenne7j)}
                          </span>
                          <span className="text-red-300">
                            Saisi : {formatCurrencyFC(af.montantSaisi)} (Écart :{' '}
                            {af.ecart >= 0 ? '+' : ''}
                            {formatCurrencyFC(af.ecart)})
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 7: INTÉGRITÉ CRYPTOGRAPHIQUE (BLOCKCHAIN SHA-256) & RAPPORTS FISCAUX */}
        {activeTab === 'integrite' && (
          <div className="space-y-6">
            {/* 1. Blockchain SHA-256 Verifier */}
            <section className="jlk-glass rounded-2xl p-6 space-y-5 border border-[#D4AF37]/35">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/15 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5 text-[#D4AF37]" />
                  </div>
                  <div>
                    <h2 className="font-display text-2xl text-[#FAF7F2]">
                      Blockchain Légère Anti-Prison — Vérification Intégrité SHA-256
                    </h2>
                    <p className="text-xs text-[#FAF7F2]/65">
                      Chaque facture est chaînée cryptographiquement par POS et par jour depuis{' '}
                      <span className="font-mono text-[#D4AF37]">GENESIS-JJMMAAAA</span>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={verifyingChain}
                  onClick={() => void handleVerifyBlockchain()}
                  className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>{verifyingChain ? 'Recalcul SHA-256...' : 'Vérifier Chaîne'}</span>
                </button>
              </div>

              {blockchainResult && (
                <div
                  className={`rounded-2xl border p-5 space-y-3 ${
                    blockchainResult.intact
                      ? 'border-emerald-500/55 bg-emerald-950/35'
                      : 'border-red-500/65 bg-red-950/45'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      {blockchainResult.intact ? (
                        <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-6 h-6 text-red-400 shrink-0" />
                      )}
                      <div>
                        <p
                          className={`font-display text-xl font-bold ${
                            blockchainResult.intact ? 'text-emerald-300' : 'text-red-200'
                          }`}
                        >
                          {blockchainResult.intact
                            ? 'CHAÎNE INTACTE 100% — Preuve mathématique inviolable'
                            : 'ALERTE INTÉGRITÉ — Altération ou rupture détectée'}
                        </p>
                        <p className="text-xs text-[#FAF7F2]/75 font-mono">
                          {blockchainResult.totalChecked} maillon(x) vérifié(s) ·{' '}
                          {blockchainResult.validCount} valide(s) · Vérifié à{' '}
                          {getKinshasaDateTimeDisplay(blockchainResult.checkedAtMs)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {!blockchainResult.intact && blockchainResult.brokenLinks.length > 0 && (
                    <div className="overflow-x-auto pt-2">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-red-400/30 text-red-200">
                          <tr>
                            <th className="py-2 pr-2">POS</th>
                            <th className="py-2 px-2">Facture</th>
                            <th className="py-2 px-2">Montant FC</th>
                            <th className="py-2 px-2">Anomalie</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-red-400/20">
                          {blockchainResult.brokenLinks.map((b) => (
                            <tr key={`${b.posId}-${b.factureNumero}-${b.chainIndex}`}>
                              <td className="py-2 pr-2 font-mono">{b.posId}</td>
                              <td className="py-2 px-2 font-mono">{b.factureNumero}</td>
                              <td className="py-2 px-2 font-mono">{formatCurrencyFC(b.montantFC)}</td>
                              <td className="py-2 px-2 text-red-200">{b.reason}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Latest Chained Certificates Preview */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#D4AF37]">
                  Derniers Certificats SHA-256 émis ({selectedDateKey})
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 text-[#FAF7F2]/60">
                      <tr>
                        <th className="py-2 pr-2">Facture</th>
                        <th className="py-2 px-2">POS</th>
                        <th className="py-2 px-2 text-right">Montant</th>
                        <th className="py-2 px-2">Certificat SHA-256</th>
                        <th className="py-2 pl-2 text-right">Vérification</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {clientCertificatesList.map((f) => (
                        <tr key={f.id} className="hover:bg-white/[0.02]">
                          <td className="py-2 pr-2 font-mono text-[#FAF7F2]">{f.numero}</td>
                          <td className="py-2 px-2 text-[#FAF7F2]/75">{f.posNom}</td>
                          <td className="py-2 px-2 text-right font-mono font-semibold text-[#D4AF37] tabular-nums">
                            {formatCurrencyFC(f.montantTotal)}
                          </td>
                          <td className="py-2 px-2 font-mono text-[11px] text-emerald-300">
                            {f.hash.slice(0, 14)}… (#{f.chainIndex})
                          </td>
                          <td className="py-2 pl-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleOpenCertQr({
                                    title: `Certificat SHA-256 · ${f.numero}`,
                                    subtitle: `${f.posNom} — ${formatCurrencyFC(f.montantTotal)}`,
                                    hash: f.hash,
                                    previousHash: f.previousHash,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2 py-0.5 text-[11px] font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
                              >
                                <QrCode className="w-3 h-3" />
                                <span>QR</span>
                              </button>
                              <a
                                href={`/verify/${encodeURIComponent(f.hash)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#D4AF37] hover:underline font-mono text-[11px]"
                              >
                                <span>/verify</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* 2. Monthly Certified Fiscal Reports */}
            <section className="jlk-glass rounded-2xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/15 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-[#D4AF37]" />
                  </div>
                  <div>
                    <h3 className="font-display text-xl text-[#FAF7F2]">
                      Rapports Fiscaux Mensuels Certifiés (Auto 23:59 fin de mois)
                    </h3>
                    <p className="text-xs text-[#FAF7F2]/65">
                      Génération PDF inviolable avec Hash Global SHA-256 &amp; QR Code public de
                      vérification DGI / Audit.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="month"
                    value={fiscalMonthInput}
                    onChange={(e) => setFiscalMonthInput(e.target.value)}
                    className="rounded-xl bg-black/75 border border-[#D4AF37]/35 px-3 py-2 text-xs font-mono text-[#FAF7F2]"
                  />
                  <button
                    type="button"
                    disabled={generatingFiscal}
                    onClick={() => void handleGenerateFiscalReports()}
                    className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {generatingFiscal ? 'Génération...' : 'Générer Rapports du Mois'}
                    </span>
                  </button>
                </div>
              </div>

              {fiscalReports.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#FAF7F2]/60">
                  Aucun rapport fiscal archivé pour le moment. Cliquez sur « Générer Rapports du
                  Mois » ou attendez la clôture automatique du dernier jour du mois à 23:59
                  (heure de Kinshasa).
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {fiscalReports.map((rep) => (
                    <div
                      key={rep.rapportId}
                      className="rounded-2xl border border-[#D4AF37]/30 bg-black/55 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-mono uppercase text-[#D4AF37]">
                            Mois {rep.mois} · {rep.posReference}
                          </p>
                          <h4 className="font-display text-lg text-[#FAF7F2]">{rep.posNom}</h4>
                        </div>
                        <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          {rep.nombreFactures} facture(s)
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs border-y border-white/10 py-2.5">
                        <div>
                          <p className="text-[10px] text-[#FAF7F2]/55">Ventes Mois</p>
                          <p className="font-mono font-bold text-[#D4AF37] tabular-nums">
                            {formatCurrencyFC(rep.totalVentesFC)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#FAF7F2]/55">Dépenses</p>
                          <p className="font-mono font-bold text-amber-300 tabular-nums">
                            {formatCurrencyFC(rep.totalDepensesFC)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-[#FAF7F2]/55">Net</p>
                          <p className="font-mono font-bold text-[#FAF7F2] tabular-nums">
                            {formatCurrencyFC(rep.netFC)}
                          </p>
                        </div>
                      </div>

                      <p className="text-[10px] font-mono text-[#FAF7F2]/65 break-all">
                        Hash Global : {rep.hashGlobal}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              void handleOpenCertQr({
                                title: `Rapport Fiscal ${rep.mois} · ${rep.posNom}`,
                                subtitle: `/rapportsFiscaux/${rep.posId}/${rep.mois}`,
                                hash: rep.hashGlobal,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-2.5 py-1.5 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>QR Verify</span>
                          </button>
                          <a
                            href={`/verify/${encodeURIComponent(rep.hashGlobal)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-emerald-300 hover:underline font-mono"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>/verify</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDownloadFiscalPdf(rep)}
                          className="jlk-gold-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Télécharger PDF Certifié</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Modal: Permanent 10-Year Gérant Install Link */}
      {activePermanentModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div className="jlk-glass max-w-lg w-full rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl text-[#D4AF37]">
                Lien Permanent Gérant (Validité 10 ans)
              </h3>
              <button
                type="button"
                onClick={() => setActivePermanentModal(null)}
                className="p-1.5 text-[#FAF7F2]/60 hover:text-[#FAF7F2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activePermanentModal.alreadyExists ? (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/40 px-4 py-3 text-xs text-emerald-200 font-semibold">
                ✅ Lien déjà envoyé à {activePermanentModal.pos.nom} - Actif depuis le{' '}
                {activePermanentModal.record.dateCreationDisplay} - Expire en{' '}
                {activePermanentModal.record.expireYear}
              </div>
            ) : (
              <p className="text-xs text-[#FAF7F2]/80">
                Partagez ce lien permanent avec le Gérant de{' '}
                <strong>{activePermanentModal.pos.nom}</strong> (
                {activePermanentModal.pos.gerantUsername}). Installation PWA unique : ensuite, le
                gérant se connectera pendant 10 ans uniquement avec son identifiant/POS + mot de
                passe.
              </p>
            )}

            <div className="rounded-xl bg-black/70 border border-[#D4AF37]/30 p-3 font-mono text-[11px] text-[#FAF7F2]/90 break-all">
              {activePermanentModal.record.lien}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() =>
                  void copyToClipboard(
                    activePermanentModal.record.lien,
                    activePermanentModal.record.posId
                  )
                }
                className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer"
              >
                {copiedInviteId === activePermanentModal.record.posId ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>
                  {copiedInviteId === activePermanentModal.record.posId
                    ? 'Lien Copié'
                    : 'COPIER LE LIEN EXISTANT'}
                </span>
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `JLK Services — Installez votre application POS "${activePermanentModal.pos.nom}" en 1 clic (Lien permanent valide jusqu'en ${activePermanentModal.record.expireYear}) : ${activePermanentModal.record.lien}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-emerald-500/40 px-4 py-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 inline-flex items-center gap-2"
              >
                <Share2 className="w-4 h-4" />
                <span>PARTAGER WHATSAPP</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  const target = activePermanentModal.pos;
                  setActivePermanentModal(null);
                  setRegenError(null);
                  setRegenPinInput('');
                  setRegenModalTarget(target);
                }}
                className="rounded-xl border border-amber-500/40 px-4 py-2.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/15 cursor-pointer"
              >
                RÉGÉNÉRER LIEN (Désactive l&apos;ancien)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: CEO Confirmation + PIN JLK-CEO-2026 to Regenerate Permanent Link */}
      {regenModalTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={handleConfirmRegenerateInvite}
            className="jlk-glass max-w-md w-full rounded-2xl p-6 space-y-4 border border-amber-500/45"
          >
            <h3 className="font-display text-xl text-amber-300">
              RÉGÉNÉRER LIEN (Désactive l&apos;ancien)
            </h3>
            <p className="text-xs text-[#FAF7F2]/80 leading-relaxed">
              Confirmation CEO requise pour <strong>{regenModalTarget.nom}</strong>. L&apos;ancien
              lien permanent sera immédiatement désactivé et remplacé par un nouveau lien valide 10
              ans.
            </p>
            <div>
              <label className="block text-xs text-[#FAF7F2]/75 mb-1">
                Code PIN CEO ({JLK_CEO_CODE})
              </label>
              <input
                type="password"
                required
                value={regenPinInput}
                onChange={(e) => setRegenPinInput(e.target.value)}
                placeholder="Saisir le PIN CEO..."
                className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/40 px-4 py-2.5 text-sm font-mono text-[#FAF7F2]"
              />
            </div>
            {regenError && (
              <p className="text-xs text-red-300 bg-red-950/50 border border-red-500/40 rounded-lg px-3 py-2">
                {regenError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRegenModalTarget(null)}
                className="px-4 py-2 rounded-lg text-xs text-[#FAF7F2]/70 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={regeneratingLink}
                className="jlk-gold-btn px-4 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {regeneratingLink ? 'Régénération...' : 'Confirmer & Régénérer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Reset Gerant Password */}
      {resetPosTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={handleResetPassword}
            className="jlk-glass max-w-md w-full rounded-2xl p-6 space-y-4"
          >
            <h3 className="font-display text-xl text-[#D4AF37]">
              Réinitialiser Mot de passe Gérant
            </h3>
            <p className="text-xs text-[#FAF7F2]/75">
              Point de vente : <strong>{resetPosTarget.nom}</strong> (Gérant :{' '}
              {resetPosTarget.gerantUsername})
            </p>
            <input
              type="password"
              required
              minLength={6}
              value={newGerantPwd}
              onChange={(e) => setNewGerantPwd(e.target.value)}
              placeholder="Nouveau mot de passe (min. 6 caractères)"
              className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-4 py-2.5 text-sm text-[#FAF7F2]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetPosTarget(null)}
                className="px-4 py-2 rounded-lg text-xs text-[#FAF7F2]/70 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="jlk-gold-btn px-4 py-2 rounded-lg text-xs font-bold cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: CEO Install Guide Fallback */}
      {showInstallModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <div className="jlk-glass max-w-md w-full rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-xl text-[#D4AF37]">Installer l’App CEO JLK</h3>
            <p className="text-xs text-[#FAF7F2]/80 leading-relaxed">
              {isIOS
                ? 'Sur iPhone / iPad : touchez le bouton Partager de Safari puis « Sur l’écran d’accueil » pour installer votre console CEO.'
                : 'Dans Chrome ou Edge sur votre Mac / PC : cliquez sur l’icône Installer dans la barre d’adresse (ou Menu ⋮ → Enregistrer et partager → Installer JLK Services).'}
            </p>
            <button
              type="button"
              onClick={() => setShowInstallModal(false)}
              className="jlk-gold-btn w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              Compris
            </button>
          </div>
        </div>
      )}

      {/* Modal: SHA-256 Certificate + QR Verify Preview */}
      {certQrModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
        >
          <div className="jlk-glass max-w-md w-full rounded-2xl p-6 space-y-4 border border-[#D4AF37]/45 text-center">
            <div className="flex items-center justify-between text-left">
              <div>
                <h3 className="font-display text-lg text-[#D4AF37]">{certQrModal.title}</h3>
                <p className="text-xs text-[#FAF7F2]/65 font-mono">{certQrModal.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setCertQrModal(null)}
                className="p-1.5 text-[#FAF7F2]/60 hover:text-[#FAF7F2] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="inline-block rounded-2xl border-2 border-[#D4AF37] bg-[#FAF7F2] p-3">
              <img
                src={certQrModal.qrDataUrl}
                alt="QR Code Certificat SHA-256"
                className="w-52 h-52 object-contain mx-auto"
              />
            </div>

            <div className="rounded-xl bg-black/70 border border-white/10 p-3 text-left space-y-1">
              <p className="text-[10px] uppercase text-[#FAF7F2]/55">Certificat SHA-256</p>
              <p className="font-mono text-[11px] text-emerald-300 break-all">
                {certQrModal.hash}
              </p>
              {certQrModal.previousHash && (
                <>
                  <p className="text-[10px] uppercase text-[#FAF7F2]/55 pt-1">Previous Hash</p>
                  <p className="font-mono text-[10px] text-[#FAF7F2]/70 break-all">
                    {certQrModal.previousHash}
                  </p>
                </>
              )}
            </div>

            <a
              href={`/verify/${encodeURIComponent(certQrModal.hash)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="jlk-gold-btn w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Ouvrir la Preuve Publique /verify</span>
            </a>
          </div>
        </div>
      )}

      {/* A4 Printable QR Code Poster (Visible only when printing via window.print()) */}
      {selectedConfigPos && qrDataUrl && (
        <section className="hidden print:flex flex-col items-center justify-between min-h-screen bg-white text-black p-12 text-center">
          <div className="space-y-3">
            <img
              src={permanentLogo}
              alt="JLK Services"
              className="w-24 h-24 mx-auto rounded-full border-2 border-[#D4AF37] object-cover"
            />
            <h1 className="font-display text-4xl font-bold tracking-wide text-black">
              JLK SERVICES — POINTAGE OFFICIEL
            </h1>
            <p className="text-lg font-semibold text-[#6B0F2A]">
              {UNIFIED_ACTIVITY_LABEL}
            </p>
          </div>

          <div className="space-y-4 my-6">
            <h2 className="font-display text-3xl font-bold">{selectedConfigPos.nom}</h2>
            <p className="font-mono text-base font-semibold">
              Référence : {selectedConfigPos.reference}
            </p>
            <p className="text-sm text-neutral-700">{selectedConfigPos.adresse}</p>
            <div className="inline-block border-4 border-black rounded-3xl p-6 bg-white">
              <img
                src={qrDataUrl}
                alt={`QR Code A4 ${selectedConfigPos.reference}`}
                className="w-80 h-80 object-contain mx-auto"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-neutral-300 pt-6 w-full max-w-xl">
            <p className="text-base font-bold">
              INSTRUCTIONS POUR L’ÉQUIPE :
            </p>
            <p className="text-sm text-neutral-700">
              1. Scannez ce QR Code avec l’appareil photo de votre téléphone à votre arrivée.
              <br />
              2. Autorisez la géolocalisation GPS et sélectionnez votre nom.
              <br />
              3. Heure limite d’arrivée à Kinshasa : <strong>08:00</strong>. Notification envoyée
              au CEO ({WHATSAPP_CEO_NUMBER}).
            </p>
          </div>
        </section>
      )}
    </div>
  );
};

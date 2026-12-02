import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  Clock,
  Coins,
  ExternalLink,
  Eye,
  FileText,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  Package,
  PackagePlus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Scissors,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TrendingDown,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import {auth} from '../firebase';
import {
  runAtomicArticleSaleTransaction,
  runAtomicSalonServiceTransaction,
  syncChargeConsumptionToFirestore,
  syncCorrectionLogToFirestore,
  syncPosToFirestore,
} from '../services/firestoreSync';
import {
  PosWorkspaceResponse,
  jlkApi,
  loadWorkspaceCache,
  subscribeEmpireSync,
} from '../services/jlkApi';
import {
  OfflinePendingOp,
  getPendingOpsCount,
  getPendingOpsForPos,
  subscribeOfflineQueue,
} from '../services/offlineDb';
import {
  ArticleLibrePOS,
  ArticleVariant,
  Consommable,
  ConsommableUtilise,
  CurrencyCode,
  Depense,
  ExpenseCategory,
  Facture,
  JLK_BRAND,
  SALON_SERVICE_CATEGORIES,
  ServiceTarifaire,
  TauxChangeConfig,
  UserSession,
  Vente,
  VenteService,
  WHATSAPP_CEO_NUMBER,
  WHATSAPP_CEO_WA_DIGITS,
  computeBiDeviseAmounts,
  formatActivityLabel,
  roundExactNumber,
  roundUsd2,
} from '../types/jlk';
import {usePermanentLogoEsthetique} from '../hooks/usePermanentImage';
import {
  formatCurrencyFC,
  formatCurrencyUSD,
  formatDualCurrency,
  getCountdownToKinshasaMidnight,
  getKinshasaDateKey,
  getKinshasaDateTimeDisplay,
  getKinshasaTimeDisplay,
} from '../utils/kinshasaTime';
import {buildGoogleMapsUrl, requestBrowserGps} from '../utils/gps';
import {
  activateFantomeMode,
  createTapDetector,
  deactivateFantomeMode,
  hasFantomePin,
  isFantomeModeActive,
  isValidFourDigitPin,
} from '../utils/fantomeMode';
import {parseVocal} from '../utils/voiceParser';
import {
  analyseFraude,
  appendBlockchainBlockClient,
  notifyLiveSalePulse,
  processSmsCommandClient,
  readClientSmsOps,
} from '../utils/clientInnovations';
import {CeoQuickContactActions} from './CeoQuickContactActions';
import {InvoicePreviewModal} from './InvoicePreviewModal';

interface PosWorkspaceProps {
  session: UserSession;
  posId: string;
  isOnline: boolean;
  tauxChange: TauxChangeConfig | null;
  tauxRate: number;
  onRefreshTauxChange: () => Promise<void>;
  onSoftLock: () => void;
  onSignOut: () => void;
  onBackToCeo?: () => void;
}

type PosTab = 'journalier' | 'vente' | 'stock' | 'depenses';
type SellSubTab = 'services' | 'articles' | 'consommables';

async function compressReceiptImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 900;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas indisponible'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.65);
        resolve(compressed.slice(0, 145000));
      };
      img.onerror = () => reject(new Error('Image invalide'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Lecture impossible'));
    reader.readAsDataURL(file);
  });
}

export const PosWorkspace: React.FC<PosWorkspaceProps> = ({
  session,
  posId,
  isOnline,
  tauxChange,
  tauxRate,
  onRefreshTauxChange,
  onSoftLock,
  onSignOut,
  onBackToCeo,
}) => {
  const isCeo = session.role === 'CEO';
  const [activeTab, setActiveTab] = useState<PosTab>('journalier');
  const [sellSubTab, setSellSubTab] = useState<SellSubTab>('services');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => getKinshasaDateKey());
  const [workspace, setWorkspace] = useState<PosWorkspaceResponse | null>(() =>
    loadWorkspaceCache<PosWorkspaceResponse>(posId, 'workspace')
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(() => getCountdownToKinshasaMidnight());
  const [kinshasaClock, setKinshasaClock] = useState(() => getKinshasaTimeDisplay());
  const [capturingPosGps, setCapturingPosGps] = useState(false);

  // Invoice Print Preview Modal (A5 / 80mm TP1100 / 58mm / PDF A5)
  const [previewFacture, setPreviewFacture] = useState<Facture | null>(null);

  // WhatsApp CEO Stock Alert Banner
  const [whatsappAlertBanner, setWhatsappAlertBanner] = useState<{
    message: string;
    waMeUrl: string;
  } | null>(null);

  // Offline Queue (Dexie.js) & Mode Panne SMS (>2h offline)
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);
  const [pendingOps, setPendingOps] = useState<OfflinePendingOp[]>([]);
  const [syncingOffline, setSyncingOffline] = useState(false);
  const [offlineOverTwoHours, setOfflineOverTwoHours] = useState(false);
  const [smsModalOpen, setSmsModalOpen] = useState(false);
  const [smsCommandInput, setSmsCommandInput] = useState('');
  const [smsFromPhone, setSmsFromPhone] = useState('');
  const [submittingSms, setSubmittingSms] = useState(false);
  const [smsResultMsg, setSmsResultMsg] = useState<string | null>(null);
  const [clientSmsTick, setClientSmsTick] = useState(0);

  // Voice Recognition (Lingala & Français)
  const [voiceLang, setVoiceLang] = useState<'fr-FR' | 'ln-CD'>('fr-FR');
  const [voiceListeningTarget, setVoiceListeningTarget] = useState<'salon' | 'habillement' | null>(
    null
  );
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // Mode Fantôme Anti-Braquage (3x rapid tap logo + 4-digit PIN)
  const [fantomeActive, setFantomeActive] = useState<boolean>(() => isFantomeModeActive());
  const [fantomeModalOpen, setFantomeModalOpen] = useState(false);
  const [fantomePinInput, setFantomePinInput] = useState('');
  const [fantomePinError, setFantomePinError] = useState<string | null>(null);
  const logoTapDetector = useMemo(() => createTapDetector(3, 900), []);

  // View 2: Habillement Article Variant Sale (Prix fixe CEO lecture seule + Monnaie Rendue)
  const [searchArticle, setSearchArticle] = useState('');
  const [selectedArticleId, setSelectedArticleId] = useState('');
  const [selectedVariantSku, setSelectedVariantSku] = useState('');
  const [variantQty, setVariantQty] = useState('1');
  const [variantCurrency, setVariantCurrency] = useState<CurrencyCode>('FC');
  const [variantMontantInput, setVariantMontantInput] = useState('');
  const [variantClient, setVariantClient] = useState('Client Comptoir');
  const [submittingVariantSale, setSubmittingVariantSale] = useState(false);

  // View 1: Salon Grille Service Sale (SANS PRIX FIXE — montant saisi librement après service)
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [serviceCurrency, setServiceCurrency] = useState<CurrencyCode>('FC');
  const [montantPayeInput, setMontantPayeInput] = useState('');
  const [serviceClient, setServiceClient] = useState('Client Comptoir');
  const [selectedConsumablesQty, setSelectedConsumablesQty] = useState<Record<string, number>>({});
  const [submittingServiceSale, setSubmittingServiceSale] = useState(false);

  // View 3: Consommables Salon (Charges uniquement — bouton Déclarer Consommation -1)
  const [consumingChargeId, setConsumingChargeId] = useState<string | null>(null);

  // Legacy Stock Entry Form State (backward compatibility if legacy items exist)
  const [entryArticleId, setEntryArticleId] = useState('');
  const [entryQty, setEntryQty] = useState('1');
  const [entryCost, setEntryCost] = useState('0');
  const [submittingEntry, setSubmittingEntry] = useState(false);

  // Expense Form State (FC — any exact number accepted)
  const [expLabel, setExpLabel] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCat, setExpCat] = useState<ExpenseCategory>('Achat');
  const [expPhoto, setExpPhoto] = useState('');
  const [submittingExp, setSubmittingExp] = useState(false);

  // CEO Correction Modal State
  const [correctionTarget, setCorrectionTarget] = useState<{
    collection: 'ventes' | 'depenses' | 'ventesServices';
    id: string;
    label: string;
    currentAmount: number;
  } | null>(null);
  const [corrAmount, setCorrAmount] = useState('');
  const [corrStatut, setCorrStatut] = useState<'CORRIGE' | 'ANNULE'>('CORRIGE');
  const [corrReason, setCorrReason] = useState('');
  const [submittingCorr, setSubmittingCorr] = useState(false);

  const refreshQueueState = useCallback(async () => {
    try {
      const [count, ops] = await Promise.all([
        getPendingOpsCount(posId),
        getPendingOpsForPos(posId),
      ]);
      setPendingOfflineCount(count);
      setPendingOps(ops);
    } catch {
      // IndexedDB unavailable fallback
    }
  }, [posId]);

  const loadData = useCallback(async () => {
    try {
      const data = await jlkApi.fetchPosWorkspace(
        session,
        posId,
        isCeo ? selectedDateKey : undefined
      );
      setWorkspace(data);
      setErrorMsg(null);
    } catch (err) {
      if (!workspace) {
        setErrorMsg(err instanceof Error ? err.message : 'Erreur chargement workspace');
      }
    } finally {
      setLoading(false);
    }
  }, [session, posId, isCeo, selectedDateKey, workspace]);

  useEffect(() => {
    void loadData();
    void refreshQueueState();
  }, [posId, selectedDateKey, refreshQueueState]);

  useEffect(() => {
    const unsub = subscribeOfflineQueue(() => {
      void refreshQueueState();
    });
    return unsub;
  }, [refreshQueueState]);

  // Track last online timestamp to highlight Mode SMS Panne if offline > 2h
  useEffect(() => {
    const KEY = 'jlk_last_online_ms';
    if (isOnline) {
      localStorage.setItem(KEY, String(Date.now()));
      setOfflineOverTwoHours(false);
      return;
    }
    const evaluateOfflineDuration = () => {
      const lastOnline = Number(localStorage.getItem(KEY) || 0);
      if (lastOnline > 0) {
        setOfflineOverTwoHours(Date.now() - lastOnline >= 2 * 60 * 60 * 1000);
      }
    };
    evaluateOfflineDuration();
    const timer = window.setInterval(evaluateOfflineDuration, 60000);
    return () => window.clearInterval(timer);
  }, [isOnline]);

  const handleManualSyncOffline = useCallback(async () => {
    if (!isOnline) return;
    setSyncingOffline(true);
    try {
      const result = await jlkApi.syncOfflineQueueForPos(session, posId);
      await refreshQueueState();
      if (result.synced > 0) {
        setSuccessMsg(
          `${result.synced} opération(s) hors-ligne synchronisée(s) avec succès.`
        );
        await loadData();
      } else if (result.failed > 0) {
        setErrorMsg(
          `${result.failed} opération(s) en attente n’ont pas pu être synchronisées (vérifiez le stock).`
        );
      }
    } finally {
      setSyncingOffline(false);
    }
  }, [isOnline, session, posId, refreshQueueState, loadData]);

  // Automatic Background Sync on reconnect
  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    const runAutoSync = async () => {
      const count = await getPendingOpsCount(posId).catch(() => 0);
      if (!active || count === 0) return;
      const result = await jlkApi.syncOfflineQueueForPos(session, posId);
      if (!active) return;
      await refreshQueueState();
      if (result.synced > 0) {
        setSuccessMsg(
          `Synchronisation automatique : ${result.synced} opération(s) envoyée(s).`
        );
        await loadData();
      }
    };
    void runAutoSync();
    return () => {
      active = false;
    };
  }, [isOnline, posId, session, refreshQueueState, loadData]);

  // Countdown + Live Kinshasa Clock + Auto-rollover refresh at 00:00 Kinshasa
  useEffect(() => {
    let lastKey = getKinshasaDateKey();
    const timer = window.setInterval(() => {
      setCountdown(getCountdownToKinshasaMidnight());
      setKinshasaClock(getKinshasaTimeDisplay());
      const nowKey = getKinshasaDateKey();
      if (nowKey !== lastKey) {
        lastKey = nowKey;
        if (!isCeo) {
          setSelectedDateKey(nowKey);
        }
        void loadData();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isCeo, loadData]);

  // Real-time BroadcastChannel Sync Listener (100% static client-side)
  useEffect(() => {
    const unsub = subscribeEmpireSync(posId, () => {
      void loadData();
      void onRefreshTauxChange();
    });
    return () => {
      unsub();
    };
  }, [posId, session, onRefreshTauxChange]);

  const effectiveRate =
    tauxRate > 0 ? tauxRate : workspace?.tauxChange?.tauxFCpour1USD || 0;

  const pos = workspace?.pos;
  const logoSrc = usePermanentLogoEsthetique();

  const activeArticlesInStock = useMemo<ArticleLibrePOS[]>(() => {
    const q = searchArticle.trim().toLowerCase();
    return (workspace?.articles || []).filter((art) => {
      if (!art.actif) return false;
      const hasStock = art.variants.some((v) => v.quantiteStockRestante > 0);
      if (!hasStock) return false;
      if (!q) return true;
      return (
        art.nomArticleLibre.toLowerCase().includes(q) ||
        art.categorie.toLowerCase().includes(q) ||
        art.variants.some(
          (v) =>
            v.marqueLibre.toLowerCase().includes(q) ||
            v.sku.toLowerCase().includes(q) ||
            v.couleur.toLowerCase().includes(q) ||
            v.taille.toLowerCase().includes(q)
        )
      );
    });
  }, [workspace?.articles, searchArticle]);

  const selectedArticle = useMemo(
    () =>
      (workspace?.articles || []).find((a) => a.id === selectedArticleId) || null,
    [workspace?.articles, selectedArticleId]
  );

  const availableVariants = useMemo<ArticleVariant[]>(
    () =>
      (selectedArticle?.variants || []).filter((v) => v.quantiteStockRestante > 0),
    [selectedArticle]
  );

  const selectedVariant = useMemo(
    () =>
      availableVariants.find((v) => v.sku === selectedVariantSku) || null,
    [availableVariants, selectedVariantSku]
  );

  // Auto-select first available variant when article changes
  useEffect(() => {
    if (!selectedArticle) {
      setSelectedVariantSku('');
      return;
    }
    if (!availableVariants.some((v) => v.sku === selectedVariantSku)) {
      setSelectedVariantSku(availableVariants[0]?.sku || '');
    }
  }, [selectedArticle, availableVariants, selectedVariantSku]);

  const activeServices = useMemo<ServiceTarifaire[]>(
    () => (workspace?.servicesTarifaires || []).filter((s) => s.actif),
    [workspace?.servicesTarifaires]
  );

  const selectedService = useMemo(
    () => activeServices.find((s) => s.id === selectedServiceId) || null,
    [activeServices, selectedServiceId]
  );

  const activeConsumables = useMemo<Consommable[]>(
    () => (workspace?.consommables || []).filter((c) => c.actif),
    [workspace?.consommables]
  );

  const chargeConsumablesInStock = useMemo<Consommable[]>(
    () => activeConsumables.filter((c) => c.quantiteStockRestante > 0),
    [activeConsumables]
  );

  const isCatalogueReady = useMemo(() => {
    if (workspace?.catalogueConfigured) return true;
    const hasArticles = (workspace?.articles || []).some((a) => a.actif);
    const hasServices = (workspace?.servicesTarifaires || []).some((s) => s.actif);
    const hasConsumables = (workspace?.consommables || []).some((c) => c.actif);
    return hasArticles || hasServices || hasConsumables;
  }, [workspace]);

  const redAlertsForPos = useMemo(() => {
    return (workspace?.redAlerts || []).filter((a) => a.posId === posId);
  }, [workspace?.redAlerts, posId]);

  const lowStockWarnings = useMemo(() => {
    const items: Array<{label: string; restant: number}> = [];
    for (const a of workspace?.articles || []) {
      if (a.actif && a.stockTotalRestant <= a.seuilAlerte) {
        items.push({label: a.nomArticleLibre, restant: a.stockTotalRestant});
      }
    }
    for (const c of workspace?.consommables || []) {
      if (c.actif && c.quantiteStockRestante <= c.seuilAlerte) {
        items.push({label: c.nom, restant: c.quantiteStockRestante});
      }
    }
    return items;
  }, [workspace?.articles, workspace?.consommables]);

  // Suggest exact fixed total in chosen currency when variant or qty changes
  useEffect(() => {
    if (!selectedVariant) {
      setVariantMontantInput('');
      return;
    }
    const rawQty = Number(variantQty);
    const qty = Number.isFinite(rawQty) && rawQty > 0 ? roundExactNumber(rawQty) : 1;
    const totalFc = roundExactNumber(selectedVariant.prixVente * qty);
    if (variantCurrency === 'USD' && effectiveRate > 0) {
      setVariantMontantInput(String(roundUsd2(totalFc / effectiveRate)));
    } else {
      setVariantMontantInput(String(totalFc));
    }
  }, [selectedVariant?.sku, variantQty, effectiveRate]);

  const switchVariantCurrency = (next: CurrencyCode) => {
    if (next === variantCurrency) return;
    const current = Number(variantMontantInput) || 0;
    if (current > 0 && effectiveRate > 0) {
      if (next === 'USD') {
        setVariantMontantInput(String(roundUsd2(current / effectiveRate)));
      } else {
        setVariantMontantInput(String(roundExactNumber(current * effectiveRate)));
      }
    }
    setVariantCurrency(next);
  };

  const switchServiceCurrency = (next: CurrencyCode) => {
    if (next === serviceCurrency) return;
    const current = Number(montantPayeInput) || 0;
    if (current > 0 && effectiveRate > 0) {
      if (next === 'USD') {
        setMontantPayeInput(String(roundUsd2(current / effectiveRate)));
      } else {
        setMontantPayeInput(String(roundExactNumber(current * effectiveRate)));
      }
    }
    setServiceCurrency(next);
  };

  const clientSmsForPos = useMemo(() => {
    const store = readClientSmsOps();
    const targetDay = workspace?.activeDateKey || selectedDateKey;
    return {
      ventes: store.ventes.filter((v) => v.posId === posId && v.dateKey === targetDay),
      ventesServices: store.ventesServices.filter(
        (vs) => vs.posId === posId && vs.dateKey === targetDay
      ),
      depenses: store.depenses.filter((d) => d.posId === posId && d.dateKey === targetDay),
      factures: store.factures.filter((f) => f.posId === posId && f.dateKey === targetDay),
    };
  }, [posId, workspace?.activeDateKey, selectedDateKey, clientSmsTick]);

  const mergedVentes = useMemo(() => {
    const base = workspace?.ventes || [];
    const seen = new Set(base.map((v) => v.venteId));
    return [...clientSmsForPos.ventes.filter((v) => !seen.has(v.venteId)), ...base];
  }, [workspace?.ventes, clientSmsForPos.ventes]);

  const mergedVentesServices = useMemo(() => {
    const base = workspace?.ventesServices || [];
    const seen = new Set(base.map((v) => v.id));
    return [...clientSmsForPos.ventesServices.filter((v) => !seen.has(v.id)), ...base];
  }, [workspace?.ventesServices, clientSmsForPos.ventesServices]);

  const mergedDepenses = useMemo(() => {
    const base = workspace?.depenses || [];
    const seen = new Set(base.map((d) => d.depenseId));
    return [...clientSmsForPos.depenses.filter((d) => !seen.has(d.depenseId)), ...base];
  }, [workspace?.depenses, clientSmsForPos.depenses]);

  const mergedFactures = useMemo(() => {
    const base = workspace?.factures || [];
    const seen = new Set(base.map((f) => f.factureId));
    return [...clientSmsForPos.factures.filter((f) => !seen.has(f.factureId)), ...base];
  }, [workspace?.factures, clientSmsForPos.factures]);

  const stats = useMemo(() => {
    const ventesValides = mergedVentes.filter((v) => v.statut !== 'ANNULE');
    const servicesValides = mergedVentesServices.filter((vs) => vs.statut !== 'ANNULE');
    const depValides = mergedDepenses.filter((d) => d.statut !== 'ANNULE');
    const caArticles = ventesValides.reduce((sum, v) => sum + v.montantTotal, 0);
    const caServices = servicesValides.reduce((sum, vs) => sum + vs.montantPaye, 0);
    const caJour = roundExactNumber(caArticles + caServices);
    const depJour = roundExactNumber(depValides.reduce((sum, d) => sum + d.montant, 0));

    const caArticlesUSD = ventesValides.reduce(
      (sum, v) =>
        sum +
        (typeof v.montantEquivUSD === 'number'
          ? v.montantEquivUSD
          : effectiveRate > 0
            ? v.montantTotal / effectiveRate
            : 0),
      0
    );
    const caServicesUSD = servicesValides.reduce(
      (sum, vs) =>
        sum +
        (typeof vs.montantEquivUSD === 'number'
          ? vs.montantEquivUSD
          : effectiveRate > 0
            ? vs.montantPaye / effectiveRate
            : 0),
      0
    );
    const caJourUSD = roundUsd2(caArticlesUSD + caServicesUSD);
    const depJourUSD = effectiveRate > 0 ? roundUsd2(depJour / effectiveRate) : 0;

    let receivedUSD = 0;
    let receivedFC = 0;
    for (const v of ventesValides) {
      if (v.deviseSaisie === 'USD') {
        receivedUSD += v.montantSaisi ?? v.montantEquivUSD ?? 0;
      } else {
        receivedFC += v.montantSaisi ?? v.montantPaye ?? v.montantTotal;
      }
    }
    for (const vs of servicesValides) {
      if (vs.deviseSaisie === 'USD') {
        receivedUSD += vs.montantSaisi ?? vs.montantEquivUSD ?? 0;
      } else {
        receivedFC += vs.montantSaisi ?? vs.montantPaye;
      }
    }

    return {
      caJour,
      caJourUSD,
      depJour,
      depJourUSD,
      netJour: roundExactNumber(caJour - depJour),
      netJourUSD: roundUsd2(caJourUSD - depJourUSD),
      receivedUSD: roundUsd2(receivedUSD),
      receivedFC: roundExactNumber(receivedFC),
      nbVentes: ventesValides.length + servicesValides.length,
    };
  }, [mergedVentes, mergedVentesServices, mergedDepenses, effectiveRate]);

  // Select Salon Service -> NEVER prefill price (libre après service)
  const handleSelectService = (svc: ServiceTarifaire) => {
    setSelectedServiceId(svc.id);
    setMontantPayeInput('');
  };

  const toggleConsumableUse = (cons: Consommable, delta: number) => {
    setSelectedConsumablesQty((prev) => {
      const current = prev[cons.id] || 0;
      const next = Math.max(0, Math.min(cons.quantiteStockRestante, current + delta));
      const copy = {...prev};
      if (next <= 0) {
        delete copy[cons.id];
      } else {
        copy[cons.id] = next;
      }
      return copy;
    });
  };

  // Live Habillement Sale Calculations (Fixed CEO Price + Change Returned)
  const variantQtyNum = useMemo(() => {
    const q = Number(variantQty);
    return Number.isFinite(q) && q > 0 ? roundExactNumber(q) : 1;
  }, [variantQty]);

  const variantTotalFixedFC = useMemo(() => {
    if (!selectedVariant) return 0;
    return roundExactNumber(selectedVariant.prixVente * variantQtyNum);
  }, [selectedVariant, variantQtyNum]);

  const variantTotalFixedUSD = useMemo(
    () => (effectiveRate > 0 ? roundUsd2(variantTotalFixedFC / effectiveRate) : 0),
    [variantTotalFixedFC, effectiveRate]
  );

  const variantPaidPreview = useMemo(() => {
    const raw = Number(variantMontantInput);
    if (!Number.isFinite(raw) || raw <= 0 || !(effectiveRate > 0)) return null;
    const bi = computeBiDeviseAmounts(raw, variantCurrency, effectiveRate);
    const monnaieRendueFC = Math.max(
      0,
      roundExactNumber(bi.montantEquivFC - variantTotalFixedFC)
    );
    const monnaieRendueUSD =
      effectiveRate > 0 ? roundUsd2(monnaieRendueFC / effectiveRate) : 0;
    const fxToleranceFC = variantCurrency === 'USD' ? 50 : 0;
    const insuffisant = bi.montantEquivFC + fxToleranceFC < variantTotalFixedFC;
    return {
      bi,
      monnaieRendueFC,
      monnaieRendueUSD,
      insuffisant,
    };
  }, [variantMontantInput, variantCurrency, effectiveRate, variantTotalFixedFC]);

  const handleRecordVariantSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pos || !selectedArticle || !selectedVariant) return;
    if (!(effectiveRate > 0)) {
      setErrorMsg('Taux de change global non configuré par le CEO.');
      return;
    }
    const qty = Number(variantQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setErrorMsg('Veuillez saisir une quantité > 0.');
      return;
    }
    if (qty > selectedVariant.quantiteStockRestante) {
      setErrorMsg(
        `Stock insuffisant : il reste ${selectedVariant.quantiteStockRestante} unité(s) pour ${selectedVariant.marqueLibre} ${selectedVariant.taille}.`
      );
      return;
    }
    const rawAmount = Number(variantMontantInput);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      setErrorMsg(`Veuillez saisir un montant payé > 0 en ${variantCurrency}.`);
      return;
    }
    if (variantPaidPreview?.insuffisant) {
      setErrorMsg(
        `Montant payé insuffisant pour ce prix fixe (${formatCurrencyFC(variantTotalFixedFC)}).`
      );
      return;
    }

    setSubmittingVariantSale(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await jlkApi.recordVenteArticle(
        session,
        pos.posId,
        pos,
        selectedArticle,
        selectedVariant,
        {
          quantite: roundExactNumber(qty),
          montantSaisi: roundExactNumber(rawAmount),
          deviseSaisie: variantCurrency,
          tauxUtilise: effectiveRate,
          clientNom: variantClient.trim() || 'Client Comptoir',
        }
      );

      const block = await appendBlockchainBlockClient({
        posId: pos.posId,
        posNom: pos.nom,
        factureNumero: res.facture.numero,
        service: selectedArticle.nomArticleLibre,
        montant: res.facture.montantTotal,
        timestamp: res.facture.createdAtMs,
        dateKey: res.facture.dateKey,
        dateAffichee: res.facture.dateAffichee,
        clientNom: res.facture.clientNom,
      });
      const certifiedFacture: Facture = {
        ...res.facture,
        hash: res.facture.hash || block.hash,
        previousHash: res.facture.previousHash || block.previousHash,
        chainIndex: res.facture.chainIndex || block.chainIndex,
      };
      notifyLiveSalePulse({
        posId: pos.posId,
        posNom: pos.nom,
        amountFC: certifiedFacture.montantTotal,
        label: selectedArticle.nomArticleLibre,
        heureKinshasa: certifiedFacture.heureKinshasa || getKinshasaTimeDisplay(),
        kind: 'SALE',
      });

      if (!res.queuedOffline && auth.currentUser && res.article) {
        await runAtomicArticleSaleTransaction(res.vente, certifiedFacture, res.article).catch(
          () => {}
        );
      }

      await refreshQueueState();
      if (!fantomeActive) {
        setPreviewFacture(certifiedFacture);
      }

      const recuDisplay =
        res.facture.deviseSaisie === 'USD'
          ? `${formatCurrencyUSD(res.facture.montantSaisi ?? 0)} (≈ ${formatCurrencyFC(
              res.facture.montantEquivFC ?? res.facture.montantTotal
            )})`
          : formatDualCurrency(
              res.facture.montantTotal,
              res.facture.tauxUtilise ?? effectiveRate,
              res.facture.montantEquivUSD
            );

      if (!fantomeActive) {
        setSuccessMsg(
          res.queuedOffline
            ? `Mode Hors-Ligne : Vente Habillement enregistrée (${res.facture.numero} · ${recuDisplay}). Aperçu facture prêt.`
            : `Vente Habillement validée · Facture ${res.facture.numero} (${recuDisplay}).`
        );
      }
      setVariantQty('1');
      setVariantClient('Client Comptoir');
      if (!res.queuedOffline) {
        await loadData();
      }
      setActiveTab('journalier');
    } catch (err) {
      if (!fantomeActive) {
        setErrorMsg(err instanceof Error ? err.message : 'Échec de la vente Habillement');
      }
    } finally {
      setSubmittingVariantSale(false);
    }
  };

  const handleRecordSalonServiceSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pos || !selectedService) return;
    if (!(effectiveRate > 0)) {
      setErrorMsg('Taux de change global non configuré par le CEO.');
      return;
    }
    const rawAmount = Number(montantPayeInput);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      setErrorMsg(
        `Veuillez saisir le montant perçu après service en ${serviceCurrency} (> 0).`
      );
      return;
    }

    const consommablesUtilises: ConsommableUtilise[] = Object.entries(selectedConsumablesQty)
      .filter(([, q]) => q > 0)
      .map(([consId, q]) => {
        const cons = activeConsumables.find((c) => c.id === consId);
        return {
          consommableId: consId,
          nom: cons?.nom || consId,
          quantite: q,
        };
      });

    setSubmittingServiceSale(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await jlkApi.recordVenteService(
        session,
        pos.posId,
        pos,
        selectedService,
        {
          montantSaisi: roundExactNumber(rawAmount),
          deviseSaisie: serviceCurrency,
          tauxUtilise: effectiveRate,
          clientNom: serviceClient.trim() || 'Client Comptoir',
          consommablesUtilises,
        }
      );

      const block = await appendBlockchainBlockClient({
        posId: pos.posId,
        posNom: pos.nom,
        factureNumero: res.facture.numero,
        service: selectedService.nomService,
        montant: res.facture.montantTotal,
        timestamp: res.facture.createdAtMs,
        dateKey: res.facture.dateKey,
        dateAffichee: res.facture.dateAffichee,
        clientNom: res.facture.clientNom,
      });
      const certifiedFacture: Facture = {
        ...res.facture,
        hash: res.facture.hash || block.hash,
        previousHash: res.facture.previousHash || block.previousHash,
        chainIndex: res.facture.chainIndex || block.chainIndex,
      };
      analyseFraude({
        posId: pos.posId,
        posNom: pos.nom,
        posReference: pos.reference,
        serviceId: selectedService.id,
        service: selectedService.nomService,
        montantSaisi: res.venteService.montantPaye,
        gerantId: session.uid,
        gerantNom: session.displayName,
        factureNumero: certifiedFacture.numero,
        historicalWorkspaceSales: mergedVentesServices,
      });
      notifyLiveSalePulse({
        posId: pos.posId,
        posNom: pos.nom,
        amountFC: certifiedFacture.montantTotal,
        label: selectedService.nomService,
        heureKinshasa: certifiedFacture.heureKinshasa || getKinshasaTimeDisplay(),
        kind: 'SALE',
      });

      if (!res.queuedOffline && auth.currentUser && res.consommables) {
        await runAtomicSalonServiceTransaction(
          res.venteService,
          certifiedFacture,
          res.consommables
        ).catch(() => {});
      }

      await refreshQueueState();
      if (!fantomeActive) {
        setPreviewFacture(certifiedFacture);
      }

      const recuDisplay =
        res.facture.deviseSaisie === 'USD'
          ? `${formatCurrencyUSD(res.facture.montantSaisi ?? 0)} (≈ ${formatCurrencyFC(
              res.facture.montantTotal
            )})`
          : formatDualCurrency(
              res.facture.montantTotal,
              res.facture.tauxUtilise ?? effectiveRate,
              res.facture.montantEquivUSD
            );

      if (!fantomeActive) {
        setSuccessMsg(
          res.queuedOffline
            ? `Mode Hors-Ligne : Prestation "${selectedService.nomService}" enregistrée (${recuDisplay}). Aperçu facture prêt.`
            : `Prestation Salon validée (${recuDisplay}) · Facture ${res.facture.numero}.`
        );
      }
      setMontantPayeInput('');
      setSelectedConsumablesQty({});
      setServiceClient('Client Comptoir');
      if (!res.queuedOffline) {
        await loadData();
      }
      setActiveTab('journalier');
    } catch (err) {
      if (!fantomeActive) {
        setErrorMsg(err instanceof Error ? err.message : 'Échec enregistrement prestation');
      }
    } finally {
      setSubmittingServiceSale(false);
    }
  };

  // View 3: Declare Consumable Usage (-1) with Red Alert + WhatsApp CEO
  const handleDeclareConsumableUse = async (cons: Consommable, quantite = 1) => {
    if (!pos) return;
    if (cons.quantiteStockRestante < quantite) {
      setErrorMsg(`Stock insuffisant pour ${cons.nom} (restant : ${cons.quantiteStockRestante}).`);
      return;
    }
    setConsumingChargeId(cons.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await jlkApi.consommerCharge(session, pos.posId, pos, cons, quantite);
      if (!res.queuedOffline && auth.currentUser) {
        await syncChargeConsumptionToFirestore(
          pos.posId,
          cons.id,
          res.consommable.quantiteStockRestante
        ).catch(() => {});
      }
      await refreshQueueState();
      if (res.whatsappAlert?.triggered) {
        setWhatsappAlertBanner({
          message: res.whatsappAlert.message,
          waMeUrl: res.whatsappAlert.waMeUrl,
        });
      }
      setSuccessMsg(
        res.queuedOffline
          ? `Mode Hors-Ligne : Consommation -${quantite} ${cons.nom} enregistrée localement.`
          : `Consommation déclarée : -${quantite} ${cons.nom} · Reste ${res.consommable.quantiteStockRestante} ${
              cons.unite || 'pièce'
            }.`
      );
      if (!res.queuedOffline) {
        await loadData();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur déclaration consommation');
    } finally {
      setConsumingChargeId(null);
    }
  };

  const handleRecordEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pos) return;
    setSubmittingEntry(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await jlkApi.recordEntreeStock(session, pos.posId, {
        articleId: entryArticleId,
        quantite: roundExactNumber(Number(entryQty)),
        prixAchatUnitaire: roundExactNumber(Number(entryCost)),
      });
      setSuccessMsg('Entrée de stock enregistrée avec succès.');
      setEntryQty('1');
      setEntryCost('0');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Échec entrée de stock');
    } finally {
      setSubmittingEntry(false);
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pos) return;
    const rawExp = Number(expAmount);
    if (!Number.isFinite(rawExp) || rawExp <= 0) {
      setErrorMsg('Veuillez saisir un montant de dépense > 0 FC.');
      return;
    }
    setSubmittingExp(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await jlkApi.recordDepense(session, pos.posId, {
        libelle: expLabel.trim(),
        montant: roundExactNumber(rawExp),
        categorie: expCat,
        justificatifUrl: expPhoto,
      });
      await refreshQueueState();
      setSuccessMsg(
        res.queuedOffline
          ? 'Mode Hors-Ligne : Dépense enregistrée localement pour synchronisation automatique.'
          : 'Dépense enregistrée dans le tableau journalier.'
      );
      setExpLabel('');
      setExpAmount('');
      setExpPhoto('');
      if (!res.queuedOffline) {
        await loadData();
      }
      setActiveTab('journalier');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Échec enregistrement dépense');
    } finally {
      setSubmittingExp(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressReceiptImage(file);
      setExpPhoto(dataUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lecture photo justificatif');
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctionTarget || !pos) return;
    setSubmittingCorr(true);
    setErrorMsg(null);
    try {
      const res = await jlkApi.applyCorrection(session, {
        posId: pos.posId,
        cibleCollection: correctionTarget.collection,
        cibleId: correctionTarget.id,
        nouveauMontant: roundExactNumber(Number(corrAmount) || 0),
        statut: corrStatut,
        raison: corrReason.trim(),
      });
      await syncCorrectionLogToFirestore(res.log).catch(() => {});
      setCorrectionTarget(null);
      setCorrReason('');
      setSuccessMsg('Correction CEO enregistrée et journalisée dans /logs_corrections.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur correction');
    } finally {
      setSubmittingCorr(false);
    }
  };

  const buildWhatsappLowStockUrl = (cons: Consommable) => {
    const msg = `ALERTE STOCK CONSOMMABLE JLK\nPOS : ${pos?.nom || posId} (${pos?.reference || posId})\nProduit : ${cons.nom}\nRestant : ${cons.quantiteStockRestante} ${cons.unite || 'pièce'} (Seuil : ${cons.seuilAlerte})\nSignalé par : ${session.displayName}`;
    return `https://wa.me/${WHATSAPP_CEO_WA_DIGITS}?text=${encodeURIComponent(msg)}`;
  };

  const handleCapturePosGps = async () => {
    if (!pos) return;
    setCapturingPosGps(true);
    setErrorMsg(null);
    try {
      const gps = await requestBrowserGps();
      const res = await jlkApi.updatePosGps(session, pos.posId, {
        lat: gps.lat,
        lng: gps.lng,
        gpsAccuracy: gps.accuracy,
      });
      await syncPosToFirestore(res.pos).catch(() => {});
      setSuccessMsg(
        `Position GPS du POS mise à jour (${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}) — lien Google Maps prêt.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur capture GPS du POS.');
    } finally {
      setCapturingPosGps(false);
    }
  };

  // Innovation 3: Mode SMS Panne
  const openSmsModal = () => {
    const ref = pos?.reference || posId;
    if (!smsCommandInput.trim()) {
      setSmsCommandInput(`VENTE ${ref} COUPE HOMME 7000`);
    }
    if (!smsFromPhone.trim() && pos?.telephone) {
      setSmsFromPhone(pos.telephone);
    }
    setSmsResultMsg(null);
    setSmsModalOpen(true);
  };

  const handleSubmitSmsCommand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smsCommandInput.trim() || !pos) return;
    setSubmittingSms(true);
    setSmsResultMsg(null);
    setErrorMsg(null);
    try {
      const res = await processSmsCommandClient({
        message: smsCommandInput.trim(),
        fromPhone: smsFromPhone.trim() || undefined,
        pos,
        session,
        tauxUtilise: effectiveRate > 0 ? effectiveRate : 2800,
        services: activeServices,
        articles: workspace?.articles || [],
        historicalSales: mergedVentesServices,
      });
      setClientSmsTick((t) => t + 1);
      if (fantomeActive) {
        setSmsResultMsg('Opération enregistrée (0 FC affichés).');
      } else {
        setSmsResultMsg(res.message);
        setSuccessMsg(`SMS simulé enregistré (source=SMS) : ${res.message}`);
        if (res.facture) {
          setPreviewFacture(res.facture);
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur parsing SMS');
    } finally {
      setSubmittingSms(false);
    }
  };

  // Innovation 4: Voice Lingala & Français (Web Speech API)
  const handleVoiceCapture = (target: 'salon' | 'habillement') => {
    setVoiceError(null);
    setVoiceFeedback(null);

    interface SpeechRecInstance {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
      onerror: ((ev: {error?: string}) => void) | null;
      onend: (() => void) | null;
      start: () => void;
    }
    type SpeechRecCtor = new () => SpeechRecInstance;
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceError(
        'Reconnaissance vocale non supportée sur ce navigateur (utilisez Chrome / Edge / Android).'
      );
      return;
    }

    const recognition = new SpeechRec();
    recognition.lang = voiceLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setVoiceListeningTarget(target);

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      const parsed = parseVocal(transcript, activeServices, activeArticlesInStock);
      setVoiceFeedback(`« ${transcript} » → ${parsed.confidenceLabel}`);

      if (parsed.matchedType === 'SALON' && parsed.serviceId) {
        setSellSubTab('services');
        setSelectedServiceId(parsed.serviceId);
        setServiceCurrency(parsed.currency);
        if (parsed.amount != null) {
          setMontantPayeInput(String(parsed.amount));
        }
      } else if (parsed.matchedType === 'HABILLEMENT' && parsed.articleId) {
        setSellSubTab('articles');
        setSelectedArticleId(parsed.articleId);
        if (parsed.variantSku) {
          setSelectedVariantSku(parsed.variantSku);
        }
        if (parsed.amount != null) {
          setVariantCurrency(parsed.currency);
          setVariantMontantInput(String(parsed.amount));
        }
      } else if (parsed.amount != null) {
        if (target === 'salon') {
          setServiceCurrency(parsed.currency);
          setMontantPayeInput(String(parsed.amount));
        } else {
          setVariantCurrency(parsed.currency);
          setVariantMontantInput(String(parsed.amount));
        }
      }
    };

    recognition.onerror = (ev) => {
      setVoiceError(
        ev.error === 'not-allowed'
          ? 'Accès microphone refusé par le navigateur.'
          : `Erreur dictée vocale (${ev.error || 'micro'}).`
      );
      setVoiceListeningTarget(null);
    };

    recognition.onend = () => {
      setVoiceListeningTarget(null);
    };

    try {
      recognition.start();
    } catch {
      setVoiceListeningTarget(null);
      setVoiceError('Impossible de démarrer le microphone.');
    }
  };

  // Innovation 6B: Mode Fantôme Anti-Braquage (3x tap logo + 4-digit PIN)
  const handleLogoTap = () => {
    if (logoTapDetector()) {
      setFantomePinInput('');
      setFantomePinError(null);
      setFantomeModalOpen(true);
    }
  };

  const handleFantomePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFantomePinError(null);
    if (!isValidFourDigitPin(fantomePinInput)) {
      setFantomePinError('Saisissez exactement 4 chiffres.');
      return;
    }
    try {
      if (fantomeActive) {
        const ok = await deactivateFantomeMode(fantomePinInput);
        if (!ok) {
          setFantomePinError('Code PIN incorrect.');
          return;
        }
        setFantomeActive(false);
        setFantomeModalOpen(false);
        setSuccessMsg('Mode caisse normal rétabli.');
      } else {
        await activateFantomeMode(fantomePinInput);
        setFantomeActive(true);
        setFantomeModalOpen(false);
        setSuccessMsg(null);
        setErrorMsg(null);
      }
    } catch (err) {
      setFantomePinError(err instanceof Error ? err.message : 'Erreur PIN Fantôme');
    }
  };

  if (loading && !workspace) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] p-8 space-y-6">
        <div className="h-14 rounded-2xl bg-white/5 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((k) => (
            <div key={k} className="h-28 rounded-2xl bg-white/5 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-white/5 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="min-h-screen text-[#FAF7F2] bg-[#0A0A0A]">
      {/* Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#D4AF37]/25 bg-[#0A0A0A]/90 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={logoSrc}
              alt={pos?.nom || 'JLK POS'}
              referrerPolicy="no-referrer"
              onClick={handleLogoTap}
              className="w-9 h-9 rounded-full border border-[#D4AF37]/70 object-cover shrink-0 cursor-pointer select-none"
            />
            <span className="font-display text-base sm:text-lg text-[#FAF7F2] truncate">
              {pos?.nom || posId}
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {(
              [
                ['journalier', 'Tableau Journalier'],
                ['vente', 'Vente & Facture'],
                ['stock', 'Stock & Grille'],
                ['depenses', 'Dépenses'],
              ] as Array<[PosTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === key
                    ? 'border-[#D4AF37] text-[#D4AF37]'
                    : 'border-transparent text-[#FAF7F2]/65 hover:text-[#FAF7F2]'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden lg:flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/35 bg-black/70 px-3 py-1.5 text-xs font-mono text-[#D4AF37] tabular-nums">
              <Coins className="w-3.5 h-3.5 shrink-0" />
              <span>
                {effectiveRate > 0 ? `1 USD = ${formatCurrencyFC(effectiveRate)}` : 'Taux N/C'}
              </span>
            </div>

            <button
              type="button"
              onClick={openSmsModal}
              title="Mode Panne SMS (si coupure Internet > 2h)"
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                offlineOverTwoHours
                  ? 'border-red-400 bg-red-600/30 text-red-100 animate-pulse'
                  : 'border-[#D4AF37]/40 bg-black/60 text-[#D4AF37] hover:bg-[#D4AF37]/15'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{offlineOverTwoHours ? 'Panne >2h · SMS' : 'Mode SMS Panne'}</span>
            </button>

            {(!isOnline || pendingOfflineCount > 0) && (
              <div className="hidden sm:flex items-center gap-2 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-3 py-1.5 text-[11px] font-semibold text-[#D4AF37]">
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {!isOnline
                    ? `Mode Hors Ligne - ${pendingOfflineCount} opération(s)`
                    : `${pendingOfflineCount} opération(s) en attente`}
                </span>
                {isOnline && pendingOfflineCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleManualSyncOffline()}
                    disabled={syncingOffline}
                    className="ml-1 inline-flex items-center gap-1 rounded bg-[#D4AF37] px-2 py-0.5 text-[10px] font-bold text-[#0A0A0A] cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-2.5 h-2.5 ${syncingOffline ? 'animate-spin' : ''}`}
                    />
                    <span>Sync</span>
                  </button>
                )}
              </div>
            )}

            {isCeo && onBackToCeo ? (
              <button
                type="button"
                onClick={onBackToCeo}
                className="jlk-gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Vue Empire CEO</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSoftLock}
                className="jlk-gold-btn inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Verrouiller</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="md:hidden flex items-center gap-2 overflow-x-auto px-4 pb-3">
          {(
            [
              ['journalier', 'Journalier'],
              ['vente', 'Vente'],
              ['stock', 'Stock'],
              ['depenses', 'Dépenses'],
            ] as Array<[PosTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                activeTab === key
                  ? 'bg-[#D4AF37] text-[#0A0A0A]'
                  : 'bg-white/5 text-[#FAF7F2]/75'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-6 space-y-6">
        {/* Workspace Context Strip */}
        <section className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D4AF37]/15 pb-5">
          <div className="space-y-1.5">
            <p className="text-xs text-[#D4AF37] font-semibold tracking-wider uppercase">
              {formatActivityLabel(pos?.typeActivite)} · {pos?.reference}
            </p>
            <p className="text-xs text-[#FAF7F2]/65">
              {pos?.adresse} · Gérant : {pos?.gerantUsername} · Tél : {JLK_BRAND.phones[0]}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              {(pos?.googleMapsUrl || buildGoogleMapsUrl(pos?.lat, pos?.lng)) && (
                <a
                  href={pos?.googleMapsUrl || buildGoogleMapsUrl(pos?.lat, pos?.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#D4AF37] hover:underline"
                >
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Voir POS sur Google Maps ({pos?.lat?.toFixed(4)}, {pos?.lng?.toFixed(4)})
                  </span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              )}
              <button
                type="button"
                onClick={() => void handleCapturePosGps()}
                disabled={capturingPosGps}
                className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-1 text-[11px] font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer disabled:opacity-50"
              >
                <MapPin className="w-3 h-3" />
                <span>
                  {capturingPosGps
                    ? 'Capture GPS...'
                    : pos?.googleMapsUrl || buildGoogleMapsUrl(pos?.lat, pos?.lng)
                      ? 'Actualiser GPS POS'
                      : 'Capturer GPS POS'}
                </span>
              </button>
              <CeoQuickContactActions compact showNumberLabel />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div
              className="rounded-xl border border-[#D4AF37]/30 bg-black/50 px-3 py-1.5 text-right"
              title={
                tauxChange?.dateDerniereModification
                  ? `Mis à jour le ${getKinshasaDateTimeDisplay(
                      new Date(tauxChange.dateDerniereModification).getTime() || Date.now()
                    )}`
                  : undefined
              }
            >
              <p className="text-[10px] text-[#FAF7F2]/55 uppercase tracking-wider flex items-center justify-end gap-1">
                <Coins className="w-3 h-3 text-[#D4AF37]" />
                <span>Taux Global (Lecture seule)</span>
              </p>
              <p className="font-mono text-xs font-semibold text-[#D4AF37] tabular-nums">
                {effectiveRate > 0
                  ? `1 USD = ${formatCurrencyFC(effectiveRate)}`
                  : 'Non configuré'}
              </p>
            </div>

            <div className="text-right">
              <p className="text-[11px] text-[#FAF7F2]/55 flex items-center justify-end gap-1">
                <Clock className="w-3 h-3 text-[#D4AF37]" />
                <span>Kinshasa {kinshasaClock}</span>
              </p>
              <p className="font-mono text-xs text-[#D4AF37] tabular-nums">
                Reset 00:00 · {countdown}
              </p>
            </div>

            {isCeo && (
              <label className="flex items-center gap-2 rounded-xl border border-[#D4AF37]/30 bg-black/50 px-3 py-1.5 text-xs">
                <Calendar className="w-3.5 h-3.5 text-[#D4AF37]" />
                <input
                  type="date"
                  value={selectedDateKey}
                  max={getKinshasaDateKey()}
                  onChange={(e) => setSelectedDateKey(e.target.value)}
                  className="bg-transparent text-[#FAF7F2] focus:outline-none tabular-nums"
                />
              </label>
            )}

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs text-[#FAF7F2]/75 hover:text-[#FAF7F2] hover:bg-white/5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Déconnexion</span>
            </button>
          </div>
        </section>

        {/* Mobile Offline + Mode SMS Panne Banner */}
        {(!isOnline || pendingOfflineCount > 0 || offlineOverTwoHours) && (
          <div
            className={`sm:hidden rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
              offlineOverTwoHours
                ? 'border-red-400 bg-red-950/60 text-red-100'
                : 'border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#D4AF37]'
            }`}
          >
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                {offlineOverTwoHours
                  ? 'Coupure > 2h : Utilisez Mode SMS Panne'
                  : `Mode Hors Ligne - ${pendingOfflineCount} opération(s)`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={openSmsModal}
                className="rounded-lg border border-[#D4AF37]/60 bg-black/60 px-2.5 py-1 text-[11px] font-bold text-[#D4AF37] cursor-pointer"
              >
                SMS
              </button>
              {isOnline && pendingOfflineCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleManualSyncOffline()}
                  disabled={syncingOffline}
                  className="rounded-lg bg-[#D4AF37] px-3 py-1 text-[11px] font-bold text-[#0A0A0A] cursor-pointer"
                >
                  {syncingOffline ? 'Sync...' : 'Sync'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Feedback Banners */}
        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-3 text-xs text-[#F4E3A3] flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 text-[#D4AF37]" />
              <span>{successMsg}</span>
            </div>
            {previewFacture && (
              <button
                type="button"
                onClick={() => setPreviewFacture(previewFacture)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#D4AF37] px-2.5 py-1 text-[11px] font-bold text-[#0A0A0A] cursor-pointer"
              >
                <Printer className="w-3 h-3" />
                <span>Ouvrir Aperçu Facture</span>
              </button>
            )}
          </div>
        )}

        {/* Instant WhatsApp CEO Stock Alert Banner */}
        {whatsappAlertBanner && (
          <div className="rounded-2xl border border-red-500/60 bg-red-950/60 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-red-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400" />
                <span>ALERTE STOCK CONSOMMABLE CRITIQUE — WHATSAPP CEO</span>
              </p>
              <p className="text-xs text-red-100 whitespace-pre-line font-mono">
                {whatsappAlertBanner.message}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={whatsappAlertBanner.waMeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Envoyer WhatsApp CEO ({WHATSAPP_CEO_NUMBER})</span>
              </a>
              <button
                type="button"
                onClick={() => setWhatsappAlertBanner(null)}
                className="rounded-lg border border-white/20 px-3 py-2 text-xs text-[#FAF7F2]/80 hover:bg-white/10 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        )}

        {/* RED STOCKOUT ALERTS FOR THIS POS */}
        {redAlertsForPos.length > 0 && (
          <div className="rounded-2xl border border-red-500/50 bg-red-950/45 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-red-300 uppercase tracking-wider">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>Alertes Rupture / Stock Critique ({redAlertsForPos.length})</span>
            </div>
            <div className="space-y-1">
              {redAlertsForPos.map((al) => (
                <p key={al.alertId} className="text-xs text-red-100">
                  • {al.message}
                </p>
              ))}
            </div>
          </div>
        )}

        {/* Gold Low-Stock Warning Banner */}
        {lowStockWarnings.length > 0 && redAlertsForPos.length === 0 && (
          <div className="rounded-2xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-[#D4AF37] shrink-0" />
              <div>
                <p className="text-xs font-semibold text-[#D4AF37]">
                  Alerte Stock Bas ({lowStockWarnings.length} élément
                  {lowStockWarnings.length > 1 ? 's' : ''})
                </p>
                <p className="text-xs text-[#FAF7F2]/80">
                  {lowStockWarnings
                    .slice(0, 5)
                    .map((s) => `${s.label} (${s.restant})`)
                    .join(' · ')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('stock')}
              className="rounded-lg border border-[#D4AF37]/50 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer whitespace-nowrap"
            >
              Voir le Stock
            </button>
          </div>
        )}

        {/* Daily KPI Strip (FC + USD Bi-Devise, Masked in Mode Fantôme) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="jlk-glass rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#FAF7F2]/65">
              <span>Chiffre d’Affaires ({workspace?.activeDateKey})</span>
              <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#FAF7F2] tabular-nums">
              {formatCurrencyFC(fantomeActive ? 0 : stats.caJour)}
            </p>
            <p className="mt-0.5 font-mono text-xs font-semibold text-[#D4AF37] tabular-nums">
              ≈ {formatCurrencyUSD(fantomeActive ? 0 : stats.caJourUSD)}
            </p>
            {!fantomeActive && (stats.receivedUSD > 0 || stats.receivedFC > 0) && (
              <p className="mt-1.5 text-[11px] text-[#FAF7F2]/65 font-mono tabular-nums">
                Reçu : {formatCurrencyUSD(stats.receivedUSD)} +{' '}
                {formatCurrencyFC(stats.receivedFC)}
              </p>
            )}
          </div>

          <div className="jlk-glass rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#FAF7F2]/65">
              <span>Dépenses du Jour</span>
              <TrendingDown className="w-4 h-4 text-amber-400" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#FAF7F2] tabular-nums">
              {formatCurrencyFC(fantomeActive ? 0 : stats.depJour)}
            </p>
            <p className="mt-0.5 font-mono text-xs text-amber-300/90 tabular-nums">
              ≈ {formatCurrencyUSD(fantomeActive ? 0 : stats.depJourUSD)}
            </p>
          </div>

          <div className="jlk-glass rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#FAF7F2]/65">
              <span>Solde Net Journalier</span>
              <Receipt className="w-4 h-4 text-[#D4AF37]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#D4AF37] tabular-nums">
              {formatCurrencyFC(fantomeActive ? 0 : stats.netJour)}
            </p>
            <p className="mt-0.5 font-mono text-xs font-semibold text-[#FAF7F2]/80 tabular-nums">
              ≈ {formatCurrencyUSD(fantomeActive ? 0 : stats.netJourUSD)}
            </p>
          </div>

          <div className="jlk-glass rounded-2xl p-5">
            <div className="flex items-center justify-between text-xs text-[#FAF7F2]/65">
              <span>Factures Émises</span>
              <FileText className="w-4 h-4 text-[#D4AF37]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#FAF7F2] tabular-nums">
              {fantomeActive ? 0 : stats.nbVentes}
            </p>
            <p className="mt-0.5 text-[11px] text-[#FAF7F2]/55 font-mono tabular-nums">
              {effectiveRate > 0 ? `Taux : ${formatCurrencyFC(effectiveRate)}` : ''}
            </p>
          </div>
        </section>

        {/* TAB 1: TABLEAU JOURNALIER */}
        {activeTab === 'journalier' && (
          <div className="space-y-6">
            {/* Queued Offline Operations Preview */}
            {pendingOps.length > 0 && (
              <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <WifiOff className="w-4 h-4 text-[#D4AF37]" />
                    <h3 className="text-sm font-semibold text-[#D4AF37]">
                      File d’Attente Hors-Ligne ({pendingOps.length})
                    </h3>
                  </div>
                  {isOnline && (
                    <button
                      type="button"
                      onClick={() => void handleManualSyncOffline()}
                      disabled={syncingOffline}
                      className="jlk-gold-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`}
                      />
                      <span>Synchroniser Maintenant</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {pendingOps.map((op) => (
                    <div
                      key={op.opId}
                      className="rounded-xl border border-white/10 bg-black/50 px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#FAF7F2] truncate">{op.label}</p>
                        <p className="text-[11px] text-[#FAF7F2]/55">
                          {op.kind} · {getKinshasaDateTimeDisplay(op.createdAtMs)}
                          {op.lastError ? ` · Erreur : ${op.lastError}` : ''}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-[#D4AF37] tabular-nums ml-3 shrink-0 text-right">
                        {op.deviseSaisie === 'USD' && op.montantSaisi
                          ? `${formatCurrencyUSD(op.montantSaisi)} (≈ ${formatCurrencyFC(
                              op.montantFC
                            )})`
                          : op.montantFC > 0
                            ? formatDualCurrency(op.montantFC, effectiveRate, op.montantUSD)
                            : 'Charge interne'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Sales & Services Table */}
              <div className="jlk-glass rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-xl text-[#FAF7F2]">
                    Ventes & Prestations ({workspace?.activeDateKey})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('vente')}
                    className="jlk-gold-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Nouvelle Opération</span>
                  </button>
                </div>

                {fantomeActive ||
                (mergedVentes.length === 0 && mergedVentesServices.length === 0) ? (
                  <div className="py-12 text-center space-y-3">
                    <img
                      src={logoSrc}
                      alt="JLK"
                      referrerPolicy="no-referrer"
                      onClick={handleLogoTap}
                      className="jlk-pulse-gold w-14 h-14 mx-auto rounded-full border border-[#D4AF37]/40 object-cover opacity-80 cursor-pointer select-none"
                    />
                    <p className="text-xs text-[#FAF7F2]/60">
                      Aucune vente aujourd&apos;hui
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/60">
                        <tr>
                          <th className="py-2.5 pr-3">Détail & Facture</th>
                          <th className="py-2.5 px-2 text-right">Qté</th>
                          <th className="py-2.5 px-2 text-right">Montant / Équivalent</th>
                          <th className="py-2.5 pl-2 text-right">Facture</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {mergedVentesServices.map((vs: VenteService) => {
                          const matchingFacture = mergedFactures.find(
                            (f) => f.venteId === vs.id
                          );
                          const paidCurrency = vs.deviseSaisie || 'FC';
                          const paidRaw =
                            vs.montantSaisi ??
                            (paidCurrency === 'USD'
                              ? vs.montantEquivUSD ?? 0
                              : vs.montantPaye);
                          const equivFc = vs.montantEquivFC ?? vs.montantPaye;
                          const equivUsd =
                            vs.montantEquivUSD ??
                            (effectiveRate > 0 ? roundUsd2(equivFc / effectiveRate) : 0);
                          return (
                            <tr key={vs.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-3">
                                <p className="font-medium text-[#FAF7F2]">
                                  <span className="text-[#D4AF37]">[Salon]</span> {vs.nomService}
                                </p>
                                <p className="text-[11px] text-[#FAF7F2]/55 font-mono break-all">
                                  {vs.numeroFacture || vs.factureNumero} · {vs.clientNom} · Tarif :
                                  ........................
                                  {vs.dateAffichee
                                    ? ` · ${vs.dateAffichee}`
                                    : ` · ${getKinshasaDateTimeDisplay(vs.createdAtMs)}`}
                                  {vs.consommablesUtilises.length > 0
                                    ? ` · Charges: ${vs.consommablesUtilises
                                        .map((c) => `${c.quantite}x ${c.nom}`)
                                        .join(', ')}`
                                    : ''}
                                  {vs.statut !== 'VALIDE' ? ` · ${vs.statut}` : ''}
                                </p>
                              </td>
                              <td className="py-3 px-2 text-right font-mono tabular-nums">1</td>
                              <td className="py-3 px-2 text-right font-mono tabular-nums">
                                <p className="font-semibold text-[#D4AF37]">
                                  {paidCurrency === 'USD'
                                    ? formatCurrencyUSD(paidRaw)
                                    : formatCurrencyFC(paidRaw)}
                                </p>
                                <p className="text-[10px] text-[#FAF7F2]/60">
                                  {paidCurrency === 'USD'
                                    ? `≈ ${formatCurrencyFC(equivFc)}`
                                    : `≈ ${formatCurrencyUSD(equivUsd)}`}
                                  {vs.tauxUtilise ? ` · 1$=${vs.tauxUtilise}` : ''}
                                </p>
                              </td>
                              <td className="py-3 pl-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  {matchingFacture && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewFacture(matchingFacture)}
                                      title="Aperçu & Impression Facture (A5 / 80mm TP1100 / 58mm)"
                                      className="inline-flex items-center gap-1 rounded-md border border-[#D4AF37]/50 px-2 py-1 text-[11px] text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Aperçu / Imprimer</span>
                                    </button>
                                  )}
                                  {isCeo && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCorrectionTarget({
                                          collection: 'ventesServices',
                                          id: vs.id,
                                          label: vs.nomService,
                                          currentAmount: vs.montantPaye,
                                        });
                                        setCorrAmount(String(vs.montantPaye));
                                        setCorrStatut('CORRIGE');
                                      }}
                                      className="rounded-md border border-white/20 px-2 py-1 text-[11px] text-[#FAF7F2]/80 hover:bg-white/10 cursor-pointer"
                                    >
                                      Corriger
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}

                        {mergedVentes.map((v: Vente) => {
                          const matchingFacture = mergedFactures.find(
                            (f) => f.venteId === v.venteId
                          );
                          const variantDetails = [v.marque, v.taille, v.couleur]
                            .filter(Boolean)
                            .join(' · ');
                          const paidCurrency = v.deviseSaisie || 'FC';
                          const paidRaw =
                            v.montantSaisi ??
                            (paidCurrency === 'USD'
                              ? v.montantEquivUSD ?? 0
                              : v.montantPaye ?? v.montantTotal);
                          const equivFc = v.montantEquivFC ?? v.montantTotal;
                          const equivUsd =
                            v.montantEquivUSD ??
                            (effectiveRate > 0 ? roundUsd2(equivFc / effectiveRate) : 0);
                          return (
                            <tr key={v.venteId} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-3">
                                <p className="font-medium text-[#FAF7F2]">
                                  <span className="text-[#E89EB3]">[Habillement]</span>{' '}
                                  {v.articleNom}
                                  {variantDetails ? ` — ${variantDetails}` : ''}
                                </p>
                                <p className="text-[11px] text-[#FAF7F2]/55 font-mono break-all">
                                  {v.numeroFacture || v.factureNumero}
                                  {v.variantSku ? ` · ${v.variantSku}` : ''} · {v.clientNom} ·{' '}
                                  {v.dateAffichee || getKinshasaDateTimeDisplay(v.createdAtMs)}
                                  {v.monnaieRendueFC && v.monnaieRendueFC > 0
                                    ? ` · Rendu: ${formatCurrencyFC(v.monnaieRendueFC)}`
                                    : ''}
                                  {v.statut !== 'VALIDE' ? ` · ${v.statut}` : ''}
                                </p>
                              </td>
                              <td className="py-3 px-2 text-right font-mono tabular-nums">
                                {v.quantite}
                              </td>
                              <td className="py-3 px-2 text-right font-mono tabular-nums">
                                <p className="font-semibold text-[#D4AF37]">
                                  {formatCurrencyFC(equivFc)}
                                </p>
                                <p className="text-[10px] text-[#FAF7F2]/60">
                                  Payé :{' '}
                                  {paidCurrency === 'USD'
                                    ? formatCurrencyUSD(paidRaw)
                                    : formatCurrencyFC(paidRaw)}{' '}
                                  (≈ {formatCurrencyUSD(equivUsd)})
                                </p>
                              </td>
                              <td className="py-3 pl-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  {matchingFacture && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewFacture(matchingFacture)}
                                      title="Aperçu & Impression Facture (A5 / 80mm TP1100 / 58mm)"
                                      className="inline-flex items-center gap-1 rounded-md border border-[#D4AF37]/50 px-2 py-1 text-[11px] text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Aperçu / Imprimer</span>
                                    </button>
                                  )}
                                  {isCeo && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setCorrectionTarget({
                                          collection: 'ventes',
                                          id: v.venteId,
                                          label: v.articleNom,
                                          currentAmount: v.montantTotal,
                                        });
                                        setCorrAmount(String(v.montantTotal));
                                        setCorrStatut('CORRIGE');
                                      }}
                                      className="rounded-md border border-white/20 px-2 py-1 text-[11px] text-[#FAF7F2]/80 hover:bg-white/10 cursor-pointer"
                                    >
                                      Corriger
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

              {/* Expenses Table */}
              <div className="jlk-glass rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl text-[#FAF7F2]">
                    Dépenses du {workspace?.activeDateKey}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('depenses')}
                    className="rounded-lg border border-[#D4AF37]/40 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 cursor-pointer"
                  >
                    + Nouvelle Dépense
                  </button>
                </div>

                {fantomeActive || mergedDepenses.length === 0 ? (
                  <div className="py-12 text-center space-y-3">
                    <img
                      src={logoSrc}
                      alt="JLK"
                      referrerPolicy="no-referrer"
                      onClick={handleLogoTap}
                      className="jlk-pulse-gold w-14 h-14 mx-auto rounded-full border border-[#D4AF37]/40 object-cover opacity-80 cursor-pointer select-none"
                    />
                    <p className="text-xs text-[#FAF7F2]/60">
                      Aucune dépense enregistrée pour cette journée.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#D4AF37]/20 text-[#FAF7F2]/60">
                        <tr>
                          <th className="py-2.5 pr-3">Libellé & Catégorie</th>
                          <th className="py-2.5 px-2 text-right">Montant (FC)</th>
                          {isCeo && <th className="py-2.5 pl-2 text-right">CEO</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {mergedDepenses.map((d: Depense) => (
                          <tr key={d.depenseId} className="hover:bg-white/[0.02]">
                            <td className="py-3 pr-3">
                              <p className="font-medium text-[#FAF7F2]">{d.libelle}</p>
                              <p className="text-[11px] text-[#FAF7F2]/55">
                                {d.categorie} · {getKinshasaDateTimeDisplay(d.createdAtMs)}
                                {d.statut !== 'VALIDE' ? ` · ${d.statut}` : ''}
                              </p>
                              {d.justificatifUrl && (
                                <a
                                  href={d.justificatifUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-block mt-1 text-[11px] text-[#D4AF37] underline"
                                >
                                  Voir justificatif photo
                                </a>
                              )}
                            </td>
                            <td className="py-3 px-2 text-right font-mono font-semibold text-amber-300 tabular-nums">
                              {formatCurrencyFC(d.montant)}
                            </td>
                            {isCeo && (
                              <td className="py-3 pl-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCorrectionTarget({
                                      collection: 'depenses',
                                      id: d.depenseId,
                                      label: d.libelle,
                                      currentAmount: d.montant,
                                    });
                                    setCorrAmount(String(d.montant));
                                    setCorrStatut('CORRIGE');
                                  }}
                                  className="rounded-md border border-white/20 px-2 py-1 text-[11px] text-[#FAF7F2]/80 hover:bg-white/10 cursor-pointer"
                                >
                                  Corriger
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: 3 OPÉRATIONS CLÉS (SALON SANS PRIX FIXE / HABILLEMENT PRIX FIXE / CONSOMMABLES CHARGES) */}
        {activeTab === 'vente' && (
          <section className="space-y-6">
            {!isCatalogueReady ? (
              <div className="jlk-glass rounded-2xl p-8 max-w-2xl space-y-3 border border-[#D4AF37]/40">
                <div className="flex items-center gap-3 text-[#D4AF37]">
                  <Lock className="w-5 h-5" />
                  <h2 className="font-display text-xl">
                    Catalogue en attente de configuration par le CEO
                  </h2>
                </div>
                <p className="text-xs text-[#FAF7F2]/75 leading-relaxed">
                  Ce point de vente ({pos?.nom}) n’a pas encore d’articles, prestations ou
                  consommables configurés. Demandez au CEO d’ouvrir l’onglet{' '}
                  <strong>Catalogue & Stock Par POS</strong> pour activer les opérations.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSellSubTab('services')}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                      sellSubTab === 'services'
                        ? 'bg-[#D4AF37] text-[#0A0A0A]'
                        : 'bg-white/5 text-[#FAF7F2]/75 hover:bg-white/10'
                    }`}
                  >
                    <Scissors className="w-4 h-4" />
                    <span>1. Nouvelle Facture Salon ({activeServices.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSellSubTab('articles')}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                      sellSubTab === 'articles'
                        ? 'bg-[#6B0F2A] text-[#FAF7F2] border border-[#D4AF37]/60'
                        : 'bg-white/5 text-[#FAF7F2]/75 hover:bg-[#6B0F2A]/30'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4 text-[#D4AF37]" />
                    <span>2. Nouvelle Vente Habillement ({activeArticlesInStock.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSellSubTab('consommables')}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                      sellSubTab === 'consommables'
                        ? 'bg-[#D4AF37] text-[#0A0A0A]'
                        : 'bg-white/5 text-[#FAF7F2]/75 hover:bg-white/10'
                    }`}
                  >
                    <Package className="w-4 h-4" />
                    <span>3. Consommables Salon (Charges · {activeConsumables.length})</span>
                  </button>
                </div>

                {/* VUE 1: NOUVELLE FACTURE SALON (GRILLE SANS PRIX FIXE) */}
                {sellSubTab === 'services' && (
                  <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                    <div className="lg:col-span-3 jlk-glass rounded-2xl p-6 space-y-5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <Sparkles className="w-5 h-5 text-[#D4AF37]" />
                          <h2 className="font-display text-xl text-[#FAF7F2]">
                            Grille Salon — Sans Prix Fixe
                          </h2>
                        </div>
                        <span className="text-[11px] font-mono text-[#D4AF37]">
                          TARIF : ........................
                        </span>
                      </div>

                      {activeServices.length === 0 ? (
                        <p className="text-xs text-[#FAF7F2]/60 py-8 text-center">
                          Aucune prestation salon configurée pour ce point de vente.
                        </p>
                      ) : (
                        <div className="space-y-5">
                          {SALON_SERVICE_CATEGORIES.map((cat) => {
                            const items = activeServices.filter((s) => s.categorie === cat);
                            if (items.length === 0) return null;
                            return (
                              <div key={cat} className="space-y-2">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
                                  {cat}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  {items.map((svc) => {
                                    const active = svc.id === selectedServiceId;
                                    return (
                                      <button
                                        key={svc.id}
                                        type="button"
                                        onClick={() => handleSelectService(svc)}
                                        className={`text-left rounded-xl p-3.5 border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                                          active
                                            ? 'border-[#D4AF37] bg-[#D4AF37]/15'
                                            : 'border-white/10 bg-black/45 hover:border-[#D4AF37]/45'
                                        }`}
                                      >
                                        <span className="text-xs font-semibold text-[#FAF7F2]">
                                          {svc.nomService}
                                        </span>
                                        <span className="font-mono text-xs font-bold text-[#D4AF37] shrink-0">
                                          ........................
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <form
                      onSubmit={handleRecordSalonServiceSale}
                      className="lg:col-span-2 jlk-glass rounded-2xl p-6 space-y-4 h-fit"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-xl text-[#FAF7F2]">
                          Nouvelle Facture Salon
                        </h3>
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="Langue dictée vocale"
                            value={voiceLang}
                            onChange={(e) =>
                              setVoiceLang(e.target.value as 'fr-FR' | 'ln-CD')
                            }
                            className="rounded-lg bg-black/75 border border-[#D4AF37]/35 px-2 py-1 text-[11px] text-[#FAF7F2]"
                          >
                            <option value="fr-FR">FR</option>
                            <option value="ln-CD">LN (Lingala)</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleVoiceCapture('salon')}
                            title="Dictée Vocale Lingala & Français"
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                              voiceListeningTarget === 'salon'
                                ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0A] animate-pulse'
                                : 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0A] hover:brightness-110'
                            }`}
                          >
                            {voiceListeningTarget === 'salon' ? (
                              <MicOff className="w-3.5 h-3.5" />
                            ) : (
                              <Mic className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {voiceListeningTarget === 'salon' ? 'Écoute...' : 'Dicter'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {voiceFeedback && (
                        <p className="rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-[11px] text-[#F4E3A3]">
                          {voiceFeedback}
                        </p>
                      )}
                      {voiceError && (
                        <p className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-1.5 text-[11px] text-red-200">
                          {voiceError}
                        </p>
                      )}

                      {!selectedService ? (
                        <p className="text-xs text-[#FAF7F2]/65 py-8 text-center">
                          Choisissez une catégorie et une prestation dans la grille à gauche (ou
                          utilisez la dictée vocale Lingala/Français), puis saisissez manuellement le
                          montant exact perçu après service (tout chiffre accepté : 2001, 1002,
                          2000, 0.5...).
                        </p>
                      ) : (
                        <>
                          <div className="rounded-xl bg-black/50 border border-[#D4AF37]/25 p-3 space-y-1">
                            <p className="text-[11px] text-[#D4AF37] uppercase font-semibold">
                              {selectedService.categorie}
                            </p>
                            <p className="text-sm font-bold text-[#FAF7F2]">
                              {selectedService.nomService}
                            </p>
                            <p className="text-xs font-mono text-[#FAF7F2]/70">
                              Tarif affiché : ........................ (Saisie manuelle après service)
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-xs font-medium text-[#FAF7F2]/90">
                                Montant perçu après service * (FC ou USD)
                              </label>
                              <div className="inline-flex rounded-lg border border-[#D4AF37]/35 bg-black/70 p-0.5 text-[11px] font-bold">
                                <button
                                  type="button"
                                  onClick={() => switchServiceCurrency('FC')}
                                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                    serviceCurrency === 'FC'
                                      ? 'bg-[#D4AF37] text-[#0A0A0A]'
                                      : 'text-[#FAF7F2]/70 hover:text-[#FAF7F2]'
                                  }`}
                                >
                                  FC
                                </button>
                                <button
                                  type="button"
                                  onClick={() => switchServiceCurrency('USD')}
                                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                    serviceCurrency === 'USD'
                                      ? 'bg-[#D4AF37] text-[#0A0A0A]'
                                      : 'text-[#FAF7F2]/70 hover:text-[#FAF7F2]'
                                  }`}
                                >
                                  USD
                                </button>
                              </div>
                            </div>
                            <input
                              type="number"
                              min="0.01"
                              step="any"
                              inputMode="decimal"
                              required
                              value={montantPayeInput}
                              onChange={(e) => setMontantPayeInput(e.target.value)}
                              placeholder={
                                serviceCurrency === 'FC'
                                  ? 'Saisir montant exact (ex. 2001, 5000, 1002...)'
                                  : 'Saisir montant exact (ex. 5, 2.5, 10...)'
                              }
                              className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/40 px-4 py-2.5 text-base font-mono font-bold text-[#D4AF37] tabular-nums"
                            />
                            {Number(montantPayeInput) > 0 && effectiveRate > 0 && (() => {
                              const biPreview = computeBiDeviseAmounts(
                                Number(montantPayeInput),
                                serviceCurrency,
                                effectiveRate
                              );
                              return (
                                <p className="text-[11px] font-mono text-[#FAF7F2]/75 tabular-nums">
                                  {serviceCurrency === 'USD'
                                    ? `≈ ${formatCurrencyFC(
                                        biPreview.montantEquivFC
                                      )} (taux 1 USD = ${formatCurrencyFC(effectiveRate)})`
                                    : `≈ ${formatCurrencyUSD(
                                        biPreview.montantEquivUSD
                                      )} (taux 1 USD = ${formatCurrencyFC(effectiveRate)})`}
                                </p>
                              );
                            })()}
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                              Nom du Client
                            </label>
                            <input
                              type="text"
                              maxLength={120}
                              value={serviceClient}
                              onChange={(e) => setServiceClient(e.target.value)}
                              placeholder="Client Comptoir"
                              className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/30 px-3 py-2 text-xs text-[#FAF7F2]"
                            />
                          </div>

                          {/* Optional Consumables Used During Service */}
                          <div className="space-y-2">
                            <p className="text-xs font-medium text-[#FAF7F2]/80">
                              Consommables charges utilisés (optionnel — déduit du stock)
                            </p>
                            {chargeConsumablesInStock.length === 0 ? (
                              <p className="text-[11px] text-[#FAF7F2]/50">
                                Aucun consommable en stock disponible.
                              </p>
                            ) : (
                              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                                {chargeConsumablesInStock.map((cons) => {
                                  const usedQty = selectedConsumablesQty[cons.id] || 0;
                                  return (
                                    <div
                                      key={cons.id}
                                      className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                                        usedQty > 0
                                          ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                                          : 'border-white/10 bg-black/40'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <p className="font-medium text-[#FAF7F2] truncate">
                                          {cons.nom}
                                        </p>
                                        <p className="text-[11px] text-[#FAF7F2]/55">
                                          Restant : {cons.quantiteStockRestante}{' '}
                                          {cons.unite || 'pièce'}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => toggleConsumableUse(cons, -1)}
                                          className="w-6 h-6 rounded bg-white/10 text-[#FAF7F2] font-bold cursor-pointer"
                                        >
                                          -
                                        </button>
                                        <span className="w-6 text-center font-mono font-bold text-[#D4AF37]">
                                          {usedQty}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => toggleConsumableUse(cons, 1)}
                                          className="w-6 h-6 rounded bg-[#D4AF37]/25 text-[#D4AF37] font-bold cursor-pointer"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <button
                            type="submit"
                            disabled={submittingServiceSale}
                            className="jlk-gold-btn w-full py-3.5 px-5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" />
                            <span>
                              {submittingServiceSale
                                ? 'Validation...'
                                : 'Valider & Aperçu Facture (A5 / 80mm TP1100)'}
                            </span>
                          </button>
                        </>
                      )}
                    </form>
                  </div>
                )}

                {/* VUE 2: NOUVELLE VENTE HABILLEMENT (PRIX FIXE CEO LECTURE SEULE + MONNAIE RENDUE) */}
                {sellSubTab === 'articles' && (
                  <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                    <div className="lg:col-span-3 jlk-glass-bordeaux rounded-2xl p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <ShoppingBag className="w-5 h-5 text-[#D4AF37]" />
                          <h2 className="font-display text-xl text-[#FAF7F2]">
                            Articles Habillement en Stock ({activeArticlesInStock.length})
                          </h2>
                        </div>
                        <div className="relative flex-1 min-w-[200px] max-w-xs">
                          <Search className="w-3.5 h-3.5 text-[#FAF7F2]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={searchArticle}
                            onChange={(e) => setSearchArticle(e.target.value)}
                            placeholder="Rechercher nom, marque, taille, SKU..."
                            className="w-full rounded-xl bg-black/60 border border-[#D4AF37]/30 pl-9 pr-3 py-2 text-xs text-[#FAF7F2] focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                      </div>

                      {activeArticlesInStock.length === 0 ? (
                        <p className="py-10 text-center text-xs text-[#FAF7F2]/60">
                          Aucun article Habillement avec stock positif dans ce point de vente.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-1">
                          {activeArticlesInStock.map((art) => {
                            const isSelected = art.id === selectedArticleId;
                            const activeVars = art.variants.filter(
                              (v) => v.quantiteStockRestante > 0
                            );
                            const minPrice = Math.min(...activeVars.map((v) => v.prixVente));
                            const maxPrice = Math.max(...activeVars.map((v) => v.prixVente));
                            return (
                              <button
                                key={art.id}
                                type="button"
                                onClick={() => {
                                  setSelectedArticleId(art.id);
                                  setVariantQty('1');
                                }}
                                className={`text-left rounded-xl p-4 border transition-all cursor-pointer space-y-2 ${
                                  isSelected
                                    ? 'border-[#D4AF37] bg-[#D4AF37]/15'
                                    : 'border-white/10 bg-black/45 hover:border-[#D4AF37]/45'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wider text-[#D4AF37] font-semibold truncate">
                                      {art.categorie}
                                    </p>
                                    <p className="font-semibold text-sm text-[#FAF7F2] truncate">
                                      {art.nomArticleLibre}
                                    </p>
                                  </div>
                                  <span className="font-mono text-xs font-bold text-[#D4AF37] tabular-nums shrink-0">
                                    {art.stockTotalRestant} en stock
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#FAF7F2]/65">
                                  {activeVars.length} SKU · Prix fixe CEO :{' '}
                                  {minPrice === maxPrice
                                    ? formatDualCurrency(minPrice, effectiveRate)
                                    : `${formatDualCurrency(
                                        minPrice,
                                        effectiveRate
                                      )} – ${formatCurrencyFC(maxPrice)}`}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <form
                      onSubmit={handleRecordVariantSale}
                      className="lg:col-span-2 jlk-glass-bordeaux rounded-2xl p-6 space-y-4 h-fit"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-display text-xl text-[#FAF7F2]">
                          Nouvelle Vente Habillement
                        </h3>
                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label="Langue dictée vocale habillement"
                            value={voiceLang}
                            onChange={(e) =>
                              setVoiceLang(e.target.value as 'fr-FR' | 'ln-CD')
                            }
                            className="rounded-lg bg-black/75 border border-[#D4AF37]/35 px-2 py-1 text-[11px] text-[#FAF7F2]"
                          >
                            <option value="fr-FR">FR</option>
                            <option value="ln-CD">LN</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleVoiceCapture('habillement')}
                            title="Dictée Vocale Lingala & Français"
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                              voiceListeningTarget === 'habillement'
                                ? 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0A] animate-pulse'
                                : 'border-[#D4AF37] bg-[#D4AF37] text-[#0A0A0A] hover:brightness-110'
                            }`}
                          >
                            {voiceListeningTarget === 'habillement' ? (
                              <MicOff className="w-3.5 h-3.5" />
                            ) : (
                              <Mic className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {voiceListeningTarget === 'habillement' ? 'Écoute...' : 'Dicter'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {voiceFeedback && (
                        <p className="rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-[11px] text-[#F4E3A3]">
                          {voiceFeedback}
                        </p>
                      )}
                      {voiceError && (
                        <p className="rounded-lg border border-red-500/40 bg-red-950/40 px-3 py-1.5 text-[11px] text-red-200">
                          {voiceError}
                        </p>
                      )}

                      {!selectedArticle ? (
                        <p className="text-xs text-[#FAF7F2]/65 py-8 text-center">
                          Sélectionnez un article à gauche (ou dictez en Lingala/Français). Le prix
                          fixé par le CEO est verrouillé en lecture seule ; la monnaie rendue est
                          calculée automatiquement.
                        </p>
                      ) : (
                        <>
                          <div className="rounded-xl bg-black/45 border border-[#D4AF37]/25 p-3">
                            <p className="text-[11px] text-[#D4AF37] uppercase font-semibold">
                              {selectedArticle.categorie}
                            </p>
                            <p className="text-sm font-bold text-[#FAF7F2]">
                              {selectedArticle.nomArticleLibre}
                            </p>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                              Variante SKU (Marque · Taille · Couleur · Stock)
                            </label>
                            <select
                              required
                              value={selectedVariantSku}
                              onChange={(e) => setSelectedVariantSku(e.target.value)}
                              className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/35 px-3 py-2.5 text-xs text-[#FAF7F2] focus:outline-none focus:border-[#D4AF37]"
                            >
                              {availableVariants.map((v) => (
                                <option key={v.sku} value={v.sku}>
                                  {v.marqueLibre} · T.{v.taille} · {v.couleur} —{' '}
                                  {formatDualCurrency(v.prixVente, effectiveRate)} (Stock:{' '}
                                  {v.quantiteStockRestante})
                                </option>
                              ))}
                            </select>
                            {selectedVariant && (
                              <p className="mt-1 text-[11px] font-mono text-[#FAF7F2]/55">
                                SKU : {selectedVariant.sku}
                              </p>
                            )}
                          </div>

                          {/* Read-Only CEO Fixed Unit Price & Total */}
                          {selectedVariant && (
                            <div className="grid grid-cols-2 gap-3">
                              <div>
                                <label className="block text-[11px] font-medium text-[#FAF7F2]/75 mb-1">
                                  Prix Unitaire Fixe CEO (Verrouillé)
                                </label>
                                <input
                                  type="text"
                                  disabled
                                  readOnly
                                  value={`${formatCurrencyFC(selectedVariant.prixVente)} (${formatCurrencyUSD(
                                    effectiveRate > 0
                                      ? selectedVariant.prixVente / effectiveRate
                                      : 0
                                  )})`}
                                  className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs font-mono font-bold text-[#FAF7F2]/80 cursor-not-allowed"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-medium text-[#FAF7F2]/75 mb-1">
                                  Total à Payer (Verrouillé)
                                </label>
                                <input
                                  type="text"
                                  disabled
                                  readOnly
                                  value={`${formatCurrencyFC(variantTotalFixedFC)} (${formatCurrencyUSD(
                                    variantTotalFixedUSD
                                  )})`}
                                  className="w-full rounded-xl bg-black/50 border border-[#D4AF37]/35 px-3 py-2 text-xs font-mono font-bold text-[#D4AF37] cursor-not-allowed"
                                />
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                                Quantité (max {selectedVariant?.quantiteStockRestante ?? 1})
                              </label>
                              <input
                                type="number"
                                min="1"
                                max={selectedVariant?.quantiteStockRestante ?? 1}
                                step="any"
                                inputMode="decimal"
                                required
                                value={variantQty}
                                onChange={(e) => setVariantQty(e.target.value)}
                                className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/35 px-3 py-2.5 text-sm font-mono text-[#FAF7F2]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                                Nom du Client
                              </label>
                              <input
                                type="text"
                                maxLength={120}
                                value={variantClient}
                                onChange={(e) => setVariantClient(e.target.value)}
                                placeholder="Client Comptoir"
                                className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/35 px-3 py-2.5 text-xs text-[#FAF7F2]"
                              />
                            </div>
                          </div>

                          {selectedVariant && (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <label className="text-xs font-medium text-[#FAF7F2]/85">
                                  Montant Payé * ({variantCurrency})
                                </label>
                                <div className="inline-flex rounded-lg border border-[#D4AF37]/35 bg-black/70 p-0.5 text-[11px] font-bold">
                                  <button
                                    type="button"
                                    onClick={() => switchVariantCurrency('FC')}
                                    className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                      variantCurrency === 'FC'
                                        ? 'bg-[#D4AF37] text-[#0A0A0A]'
                                        : 'text-[#FAF7F2]/70 hover:text-[#FAF7F2]'
                                    }`}
                                  >
                                    FC
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => switchVariantCurrency('USD')}
                                    className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                                      variantCurrency === 'USD'
                                        ? 'bg-[#D4AF37] text-[#0A0A0A]'
                                        : 'text-[#FAF7F2]/70 hover:text-[#FAF7F2]'
                                    }`}
                                  >
                                    USD
                                  </button>
                                </div>
                              </div>

                              <input
                                type="number"
                                min="0.01"
                                step="any"
                                inputMode="decimal"
                                required
                                value={variantMontantInput}
                                onChange={(e) => setVariantMontantInput(e.target.value)}
                                className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/45 px-4 py-2.5 text-base font-mono font-bold text-[#D4AF37] tabular-nums focus:outline-none focus:border-[#D4AF37]"
                              />

                              {variantPaidPreview && (
                                <div className="rounded-xl bg-black/50 border border-white/10 p-3 space-y-1 text-xs font-mono tabular-nums">
                                  <div className="flex items-center justify-between text-[#FAF7F2]/80">
                                    <span>Équivalent Payé :</span>
                                    <span>
                                      {formatCurrencyFC(variantPaidPreview.bi.montantEquivFC)} (
                                      {formatCurrencyUSD(variantPaidPreview.bi.montantEquivUSD)})
                                    </span>
                                  </div>
                                  {variantPaidPreview.insuffisant ? (
                                    <p className="text-red-300 font-semibold">
                                      Montant inférieur au prix fixe ({formatCurrencyFC(variantTotalFixedFC)}).
                                    </p>
                                  ) : (
                                    <div className="flex items-center justify-between text-emerald-300 font-bold">
                                      <span>Monnaie Rendue :</span>
                                      <span>
                                        {formatCurrencyFC(variantPaidPreview.monnaieRendueFC)} (
                                        {formatCurrencyUSD(variantPaidPreview.monnaieRendueUSD)})
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          <button
                            type="submit"
                            disabled={
                              submittingVariantSale ||
                              !selectedVariant ||
                              Boolean(variantPaidPreview?.insuffisant)
                            }
                            className="jlk-gold-btn w-full py-3.5 px-5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <Receipt className="w-4 h-4" />
                            <span>
                              {submittingVariantSale
                                ? 'Validation atomique...'
                                : 'Vendre & Aperçu Facture (A5 / 80mm TP1100)'}
                            </span>
                          </button>
                        </>
                      )}
                    </form>
                  </div>
                )}

                {/* VUE 3: CONSOMMABLES SALON (CHARGES UNIQUEMENT — JAMAIS VENDUS) */}
                {sellSubTab === 'consommables' && (
                  <div className="jlk-glass rounded-2xl p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display text-xl text-[#FAF7F2]">
                          Consommables Salon (Charges Internes Uniquement)
                        </h2>
                        <p className="text-xs text-[#FAF7F2]/65">
                          Les consommables ne sont jamais vendus au détail. Déclarez chaque unité
                          utilisée (-1) ; une alerte WhatsApp CEO part automatiquement dès que le
                          stock atteint le seuil critique.
                        </p>
                      </div>
                      <span className="rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-[11px] font-semibold text-[#D4AF37]">
                        Déduction Atomique (-1)
                      </span>
                    </div>

                    {activeConsumables.length === 0 ? (
                      <p className="text-xs text-[#FAF7F2]/60 py-8 text-center">
                        Aucun consommable configuré par le CEO pour ce point de vente.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {activeConsumables.map((cons) => {
                          const isLow = cons.quantiteStockRestante <= cons.seuilAlerte;
                          const pct =
                            cons.quantiteStockInitiale > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    (cons.quantiteStockRestante / cons.quantiteStockInitiale) *
                                      100
                                  )
                                )
                              : 0;
                          const waUrl = buildWhatsappLowStockUrl(cons);
                          return (
                            <div
                              key={cons.id}
                              className={`rounded-2xl border p-4 space-y-3 ${
                                isLow
                                  ? 'border-red-500/60 bg-red-950/35'
                                  : 'border-white/10 bg-black/50'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-[11px] uppercase tracking-wider font-semibold text-[#D4AF37]">
                                    {cons.marque ? `Marque : ${cons.marque}` : 'Charge Salon'}
                                    {cons.unite ? ` · ${cons.unite}` : ''}
                                  </p>
                                  <h3 className="font-semibold text-sm text-[#FAF7F2] truncate">
                                    {cons.nom}
                                  </h3>
                                  {cons.dateEntree && (
                                    <p className="text-[10px] text-[#FAF7F2]/50">
                                      Entrée : {cons.dateEntree}
                                    </p>
                                  )}
                                </div>
                                <span
                                  className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                                    isLow ? 'text-red-400' : 'text-[#D4AF37]'
                                  }`}
                                >
                                  {cons.quantiteStockRestante} / {cons.quantiteStockInitiale}
                                </span>
                              </div>

                              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className={`h-full ${isLow ? 'bg-red-500' : 'bg-[#D4AF37]'}`}
                                  style={{width: `${pct}%`}}
                                />
                              </div>

                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-[#FAF7F2]/60">
                                  Seuil alerte : {cons.seuilAlerte} {cons.unite || 'pièce'}
                                </span>
                                {isLow && (
                                  <span className="font-bold text-red-300">STOCK CRITIQUE</span>
                                )}
                              </div>

                              <div className="flex flex-col gap-2">
                                <button
                                  type="button"
                                  disabled={
                                    consumingChargeId === cons.id ||
                                    cons.quantiteStockRestante < 1
                                  }
                                  onClick={() => void handleDeclareConsumableUse(cons, 1)}
                                  className="jlk-gold-btn w-full py-2.5 px-3 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-45"
                                >
                                  {consumingChargeId === cons.id
                                    ? 'Déduction...'
                                    : cons.quantiteStockRestante < 1
                                      ? 'Rupture de Stock'
                                      : 'Déclarer Consommation (-1)'}
                                </button>

                                {isLow && (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 px-3 py-2 text-[11px] font-bold text-white"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    <span>Alerte WhatsApp CEO ({WHATSAPP_CEO_NUMBER})</span>
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: STOCK & GRILLE TEMPS REEL */}
        {activeTab === 'stock' && (
          <div className="space-y-6">
            {/* Habillement Articles & Variants Inventory */}
            <div className="jlk-glass-bordeaux rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl text-[#FAF7F2]">
                  Stock Habillement & Variantes SKU ({pos?.nom})
                </h2>
                <span className="text-xs text-[#FAF7F2]/65">
                  Isolation stricte : uniquement le stock de {pos?.reference} (Prix fixés par CEO)
                </span>
              </div>

              {(workspace?.articles || []).length === 0 ? (
                <p className="py-6 text-center text-xs text-[#FAF7F2]/60">
                  Aucun article Habillement enregistré pour ce point de vente.
                </p>
              ) : (
                <div className="space-y-4">
                  {(workspace?.articles || []).map((art) => {
                    const pct =
                      art.stockTotalInitial > 0
                        ? Math.min(
                            100,
                            Math.round((art.stockTotalRestant / art.stockTotalInitial) * 100)
                          )
                        : 0;
                    const isLow = art.stockTotalRestant <= art.seuilAlerte;
                    return (
                      <div
                        key={art.id}
                        className="rounded-xl border border-white/10 bg-black/45 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-[11px] uppercase text-[#D4AF37] font-semibold">
                              {art.categorie}
                            </p>
                            <p className="text-sm font-bold text-[#FAF7F2]">
                              {art.nomArticleLibre}
                            </p>
                          </div>
                          <span
                            className={`font-mono text-xs font-bold tabular-nums ${
                              isLow ? 'text-red-400' : 'text-[#D4AF37]'
                            }`}
                          >
                            {art.stockTotalRestant} / {art.stockTotalInitial} restant(s)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full ${isLow ? 'bg-red-500' : 'bg-[#D4AF37]'}`}
                            style={{width: `${pct}%`}}
                          />
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-white/10 text-[#FAF7F2]/55">
                              <tr>
                                <th className="py-2 pr-2">SKU</th>
                                <th className="py-2 px-2">Marque</th>
                                <th className="py-2 px-2">Taille</th>
                                <th className="py-2 px-2">Couleur</th>
                                <th className="py-2 px-2 text-right">Prix Fixe CEO</th>
                                <th className="py-2 pl-2 text-right">Restant</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                              {art.variants.map((v) => (
                                <tr key={v.sku}>
                                  <td className="py-2 pr-2 font-mono text-[11px] text-[#FAF7F2]/70">
                                    {v.sku}
                                  </td>
                                  <td className="py-2 px-2 text-[#FAF7F2]">{v.marqueLibre}</td>
                                  <td className="py-2 px-2">{v.taille}</td>
                                  <td className="py-2 px-2">{v.couleur}</td>
                                  <td className="py-2 px-2 text-right font-mono tabular-nums text-[#D4AF37]">
                                    {formatDualCurrency(v.prixVente, effectiveRate, v.prixVenteUSD)}
                                  </td>
                                  <td
                                    className={`py-2 pl-2 text-right font-mono font-bold tabular-nums ${
                                      v.quantiteStockRestante <= 0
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

            {/* Salon Consommables & Grille Salon */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="jlk-glass rounded-2xl p-6 space-y-3">
                <h3 className="font-display text-lg text-[#FAF7F2]">
                  Consommables & Charges Salon
                </h3>
                {(workspace?.consommables || []).length === 0 ? (
                  <p className="text-xs text-[#FAF7F2]/60">Aucun consommable configuré.</p>
                ) : (
                  <div className="space-y-2">
                    {(workspace?.consommables || []).map((c) => {
                      const isLow = c.quantiteStockRestante <= c.seuilAlerte;
                      return (
                        <div
                          key={c.id}
                          className="rounded-xl border border-white/10 bg-black/45 px-4 py-3 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-[#FAF7F2] truncate">{c.nom}</p>
                            <p className="text-[11px] text-[#FAF7F2]/55">
                              Charge interne ({c.unite || 'pièce'})
                              {c.marque ? ` · Marque : ${c.marque}` : ''} · Seuil alerte :{' '}
                              {c.seuilAlerte}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span
                              className={`font-mono font-bold tabular-nums ${
                                isLow ? 'text-red-400' : 'text-[#D4AF37]'
                              }`}
                            >
                              {c.quantiteStockRestante} / {c.quantiteStockInitiale}
                            </span>
                            <button
                              type="button"
                              disabled={
                                consumingChargeId === c.id || c.quantiteStockRestante < 1
                              }
                              onClick={() => void handleDeclareConsumableUse(c, 1)}
                              className="rounded-lg border border-[#D4AF37]/45 px-2.5 py-1 text-[11px] font-bold text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer disabled:opacity-40"
                            >
                              -1
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="jlk-glass rounded-2xl p-6 space-y-3">
                <h3 className="font-display text-lg text-[#FAF7F2]">
                  Grille Salon Officielle (Sans Prix Fixe)
                </h3>
                {(workspace?.servicesTarifaires || []).length === 0 ? (
                  <p className="text-xs text-[#FAF7F2]/60">Aucune prestation configurée.</p>
                ) : (
                  <div className="space-y-2">
                    {(workspace?.servicesTarifaires || []).map((s) => (
                      <div
                        key={s.id}
                        className="rounded-xl border border-white/10 bg-black/45 px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-medium text-[#FAF7F2]">{s.nomService}</p>
                          <p className="text-[11px] text-[#D4AF37]">{s.categorie}</p>
                        </div>
                        <span className="font-mono font-bold text-[#D4AF37] tabular-nums shrink-0">
                          ........................
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Legacy Catalogue Stock Entry (only shown if legacy catalogue items exist) */}
            {(workspace?.catalogue || []).filter((a) => !a.isService).length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <form
                  onSubmit={handleRecordEntry}
                  className="jlk-glass rounded-2xl p-6 space-y-4 h-fit"
                >
                  <div className="flex items-center gap-2.5">
                    <PackagePlus className="w-5 h-5 text-[#D4AF37]" />
                    <h2 className="font-display text-xl text-[#FAF7F2]">Entrée Stock Catalogue</h2>
                  </div>
                  <select
                    required
                    value={entryArticleId}
                    onChange={(e) => setEntryArticleId(e.target.value)}
                    className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/35 px-3 py-2.5 text-sm text-[#FAF7F2]"
                  >
                    <option value="">— Choisir un article —</option>
                    {(workspace?.catalogue || [])
                      .filter((a) => !a.isService)
                      .map((art) => (
                        <option key={art.articleId} value={art.articleId}>
                          {art.nom} ({art.categorie})
                        </option>
                      ))}
                  </select>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      inputMode="decimal"
                      required
                      value={entryQty}
                      onChange={(e) => setEntryQty(e.target.value)}
                      placeholder="Quantité"
                      className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/35 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      inputMode="decimal"
                      required
                      value={entryCost}
                      onChange={(e) => setEntryCost(e.target.value)}
                      placeholder="Coût Unit. (FC)"
                      className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/35 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submittingEntry || !entryArticleId}
                    className="jlk-gold-btn w-full py-3 px-4 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {submittingEntry ? 'Enregistrement...' : 'Ajouter au Stock'}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: DEPENSES (FC — TOUT CHIFFRE ACCEPTÉ) */}
        {activeTab === 'depenses' && (
          <section className="max-w-2xl">
            <form
              onSubmit={handleRecordExpense}
              className="jlk-glass rounded-2xl p-6 sm:p-8 space-y-5"
            >
              <div className="flex items-center gap-3">
                <TrendingDown className="w-5 h-5 text-[#D4AF37]" />
                <h2 className="font-display text-2xl text-[#FAF7F2]">Enregistrer une Dépense</h2>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                  Libellé de la dépense
                </label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={expLabel}
                  onChange={(e) => setExpLabel(e.target.value)}
                  placeholder="ex. Achat lames & désinfectant, Carburant groupe électrogène..."
                  className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/35 px-4 py-2.5 text-sm text-[#FAF7F2]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                    Montant (FC — tout chiffre accepté)
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="ex. 2001, 15000, 1002..."
                    className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/35 px-4 py-2.5 text-sm font-mono text-[#FAF7F2]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                    Catégorie
                  </label>
                  <select
                    value={expCat}
                    onChange={(e) => setExpCat(e.target.value as ExpenseCategory)}
                    className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/35 px-4 py-2.5 text-sm text-[#FAF7F2]"
                  >
                    <option value="Loyer">Loyer</option>
                    <option value="Transport">Transport</option>
                    <option value="Achat">Achat</option>
                    <option value="Autre">Autre</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                  Justificatif Photo (Optionnel)
                </label>
                <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#D4AF37]/40 bg-black/40 p-4 text-xs text-[#FAF7F2]/75 hover:border-[#D4AF37] cursor-pointer">
                  <Camera className="w-4 h-4 text-[#D4AF37]" />
                  <span>
                    {expPhoto ? 'Justificatif joint (cliquer pour remplacer)' : 'Joindre photo du reçu'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={submittingExp}
                className="jlk-gold-btn w-full py-3.5 px-6 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                {submittingExp ? 'Enregistrement...' : 'Valider la Dépense (Immuable)'}
              </button>
            </form>
          </section>
        )}
      </main>

      {/* Invoice Print Preview Modal (A5 / 80mm TP1100 / 58mm / PDF A5) */}
      {pos && (
        <InvoicePreviewModal
          facture={previewFacture}
          pos={pos}
          onClose={() => setPreviewFacture(null)}
        />
      )}

      {/* CEO Correction Modal */}
      {isCeo && correctionTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={handleSubmitCorrection}
            className="jlk-glass max-w-md w-full rounded-2xl p-6 space-y-4"
          >
            <h3 className="font-display text-xl text-[#D4AF37]">Correction CEO Auditée</h3>
            <p className="text-xs text-[#FAF7F2]/75">
              Cible : <strong>{correctionTarget.label}</strong> (actuel :{' '}
              {formatCurrencyFC(correctionTarget.currentAmount)})
            </p>
            <div>
              <label className="block text-xs text-[#FAF7F2]/80 mb-1">Action</label>
              <select
                value={corrStatut}
                onChange={(e) => setCorrStatut(e.target.value as 'CORRIGE' | 'ANNULE')}
                className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm text-[#FAF7F2]"
              >
                <option value="CORRIGE">Corriger le montant</option>
                <option value="ANNULE">Annuler l’opération</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#FAF7F2]/80 mb-1">Nouveau Montant (FC)</label>
              <input
                type="number"
                step="any"
                inputMode="decimal"
                min="0"
                required
                value={corrAmount}
                onChange={(e) => setCorrAmount(e.target.value)}
                className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-sm font-mono text-[#FAF7F2]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#FAF7F2]/80 mb-1">
                Motif obligatoire (journalisé dans /logs_corrections)
              </label>
              <textarea
                required
                maxLength={300}
                rows={3}
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                placeholder="Ex. Erreur de saisie quantité constatée lors de l'audit..."
                className="w-full rounded-xl bg-black/70 border border-[#D4AF37]/30 px-3 py-2 text-xs text-[#FAF7F2]"
              />
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="px-4 py-2 rounded-lg text-xs text-[#FAF7F2]/70 hover:bg-white/5 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submittingCorr}
                className="jlk-gold-btn px-4 py-2 rounded-lg text-xs font-bold cursor-pointer"
              >
                {submittingCorr ? 'Audit...' : 'Enregistrer Correction'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mode Panne SMS Modal (>2h Offline Fallback) */}
      {smsModalOpen && pos && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={handleSubmitSmsCommand}
            className="jlk-glass max-w-lg w-full rounded-2xl p-6 space-y-4 border border-[#D4AF37]/45"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#D4AF37]" />
                <h3 className="font-display text-xl text-[#D4AF37]">
                  Mode Panne SMS — Secours Hors-Ligne
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSmsModalOpen(false)}
                className="text-xs text-[#FAF7F2]/65 hover:text-[#FAF7F2] cursor-pointer"
              >
                Fermer
              </button>
            </div>

            <p className="text-xs text-[#FAF7F2]/75 leading-relaxed">
              Si Internet est coupé depuis plus de 2 heures, envoyez vos opérations par SMS au{' '}
              <strong className="text-[#D4AF37] font-mono">{WHATSAPP_CEO_NUMBER}</strong> ou
              exécutez directement la commande ci-dessous :
            </p>

            <div className="rounded-xl bg-black/60 border border-[#D4AF37]/25 p-3 space-y-1.5 text-[11px] font-mono text-[#FAF7F2]/80">
              <p className="text-[#D4AF37] font-bold">Formats reconnus :</p>
              <p>1) VENTE {pos.reference} ROBE_01 1</p>
              <p>2) VENTE {pos.reference} COUPE HOMME 7000</p>
              <p>3) DEPENSE {pos.reference} CARBURANT 15000</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSmsCommandInput(`VENTE ${pos.reference} COUPE HOMME 7000`)}
                  className="rounded border border-[#D4AF37]/35 px-2 py-0.5 text-[10px] text-[#D4AF37] cursor-pointer"
                >
                  Modèle Salon
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSmsCommandInput(
                      `VENTE ${pos.reference} ${
                        workspace?.articles?.[0]?.variants?.[0]?.sku || 'ROBE_01'
                      } 1`
                    )
                  }
                  className="rounded border border-[#D4AF37]/35 px-2 py-0.5 text-[10px] text-[#D4AF37] cursor-pointer"
                >
                  Modèle Habillement
                </button>
                <button
                  type="button"
                  onClick={() => setSmsCommandInput(`DEPENSE ${pos.reference} CARBURANT 15000`)}
                  className="rounded border border-[#D4AF37]/35 px-2 py-0.5 text-[10px] text-[#D4AF37] cursor-pointer"
                >
                  Modèle Dépense
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1">
                Commande SMS *
              </label>
              <input
                type="text"
                required
                value={smsCommandInput}
                onChange={(e) => setSmsCommandInput(e.target.value)}
                placeholder={`VENTE ${pos.reference} COUPE HOMME 7000`}
                className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/35 px-3 py-2 text-xs font-mono text-[#FAF7F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1">
                Téléphone expéditeur (Optionnel)
              </label>
              <input
                type="text"
                value={smsFromPhone}
                onChange={(e) => setSmsFromPhone(e.target.value)}
                placeholder="+243 ..."
                className="w-full rounded-xl bg-black/75 border border-white/15 px-3 py-2 text-xs font-mono text-[#FAF7F2]"
              />
            </div>

            {smsResultMsg && (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200 font-mono">
                {smsResultMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <a
                href={`sms:+${WHATSAPP_CEO_WA_DIGITS}?body=${encodeURIComponent(smsCommandInput)}`}
                className="rounded-xl border border-emerald-500/45 bg-emerald-600/20 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-600/35 inline-flex items-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Ouvrir App SMS ({WHATSAPP_CEO_NUMBER})</span>
              </a>
              <button
                type="submit"
                disabled={submittingSms}
                className="jlk-gold-btn px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {submittingSms ? 'Traitement...' : 'Exécuter SMS Simulé (source=SMS)'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mode Fantôme Anti-Braquage PIN Modal (Hidden behind 3x rapid logo tap) */}
      {fantomeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4"
        >
          <form
            onSubmit={handleFantomePinSubmit}
            className="jlk-glass max-w-sm w-full rounded-2xl p-6 space-y-4 border border-[#D4AF37]/40"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg text-[#D4AF37]">
                {fantomeActive ? 'Déverrouiller Caisse' : 'Mode Discret'}
              </h3>
              <button
                type="button"
                onClick={() => setFantomeModalOpen(false)}
                className="text-xs text-[#FAF7F2]/60 hover:text-[#FAF7F2] cursor-pointer"
              >
                Fermer
              </button>
            </div>
            <p className="text-xs text-[#FAF7F2]/75">
              {fantomeActive
                ? 'Saisissez votre code PIN à 4 chiffres pour rétablir les montants réels.'
                : hasFantomePin()
                  ? 'Saisissez votre code PIN à 4 chiffres pour masquer immédiatement les montants à l’écran.'
                  : 'Définissez un code PIN à 4 chiffres pour activer le masquage d’urgence (ventes maintenues en arrière-plan).'}
            </p>
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              required
              autoFocus
              value={fantomePinInput}
              onChange={(e) => setFantomePinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="PIN à 4 chiffres"
              className="w-full rounded-xl bg-black/80 border border-[#D4AF37]/45 px-4 py-3 text-center text-xl font-mono tracking-[0.6em] text-[#D4AF37]"
            />
            {fantomePinError && (
              <p className="text-xs text-red-300 text-center">{fantomePinError}</p>
            )}
            <button
              type="submit"
              className="jlk-gold-btn w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer"
            >
              {fantomeActive ? 'Rétablir l’affichage' : 'Activer'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

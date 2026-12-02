import {z} from 'zod';

export type ActivityType = 'JLK-MULTI';
export type UserRole = 'CEO' | 'GERANT';
export type ExpenseCategory = 'Loyer' | 'Transport' | 'Achat' | 'Autre';
export type RecordStatus = 'VALIDE' | 'CORRIGE' | 'ANNULE';
export type CurrencyCode = 'FC' | 'USD';

export const UNIFIED_ACTIVITY_TYPE: ActivityType = 'JLK-MULTI';
export const UNIFIED_ACTIVITY_LABEL =
  'JLK EMPIRE UNIFIÉ (Salon Homme & Enfant + Habillement)';
export const WHATSAPP_CEO_NUMBER = '+243972425604';
export const WHATSAPP_CEO_WA_DIGITS = '243972425604';
export const JLK_CEO_CODE = 'JLK-CEO-2026';

export const AGENT_FONCTIONS = [
  'Gérant',
  'Coiffeur',
  'Vendeur(se) Habillement',
  'Caissier(e)',
  'Sécurité',
  'Autre',
] as const;

export type AgentFonction = (typeof AGENT_FONCTIONS)[number];

export type SalonServiceCategory =
  | 'HOMME/MASCULIN'
  | 'ENFANTS/JUNIOR'
  | 'LES TECHNIQUES/PRESTATIONS';

export const SALON_SERVICE_CATEGORIES: SalonServiceCategory[] = [
  'HOMME/MASCULIN',
  'ENFANTS/JUNIOR',
  'LES TECHNIQUES/PRESTATIONS',
];

export interface SalonGrillePreset {
  id: string;
  categorie: SalonServiceCategory;
  nomService: string;
}

export const SALON_GRILLE_PRESETS: SalonGrillePreset[] = [
  {
    id: 'coupe-cheveux-homme',
    categorie: 'HOMME/MASCULIN',
    nomService: 'COUPE CHEVEUX HOMME',
  },
  {
    id: 'coupe-barbe',
    categorie: 'HOMME/MASCULIN',
    nomService: 'COUPE BARBE',
  },
  {
    id: 'coupe-coloration-shampoing',
    categorie: 'HOMME/MASCULIN',
    nomService: 'COUPE + COLORATION - SHAMPOING',
  },
  {
    id: 'coupe-garcons-2-12-ans',
    categorie: 'ENFANTS/JUNIOR',
    nomService: 'COUPE GARÇONS DE 2 À 12 ANS',
  },
  {
    id: 'coupe-fille-2-12-ans',
    categorie: 'ENFANTS/JUNIOR',
    nomService: 'COUPE FILLE DE 2 À 12 ANS',
  },
  {
    id: 'evenements-mariage-sur-demande',
    categorie: 'LES TECHNIQUES/PRESTATIONS',
    nomService: 'ÉVÉNEMENTS, FÊTES DE MARIAGE SUR DEMANDE',
  },
  {
    id: 'teinture-de-cheveux',
    categorie: 'LES TECHNIQUES/PRESTATIONS',
    nomService: 'TEINTURE DE CHEVEUX',
  },
  {
    id: 'carte-fidelite-5-personnes',
    categorie: 'LES TECHNIQUES/PRESTATIONS',
    nomService: 'CARTE DE FIDÉLITÉ / Condition 5 PERSONNES',
  },
];

export interface ConsumableBrandPreset {
  nomGenerique: string;
  marques: string[];
  uniteDefaut: string;
  seuilDefaut: number;
}

export const CONSUMABLE_BRAND_PRESETS: ConsumableBrandPreset[] = [
  {nomGenerique: 'Champion', marques: ['Classic', 'Dark'], uniteDefaut: 'boîte', seuilDefaut: 3},
  {nomGenerique: 'Pommade', marques: ['Sport', 'Olive'], uniteDefaut: 'boîte', seuilDefaut: 3},
  {
    nomGenerique: 'Gillette',
    marques: ['Bic', 'Bleu', 'Jaune'],
    uniteDefaut: 'paquet',
    seuilDefaut: 5,
  },
  {nomGenerique: 'Peigne', marques: ['Petit', 'Grand'], uniteDefaut: 'pièce', seuilDefaut: 5},
  {nomGenerique: 'Serviette', marques: ['Standard', 'Luxe'], uniteDefaut: 'pièce', seuilDefaut: 5},
  {nomGenerique: 'Ciseau', marques: ['Professionnel', 'Standard'], uniteDefaut: 'pièce', seuilDefaut: 2},
  {nomGenerique: 'Tondeuse', marques: ['Wahl', 'Kemei', 'Standard'], uniteDefaut: 'pièce', seuilDefaut: 1},
  {nomGenerique: 'Lame', marques: ['Standard', 'Derby'], uniteDefaut: 'boîte', seuilDefaut: 5},
  {nomGenerique: 'Alcool', marques: ['90°', '70°'], uniteDefaut: 'flacon', seuilDefaut: 3},
  {nomGenerique: 'Talc', marques: ['Classic', 'Menthol'], uniteDefaut: 'flacon', seuilDefaut: 3},
  {nomGenerique: 'Brosse', marques: ['Douce', 'Dure'], uniteDefaut: 'pièce', seuilDefaut: 3},
  {nomGenerique: 'Cape', marques: ['JLK Noir', 'Standard'], uniteDefaut: 'pièce', seuilDefaut: 2},
  {nomGenerique: 'Shampoing', marques: ['Kératine', 'Anti-Pelliculaire'], uniteDefaut: 'flacon', seuilDefaut: 3},
  {nomGenerique: 'Après-rasage', marques: ['Fresh', 'Sensitive'], uniteDefaut: 'flacon', seuilDefaut: 3},
];

export const CONSUMABLE_UNITS = ['pièce', 'boîte', 'flacon', 'paquet'] as const;

export const HABILLEMENT_CATEGORY_SUGGESTIONS = [
  'Vêtements Enfants',
  'Vêtements Femmes',
  'Vêtements Hommes',
  'Sacs & Accessoires',
  'Chaussures Toutes Marques',
  'Smartphones',
  'Parfumerie',
] as const;

export const HABILLEMENT_QUICK_EXAMPLES = [
  {
    nomArticleLibre: 'Robe',
    categorie: 'Vêtements Femmes',
    variants: [
      {
        marqueLibre: 'Zara',
        taille: 'M',
        couleur: 'Noir',
        prixAchat: 15000,
        prixVente: 25000,
        quantiteStockInitiale: 5,
      },
      {
        marqueLibre: 'Zara',
        taille: 'L',
        couleur: 'Bordeaux',
        prixAchat: 15000,
        prixVente: 25000,
        quantiteStockInitiale: 3,
      },
      {
        marqueLibre: 'H&M',
        taille: 'M',
        couleur: 'Champagne',
        prixAchat: 10000,
        prixVente: 18000,
        quantiteStockInitiale: 2,
      },
    ],
  },
] as const;

export const JLK_BRAND = {
  companyName: 'JLK Services',
  slogan: 'L’Élégance & La Rigueur au Sommet à Kinshasa',
  city: 'Kinshasa, RDC',
  phones: ['+243 897 094 806', '+243 972 425 604'] as const,
  ceoEmail: 'berthyl.mazambi@caratgroupe.cd',
  entrepriseId: 'JLK',
  hostingUrl: 'https://jlk-services.web.app',
  logos: {
    esthetique:
      '/assets/aistudio/image_ccee07-en-voici-le-logo-question-de-jlk-services-juste-il_db28d23c.jpg',
    habillement:
      '/assets/aistudio/image_ccee07-en-voici-le-logo-question-de-jlk-services-juste-il-2_9601d7f9.jpg',
  },
  showcaseMedia: [
    {
      title: 'JLK Esthétique — Salon Homme',
      subtitle: 'Coiffure Artistique & Soins Barbe',
      src: '/assets/aistudio/Affiche_JLK_Esth_tique___Salon_Homme___Enfant_b17f76eb.png',
    },
    {
      title: 'JLK Esthétique — Junior',
      subtitle: 'Coupes Garçon & Fille 2 à 12 ans',
      src: '/assets/aistudio/Affiche_luxueuse_de_salon_de_coiffure_3d226ec7.png',
    },
    {
      title: 'JLK Habillement — Collection Prestige',
      subtitle: 'Prêt-à-porter, Sacs & Chaussures',
      src: '/assets/aistudio/JLK_Habillement_A2_magenta_05d50754.png',
    },
    {
      title: 'JLK Habillement — High-Tech & Mode',
      subtitle: 'Smartphones Android, iPhone & Parfumerie',
      src: '/assets/aistudio/JLK_Habillement_A2_gris_75146ffb.png',
    },
    {
      title: 'Modèles Adultes Kinshasa',
      subtitle: 'Dégradés & Contours de Précision',
      src: '/assets/aistudio/AFFICHE_ADULTES_A3_300DPI_b1dd8cdf.webp',
    },
    {
      title: 'Modèles Enfants Kinshasa',
      subtitle: 'Designs & Tracés Exclusifs',
      src: '/assets/aistudio/AFFICHE_ENFANTS_A3_300DPI_57722873.webp',
    },
  ],
} as const;

export const VALIDATION_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  posIdPattern: /^[A-Z0-9-]+$/,
  dateKeyPattern: /^\d{4}-\d{2}-\d{2}$/,
  usernamePattern: /^[a-zA-Z0-9_-]+$/,
  usernameErrorMessage: 'Seulement lettres, chiffres, _ et - Ex: gerant-lemba',
  maxNomLength: 120,
  maxAdresseLength: 250,
  maxReferenceLength: 64,
  maxTelephoneLength: 40,
  maxArticleNomLength: 140,
  maxCategorieLength: 80,
  maxLibelleLength: 180,
  maxRaisonLength: 300,
  maxJustificatifLength: 150000,
  maxPhotoUrlLength: 350000,
} as const;

export interface UserSession {
  uid: string;
  email: string;
  role: UserRole;
  posId: string; // 'ALL' for CEO, locked posId for GERANT
  typeActivite: 'ALL' | ActivityType;
  displayName: string;
  authMode: 'firebase-google' | 'gerant-credentials';
  bearerToken?: string;
}

export interface PointDeVente {
  posId: string;
  nom: string;
  typeActivite: ActivityType;
  type?: 'MULTI';
  adresse: string;
  reference: string;
  telephone: string;
  photoUrl?: string;
  lat?: number;
  lng?: number;
  gpsAccuracy?: number;
  googleMapsUrl?: string;
  gerantUsername: string;
  gerantEmail?: string;
  actif: boolean;
  catalogueConfigured?: boolean;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CatalogueArticle {
  articleId: string;
  nom: string;
  categorie: string;
  typeActivite: ActivityType;
  prixVente: number;
  seuilAlerte: number;
  unite: string;
  isService: boolean;
  actif: boolean;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TauxChangeHistoryEntry {
  dateModification: string;
  ancienTaux: number | null;
  nouveauTaux: number;
  modifiePar: string;
  createdAtMs: number;
}

export interface TauxChangeConfig {
  id: string;
  tauxFCpour1USD: number;
  dateDerniereModification: string;
  modifiePar: string;
  historique: TauxChangeHistoryEntry[];
  updatedAtMs: number;
}

export interface ArticleVariant {
  sku: string;
  marqueLibre: string;
  taille: string;
  couleur: string;
  prixAchat: number;
  prixVente: number;
  prixVenteFC?: number;
  prixVenteUSD?: number;
  tauxUtilise?: number;
  quantiteStockInitiale: number;
  quantiteStockRestante: number;
  codeBarre?: string;
  photoUrl?: string;
}

export interface ArticleLibrePOS {
  id: string;
  posId: string;
  nomArticleLibre: string;
  categorie: string;
  description?: string;
  photoPrincipaleUrl?: string;
  variants: ArticleVariant[];
  stockTotalInitial: number;
  stockTotalRestant: number;
  seuilAlerte: number;
  actif: boolean;
  createdBy: string;
  gerantEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ServiceTarifaire {
  id: string;
  posId: string;
  categorie: SalonServiceCategory;
  nomService: string;
  prixStandard: number; // Always 0 in V6.2 (Grille sans prix fixe)
  actif: boolean;
  createdBy: string;
  gerantEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ConsommableUtilise {
  consommableId: string;
  nom: string;
  quantite: number;
}

export interface VenteService {
  id: string;
  posId: string;
  serviceId: string;
  nomService: string;
  categorie: SalonServiceCategory | string;
  prixStandard: number;
  montantPaye: number;
  montantSaisi?: number;
  deviseSaisie?: CurrencyCode;
  tauxUtilise?: number;
  montantEquivFC?: number;
  montantEquivUSD?: number;
  consommablesUtilises: ConsommableUtilise[];
  factureNumero: string;
  numeroFacture?: string;
  dateKey: string;
  dateString?: string;
  heureKinshasa?: string;
  dateAffichee?: string;
  dateKinshasa?: number;
  clientNom: string;
  statut: RecordStatus;
  hash?: string;
  previousHash?: string;
  chainIndex?: number;
  source?: 'WEB' | 'OFFLINE' | 'SMS';
  createdBy: string;
  auteurNom: string;
  gerantEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Consommable {
  id: string;
  posId: string;
  nom: string;
  nomGenerique?: string;
  marque?: string;
  unite?: string;
  dateEntree?: string;
  quantiteStockInitiale: number;
  quantiteStockRestante: number;
  seuilAlerte: number;
  estPourVente: boolean; // Always false in V6.2 (charges uniquement)
  prixVente: number;
  actif: boolean;
  createdBy: string;
  gerantEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StockAlertRed {
  alertId: string;
  posId: string;
  posNom: string;
  itemType: 'ARTICLE' | 'CONSOMMABLE';
  itemId: string;
  itemNom: string;
  sku?: string;
  stockRestant: number;
  seuilAlerte: number;
  message: string;
  createdAtMs: number;
}

export interface StockItem {
  posId: string;
  articleId: string;
  articleNom: string;
  stockInitial: number;
  totalEntrees: number;
  totalVentes: number;
  stockRestant: number;
  seuilAlerte: number;
  prixAchatDernier: number;
  gerantEmail?: string;
  updatedAtMs: number;
}

export interface EntreeStock {
  entreeId: string;
  posId: string;
  articleId: string;
  articleNom: string;
  quantite: number;
  prixAchatUnitaire: number;
  dateKey: string;
  createdBy: string;
  auteurNom: string;
  gerantEmail?: string;
  createdAtMs: number;
}

export interface Vente {
  venteId: string;
  posId: string;
  typeActivite: ActivityType;
  articleId: string;
  articleNom: string;
  variantSku?: string;
  marque?: string;
  taille?: string;
  couleur?: string;
  quantite: number;
  prixUnitaire: number;
  montantTotal: number;
  montantPaye?: number;
  monnaieRendueFC?: number;
  monnaieRendueUSD?: number;
  montantSaisi?: number;
  deviseSaisie?: CurrencyCode;
  tauxUtilise?: number;
  montantEquivFC?: number;
  montantEquivUSD?: number;
  factureNumero: string;
  numeroFacture?: string;
  dateKey: string;
  dateString?: string;
  heureKinshasa?: string;
  dateAffichee?: string;
  dateKinshasa?: number;
  clientNom: string;
  statut: RecordStatus;
  hash?: string;
  previousHash?: string;
  chainIndex?: number;
  source?: 'WEB' | 'OFFLINE' | 'SMS';
  createdBy: string;
  auteurNom: string;
  gerantEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Depense {
  depenseId: string;
  posId: string;
  libelle: string;
  montant: number;
  categorie: ExpenseCategory;
  justificatifUrl?: string;
  dateKey: string;
  statut: RecordStatus;
  source?: 'WEB' | 'OFFLINE' | 'SMS';
  createdBy: string;
  auteurNom: string;
  gerantEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface Facture {
  factureId: string;
  numero: string;
  numeroFacture?: string;
  posId: string;
  posNom: string;
  typeActivite: ActivityType;
  typeVente?: 'SALON' | 'HABILLEMENT';
  venteId: string;
  articleNom: string;
  variantSku?: string;
  marque?: string;
  taille?: string;
  couleur?: string;
  isServiceSale?: boolean;
  prixStandard?: number;
  montantPaye?: number;
  monnaieRendueFC?: number;
  monnaieRendueUSD?: number;
  consommablesUtilises?: ConsommableUtilise[];
  quantite: number;
  prixUnitaire: number;
  montantTotal: number;
  montantSaisi?: number;
  deviseSaisie?: CurrencyCode;
  tauxUtilise?: number;
  montantEquivFC?: number;
  montantEquivUSD?: number;
  dateKey: string;
  dateString?: string;
  heureKinshasa?: string;
  dateAffichee?: string;
  dateKinshasa?: number;
  clientNom: string;
  hash?: string;
  previousHash?: string;
  chainIndex?: number;
  source?: 'WEB' | 'OFFLINE' | 'SMS';
  createdBy: string;
  gerantEmail?: string;
  createdAtMs: number;
}

export interface ClotureJournaliere {
  dateKey: string;
  posId: string;
  totalVentes: number;
  nombreVentes: number;
  totalDepenses: number;
  resultatNet: number;
  totalVentesUSD?: number;
  totalDepensesUSD?: number;
  resultatNetUSD?: number;
  tauxUtilise?: number;
  cloturePar: string;
  createdAtMs: number;
}

export interface Invitation {
  inviteId: string;
  posId: string;
  posNom: string;
  typeActivite: ActivityType;
  gerantUsername: string;
  role: 'GERANT';
  tokenSignature: string;
  installUrl: string;
  createdBy: string;
  expiresAtMs: number;
  used: boolean;
  revoked: boolean;
  oneTimeUse: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LogCorrection {
  logId: string;
  posId: string;
  cibleCollection: string;
  cibleId: string;
  action: string;
  raison: string;
  ancienMontant: number;
  nouveauMontant: number;
  auteurUid: string;
  auteurEmail: string;
  createdAtMs: number;
}

export interface AgentPOS {
  id: string;
  posId: string;
  nomComplet: string;
  fonction: AgentFonction;
  telephone: string;
  photoUrl?: string;
  actif: boolean;
  createdBy: string;
  gerantEmail?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PointageRecord {
  id: string;
  posId: string;
  posNom: string;
  agentId: string;
  agentNom: string;
  fonction: AgentFonction | string;
  dateKey: string;
  heureKinshasa: string;
  timestampMs: number;
  enRetard: boolean;
  lat: number;
  lng: number;
  accuracy?: number;
  googleMapsUrl?: string;
  statut: "À l'heure" | 'Retard (> 08:00)';
  messagePointage: string;
  whatsappNotified: boolean;
  waMeUrl?: string;
  createdAtMs: number;
}

export interface WhatsAppNotificationRecord {
  id: string;
  posId: string;
  posNom: string;
  agentId: string;
  agentNom: string;
  pointageId: string;
  destinataire: string;
  message: string;
  waMeUrl: string;
  statut: 'a_envoyer' | 'envoye' | 'echec';
  dateKey: string;
  createdAtMs: number;
}

export interface PosQrTokenInfo {
  posId: string;
  qrToken: string;
  qrUrl: string;
  previewUrl: string;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface AlerteFraudeRecord {
  alerteId: string;
  posId: string;
  posNom: string;
  posReference: string;
  serviceId: string;
  service: string;
  montantSaisi: number;
  moyenne7j: number;
  ecartType: number;
  ecart: number;
  ecartPct: number;
  gerantId: string;
  gerantNom: string;
  heure: string;
  dateKey: string;
  factureNumero?: string;
  type: 'SOUS_EVALUATION_CRITIQUE' | 'SUR_FACTURATION' | 'ANOMALIE_STATISTIQUE';
  waMeUrl: string;
  messageWhatsApp: string;
  resolved: boolean;
  resolvedBy?: string;
  resolvedAtMs?: number;
  createdAtMs: number;
}

export interface BlockchainLinkCheck {
  posId: string;
  posNom: string;
  dateKey: string;
  dateString: string;
  chainIndex: number;
  factureNumero: string;
  heureKinshasa: string;
  montantFC: number;
  gerantId: string;
  storedHash: string;
  computedHash: string;
  previousHash: string;
  expectedPreviousHash: string;
  valid: boolean;
  reason?: string;
  typeVente: 'SALON' | 'HABILLEMENT';
}

export interface BlockchainVerifyResult {
  intact: boolean;
  totalChecked: number;
  validCount: number;
  brokenCount: number;
  checkedAtMs: number;
  statusLabel: string;
  brokenLinks: BlockchainLinkCheck[];
  recentLinks: BlockchainLinkCheck[];
}

export interface RapportFiscalDailyEntry {
  dateKey: string;
  ventesFC: number;
  depensesFC: number;
  netFC: number;
  nombreFactures: number;
}

export interface RapportFiscalRecord {
  rapportId: string;
  posId: string;
  posNom: string;
  posReference: string;
  mois: string;
  totalVentesFC: number;
  totalVentesUSD: number;
  totalDepensesFC: number;
  totalDepensesUSD: number;
  netFC: number;
  netUSD: number;
  nombreFactures: number;
  hashGlobal: string;
  qrCodeUrl: string;
  dailyBreakdown: RapportFiscalDailyEntry[];
  generatedBy: string;
  autoScheduled: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface VerifyHashResponse {
  found: boolean;
  verified: boolean;
  kind: 'RAPPORT_FISCAL' | 'FACTURE_VENTE' | 'UNKNOWN';
  hash: string;
  badgeLabel: string;
  rapportFiscal?: RapportFiscalRecord;
  facture?: Facture;
  posNom?: string;
  posReference?: string;
  dateAffichee?: string;
  montantFC?: number;
  previousHash?: string;
  chainIndex?: number;
  recomputedMatches?: boolean;
}

export interface SmsIngestResponse {
  ok: boolean;
  commandType: 'VENTE' | 'DEPENSE';
  posId: string;
  posNom: string;
  message: string;
  facture?: Facture;
  depense?: Depense;
  alerteFraude?: AlerteFraudeRecord | null;
}

export const SmsCommandSchema = z.object({
  message: z
    .string()
    .trim()
    .min(8, 'Message SMS requis (ex: VENTE LEMBA COUPE HOMME 7000)')
    .max(300),
  fromPhone: z.string().trim().max(40).optional().default('+243972425604'),
  posId: z.string().trim().max(64).optional(),
});

export const FiscalReportGenerateSchema = z.object({
  posId: z.string().trim().max(64).optional().default('ALL'),
  mois: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}$/, 'Format mois invalide (YYYY-MM)')
    .optional(),
});

// ---------------------------------------------------------------------------
// Zod Schemas (V6.2 Unified — Exact arbitrary numeric amounts, no forced rounding)
// ---------------------------------------------------------------------------
export const PointDeVenteCreateSchema = z.object({
  posId: z.string().trim().max(64).optional(),
  nom: z
    .string()
    .trim()
    .min(3, 'Nom Point de Vente obligatoire (min. 3 caractères)')
    .max(120),
  typeActivite: z
    .string()
    .optional()
    .transform(() => 'JLK-MULTI' as ActivityType),
  reference: z
    .string()
    .trim()
    .min(5, 'Référence Unique obligatoire (ex: JLK-EMPIRE-LEMBA-001)')
    .max(64)
    .regex(
      /^[A-Z0-9]+(?:-[A-Z0-9]+)+$/,
      'Format Référence invalide (ex: JLK-EMPIRE-LEMBA-001)'
    ),
  adresse: z.string().trim().min(3, 'Adresse complète obligatoire').max(250),
  telephone: z.string().trim().min(6, 'Téléphone obligatoire').max(40),
  gerantUsername: z
    .string()
    .trim()
    .min(2, 'Username Gérant obligatoire')
    .max(64)
    .regex(
      VALIDATION_LIMITS.usernamePattern,
      VALIDATION_LIMITS.usernameErrorMessage
    ),
  gerantPassword: z
    .string()
    .min(6, 'Mot de passe Gérant obligatoire (min. 6 caractères)')
    .max(128),
  photoUrl: z
    .string()
    .trim()
    .max(350000)
    .refine(
      (v) => !v || v.startsWith('data:image/') || v.startsWith('/') || /^https?:\/\/.+/.test(v),
      'URL ou image photo invalide'
    )
    .optional()
    .or(z.literal('')),
  emailGoogleGerant: z
    .string()
    .trim()
    .email('Email Google Gérant invalide')
    .max(160)
    .optional()
    .or(z.literal('')),
  gerantEmail: z
    .string()
    .trim()
    .email('Email Google Gérant invalide')
    .max(160)
    .optional()
    .or(z.literal('')),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  gpsAccuracy: z.coerce.number().min(0).optional(),
  googleMapsUrl: z.string().trim().max(500).optional(),
});

export const AgentCreateSchema = z.object({
  id: z.string().trim().max(64).optional(),
  nomComplet: z
    .string()
    .trim()
    .min(2, 'Nom complet de l’agent obligatoire')
    .max(140),
  fonction: z.enum(AGENT_FONCTIONS),
  telephone: z
    .string()
    .trim()
    .min(6, 'Téléphone obligatoire')
    .max(40),
  photoUrl: z
    .string()
    .trim()
    .url('URL photo invalide')
    .max(2000)
    .optional()
    .or(z.literal('')),
  actif: z.boolean().optional().default(true),
});

export const PointageSubmitSchema = z.object({
  qrToken: z.string().trim().min(10, 'QR Token invalide'),
  agentId: z.string().trim().min(1, 'Veuillez sélectionner votre nom'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  accuracy: z.coerce.number().min(0).optional(),
});

export const ArticleVariantSchema = z.object({
  sku: z.string().trim().min(2).max(100),
  marqueLibre: z.string().trim().min(1, 'Marque requise').max(80),
  taille: z.string().trim().min(1, 'Taille / capacité requise').max(40),
  couleur: z.string().trim().min(1, 'Couleur requise').max(60),
  prixAchat: z.coerce.number().min(0, 'Prix achat >= 0'),
  prixVente: z.coerce.number().gt(0, 'Prix de vente > 0 FC'),
  quantiteStockInitiale: z.coerce.number().min(0),
  quantiteStockRestante: z.coerce.number().min(0),
  codeBarre: z.string().trim().max(80).optional().default(''),
  photoUrl: z.string().trim().max(2000).optional().default(''),
});

export const ArticleLibreCreateSchema = z.object({
  id: z.string().trim().max(64).optional(),
  nomArticleLibre: z.string().trim().min(2, 'Nom article requis').max(140),
  categorie: z.string().trim().min(2, 'Catégorie requise').max(80),
  description: z.string().trim().max(400).optional().default(''),
  photoPrincipaleUrl: z.string().trim().max(2000).optional().default(''),
  seuilAlerte: z.coerce.number().min(0).default(3),
  actif: z.boolean().optional().default(true),
  variants: z.array(ArticleVariantSchema).min(1, 'Au moins une variante requise').max(50),
});

export const ServiceTarifaireCreateSchema = z.object({
  id: z.string().trim().max(64).optional(),
  categorie: z.enum(['HOMME/MASCULIN', 'ENFANTS/JUNIOR', 'LES TECHNIQUES/PRESTATIONS']),
  nomService: z.string().trim().min(2, 'Nom prestation requis').max(140),
  prixStandard: z.coerce.number().min(0).optional().default(0),
  actif: z.boolean().optional().default(true),
});

export const ConsommableCreateSchema = z.object({
  id: z.string().trim().max(64).optional(),
  nom: z.string().trim().min(2, 'Nom consommable requis').max(140),
  nomGenerique: z.string().trim().max(80).optional(),
  marque: z.string().trim().max(80).optional().default('Standard'),
  unite: z.string().trim().max(32).optional().default('pièce'),
  dateEntree: z.string().trim().max(20).optional(),
  quantiteStockInitiale: z.coerce.number().min(0),
  quantiteStockRestante: z.coerce.number().min(0).optional(),
  seuilAlerte: z.coerce.number().min(0).default(3),
  estPourVente: z.boolean().optional().default(false),
  prixVente: z.coerce.number().min(0).optional().default(0),
  actif: z.boolean().optional().default(true),
});

export const CurrencyCodeSchema = z.enum(['FC', 'USD']);

export const TauxChangeUpdateSchema = z.object({
  tauxFCpour1USD: z.coerce
    .number()
    .gt(0, 'Le taux de change doit être > 0 FC')
    .max(1_000_000, 'Taux de change hors plage'),
});

export const VenteArticleVariantSchema = z.object({
  articleId: z.string().trim().min(1),
  variantSku: z.string().trim().min(1),
  quantite: z.coerce.number().gt(0, 'Quantité > 0'),
  montantSaisi: z.coerce.number().gt(0, 'Le montant payé doit être > 0'),
  deviseSaisie: CurrencyCodeSchema.default('FC'),
  clientNom: z.string().trim().max(120).optional().default('Client Comptoir'),
  offlineOpId: z.string().trim().max(80).optional(),
});

export const VenteServiceCreateSchema = z.object({
  serviceId: z.string().trim().min(1),
  montantSaisi: z.coerce.number().gt(0, 'Le montant perçu doit être > 0'),
  deviseSaisie: CurrencyCodeSchema.default('FC'),
  montantPaye: z.coerce.number().gt(0).optional(),
  clientNom: z.string().trim().max(120).optional().default('Client Comptoir'),
  consommablesUtilises: z
    .array(
      z.object({
        consommableId: z.string().trim().min(1),
        quantite: z.coerce.number().gt(0),
      })
    )
    .max(20)
    .optional()
    .default([]),
  offlineOpId: z.string().trim().max(80).optional(),
});

export function roundUsd2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function roundExactNumber(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 10000) / 10000;
}

export function computeBiDeviseAmounts(
  montantSaisi: number,
  deviseSaisie: CurrencyCode,
  tauxUtilise: number
): {
  montantSaisi: number;
  deviseSaisie: CurrencyCode;
  tauxUtilise: number;
  montantEquivFC: number;
  montantEquivUSD: number;
} {
  const safeRate = Number.isFinite(tauxUtilise) && tauxUtilise > 0 ? tauxUtilise : 2800;
  const safeAmount = Number.isFinite(montantSaisi) && montantSaisi > 0 ? roundExactNumber(montantSaisi) : 0;
  if (deviseSaisie === 'USD') {
    const equivUsd = safeAmount;
    const equivFc = Math.round(equivUsd * safeRate * 100) / 100;
    return {
      montantSaisi: equivUsd,
      deviseSaisie: 'USD',
      tauxUtilise: safeRate,
      montantEquivFC: equivFc,
      montantEquivUSD: equivUsd,
    };
  }
  // Exact FC value entered by user (2001 -> 2001, 1002 -> 1002, 0.5 -> 0.5, NO forced rounding!)
  const equivFc = safeAmount;
  const equivUsd = Math.round((equivFc / safeRate) * 10000) / 10000;
  return {
    montantSaisi: equivFc,
    deviseSaisie: 'FC',
    tauxUtilise: safeRate,
    montantEquivFC: equivFc,
    montantEquivUSD: equivUsd,
  };
}

export function normalizeActivityType(_typeActivite?: string): ActivityType {
  return UNIFIED_ACTIVITY_TYPE;
}

export function isUnifiedActivity(_typeActivite?: ActivityType | string): boolean {
  return true;
}

export function formatActivityLabel(_typeActivite?: ActivityType | string): string {
  return UNIFIED_ACTIVITY_LABEL;
}

export function getLogoForActivity(_typeActivite?: string): string {
  return JLK_BRAND.logos.esthetique;
}

export function sanitizeId(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function slugifyLower(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function generateConsumableId(nomGenerique: string, marque: string): string {
  const g = slugifyLower(nomGenerique) || 'conso';
  const m = slugifyLower(marque);
  return (m ? `${g}-${m}` : g).slice(0, 64);
}

export function generateVariantSku(
  posId: string,
  nomArticleLibre: string,
  marqueLibre: string,
  taille: string,
  couleur: string,
  index = 1
): string {
  const cleanPart = (val: string, len: number): string =>
    val
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, len) || 'X';

  const posParts = posId.split('-').filter(Boolean);
  const posCode = cleanPart(posParts[posParts.length - 2] || posParts[0] || 'JLK', 4);
  const artCode = cleanPart(nomArticleLibre, 6);
  const brandCode = cleanPart(marqueLibre, 4);
  const sizeCode = cleanPart(taille, 4);
  const colorCode = cleanPart(couleur, 4);
  const seq = String(index).padStart(2, '0');
  return `JLK-${posCode}-${artCode}-${brandCode}-${colorCode}-${sizeCode}-${seq}`.slice(0, 96);
}

export function generateHabillementSkuId(
  nomGenerique: string,
  marque: string,
  taille: string,
  couleur: string
): string {
  const parts = [nomGenerique, marque, taille, couleur]
    .map((p) => slugifyLower(p))
    .filter(Boolean);
  return parts.join('-').slice(0, 96) || 'article-sku';
}

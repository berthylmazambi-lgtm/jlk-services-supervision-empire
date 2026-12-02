import {ArticleLibrePOS, CurrencyCode, ServiceTarifaire} from '../types/jlk';

export interface VoiceParseResult {
  matchedType: 'SALON' | 'HABILLEMENT' | 'UNKNOWN';
  serviceId?: string;
  serviceNom?: string;
  articleId?: string;
  articleNom?: string;
  variantSku?: string;
  amount: number | null;
  currency: CurrencyCode;
  confidenceLabel: string;
  rawTranscript: string;
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’']/g, ' ')
    .replace(/[^a-z0-9.,\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FRENCH_UNITS: Record<string, number> = {
  zero: 0,
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: 11,
  douze: 12,
  treize: 13,
  quatorze: 14,
  quinze: 15,
  seize: 16,
  vingt: 20,
  trente: 30,
  quarante: 40,
  cinquante: 50,
  soixante: 60,
  septante: 70,
  huitante: 80,
  nonante: 90,
};

function parseSpokenFrenchNumber(tokens: string[]): number | null {
  let total = 0;
  let current = 0;
  let foundAny = false;

  for (let i = 0; i < tokens.length; i++) {
    const w = tokens[i];
    if (w === 'et') continue;

    if (/^\d+(?:[.,]\d+)?$/.test(w)) {
      const val = Number(w.replace(',', '.'));
      if (Number.isFinite(val) && val > 0) {
        return val;
      }
    }

    if (w in FRENCH_UNITS) {
      current += FRENCH_UNITS[w];
      foundAny = true;
      continue;
    }

    if (w === 'cent' || w === 'cents') {
      current = (current === 0 ? 1 : current) * 100;
      foundAny = true;
      continue;
    }

    if (w === 'mille' || w === 'milles') {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      foundAny = true;
      continue;
    }

    if (w === 'million' || w === 'millions') {
      total += (current === 0 ? 1 : current) * 1_000_000;
      current = 0;
      foundAny = true;
      continue;
    }

    // Lingala number helpers
    if (w === 'nkoto' || w === 'koto') {
      total += (current === 0 ? 1 : current) * 1000;
      current = 0;
      foundAny = true;
      continue;
    }
    if (w === 'mokama' || w === 'nkama') {
      current = (current === 0 ? 1 : current) * 100;
      foundAny = true;
      continue;
    }
    if (w === 'moko') {
      current += 1;
      foundAny = true;
      continue;
    }
    if (w === 'mibale') {
      current += 2;
      foundAny = true;
      continue;
    }
    if (w === 'misato') {
      current += 3;
      foundAny = true;
      continue;
    }
    if (w === 'minei') {
      current += 4;
      foundAny = true;
      continue;
    }
    if (w === 'mitano') {
      current += 5;
      foundAny = true;
      continue;
    }
    if (w === 'motoba') {
      current += 6;
      foundAny = true;
      continue;
    }
    if (w === 'nsambo' || w === 'sambo') {
      current += 7;
      foundAny = true;
      continue;
    }
    if (w === 'mwambe') {
      current += 8;
      foundAny = true;
      continue;
    }
    if (w === 'libwa') {
      current += 9;
      foundAny = true;
      continue;
    }
    if (w === 'zomi') {
      current += 10;
      foundAny = true;
      continue;
    }
  }

  if (!foundAny) return null;
  const sum = total + current;
  return sum > 0 ? sum : null;
}

export const LINGALA_FRENCH_DICT: Record<string, string> = {
  mobali: 'homme',
  mwasi: 'femme',
  muasi: 'femme',
  muana: 'enfant',
  mwana: 'enfant',
  suki: 'cheveux',
  mandefu: 'barbe',
  mandefo: 'barbe',
  langi: 'coloration',
  libala: 'mariage',
  elamba: 'vetement',
  sapato: 'chaussure',
};

function expandLingalaWords(norm: string): string {
  const words = norm.split(' ').filter(Boolean);
  const expanded: string[] = [];
  for (const w of words) {
    expanded.push(w);
    if (w in LINGALA_FRENCH_DICT) {
      expanded.push(LINGALA_FRENCH_DICT[w]);
    }
  }
  return expanded.join(' ');
}

export function extractVoiceAmount(transcript: string): {
  amount: number | null;
  currency: CurrencyCode;
} {
  const norm = normalizeText(transcript);
  const isUsd =
    /\b(usd|dollar|dollars|dolla|\$)\b/.test(norm) || transcript.includes('$');
  const currency: CurrencyCode = isUsd ? 'USD' : 'FC';

  // 1. Check spoken French/Lingala number phrases first if they include "mille" / "nkoto" / "cent"
  const tokens = norm.split(' ').filter(Boolean);
  let bestSpoken: number | null = null;
  for (let start = 0; start < tokens.length; start++) {
    const val = parseSpokenFrenchNumber(tokens.slice(start));
    if (val != null && (bestSpoken == null || val > bestSpoken)) {
      bestSpoken = val;
    }
  }

  // 2. Check explicit numeric digits (take last or largest realistic amount so "2 a 12 ans" doesn't shadow 7000)
  const allDigitMatches = Array.from(
    norm.matchAll(/\b(\d{1,3}(?:\s\d{3})+|\d+(?:[.,]\d+)?)\b/g)
  )
    .map((m) => Number(m[1].replace(/\s+/g, '').replace(',', '.')))
    .filter((n) => Number.isFinite(n) && n > 0);
  const bestDigits = allDigitMatches.length > 0 ? allDigitMatches[allDigitMatches.length - 1] : null;

  if (bestSpoken != null && bestDigits != null) {
    return {amount: Math.max(bestSpoken, bestDigits), currency};
  }
  if (bestDigits != null) {
    return {amount: bestDigits, currency};
  }
  return {amount: bestSpoken, currency};
}

const LINGALA_AND_FRENCH_SERVICE_HINTS: Array<{
  keywords: string[];
  targetPatterns: string[];
  weight?: number;
}> = [
  {
    keywords: ['barbe', 'mandefu', 'rasage', 'mandefo'],
    targetPatterns: ['barbe'],
    weight: 8,
  },
  {
    keywords: ['coloration', 'shampoing', 'shampoo', 'teinture', 'langi'],
    targetPatterns: ['coloration', 'shampoing', 'teinture'],
    weight: 8,
  },
  {
    keywords: ['muana', 'mwana', 'garcon', 'enfant', 'junior', 'petit'],
    targetPatterns: ['garcon', '2 a 12', 'enfant'],
    weight: 9,
  },
  {
    keywords: ['mwasi', 'fille', 'muasi', 'femme'],
    targetPatterns: ['fille'],
    weight: 9,
  },
  {
    keywords: ['mariage', 'fete', 'evenement', 'libala'],
    targetPatterns: ['mariage', 'evenement'],
    weight: 8,
  },
  {
    keywords: ['fidelite', 'carte', '5 personnes'],
    targetPatterns: ['fidelite', 'carte'],
    weight: 8,
  },
  {
    keywords: ['mobali', 'homme', 'suki', 'coiffure', 'cheveux', 'motema'],
    targetPatterns: ['coupe cheveux homme', 'homme'],
    weight: 6,
  },
];

const LINGALA_AND_FRENCH_ARTICLE_HINTS: string[] = [
  'elamba',
  'robe',
  'chemise',
  'pantalon',
  'tshirt',
  't-shirt',
  'polo',
  'veste',
  'sapato',
  'chaussure',
  'basket',
  'sac',
  'parfum',
  'telephone',
  'smartphone',
  'iphone',
  'samsung',
];

export function parseVocal(
  transcript: string,
  services: ServiceTarifaire[],
  articles: ArticleLibrePOS[]
): VoiceParseResult {
  const norm = expandLingalaWords(normalizeText(transcript));
  const {amount, currency} = extractVoiceAmount(transcript);

  const activeServices = services.filter((s) => s.actif);
  const activeArticles = articles.filter(
    (a) => a.actif && a.variants.some((v) => v.quantiteStockRestante > 0)
  );

  // 1. Direct token score against Salon services
  let bestService: {service: ServiceTarifaire; score: number} | null = null;
  for (const srv of activeServices) {
    const srvNorm = normalizeText(srv.nomService);
    const srvTokens = srvNorm.split(' ').filter((w) => w.length >= 3);
    let score = 0;
    for (const tok of srvTokens) {
      if (norm.includes(tok)) score += 3;
    }
    // Check Lingala/French intent aliases
    for (const hint of LINGALA_AND_FRENCH_SERVICE_HINTS) {
      if (hint.keywords.some((kw) => norm.includes(kw))) {
        if (hint.targetPatterns.some((pat) => srvNorm.includes(pat))) {
          score += hint.weight ?? 5;
        }
      }
    }
    if (score > 0 && (!bestService || score > bestService.score)) {
      bestService = {service: srv, score};
    }
  }

  // 2. Score against Habillement articles
  let bestArticle: {article: ArticleLibrePOS; sku: string; score: number} | null = null;
  for (const art of activeArticles) {
    const artNorm = normalizeText(`${art.nomArticleLibre} ${art.categorie}`);
    const artTokens = artNorm.split(' ').filter((w) => w.length >= 3);
    let score = 0;
    for (const tok of artTokens) {
      if (norm.includes(tok)) score += 4;
    }
    if (norm.includes('elamba') && (artNorm.includes('robe') || artNorm.includes('vetement') || artNorm.includes('chemise'))) {
      score += 4;
    }
    if (norm.includes('sapato') && artNorm.includes('chaussure')) {
      score += 5;
    }
    for (const kw of LINGALA_AND_FRENCH_ARTICLE_HINTS) {
      if (norm.includes(kw) && artNorm.includes(kw)) {
        score += 4;
      }
    }
    const firstVariant =
      art.variants.find(
        (v) =>
          v.quantiteStockRestante > 0 &&
          (norm.includes(normalizeText(v.marqueLibre)) ||
            norm.includes(normalizeText(v.taille)) ||
            norm.includes(normalizeText(v.couleur)))
      ) || art.variants.find((v) => v.quantiteStockRestante > 0);
    if (score > 0 && firstVariant && (!bestArticle || score > bestArticle.score)) {
      bestArticle = {article: art, sku: firstVariant.sku, score};
    }
  }

  if (bestArticle && (!bestService || bestArticle.score > bestService.score)) {
    return {
      matchedType: 'HABILLEMENT',
      articleId: bestArticle.article.id,
      articleNom: bestArticle.article.nomArticleLibre,
      variantSku: bestArticle.sku,
      amount,
      currency,
      confidenceLabel: `Article détecté : ${bestArticle.article.nomArticleLibre}`,
      rawTranscript: transcript,
    };
  }

  if (bestService) {
    return {
      matchedType: 'SALON',
      serviceId: bestService.service.id,
      serviceNom: bestService.service.nomService,
      amount,
      currency,
      confidenceLabel: `Prestation détectée : ${bestService.service.nomService}`,
      rawTranscript: transcript,
    };
  }

  // Fallback if only an amount was spoken: keep UNKNOWN so caller can still fill amount in current form
  return {
    matchedType: 'UNKNOWN',
    amount,
    currency,
    confidenceLabel:
      amount != null
        ? `Montant détecté (${amount} ${currency}) — sélectionnez la prestation ou l'article`
        : 'Aucune correspondance claire — essayez ex: "Coupe homme 7000" ou "Mobali suki 5000"',
    rawTranscript: transcript,
  };
}

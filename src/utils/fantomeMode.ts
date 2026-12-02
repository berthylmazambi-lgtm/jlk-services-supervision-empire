const PIN_HASH_KEY = 'jlk_fantome_pin_hash_v1';
const FANTOME_ACTIVE_KEY = 'jlk_fantome_active_v1';

// Pure JS SHA-256 fallback when running outside HTTPS / WebCrypto subtle context
function rightRotate(value: number, amount: number): number {
  return (value >>> amount) | (value << (32 - amount));
}

function sha256PureJs(ascii: string): string {
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    if (j >> 8) return '';
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof window !== 'undefined' && window.crypto?.subtle) {
      const encoder = new TextEncoder();
      const buf = await window.crypto.subtle.digest('SHA-256', encoder.encode(input));
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below
  }
  return sha256PureJs(unescape(encodeURIComponent(input)));
}

export function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

export function hasFantomePin(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.localStorage.getItem(PIN_HASH_KEY));
}

export function isFantomeModeActive(): boolean {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(FANTOME_ACTIVE_KEY) === '1';
}

export async function setFantomePin(pin: string): Promise<void> {
  const clean = pin.trim();
  if (!isValidFourDigitPin(clean)) {
    throw new Error('Le PIN Fantôme doit contenir exactement 4 chiffres.');
  }
  const digest = await sha256Hex(`JLK_FANTOME_SALT_2026:${clean}`);
  window.localStorage.setItem(PIN_HASH_KEY, digest);
}

export async function verifyFantomePin(pin: string): Promise<boolean> {
  const stored = window.localStorage.getItem(PIN_HASH_KEY);
  if (!stored) return false;
  const clean = pin.trim();
  if (!isValidFourDigitPin(clean)) return false;
  const digest = await sha256Hex(`JLK_FANTOME_SALT_2026:${clean}`);
  return digest === stored;
}

export async function activateFantomeMode(pin?: string): Promise<void> {
  if (!hasFantomePin()) {
    if (!pin) throw new Error('Veuillez définir un code PIN à 4 chiffres.');
    await setFantomePin(pin);
  } else if (pin) {
    const ok = await verifyFantomePin(pin);
    if (!ok) throw new Error('Code PIN incorrect.');
  }
  window.localStorage.setItem(FANTOME_ACTIVE_KEY, '1');
}

export async function deactivateFantomeMode(pin: string): Promise<boolean> {
  const ok = await verifyFantomePin(pin);
  if (!ok) return false;
  window.localStorage.removeItem(FANTOME_ACTIVE_KEY);
  return true;
}

export function createTapDetector(threshold = 3, windowMs = 900): () => boolean {
  let timestamps: number[] = [];
  return () => {
    const now = Date.now();
    timestamps = timestamps.filter((t) => now - t <= windowMs);
    timestamps.push(now);
    if (timestamps.length >= threshold) {
      timestamps = [];
      return true;
    }
    return false;
  };
}

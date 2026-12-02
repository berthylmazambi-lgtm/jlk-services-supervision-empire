const KINSHASA_TZ = 'Africa/Kinshasa';

export function getKinshasaParts(dateOrMs: Date | number = new Date()): {
  year: string;
  month: string;
  day: string;
  hour: string;
  minute: string;
  second: string;
} {
  const d = typeof dateOrMs === 'number' ? new Date(dateOrMs) : dateOrMs;
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: KINSHASA_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      hourCycle: 'h23',
    }).formatToParts(safeDate);

    const get = (type: string) => parts.find((p) => p.type === type)?.value;
    const yr = get('year');
    const mo = get('month');
    const dy = get('day');
    const hr = get('hour');
    const mn = get('minute');
    const sc = get('second');
    if (yr && mo && dy && hr !== undefined && mn !== undefined && sc !== undefined) {
      const rawHour = Number(hr) % 24;
      if (Number.isFinite(rawHour)) {
        return {
          year: yr,
          month: mo.padStart(2, '0'),
          day: dy.padStart(2, '0'),
          hour: String(rawHour).padStart(2, '0'),
          minute: mn.padStart(2, '0'),
          second: sc.padStart(2, '0'),
        };
      }
    }
  } catch {
    // Fallback to deterministic Africa/Kinshasa UTC+1 offset below
  }

  // Africa/Kinshasa is strictly UTC+1 year-round (no DST)
  const wat = new Date(safeDate.getTime() + 60 * 60 * 1000);
  return {
    year: String(wat.getUTCFullYear()),
    month: String(wat.getUTCMonth() + 1).padStart(2, '0'),
    day: String(wat.getUTCDate()).padStart(2, '0'),
    hour: String(wat.getUTCHours()).padStart(2, '0'),
    minute: String(wat.getUTCMinutes()).padStart(2, '0'),
    second: String(wat.getUTCSeconds()).padStart(2, '0'),
  };
}

export function getKinshasaDateKey(date: Date = new Date()): string {
  const p = getKinshasaParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

export function getKinshasaDateDDMMYYYY(dateOrMs: Date | number = new Date()): string {
  const p = getKinshasaParts(dateOrMs);
  return `${p.day}/${p.month}/${p.year}`;
}

export function getKinshasaTimeHHMM(dateOrMs: Date | number = new Date()): string {
  const p = getKinshasaParts(dateOrMs);
  return `${p.hour}:${p.minute}`;
}

export function getKinshasaCompactDateYYYYMMDD(dateOrMs: Date | number = new Date()): string {
  const p = getKinshasaParts(dateOrMs);
  return `${p.year}${p.month}${p.day}`;
}

export function getKinshasaCompactTimeHHMM(dateOrMs: Date | number = new Date()): string {
  const p = getKinshasaParts(dateOrMs);
  return `${p.hour}${p.minute}`;
}

export function getKinshasaTimeDisplay(dateOrMs: Date | number = new Date()): string {
  const p = getKinshasaParts(dateOrMs);
  return `${p.hour}:${p.minute}:${p.second}`;
}

export function getKinshasaFullDateDisplay(date: Date | number = new Date()): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  try {
    return new Intl.DateTimeFormat('fr-CD', {
      timeZone: KINSHASA_TZ,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(safeDate);
  } catch {
    const p = getKinshasaParts(safeDate);
    return `${p.day}/${p.month}/${p.year}`;
  }
}

export function getKinshasaDateTimeDisplay(ms: number): string {
  const p = getKinshasaParts(ms);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

export function getCountdownToKinshasaMidnight(now: Date = new Date()): string {
  // Africa/Kinshasa is strictly UTC+1 year-round (no DST)
  const kinshasaMs = now.getTime() + 60 * 60 * 1000;
  const msInDay = 24 * 60 * 60 * 1000;
  const elapsedToday = ((kinshasaMs % msInDay) + msInDay) % msInDay;
  const remainingMs = msInDay - elapsedToday;

  const hours = Math.floor(remainingMs / (60 * 60 * 1000));
  const minutes = Math.floor((remainingMs % (60 * 60 * 1000)) / (60 * 1000));
  const seconds = Math.floor((remainingMs % (60 * 1000)) / 1000);

  return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}

export function formatCurrencyFC(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.abs(safe - Math.round(safe)) > 1e-6;
  const formatted = new Intl.NumberFormat('fr-CD', {
    minimumFractionDigits: 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })
    .format(safe)
    .replace(/\u202f|\u00a0/g, ' ');
  return `${formatted} FC`;
}

export function formatCurrencyUSD(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const absFixed = Math.abs(safe).toFixed(2);
  const [intPart, decPart] = absFixed.split('.');
  const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const sign = safe < -0.004 ? '-' : '';
  return `${sign}${intFormatted}.${decPart} USD`;
}

export function formatDualCurrency(
  amountFC: number,
  tauxFCpour1USD?: number | null,
  amountUSDOverride?: number | null
): string {
  const fcStr = formatCurrencyFC(amountFC);
  if (typeof amountUSDOverride === 'number' && Number.isFinite(amountUSDOverride)) {
    return `${fcStr} (${formatCurrencyUSD(amountUSDOverride)})`;
  }
  if (typeof tauxFCpour1USD === 'number' && tauxFCpour1USD > 0) {
    const usd = amountFC / tauxFCpour1USD;
    return `${fcStr} (${formatCurrencyUSD(usd)})`;
  }
  return fcStr;
}

export function getKinshasaShortDateDisplay(ms: number): string {
  return getKinshasaDateDDMMYYYY(ms);
}

export function getKinshasaHourMinute(dateOrMs: Date | number = new Date()): {
  hour: number;
  minute: number;
  second: number;
} {
  const p = getKinshasaParts(dateOrMs);
  return {
    hour: Number(p.hour),
    minute: Number(p.minute),
    second: Number(p.second),
  };
}

export function formatKinshasaTimeHHMMSS(dateOrMs: Date | number = new Date()): string {
  const p = getKinshasaParts(dateOrMs);
  return `${p.hour}:${p.minute}:${p.second}`;
}

export function isLateArrivalKinshasa(
  dateOrMs: Date | number = new Date(),
  cutoffHour = 8,
  cutoffMinute = 0
): boolean {
  const {hour, minute} = getKinshasaHourMinute(dateOrMs);
  return hour > cutoffHour || (hour === cutoffHour && minute > cutoffMinute);
}

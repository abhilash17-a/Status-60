export const PALETTE = [
  '#0B3D24',
  '#10A857',
  '#14532D',
  '#4B8B6B',
  '#34D399',
  '#1F2937',
  '#64748B',
  '#D97706',
  '#DC2626',
  '#0F766E',
  '#65A30D',
  '#475569',
];

export function fmtUSD(val, compact = false) {
  const num = Number(val || 0);
  if (Number.isNaN(num)) return '$0';
  if (compact) {
    const abs = Math.abs(num);
    if (abs >= 1_000_000) return `$${(num / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `$${(num / 1_000).toFixed(1)}K`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function fmtUSDShort(val) {
  const num = Number(val || 0);
  if (Number.isNaN(num)) return '$0';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(num);
}

const THOUSANDS_FMT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const INTEGER_FMT = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
});

export function formatMoneyValue(
  val,
  { showDollar = true, unit = 'K', includePlus = false, axis = false } = {}
) {
  const raw = Number(val ?? 0);
  const num = Number.isFinite(raw) ? raw : 0;
  const symbol = showDollar ? '$' : '';
  const isK = unit === 'K';

  let absScaled;
  let roundedZero;
  let formatted;

  if (isK) {
    absScaled = Math.abs(num) / 1_000;
    roundedZero = absScaled < 0.005;
    formatted = `${THOUSANDS_FMT.format(roundedZero ? 0 : absScaled)}K`;
  } else {
    absScaled = Math.abs(num);
    if (axis) {
      roundedZero = absScaled < 0.5;
      formatted = INTEGER_FMT.format(roundedZero ? 0 : absScaled);
    } else {
      roundedZero = absScaled < 0.005;
      formatted = THOUSANDS_FMT.format(roundedZero ? 0 : absScaled);
    }
  }

  if (roundedZero) return `${symbol}${formatted}`;
  if (num < 0) return `-${symbol}${formatted}`;
  if (includePlus && num > 0) return `+${symbol}${formatted}`;
  return `${symbol}${formatted}`;
}

export function fmtUSDK(val, showSymbol = true) {
  return formatMoneyValue(val, { showDollar: showSymbol, unit: 'K' });
}

export function fmtNum(val) {
  const num = Number(val || 0);
  return new Intl.NumberFormat('en-US').format(num);
}

export function fmtPct(val) {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return '0.0%';
  if (num > 99.9 && num < 100) {
    const twoDec = num.toFixed(2);
    return `${twoDec === '100.00' ? '99.99' : twoDec}%`;
  }
  return `${num.toFixed(1)}%`;
}

export function fmtBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function truncate(str, max = 26) {
  const s = String(str || '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export const PALETTE = [
  '#1E3A5F',
  '#2563EB',
  '#D97706',
  '#0F766E',
  '#7C3AED',
  '#DC2626',
  '#475569',
  '#0284C7',
  '#EA580C',
  '#059669',
  '#9333EA',
  '#BE123C',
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

export function fmtNum(val) {
  const num = Number(val || 0);
  return new Intl.NumberFormat('en-US').format(num);
}

export function fmtPct(val) {
  const num = Number(val || 0);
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

export function formatDuration(seconds?: number | null): string {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatCompactNumber(num?: number | null): string {
  if (!num) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

export function formatYear(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? '—' : String(d.getFullYear());
}

export function formatRelativeDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const diffMs = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(dateStr).toLocaleDateString();
}

const GRADIENTS = [
  'from-[#7C3AED]/85 via-[#2E1065]/90 to-[#171020]',
  'from-[#A855F7]/75 via-[#3B0764]/90 to-[#171020]',
  'from-indigo-600/75 via-[#1E1B4B]/90 to-[#171020]',
  'from-fuchsia-700/70 via-[#3B0764]/90 to-[#171020]',
  'from-violet-700/80 via-[#171020]/95 to-[#090710]',
  'from-purple-600/75 via-[#271645]/90 to-[#171020]',
];

export function getFallbackGradient(seed = 'tunify'): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  return GRADIENTS[Math.abs(hash) % GRADIENTS.length];
}

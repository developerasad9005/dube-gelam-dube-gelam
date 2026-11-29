const COUNTER_API_HIT_URL =
  'https://abacus.jasoncameron.dev/hit/dube-gelam-vaschi/players';
const FALLBACK_STORAGE_KEY = 'dube_gelam_vaschi_global_players_v1';
const BASE_FALLBACK_COUNT = 1240;

function readCachedCount(): number | null {
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedCount(value: number): void {
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, String(value));
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

export function getInitialCachedPlayerCount(): number | null {
  return readCachedCount();
}

export async function incrementGlobalPlayerCount(): Promise<number> {
  const cached = readCachedCount();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 4500);

  try {
    const response = await fetch(COUNTER_API_HIT_URL, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Counter API HTTP ${response.status}`);
    }

    const data = (await response.json()) as { value?: unknown; count?: unknown };
    const remoteValue =
      typeof data.value === 'number'
        ? data.value
        : typeof data.count === 'number'
        ? data.count
        : NaN;

    if (Number.isFinite(remoteValue) && remoteValue > 0) {
      const normalized = Math.floor(remoteValue);
      writeCachedCount(normalized);
      return normalized;
    }

    throw new Error('Invalid counter payload');
  } catch {
    const nextFallback = (cached ?? BASE_FALLBACK_COUNT) + 1;
    writeCachedCount(nextFallback);
    return nextFallback;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

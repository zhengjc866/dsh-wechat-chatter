/**
 * Timezone-offset utilities independent of the host OS/container TZ environment.
 * Defaults to UTC+8 (480 minutes, Asia/Shanghai).
 */

export const DEFAULT_TZ_OFFSET_MIN = 480; // UTC+8

export function normalizeTimezoneOffsetMin(value, fallback = DEFAULT_TZ_OFFSET_MIN) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(840, Math.max(-720, n)));
}

export function getZonedParts(ts, offsetMin = DEFAULT_TZ_OFFSET_MIN) {
  const safeOffset = normalizeTimezoneOffsetMin(offsetMin);
  const d = new Date(Number(ts) + safeOffset * 60_000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
  };
}

export function formatClockTime(ts, offsetMin = DEFAULT_TZ_OFFSET_MIN) {
  const p = getZonedParts(ts, offsetMin);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

export function formatFullClock(ts, offsetMin = DEFAULT_TZ_OFFSET_MIN) {
  const p = getZonedParts(ts, offsetMin);
  return `${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}:${String(p.second).padStart(2, '0')}`;
}

export function getDayKey(ts, offsetMin = DEFAULT_TZ_OFFSET_MIN) {
  const p = getZonedParts(ts, offsetMin);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function formatTimezoneLabel(offsetMin = DEFAULT_TZ_OFFSET_MIN) {
  const off = normalizeTimezoneOffsetMin(offsetMin);
  if (off === 0) return 'UTC+0';
  const sign = off > 0 ? '+' : '-';
  const abs = Math.abs(off);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}

export function isWithinActiveHours(ts, startHour, endHour, offsetMin = DEFAULT_TZ_OFFSET_MIN) {
  const h = getZonedParts(ts, offsetMin).hour;
  if (startHour === endHour) return true;
  if (startHour < endHour) {
    return h >= startHour && h < endHour;
  }
  return h >= startHour || h < endHour;
}

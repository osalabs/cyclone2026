export const TAU = Math.PI * 2;
export const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
export const lerp = (a, b, t) => a + (b - a) * t;
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
export const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function formatTime(seconds) {
  const t = Math.max(0, Math.ceil(seconds));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}

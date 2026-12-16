// Bedste gennemsnitswatt over faste varigheder ud fra en tur med wattdata (1 sekunds opløsning).
export const DURS = [5, 30, 60, 300, 600, 1200, 1800, 3600];
export function bests(time, watts) {
  if (!Array.isArray(time) || !Array.isArray(watts) || time.length != watts.length || time.length < 5) return {};
  const end = Math.min(Number(time[time.length - 1]) || 0, 8 * 3600);
  const s = new Float64Array(end + 1);
  for (let i = 0; i < time.length; i++) {
    const t = Number(time[i]), w = Math.max(0, Math.min(2500, Number(watts[i]) || 0));
    if (!(t >= 0) || t > end) continue;
    s[t] = w;
    // Huller på højst 5 s (smart recording) udfyldes med seneste værdi; længere pauser tæller som 0 W
    const nt = i + 1 < time.length ? Number(time[i + 1]) : t + 1;
    if (nt - t > 1 && nt - t <= 5) for (let k = t + 1; k < nt && k <= end; k++) s[k] = w;
  }
  const pre = new Float64Array(s.length + 1);
  for (let i = 0; i < s.length; i++) pre[i + 1] = pre[i] + s[i];
  const out = {};
  for (const d of DURS) {
    if (s.length < d) continue;
    let best = 0;
    for (let i = d; i <= s.length; i++) { const v = pre[i] - pre[i - d]; if (v > best) best = v; }
    out[d] = Math.round(best / d);
  }
  return out;
}

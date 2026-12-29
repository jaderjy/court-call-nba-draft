import { local } from './browserStorage';

export const METRICS_PREFERENCE_KEY = 'hd_metrics_opt_in';
export type PlayMetric = 'entry' | 'first_action' | 'completed' | 'rematch' | 'share';
export type PlaySurface = 'home' | 'draft' | 'shotclock' | 'dynasty';
let entryTime = performance.now();
const recorded = new Set<string>();

export function trackPlay(event: PlayMetric, surface: PlaySurface) {
  if (local.getItem(METRICS_PREFERENCE_KEY) !== 'yes' || !window.__HOOPDUEL_CONFIG__?.metricsEnabled) return;
  if (event === 'entry') {
    if (recorded.has(`entry:${surface}`)) return;
    entryTime = performance.now();
  }
  const key = `${event}:${surface}`;
  if (recorded.has(key)) return;
  recorded.add(key);
  const elapsed = performance.now() - entryTime;
  const time = elapsed <= 10_000 ? '10s' : elapsed <= 60_000 ? '60s' : 'later';
  const device = window.innerWidth < 768 ? 'compact' : 'wide';
  void fetch('/api/play-metric', {
    method: 'POST', keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, surface, time, device }),
  }).catch(() => {});
}

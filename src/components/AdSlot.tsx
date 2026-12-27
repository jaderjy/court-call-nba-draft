import { useEffect, useRef } from 'react';

export type AdSlotKey =
  | 'homeBanner'
  | 'showdownBanner'
  | 'deepCutSummary'
  | 'dynastySummary';

export interface HoopDuelRuntimeConfig {
  adsenseClient?: string;
  adSlots?: Partial<Record<AdSlotKey, string>>;
  contactEmail?: string;
}

declare global {
  interface Window {
    __HOOPDUEL_CONFIG__?: HoopDuelRuntimeConfig;
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

export function getRuntimeConfig(): HoopDuelRuntimeConfig {
  const fromWindow =
    typeof window !== 'undefined' ? window.__HOOPDUEL_CONFIG__ : undefined;
  const env =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};

  return {
    adsenseClient: fromWindow?.adsenseClient || env.VITE_ADSENSE_CLIENT || undefined,
    adSlots: fromWindow?.adSlots || {},
    contactEmail: fromWindow?.contactEmail || env.VITE_CONTACT_EMAIL || undefined,
  };
}

interface AdSlotProps {
  slotKey: AdSlotKey;
  format?: 'horizontal' | 'rectangle';
  className?: string;
}

export function AdSlot({
  slotKey,
  format = 'horizontal',
  className = '',
}: AdSlotProps) {
  const pushedRef = useRef(false);
  const cfg = getRuntimeConfig();
  const client = cfg.adsenseClient;
  const slot = cfg.adSlots?.[slotKey];

  useEffect(() => {
    if (!client || !slot || pushedRef.current) return;
    pushedRef.current = true;
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch {
      // Ignore AdSense push errors (e.g., ad blockers or script still loading)
    }
  }, [client, slot]);

  if (!client || !slot) {
    return null;
  }

  const minHeightClass = format === 'rectangle' ? 'min-h-[250px]' : 'min-h-[100px]';

  return (
    <aside
      aria-label="Advertisement"
      className={`rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-2.5 text-center ${className}`}
    >
      <div className="mb-1.5 font-mono-num text-[10px] font-medium uppercase tracking-widest text-[#64625D]">
        Advertisement
      </div>
      <div className={`w-full overflow-hidden ${minHeightClass}`}>
        <ins
          className="adsbygoogle"
          style={{ display: 'block' }}
          data-ad-client={client}
          data-ad-slot={slot}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
}

import { useEffect, useRef, useState } from 'react';

export type AdSlotKey = 'homeBanner' | 'showdownBanner' | 'deepCutSummary' | 'dynastySummary';

export interface HoopDuelRuntimeConfig {
  adsenseClient?: string;
  adSlots?: Partial<Record<AdSlotKey, string>>;
  contactEmail?: string;
  metricsEnabled?: boolean;
}

declare global {
  interface Window {
    __HOOPDUEL_CONFIG__?: HoopDuelRuntimeConfig;
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

export function getRuntimeConfig(): HoopDuelRuntimeConfig {
  const runtime = typeof window === 'undefined' ? undefined : window.__HOOPDUEL_CONFIG__;
  return {
    adsenseClient: runtime?.adsenseClient,
    adSlots: runtime?.adSlots || {},
    contactEmail: runtime?.contactEmail || (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_CONTACT_EMAIL || 'hoopduelapp@gmail.com',
  };
}

interface AdSlotProps {
  slotKey: AdSlotKey;
  format?: 'horizontal' | 'rectangle';
  className?: string;
}

export function AdSlot({ slotKey, className = '' }: AdSlotProps) {
  const { adsenseClient: client, adSlots } = getRuntimeConfig();
  const slot = slotKey === 'showdownBanner' ? adSlots?.[slotKey] : undefined;
  const element = useRef<HTMLModElement>(null);
  const loaded = useRef(false);
  const [rejected, setRejected] = useState(false);

  useEffect(() => {
    if (!client || !slot || !element.current) return;
    const placement = element.current;
    const observe = new MutationObserver(() => {
      if (placement.getAttribute('data-ad-status') === 'unfilled') setRejected(true);
    });
    observe.observe(placement, { attributes: true, attributeFilter: ['data-ad-status'] });
    const selector = 'script[data-hoopduel-ad]';
    let script = document.querySelector<HTMLScriptElement>(selector);
    if (!script) {
      script = document.createElement('script');
      script.dataset.hoopduelAd = 'true';
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
      document.head.append(script);
    }
    const request = () => {
      if (loaded.current) return;
      loaded.current = true;
      try { (window.adsbygoogle ||= []).push({}); } catch { setRejected(true); }
    };
    const failure = () => setRejected(true);
    if (window.adsbygoogle) request();
    else script.addEventListener('load', request, { once: true });
    script.addEventListener('error', failure, { once: true });
    const pending = window.setTimeout(() => {
      if (!placement.querySelector('iframe') && placement.getAttribute('data-ad-status') !== 'filled') failure();
    }, 6000);
    return () => {
      window.clearTimeout(pending);
      observe.disconnect();
      script.removeEventListener('load', request);
      script.removeEventListener('error', failure);
    };
  }, [client, slot]);

  if (!client || !slot || rejected) return null;
  return (
    <aside aria-label="Advertisement" className={className} style={{ marginTop: 150 }}>
      <ins ref={element} className="adsbygoogle" style={{ display: 'block' }} data-ad-client={client}
        data-ad-slot={slot} data-ad-format="auto" data-full-width-responsive="true" />
    </aside>
  );
}

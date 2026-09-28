import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useConsent } from '@/components/ConsentProvider';
import { initGA4, initPixel, trackPageViewGA4, updateConsent } from '@/lib/analytics';

export const AnalyticsProvider = ({ children }: { children: React.ReactNode }) => {
  const { state, needsConsent } = useConsent();
  const { pathname } = useLocation();
  const initialized = useRef({ ga4: false, pixel: false });

  // Google-тег загружается всегда (Consent Mode): до решения посетителя —
  // в обезличенном режиме для регионов, где согласие обязательно.
  useEffect(() => {
    if (!initialized.current.ga4) {
      initGA4(needsConsent);
      initialized.current.ga4 = true;
    } else {
      trackPageViewGA4(pathname);
    }
  }, [needsConsent, pathname]);

  // Решение посетителя в баннере обновляет режим согласия Google.
  useEffect(() => {
    if (state === 'granted') updateConsent(true);
    if (state === 'denied') updateConsent(false);
  }, [state]);

  // Meta Pixel — только после согласия (для регионов, где оно обязательно).
  useEffect(() => {
    const allowed = !needsConsent || state === 'granted';
    if (!allowed || initialized.current.pixel) return;
    initPixel();
    initialized.current.pixel = true;
  }, [state, needsConsent]);

  return <>{children}</>;
};

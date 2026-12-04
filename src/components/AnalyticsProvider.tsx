import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useConsent } from '@/components/ConsentProvider';
import {
  initGA4,
  initPixel,
  trackEmail,
  trackPageViewGA4,
  trackPhone,
  trackTelegram,
  updateConsent,
} from '@/lib/analytics';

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

  // Посетитель вне EEA/UK (например, Украина) не требует согласия: как только
  // страна определена, включаем рекламные сигналы. Иначе (страна ещё null на
  // первом рендере) gtag оставался в режиме denied, и конверсии Google Ads
  // теряли атрибуцию у 99% трафика.
  useEffect(() => {
    if (!needsConsent && state !== 'denied') updateConsent(true);
  }, [needsConsent, state]);

  // Meta Pixel — только после согласия (для регионов, где оно обязательно).
  useEffect(() => {
    const allowed = !needsConsent || state === 'granted';
    if (!allowed || initialized.current.pixel) return;
    initPixel();
    initialized.current.pixel = true;
  }, [state, needsConsent]);

  // Один обработчик на весь сайт: клики по телефону, почте и Telegram
  // считаются микроконверсиями без дублирования в каждом компоненте.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const link = target?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link) return;

      const href = link.getAttribute('href') || '';
      if (href.startsWith('tel:')) trackPhone();
      else if (href.startsWith('mailto:')) trackEmail();
      else if (href.includes('t.me/')) trackTelegram();
    };

    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, []);

  return <>{children}</>;
};

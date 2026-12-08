const GA_ID = import.meta.env.VITE_LOVABLE_CONNECTOR_GOOGLE_ANALYTICS_API_KEY as string | undefined;
const GOOGLE_ADS_ID = 'AW-564900300';
const LEAD_CONVERSION_ID = 'AW-564900300/oaLGCKfrg_AcEMzjro0C';
const FB_PIXEL_ID = '247977289845698';

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
    fbq: (...args: unknown[]) => void;
    _fbq?: unknown;
  }
}

// Consent Mode v2: тег загружается всегда. До решения посетителя из региона,
// где согласие обязательно, хранилища denied — Google получает только
// обезличенные сигналы (без cookies). После решения вызывается updateConsent().
export function initGA4(consentRequired: boolean) {
  if (typeof document === 'undefined') return;
  if (typeof window.gtag === 'function') return;

  window.dataLayer = window.dataLayer || [];
  // Стандартная форма из сниппета Google: обычная функция, кладущая объект arguments в очередь.
  // gtag.js обрабатывает только arguments-подобные объекты, не plain-массивы.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer.push(arguments);
  } as (...args: unknown[]) => void;
  const defaultState = consentRequired ? 'denied' : 'granted';
  window.gtag('consent', 'default', {
    ad_storage: defaultState,
    ad_user_data: defaultState,
    ad_personalization: defaultState,
    analytics_storage: defaultState,
  });
  window.gtag('js', new Date());
  if (GA_ID) window.gtag('config', GA_ID);
  window.gtag('config', GOOGLE_ADS_ID);

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_ID}`;
  document.head.appendChild(script);
}

export function updateConsent(granted: boolean) {
  if (typeof window.gtag !== 'function') return;
  const state = granted ? 'granted' : 'denied';
  window.gtag('consent', 'update', {
    ad_storage: state,
    ad_user_data: state,
    ad_personalization: state,
    analytics_storage: state,
  });
}

export function trackPageViewGA4(path: string) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', 'page_view', { page_path: path });
  }
}

export function trackFormSubmission() {
  if (typeof window.gtag === 'function') {
    window.gtag('event', 'form_submission');
    window.gtag('event', 'conversion', {
      send_to: LEAD_CONVERSION_ID,
      value: 1,
      currency: 'USD',
    });
  }
  if (typeof window.fbq === 'function') {
    window.fbq('track', 'Lead');
  }
}

/**
 * Микроконверсии. При небольшом бюджете заявок мало, и эти события показывают
 * намерение раньше, чем человек дойдёт до отправки формы.
 */
export function trackTelegram() {
  if (typeof window.gtag === 'function') {
    window.gtag('event', 'telegram');
  }
}

export function trackPhone() {
  if (typeof window.gtag === 'function') {
    window.gtag('event', 'phone_click');
  }
}

export function trackEmail() {
  if (typeof window.gtag === 'function') {
    window.gtag('event', 'email_click');
  }
}

/** Первое касание поля формы — сигнал, что человек начал заполнять. */
export function trackFormStart(formName: string) {
  if (typeof window.gtag === 'function') {
    window.gtag('event', 'form_start', { form: formName });
  }
}

export function initPixel() {
  if (typeof document === 'undefined') return;
  if (typeof window.fbq === 'function') return;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  if (w.fbq) return;
  w.fbq = function (...args: unknown[]) {
    if (w.fbq.callMethod) {
      w.fbq.callMethod(...args);
    } else {
      w.fbq.queue.push(args);
    }
  };
  if (!w._fbq) w._fbq = w.fbq;
  w.fbq.push = w.fbq;
  w.fbq.loaded = true;
  w.fbq.version = '2.0';
  w.fbq.queue = [];
  const t = document.createElement('script');
  t.async = true;
  t.src = 'https://connect.facebook.net/en_US/fbevents.js';
  const s = document.getElementsByTagName('script')[0];
  s.parentNode?.insertBefore(t, s);
  w.fbq('init', FB_PIXEL_ID);
  w.fbq('track', 'PageView');
}

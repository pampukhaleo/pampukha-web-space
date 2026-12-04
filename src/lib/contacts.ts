/**
 * Единый источник контактов. Меняете здесь — обновляется везде:
 * шапка, первый экран, подвал, форма, sticky-панель, schema.org.
 */

export const PHONE = '+380932072893';
export const PHONE_DISPLAY = '+380 93 207 28 93';
export const PHONE_HREF = `tel:${PHONE}`;

export const TELEGRAM = 'https://t.me/leonforge';
export const TELEGRAM_HANDLE = '@leonforge';

export const EMAIL = 'leonforge.com@gmail.com';

/** Подпись канала связи для разных языков. */
export const CONTACT_LABELS: Record<'uk' | 'en' | 'pl', {
  call: string;
  telegram: string;
  email: string;
  callNote: string;
}> = {
  uk: {
    call: 'Подзвонити',
    telegram: 'Telegram',
    email: 'Email',
    callNote: 'Пн–Пт, 9:00–20:00',
  },
  en: {
    call: 'Call me',
    telegram: 'Telegram',
    email: 'Email',
    callNote: 'Mon–Fri, 9:00–20:00',
  },
  pl: {
    call: 'Zadzwoń',
    telegram: 'Telegram',
    email: 'E-mail',
    callNote: 'Pon–Pt, 9:00–20:00',
  },
};

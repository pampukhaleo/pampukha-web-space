/**
 * Отправка заявки в Supabase Edge Function, которая пересылает её в Telegram.
 *
 * Особенность бэкенда: текст уходит в Telegram с включённой разметкой, поэтому
 * символ `_` (он есть в email и Telegram-никах) ломает парсинг сущностей и
 * функция отвечает 500 — заявка теряется. Экранируем его перед отправкой:
 * в Telegram обратный слэш не отображается, а `_` остаётся на месте.
 */

const LEAD_ENDPOINT =
  'https://fwwpidktaanowpaihgzy.supabase.co/functions/v1/swift-responder';

export interface LeadPayload {
  name: string;
  phone: string;
  email?: string;
  message: string;
  lang: string;
}

export const escapeForTelegram = (value: string): string =>
  value.replace(/([_`*[\]])/g, (char) => `\\${char}`);

export type LeadFailureReason = 'rate_limit' | 'parse' | 'network' | 'unknown';

export interface LeadResult {
  ok: boolean;
  reason?: LeadFailureReason;
  status?: number;
}

const classify = (status: number, body: string): LeadResult => {
  if (status === 429) return { ok: false, reason: 'rate_limit', status };
  if (status === 500 && /can't parse entities/i.test(body)) return { ok: false, reason: 'parse', status };
  return { ok: false, reason: 'unknown', status };
};

export const sendLead = async (payload: LeadPayload, attempts = 2): Promise<LeadResult> => {
  const safe: LeadPayload = {
    ...payload,
    name: escapeForTelegram(payload.name),
    phone: escapeForTelegram(payload.phone),
    message: escapeForTelegram(payload.message),
    ...(payload.email ? { email: escapeForTelegram(payload.email) } : {}),
  };

  let last: LeadResult = { ok: false, reason: 'network' };

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(LEAD_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(safe),
      });

      if (response.ok) return { ok: true };

      const text = await response.text().catch(() => '');
      last = classify(response.status, text);

      // Повторяем только при временных сбоях: не при 429 (станет хуже) и не при 500-разметке.
      if (last.reason === 'rate_limit') return last;
      if (last.reason === 'parse') return last;
    } catch (error) {
      last = { ok: false, reason: 'network' };
    }

    if (attempt < attempts - 1) await new Promise((r) => setTimeout(r, 900));
  }

  return last;
};

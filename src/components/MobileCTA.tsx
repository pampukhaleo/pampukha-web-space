import React from 'react';
import { Phone, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PHONE_HREF, TELEGRAM, CONTACT_LABELS } from '@/lib/contacts';
import { useConsent } from '@/components/ConsentProvider';
import type { Lang } from '@/lib/i18n-routes';

/**
 * Панель быстрого контакта для мобильных: звонок и Telegram всегда под рукой.
 * 63% трафика — мобильные, а форма находится далеко внизу страницы.
 */
const MobileCTA = () => {
  const { i18n } = useTranslation();
  const { showBanner } = useConsent();
  const lang = (i18n.language?.slice(0, 2) as Lang) || 'uk';
  const labels = CONTACT_LABELS[lang] ?? CONTACT_LABELS.uk;

  // Баннер про cookies занимает тот же нижний край — не перекрываем друг друга.
  if (showBanner) return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 p-3 backdrop-blur lg:hidden">
      <div className="flex gap-3">
        <a
          href={PHONE_HREF}
          className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
          aria-label={`${labels.call}: ${labels.call}`}
        >
          <Phone size={17} aria-hidden="true" />
          {labels.call}
        </a>
        <a
          href={TELEGRAM}
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-border px-4 py-3 text-sm font-medium text-foreground transition-colors hover:border-primary/50"
        >
          <Send size={17} aria-hidden="true" />
          {labels.telegram}
        </a>
      </div>
    </div>
  );
};

export default MobileCTA;

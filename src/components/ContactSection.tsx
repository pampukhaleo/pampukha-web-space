
import React from 'react';
import { ContactForm } from './contact/ContactForm';
import { useTranslation } from 'react-i18next';
import { Phone, Send } from 'lucide-react';
import { PHONE_HREF, PHONE_DISPLAY, TELEGRAM, CONTACT_LABELS } from '@/lib/contacts';
import type { Lang } from '@/lib/i18n-routes';

const ContactSection = () => {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) as Lang) || 'uk';
  const labels = CONTACT_LABELS[lang] ?? CONTACT_LABELS.uk;

  return (
    <section id="contact" className="py-12 md:py-16 px-4 bg-muted/30">
      <div className="container mx-auto">
        <header className="text-center mb-10">
          <h2 className="text-3xl md:text-4xl font-semibold mb-6">
            {t('contact.title1')} <span className="text-primary">{t('contact.title2')}</span>
          </h2>
          <p className="text-lg text-muted-foreground max-w-3xl mx-auto">
            {t('contact.description')}
          </p>
        </header>

        {/* Не все готовы заполнять форму — даём прямой канал */}
        <div className="mb-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-base">
          <a
            href={PHONE_HREF}
            className="inline-flex items-center gap-2 text-foreground transition-colors hover:text-primary"
          >
            <Phone size={18} aria-hidden="true" />
            {PHONE_DISPLAY}
          </a>
          <a
            href={TELEGRAM}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-foreground transition-colors hover:text-primary"
          >
            <Send size={18} aria-hidden="true" />
            {labels.telegram}
          </a>
          <span className="text-sm text-muted-foreground">{labels.callNote}</span>
        </div>

        <div role="region" aria-label={t('contact.title1')}>
          <ContactForm />
        </div>
      </div>
    </section>
  );
};

export default ContactSection;

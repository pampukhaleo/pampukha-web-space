
import React from 'react';
import { MessageCircle, Phone, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PHONE_HREF, PHONE_DISPLAY, TELEGRAM, TELEGRAM_HANDLE, EMAIL } from '@/lib/contacts';
import { SERVICES } from '@/data/services';
import { CASES } from '@/data/cases';
import { PRIVACY } from '@/data/privacy';
import { AUDIT } from '@/data/audit';
import { UI } from '@/data/ui-copy';
import {
  DEFAULT_LANG,
  casePath,
  contactPath,
  homePath,
  isLang,
  pricingPath,
  privacyPath,
  auditPath,
  servicePath,
  type Lang,
} from '@/lib/i18n-routes';

const Footer = () => {
  const { t, i18n } = useTranslation();
  const current = i18n.language?.slice(0, 2);
  const lang: Lang = isLang(current) ? current : DEFAULT_LANG;
  const ui = UI[lang];

  return (
    <footer className="bg-neutral-950 text-neutral-300 py-12" role="contentinfo">
      <div className="container mx-auto px-4">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="md:col-span-1">
            <Link to={homePath(lang)} className="flex items-center space-x-3 mb-4">
              <img src="/leonforge-logo-mark.png" alt="Leonforge" className="h-9 w-auto" />
              <span className="text-xl font-semibold text-white">LEONFORGE</span>
            </Link>
            <p className="text-sm text-neutral-400">{t('footer.description')}</p>
          </div>

          <nav aria-label={ui.services}>
            <h2 className="mb-4 text-sm font-medium text-white">{ui.services}</h2>
            <ul className="space-y-2 text-sm">
              {SERVICES.map((service) => (
                <li key={service.id}>
                  <Link
                    to={servicePath(lang, service.slug[lang])}
                    className="text-neutral-400 hover:text-primary transition-colors"
                  >
                    {service.content[lang].navLabel}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={ui.cases}>
            <h2 className="mb-4 text-sm font-medium text-white">{ui.cases}</h2>
            <ul className="space-y-2 text-sm">
              {CASES.slice(0, 5).map((study) => (
                <li key={study.slug}>
                  <Link
                    to={casePath(lang, study.slug)}
                    className="text-neutral-400 hover:text-primary transition-colors"
                  >
                    {study.content[lang].title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={ui.contact}>
            <h2 className="mb-4 text-sm font-medium text-white">{ui.contact}</h2>
            <ul className="space-y-2 text-sm">
              <li>
                <a
                  href={PHONE_HREF}
                  className="inline-flex items-center gap-2 text-neutral-300 hover:text-primary transition-colors"
                >
                  <Phone size={16} aria-hidden="true" />
                  {PHONE_DISPLAY}
                </a>
              </li>
              <li>
                <a
                  href={TELEGRAM}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-neutral-400 hover:text-primary transition-colors"
                >
                  <MessageCircle size={16} aria-hidden="true" />
                  {TELEGRAM_HANDLE}
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${EMAIL}`}
                  className="inline-flex items-center gap-2 text-neutral-400 hover:text-primary transition-colors"
                >
                  <Mail size={16} aria-hidden="true" />
                  {EMAIL}
                </a>
              </li>
              <li>
                <Link to={pricingPath(lang)} className="text-neutral-400 hover:text-primary transition-colors">
                  {ui.pricing}
                </Link>
              </li>
              <li>
                <Link to={contactPath(lang)} className="text-neutral-400 hover:text-primary transition-colors">
                  {ui.contact}
                </Link>
              </li>
              <li>
                <Link
                  to={auditPath(lang)}
                  className="font-medium text-primary transition-colors hover:text-primary/80"
                >
                  {AUDIT[lang].navLabel}
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-neutral-800 pt-6 text-sm text-neutral-500 sm:flex-row">
          <p>© {new Date().getFullYear()} Leonforge. {t('footer.rights')}</p>
          <Link
            to={privacyPath(lang)}
            className="transition-colors hover:text-neutral-300"
          >
            {PRIVACY[lang].title}
          </Link>
        </div>
      </div>
    </footer>
  );
};

export default Footer;

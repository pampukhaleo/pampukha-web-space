
import React from 'react';
import { Button } from '@/components/ui/button';
import { Check, Phone, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import BrowserFrame from '@/components/portfolio/BrowserFrame';
import { PHONE_HREF, PHONE_DISPLAY, TELEGRAM, CONTACT_LABELS } from '@/lib/contacts';
import type { Lang } from '@/lib/i18n-routes';

const HeroSection = () => {
  const { t, i18n } = useTranslation();
  const lang = (i18n.language?.slice(0, 2) as Lang) || 'uk';
  const labels = CONTACT_LABELS[lang] ?? CONTACT_LABELS.uk;
  const trust = (t('hero.trust', { returnObjects: true }) as string[]) || [];

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <section className="pt-28 lg:pt-36 pb-12 lg:pb-20 px-4 relative overflow-hidden" role="banner">
      <div className="container mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          <header className="z-20 relative text-center lg:text-left">
            <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/40 px-4 py-1.5 text-sm text-primary">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
              {t('hero.niche')}
            </p>

            <h1 className="text-[26px] sm:text-4xl md:text-5xl font-semibold mb-6 leading-tight max-w-3xl">
              {t('hero.title1')} <span className="text-primary">{t('hero.title2')}</span>{t('hero.title3')}
            </h1>

            <p className="mb-6 text-xl md:text-2xl font-semibold text-foreground">
              <span className="text-primary">{t('hero.title4')}</span>
            </p>

            <p className="text-lg md:text-xl text-muted-foreground mb-8 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
              {t('hero.description')}
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center lg:justify-start" role="group" aria-label={labels.call}>
              <Button
                size="lg"
                className="text-base px-8 transition-all duration-200"
                onClick={() => scrollTo('contact')}
              >
                {t('hero.consultation')}
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="text-base px-8 transition-all duration-200"
                onClick={() => scrollTo('portfolio')}
              >
                {t('hero.viewWork')}
              </Button>
            </div>

            {/* Быстрый контакт: часть людей не заполняет формы */}
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-x-6 gap-y-2 text-sm">
              <a
                href={PHONE_HREF}
                className="inline-flex min-h-[40px] items-center gap-2 text-foreground transition-colors hover:text-primary"
              >
                <Phone size={16} aria-hidden="true" />
                {PHONE_DISPLAY}
              </a>
              <a
                href={TELEGRAM}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-2 text-muted-foreground transition-colors hover:text-primary"
              >
                <Send size={16} aria-hidden="true" />
                {labels.telegram}
              </a>
              <span className="hidden sm:inline text-muted-foreground/60">{labels.callNote}</span>
            </div>

            <ul className="mt-8 flex flex-wrap justify-center lg:justify-start gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {trust.map((item) => (
                <li key={item} className="inline-flex items-center gap-2">
                  <Check size={15} className="text-primary" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </header>

          {/* Доказательство вместо логотипа: живые кейсы */}
          <figure className="relative hidden lg:block">
            <div className="relative pb-8">
              <BrowserFrame
                src="/expertise_hero.jpg"
                alt="Кейс: сайт Інституту Судових Експертиз"
                url="https://expertise.com.ua/"
                className="shadow-2xl"
                imageClassName="aspect-[16/10]"
                loading="eager"
                priority
              />
              <div className="absolute -bottom-6 -left-6 w-[48%]">
                <BrowserFrame
                  src="/spotlesspro_hero.jpg"
                  alt="Кейс: Spotless Pro Home Cleaning, Велика Британія"
                  url="https://spotlessprohome.co.uk/"
                  className="shadow-2xl"
                  imageClassName="aspect-[16/10]"
                  loading="lazy"
                />
              </div>
            </div>
          </figure>
        </div>
      </div>
    </section>
  );
};

export default HeroSection;

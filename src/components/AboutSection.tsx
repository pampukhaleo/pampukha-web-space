
import React from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const AboutSection = () => {
  const { t } = useTranslation();

  const points = [
    { title: t('about.cleanCode'), text: t('about.cleanCodeDescription') },
    { title: t('about.responsive'), text: t('about.responsiveDescription') },
    { title: t('about.modern'), text: t('about.modernDescription') },
    { title: t('about.clientFocused'), text: t('about.clientFocusedDescription') },
  ];

  return (
    <section id="about" className="py-12 md:py-16 px-4 bg-background" role="main">
      <div className="container mx-auto">
        <header className="text-center mb-10">
          <h2 className="text-3xl md:text-4xl font-semibold mb-6">
            {t('about.title1')} <span className="text-primary">{t('about.title2')}</span>
          </h2>
          <p className="text-lg text-muted-foreground max-w-3xl mx-auto">
            {t('about.introduction')}
          </p>
        </header>

        <div className="mx-auto max-w-3xl">
          <h3 className="mb-3 text-xl font-semibold">{t('about.approach')}</h3>
          <p className="mb-8 text-muted-foreground">{t('about.approachDescription')}</p>

          <ul className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
            {points.map((point) => (
              <li key={point.title} className="flex gap-3">
                <Check className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <span>
                  <span className="block font-medium text-foreground">{point.title}</span>
                  <span className="block text-sm text-muted-foreground">{point.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};

export default AboutSection;

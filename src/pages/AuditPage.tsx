import React from 'react';
import { Check, X } from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { SEO } from '@/components/SEO/SEO';
import { JsonLd } from '@/components/SEO/JsonLd';
import PageBreadcrumbs from '@/components/SEO/PageBreadcrumbs';
import LangLayout from '@/components/LangLayout';
import AuditForm from '@/components/audit/AuditForm';
import { UI } from '@/data/ui-copy';
import { AUDIT } from '@/data/audit';
import {
  LANGS,
  auditPath,
  homePath,
  type Lang,
} from '@/lib/i18n-routes';

const AuditPage = ({ lang }: { lang: Lang }) => {
  const ui = UI[lang];
  const c = AUDIT[lang];
  const altPaths = Object.fromEntries(LANGS.map((l) => [l, auditPath(l)])) as Record<Lang, string>;

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: c.faq.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  return (
    <LangLayout lang={lang} altPaths={altPaths}>
      <div className="min-h-screen">
        <SEO
          title={c.metaTitle}
          description={c.metaDescription}
          canonical={altPaths[lang]}
          altPaths={altPaths}
        />
        <Navbar />

        <main className="px-4 pb-16 pt-24 md:pt-28">
          <div className="container mx-auto max-w-6xl">
            <PageBreadcrumbs
              items={[{ label: ui.home, href: homePath(lang) }, { label: c.navLabel }]}
            />

            <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
              {/* Вступление — на мобильном идёт первым */}
              <div className="lg:col-start-1 lg:row-start-1">
                <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/5 px-4 py-1.5 text-sm text-primary">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                  {c.kicker}
                </p>

                <h1 className="mb-5 text-3xl font-semibold leading-tight text-foreground sm:text-4xl md:text-5xl">
                  {c.h1}
                </h1>

                <p className="text-lg leading-relaxed text-muted-foreground">{c.lead}</p>
              </div>

              {/* Форма: на мобильном сразу под вступлением, на десктопе — справа */}
              <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-24 lg:self-start">
                <AuditForm lang={lang} />
              </div>

              {/* Детали — под вступлением на десктопе, после формы на мобильном */}
              <div className="lg:col-start-1 lg:row-start-2">
                <section className="mb-10" aria-labelledby="audit-what">
                  <h2 id="audit-what" className="mb-4 text-xl font-semibold text-foreground md:text-2xl">
                    {c.whatTitle}
                  </h2>
                  <ul className="space-y-3">
                    {c.whatItems.map((item) => (
                      <li key={item} className="flex gap-3 leading-relaxed text-muted-foreground">
                        <Check className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="mb-10" aria-labelledby="audit-how">
                  <h2 id="audit-how" className="mb-4 text-xl font-semibold text-foreground md:text-2xl">
                    {c.howTitle}
                  </h2>
                  <ol className="space-y-4">
                    {c.howSteps.map((step, index) => (
                      <li key={step.title} className="flex gap-4">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-sm font-medium text-muted-foreground">
                          {index + 1}
                        </span>
                        <span>
                          <span className="block font-medium text-foreground">{step.title}</span>
                          <span className="block leading-relaxed text-muted-foreground">{step.text}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="mb-10" aria-labelledby="audit-who">
                  <h2 id="audit-who" className="mb-4 text-xl font-semibold text-foreground md:text-2xl">
                    {c.whoTitle}
                  </h2>
                  <ul className="space-y-2">
                    {c.whoItems.map((item) => (
                      <li key={item} className="flex gap-3 leading-relaxed text-muted-foreground">
                        <Check className="mt-1 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section aria-labelledby="audit-not">
                  <h2 id="audit-not" className="mb-4 text-xl font-semibold text-foreground md:text-2xl">
                    {c.notTitle}
                  </h2>
                  <ul className="space-y-2">
                    {c.notItems.map((item) => (
                      <li key={item} className="flex gap-3 leading-relaxed text-muted-foreground">
                        <X className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            </div>

            <section className="mt-16 border-t border-border pt-12" aria-labelledby="audit-faq">
              <h2 id="audit-faq" className="mb-8 text-2xl font-semibold text-foreground md:text-3xl">
                {c.faqTitle}
              </h2>
              <div className="grid gap-6 md:grid-cols-2">
                {c.faq.map((item) => (
                  <div key={item.q}>
                    <h3 className="mb-2 font-medium text-foreground">{item.q}</h3>
                    <p className="leading-relaxed text-muted-foreground">{item.a}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="mt-14 rounded-2xl bg-neutral-950 px-6 py-10 text-center md:px-10">
              <h2 className="mb-3 text-2xl font-semibold text-white md:text-3xl">{c.finalTitle}</h2>
              <p className="mx-auto mb-6 max-w-2xl text-neutral-400">{c.finalText}</p>
              <a
                href="#audit-site"
                className="inline-flex h-12 items-center justify-center rounded-lg bg-primary px-8 text-base font-medium text-primary-foreground transition-opacity hover:opacity-90"
              >
                {c.finalCta}
              </a>
            </section>
          </div>
        </main>

        <JsonLd id="audit-faq-jsonld" data={faqJsonLd} />
        <Footer />
      </div>
    </LangLayout>
  );
};

export default AuditPage;

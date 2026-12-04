import React from 'react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { SEO } from '@/components/SEO/SEO';
import PageBreadcrumbs from '@/components/SEO/PageBreadcrumbs';
import LangLayout from '@/components/LangLayout';
import { UI } from '@/data/ui-copy';
import { PRIVACY } from '@/data/privacy';
import { EMAIL, PHONE_HREF, PHONE_DISPLAY, TELEGRAM } from '@/lib/contacts';
import {
  LANGS,
  homePath,
  privacyPath,
  type Lang,
} from '@/lib/i18n-routes';

const PrivacyPage = ({ lang }: { lang: Lang }) => {
  const ui = UI[lang];
  const copy = PRIVACY[lang];
  const altPaths = Object.fromEntries(
    LANGS.map((l) => [l, privacyPath(l)]),
  ) as Record<Lang, string>;

  return (
    <LangLayout lang={lang} altPaths={altPaths}>
      <div className="min-h-screen">
        <SEO
          title={copy.metaTitle}
          description={copy.metaDescription}
          canonical={altPaths[lang]}
          altPaths={altPaths}
        />
        <Navbar />

        <main className="px-4 pb-16 pt-28 md:pt-32">
          <div className="container mx-auto max-w-3xl">
            <PageBreadcrumbs
              items={[
                { label: ui.home, href: homePath(lang) },
                { label: copy.title },
              ]}
            />

            <h1 className="mb-3 text-3xl font-semibold leading-tight sm:text-4xl">
              {copy.title}
            </h1>
            <p className="mb-8 text-sm text-muted-foreground">{copy.updated}</p>

            <p className="mb-10 text-lg leading-relaxed text-muted-foreground">{copy.intro}</p>

            <div className="space-y-10">
              {copy.sections.map((section) => (
                <section key={section.heading}>
                  <h2 className="mb-3 text-xl font-semibold text-foreground md:text-2xl">
                    {section.heading}
                  </h2>

                  {(() => {
                    const paragraphs = section.paragraphs?.map((paragraph) => (
                      <p key={paragraph} className="mb-3 leading-relaxed text-muted-foreground">
                        {paragraph}
                      </p>
                    ));

                    const list = section.list && (
                      <ul className="mt-3 space-y-2">
                        {section.list.map((item) => (
                          <li
                            key={item}
                            className="flex gap-3 leading-relaxed text-muted-foreground"
                          >
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    );

                    return section.listFirst ? (
                      <>
                        {list}
                        <div className="mt-3">{paragraphs}</div>
                      </>
                    ) : (
                      <>
                        {paragraphs}
                        {list}
                      </>
                    );
                  })()}
                </section>
              ))}
            </div>

            <section className="mt-12 rounded-lg border border-border bg-muted/40 p-6">
              <h2 className="mb-3 text-lg font-semibold">{copy.sections[0].heading}</h2>
              <p className="mb-2 text-sm text-muted-foreground">
                <a href={`mailto:${EMAIL}`} className="text-foreground underline underline-offset-4 hover:text-primary">
                  {EMAIL}
                </a>
              </p>
              <p className="mb-2 text-sm text-muted-foreground">
                <a href={PHONE_HREF} className="text-foreground underline underline-offset-4 hover:text-primary">
                  {PHONE_DISPLAY}
                </a>
              </p>
              <p className="text-sm text-muted-foreground">
                <a
                  href={TELEGRAM}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground underline underline-offset-4 hover:text-primary"
                >
                  Telegram
                </a>
              </p>
            </section>
          </div>
        </main>

        <Footer />
      </div>
    </LangLayout>
  );
};

export default PrivacyPage;

import { describe, it, expect } from 'vitest';
import {
  LANGS,
  DEFAULT_LANG,
  HREFLANG,
  OG_LOCALE,
  SEGMENTS,
  isLang,
  homePath,
  pricingPath,
  contactPath,
  privacyPath,
  auditPath,
  servicePath,
  casePath,
  langFromPath,
} from './i18n-routes';

describe('i18n-routes: конфігурація мов', () => {
  it('підтримує рівно три мови з uk за замовчуванням', () => {
    expect([...LANGS]).toEqual(['uk', 'en', 'pl']);
    expect(DEFAULT_LANG).toBe('uk');
  });

  it('має hreflang і og:locale для кожної мови', () => {
    for (const lang of LANGS) {
      expect(HREFLANG[lang]).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
      expect(OG_LOCALE[lang]).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
    }
  });

  it('не має порожніх або дубльованих slug-ів у межах однієї мови', () => {
    for (const lang of LANGS) {
      const slugs = Object.values(SEGMENTS).map((perLang) => perLang[lang]);
      for (const slug of slugs) expect(slug.length).toBeGreaterThan(0);
      expect(new Set(slugs).size).toBe(slugs.length);
    }
  });
});

describe('i18n-routes: побудова шляхів', () => {
  it('будує домашній шлях з префіксом мови', () => {
    expect(homePath('uk')).toBe('/uk');
    expect(homePath('en')).toBe('/en');
    expect(homePath('pl')).toBe('/pl');
  });

  it('використовує локалізовані slug-и сторінок', () => {
    expect(pricingPath('uk')).toBe('/uk/tsiny');
    expect(pricingPath('en')).toBe('/en/pricing');
    expect(pricingPath('pl')).toBe('/pl/cennik');

    expect(contactPath('uk')).toBe('/uk/kontakty');
    expect(contactPath('pl')).toBe('/pl/kontakt');

    expect(privacyPath('en')).toBe('/en/privacy');
    expect(auditPath('uk')).toBe('/uk/audyt-saitu');
  });

  it('додає slug послуги або кейсу як окремий сегмент', () => {
    expect(servicePath('uk', 'seo-prosuvannya')).toBe('/uk/poslugy/seo-prosuvannya');
    expect(servicePath('pl', 'google-ads')).toBe('/pl/uslugi/google-ads');
    expect(casePath('en', 'spotless-pro')).toBe('/en/cases/spotless-pro');
  });

  it('ніколи не повертає подвійний слеш', () => {
    for (const lang of LANGS) {
      for (const path of [
        homePath(lang),
        pricingPath(lang),
        contactPath(lang),
        privacyPath(lang),
        auditPath(lang),
        servicePath(lang, 'x'),
        casePath(lang, 'x'),
      ]) {
        expect(path.startsWith('/')).toBe(true);
        expect(path.includes('//')).toBe(false);
      }
    }
  });
});

describe('i18n-routes: розбір шляху', () => {
  it('isLang приймає лише відомі мови', () => {
    expect(isLang('uk')).toBe(true);
    expect(isLang('en')).toBe(true);
    expect(isLang('pl')).toBe(true);
    expect(isLang('de')).toBe(false);
    expect(isLang('')).toBe(false);
    expect(isLang(undefined)).toBe(false);
  });

  it('визначає мову з pathname', () => {
    expect(langFromPath('/uk/poslugy/seo')).toBe('uk');
    expect(langFromPath('/en/services/seo')).toBe('en');
    expect(langFromPath('/pl')).toBe('pl');
    expect(langFromPath('/')).toBeNull();
    expect(langFromPath('/de/services')).toBeNull();
    expect(langFromPath('/uk/')).toBe('uk');
  });
});

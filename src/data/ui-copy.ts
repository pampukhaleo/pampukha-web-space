import type { Lang } from '@/lib/i18n-routes';

export const UI: Record<
  Lang,
  {
    home: string;
    services: string;
    cases: string;
    pricing: string;
    contact: string;
    allServices: string;
    relatedCases: string;
    viewCase: string;
    visitSite: string;
    orderService: string;
    priceFrom: string;
    timeline: string;
    faqTitle: string;
    task: string;
    solution: string;
    result: string;
    whatWasDone: string;
    country: string;
    year: string;
    nextCase: string;
    stats: { value: string; label: string }[];
    heroBadge: string;
    servicesTitle: string;
    servicesLead: string;
    pricingTeaserTitle: string;
    pricingTeaserLead: string;
    seeAllPricing: string;
    contactTitle: string;
    contactLead: string;
    popular: string;
    quickPreview: string;
    featuredCase: string;
    prevCase: string;
    nextCaseNav: string;
  }
> = {
  uk: {
    home: 'Головна',
    services: 'Послуги',
    cases: 'Кейси',
    pricing: 'Ціни',
    contact: 'Контакти',
    allServices: 'Усі послуги',
    relatedCases: 'Приклади робіт',
    viewCase: 'Дивитись кейс',
    visitSite: 'Відкрити сайт',
    orderService: 'Замовити консультацію',
    priceFrom: 'Ціна',
    timeline: 'Термін',
    faqTitle: 'Часті питання',
    task: 'Завдання',
    solution: 'Рішення',
    result: 'Результат',
    whatWasDone: 'Що зроблено',
    country: 'Країна',
    year: 'Рік',
    nextCase: 'Наступний кейс',
    stats: [
      { value: '$500', label: 'стартова ціна' },
      { value: '10 днів', label: 'запуск лендінгу' },
      { value: '6', label: 'країн у портфоліо' },
      { value: '30 днів', label: 'підтримки після запуску' },
    ],
    heroBadge: 'Сайт + SEO + реклама',
    servicesTitle: 'Послуги',
    servicesLead: 'Оберіть напрям — на кожній сторінці описано, що входить, скільки коштує і скільки триває.',
    pricingTeaserTitle: 'Прозорі ціни',
    pricingTeaserLead: 'Два пакети під різні завдання плюс додаткові послуги. Без прихованих доплат.',
    seeAllPricing: 'Детальні ціни',
    contactTitle: 'Залишити заявку',
    contactLead: 'Розкажіть коротко про завдання — повернусь із пропозицією. Перша консультація безкоштовна.',
    popular: 'Найчастіше обирають',
    quickPreview: 'Швидкий перегляд',
    featuredCase: 'Обраний кейс',
    prevCase: 'Попередній проєкт',
    nextCaseNav: 'Наступний проєкт',
  },
  en: {
    home: 'Home',
    services: 'Services',
    cases: 'Case studies',
    pricing: 'Pricing',
    contact: 'Contact',
    allServices: 'All services',
    relatedCases: 'Related work',
    viewCase: 'View case study',
    visitSite: 'Open the site',
    orderService: 'Book a call',
    priceFrom: 'Price',
    timeline: 'Timeline',
    faqTitle: 'Frequently asked questions',
    task: 'The task',
    solution: 'The solution',
    result: 'The result',
    whatWasDone: 'What was built',
    country: 'Country',
    year: 'Year',
    nextCase: 'Next case study',
    stats: [
      { value: '$500', label: 'starting price' },
      { value: '10 days', label: 'to launch a landing page' },
      { value: '6', label: 'countries in the portfolio' },
      { value: '30 days', label: 'of support after launch' },
    ],
    heroBadge: 'Website + SEO + ads',
    servicesTitle: 'Services',
    servicesLead: 'Pick a direction — each page explains what is included, what it costs and how long it takes.',
    pricingTeaserTitle: 'Transparent pricing',
    pricingTeaserLead: 'Two packages for different goals, plus extra services. No hidden extras.',
    seeAllPricing: 'See full pricing',
    contactTitle: 'Send a request',
    contactLead: 'Tell me briefly about your task and I will come back with a proposal. The first call is free.',
    popular: 'Most chosen',
    quickPreview: 'Quick preview',
    featuredCase: 'Featured case',
    prevCase: 'Previous project',
    nextCaseNav: 'Next project',
  },
  pl: {
    home: 'Strona główna',
    services: 'Usługi',
    cases: 'Realizacje',
    pricing: 'Cennik',
    contact: 'Kontakt',
    allServices: 'Wszystkie usługi',
    relatedCases: 'Podobne realizacje',
    viewCase: 'Zobacz realizację',
    visitSite: 'Otwórz stronę',
    orderService: 'Umów rozmowę',
    priceFrom: 'Cena',
    timeline: 'Termin',
    faqTitle: 'Częste pytania',
    task: 'Zadanie',
    solution: 'Rozwiązanie',
    result: 'Efekt',
    whatWasDone: 'Co powstało',
    country: 'Kraj',
    year: 'Rok',
    nextCase: 'Następna realizacja',
    stats: [
      { value: '$500', label: 'cena startowa' },
      { value: '10 dni', label: 'start landingu' },
      { value: '6', label: 'krajów w portfolio' },
      { value: '30 dni', label: 'wsparcia po starcie' },
    ],
    heroBadge: 'Strona + SEO + reklama',
    servicesTitle: 'Usługi',
    servicesLead: 'Wybierz kierunek — na każdej podstronie jest zakres, cena i termin.',
    pricingTeaserTitle: 'Przejrzysty cennik',
    pricingTeaserLead: 'Dwa pakiety pod różne cele oraz usługi dodatkowe. Bez ukrytych dopłat.',
    seeAllPricing: 'Pełny cennik',
    contactTitle: 'Wyślij zapytanie',
    contactLead: 'Opisz krótko zadanie — wrócę z propozycją. Pierwsza rozmowa jest bezpłatna.',
    popular: 'Najczęściej wybierane',
    quickPreview: 'Szybki podgląd',
    featuredCase: 'Wyróżniona realizacja',
    prevCase: 'Poprzedni projekt',
    nextCaseNav: 'Następny projekt',
  },
};

import type { Lang } from '@/lib/i18n-routes';

export interface AuditCopy {
  navLabel: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  lead: string;
  formTitle: string;
  formNote: string;
  siteLabel: string;
  sitePlaceholder: string;
  nameLabel: string;
  namePlaceholder: string;
  contactLabel: string;
  contactPlaceholder: string;
  contactHint: string;
  noteLabel: string;
  notePlaceholder: string;
  submit: string;
  submitting: string;
  success: string;
  successNote: string;
  errorParse: string;
  errorRate: string;
  errorGeneric: string;
  kicker: string;
  whatTitle: string;
  whatItems: string[];
  howTitle: string;
  howSteps: { title: string; text: string }[];
  whoTitle: string;
  whoItems: string[];
  notTitle: string;
  notItems: string[];
  faqTitle: string;
  faq: { q: string; a: string }[];
  finalTitle: string;
  finalText: string;
  finalCta: string;
}

export const AUDIT: Record<Lang, AuditCopy> = {
  uk: {
    navLabel: 'Безкоштовний розбір сайту',
    metaTitle: 'Безкоштовний розбір сайту — Leonforge',
    metaDescription:
      'Подивлюсь ваш сайт і запишу 15-хвилинне відео з конкретними правками: чому не приходять заявки і що виправити першим. Безкоштовно.',
    kicker: 'Безкоштовно · без зобов’язань',
    h1: 'Безкоштовний розбір вашого сайту',
    lead:
      'Подивлюсь сайт очима покупця і запишу 15-хвилинне відео: що заважає отримувати заявки і що виправити в першу чергу. Безкоштовно, без зобов’язань.',
    formTitle: 'Отримати розбір',
    formNote: 'Відповідаю протягом робочого дня. Відео надішлю на вказаний контакт.',
    siteLabel: 'Адреса сайту',
    sitePlaceholder: 'example.com або посилання',
    nameLabel: 'Ваше ім’я',
    namePlaceholder: 'Як до вас звертатися',
    contactLabel: 'Телефон або Telegram',
    contactPlaceholder: '+380… або @nickname',
    contactHint: 'Куди надіслати відео',
    noteLabel: 'Що турбує (не обов’язково)',
    notePlaceholder: 'Наприклад: є сайт, але заявок майже немає',
    submit: 'Отримати розбір',
    submitting: 'Надсилаю…',
    success: 'Заявку прийнято',
    successNote:
      'Подивлюсь сайт і надішлю відео на вказаний контакт протягом 1–2 робочих днів.',
    errorParse: 'Не вдалося надіслати через символи в тексті. Напишіть у Telegram — відповім швидко.',
    errorRate: 'Забагато спроб поспіль. Спробуйте за хвилину або напишіть у Telegram.',
    errorGeneric: 'Не вдалося надіслати. Спробуйте ще раз або напишіть у Telegram.',
    whatTitle: 'Що я перевірю',
    whatItems: [
      'Швидкість і мобільну версію — скільки секунд чекає людина і чи зручно з телефона.',
      'Перший екран — чи зрозуміло за 5 секунд, що ви продаєте і за скільки.',
      'Шлях до заявки — форма, телефон, месенджер: де саме люди відвалюються.',
      'Базове SEO — заголовки, структура, чи індексується сайт у Google.',
      'Довіру — ціни, приклади робіт, контакти, ознаки реальної компанії.',
    ],
    howTitle: 'Як це працює',
    howSteps: [
      {
        title: 'Залишаєте адресу',
        text: 'Дві хвилини: адреса сайту і контакт, куди надіслати відповідь.',
      },
      {
        title: 'Я записую відео',
        text: 'Проходжу сайтом, показую проблемні місця й кажу, що робити. 1–2 робочі дні.',
      },
      {
        title: 'Вирішуєте ви',
        text: 'Можете виправити самі або замовити в мене. Без тиску й нав’язування.',
      },
    ],
    whoTitle: 'Кому підійде',
    whoItems: [
      'У вас є сайт, але заявок майже немає.',
      'Сайт є, але його незручно показувати клієнтам.',
      'Плануєте рекламу і не хочете, щоб бюджет зливався на слабкій сторінці.',
    ],
    notTitle: 'Чого тут не буде',
    notItems: [
      'Продажу в лоб і дзвінків «нагадати про себе».',
      'Аудиту на 40 сторінок, який ніхто не читає.',
      'Розсилок і передачі вашого контакту третім особам.',
    ],
    faqTitle: 'Часті питання',
    faq: [
      {
        q: 'Це справді безкоштовно?',
        a: 'Так. Розбір сайту й відео — безкоштовні. Ви нічого не платите і не зобов’язані замовляти розробку.',
      },
      {
        q: 'Скільки чекати відповідь?',
        a: 'Зазвичай 1–2 робочі дні. Якщо заявок багато — попереджу про термін у відповіді.',
      },
      {
        q: 'А якщо сайту ще немає?',
        a: 'Напишіть у Telegram — підкажу, з чого почати і скільки це коштує, без відео-розбору.',
      },
      {
        q: 'Ви будете щось мені продавати?',
        a: 'Після відео ви можете замовити виправлення або розробку — але тільки якщо захочете самі. Розбір від цього не залежить.',
      },
    ],
    finalTitle: 'Хочете побачити свій сайт очима покупця?',
    finalText: 'Залиште адресу — повернусь із відео протягом 1–2 робочих днів.',
    finalCta: 'Отримати розбір',
  },

  en: {
    navLabel: 'Free website review',
    metaTitle: 'Free website review — Leonforge',
    metaDescription:
      'I will review your website and record a 15-minute video with concrete fixes: why enquiries are not coming and what to fix first. Free.',
    kicker: 'Free · no obligation',
    h1: 'A free review of your website',
    lead:
      'I will look at your site through a buyer’s eyes and record a 15-minute video: what stops it from generating enquiries and what to fix first. Free, no strings attached.',
    formTitle: 'Get the review',
    formNote: 'I reply within one business day. The video goes to the contact you provide.',
    siteLabel: 'Website address',
    sitePlaceholder: 'example.com or a link',
    nameLabel: 'Your name',
    namePlaceholder: 'How should I address you',
    contactLabel: 'Phone or Telegram',
    contactPlaceholder: '+44… or @nickname',
    contactHint: 'Where to send the video',
    noteLabel: 'What bothers you (optional)',
    notePlaceholder: 'For example: the site exists but brings almost no enquiries',
    submit: 'Get the review',
    submitting: 'Sending…',
    success: 'Request received',
    successNote: 'I will look at the site and send the video to your contact within 1–2 business days.',
    errorParse: 'Could not send because of special characters. Message me on Telegram instead.',
    errorRate: 'Too many attempts. Try again in a minute or message me on Telegram.',
    errorGeneric: 'Could not send. Please try again or message me on Telegram.',
    whatTitle: 'What I check',
    whatItems: [
      'Speed and mobile version — how long a visitor waits and how usable it is on a phone.',
      'The first screen — can a person tell in 5 seconds what you sell and for how much.',
      'The path to an enquiry — form, phone, messenger: exactly where people drop off.',
      'Basic SEO — titles, structure, whether Google can index the site.',
      'Trust — prices, examples of work, contacts, signs of a real company.',
    ],
    howTitle: 'How it works',
    howSteps: [
      { title: 'You send the address', text: 'Two minutes: the site address and where to reply.' },
      { title: 'I record the video', text: 'I walk through the site, point at the problems and say what to do. 1–2 business days.' },
      { title: 'You decide', text: 'Fix it yourself or hire me. No pressure, no upselling.' },
    ],
    whoTitle: 'Who it is for',
    whoItems: [
      'You have a website but almost no enquiries.',
      'The site exists but you are embarrassed to show it to clients.',
      'You are planning ads and do not want the budget burned on a weak page.',
    ],
    notTitle: 'What you will not get',
    notItems: [
      'Hard selling and “just checking in” calls.',
      'A 40-page audit nobody reads.',
      'Newsletters, or your contact shared with third parties.',
    ],
    faqTitle: 'FAQ',
    faq: [
      { q: 'Is it really free?', a: 'Yes. The review and the video are free. You pay nothing and are not obliged to order anything.' },
      { q: 'How long does it take?', a: 'Usually 1–2 business days. If the queue is long, I will tell you the timing upfront.' },
      { q: 'What if I do not have a site yet?', a: 'Message me on Telegram — I will tell you where to start and what it costs, without a video review.' },
      { q: 'Will you try to sell me something?', a: 'After the video you may order fixes or a new site, but only if you want to. The review does not depend on it.' },
    ],
    finalTitle: 'Want to see your website through a buyer’s eyes?',
    finalText: 'Leave the address and I will come back with a video within 1–2 business days.',
    finalCta: 'Get the review',
  },

  pl: {
    navLabel: 'Bezpłatny przegląd strony',
    metaTitle: 'Bezpłatny przegląd strony — Leonforge',
    metaDescription:
      'Przejrzę Twoją stronę i nagraję 15-minutowe wideo z konkretnymi poprawkami: dlaczego nie ma zapytań i co naprawić najpierw. Bezpłatnie.',
    kicker: 'Bezpłatnie · bez zobowiązań',
    h1: 'Bezpłatny przegląd Twojej strony',
    lead:
      'Popatrzę na stronę oczami klienta i nagraję 15-minutowe wideo: co blokuje zapytania i co poprawić najpierw. Bezpłatnie, bez zobowiązań.',
    formTitle: 'Otrzymaj przegląd',
    formNote: 'Odpowiadam w ciągu jednego dnia roboczego. Wideo wyślę na podany kontakt.',
    siteLabel: 'Adres strony',
    sitePlaceholder: 'example.pl lub link',
    nameLabel: 'Twoje imię',
    namePlaceholder: 'Jak się do Ciebie zwracać',
    contactLabel: 'Telefon lub Telegram',
    contactPlaceholder: '+48… lub @nickname',
    contactHint: 'Dokąd wysłać wideo',
    noteLabel: 'Co Cię niepokoi (opcjonalnie)',
    notePlaceholder: 'Na przykład: strona jest, ale zapytań prawie nie ma',
    submit: 'Otrzymaj przegląd',
    submitting: 'Wysyłanie…',
    success: 'Zgłoszenie przyjęte',
    successNote: 'Przejrzę stronę i wyślę wideo na podany kontakt w ciągu 1–2 dni roboczych.',
    errorParse: 'Nie udało się wysłać z powodu znaków specjalnych. Napisz na Telegramie.',
    errorRate: 'Zbyt wiele prób. Spróbuj za minutę albo napisz na Telegramie.',
    errorGeneric: 'Nie udało się wysłać. Spróbuj ponownie lub napisz na Telegramie.',
    whatTitle: 'Co sprawdzam',
    whatItems: [
      'Szybkość i wersję mobilną — ile czeka odwiedzający i czy wygodnie się korzysta z telefonu.',
      'Pierwszy ekran — czy w 5 sekund wiadomo, co sprzedajesz i za ile.',
      'Drogę do zapytania — formularz, telefon, messenger: gdzie dokładnie ludzie odpadają.',
      'Podstawy SEO — tytuły, strukturę, czy Google indeksuje stronę.',
      'Zaufanie — ceny, przykłady realizacji, kontakty, oznaki realnej firmy.',
    ],
    howTitle: 'Jak to działa',
    howSteps: [
      { title: 'Podajesz adres', text: 'Dwie minuty: adres strony i kontakt do odpowiedzi.' },
      { title: 'Nagrywam wideo', text: 'Przechodzę przez stronę, pokazuję problemy i mówię, co zrobić. 1–2 dni robocze.' },
      { title: 'Decydujesz Ty', text: 'Możesz poprawić samodzielnie albo zlecić mi. Bez presji.' },
    ],
    whoTitle: 'Dla kogo',
    whoItems: [
      'Masz stronę, ale prawie nie ma zapytań.',
      'Strona istnieje, ale wstyd pokazać ją klientom.',
      'Planujesz reklamę i nie chcesz przepalić budżetu na słabej stronie.',
    ],
    notTitle: 'Czego tu nie będzie',
    notItems: [
      'Sprzedaży na siłę i telefonów „przypominających o sobie”.',
      'Audytu na 40 stron, którego nikt nie czyta.',
      'Newsletterów i przekazywania Twojego kontaktu osobom trzecim.',
    ],
    faqTitle: 'Częste pytania',
    faq: [
      { q: 'Czy to naprawdę bezpłatne?', a: 'Tak. Przegląd i wideo są bezpłatne. Nic nie płacisz i nie musisz niczego zamawiać.' },
      { q: 'Ile trzeba czekać?', a: 'Zwykle 1–2 dni robocze. Jeśli kolejka jest długa, od razu podam termin.' },
      { q: 'A jeśli nie mam jeszcze strony?', a: 'Napisz na Telegramie — powiem, od czego zacząć i ile to kosztuje, bez wideo.' },
      { q: 'Będziesz mi coś sprzedawać?', a: 'Po wideo możesz zamówić poprawki lub nową stronę, ale tylko jeśli zechcesz. Przegląd tego nie wymaga.' },
    ],
    finalTitle: 'Chcesz zobaczyć swoją stronę oczami klienta?',
    finalText: 'Zostaw adres — wrócę z wideo w ciągu 1–2 dni roboczych.',
    finalCta: 'Otrzymaj przegląd',
  },
};

import type { Lang } from '@/lib/i18n-routes';

export interface PrivacySection {
  heading: string;
  paragraphs?: string[];
  list?: string[];
  /** Render the list before the paragraphs (used when the text summarises the list). */
  listFirst?: boolean;
}

export interface PrivacyContent {
  title: string;
  updated: string;
  intro: string;
  sections: PrivacySection[];
  metaTitle: string;
  metaDescription: string;
}

const UA_CONTACT = 'leonforge.com@gmail.com';
const UA_PHONE = '+380 93 207 28 93';

export const PRIVACY: Record<Lang, PrivacyContent> = {
  uk: {
    metaTitle: 'Політика конфіденційності — Leonforge',
    metaDescription:
      'Які персональні дані збирає сайт leonforge.com, з якою метою, кому передаються, скільки зберігаються і як відкликати згоду.',
    title: 'Політика конфіденційності',
    updated: 'Останнє оновлення: 3 грудня 2026 року',
    intro:
      'Ця політика пояснює, які дані збирає сайт leonforge.com, навіщо вони потрібні, кому передаються і як ви можете ними керувати. Ми намагалися написати її людською мовою, без юридичного туману.',
    sections: [
      {
        heading: '1. Хто обробляє ваші дані',
        paragraphs: [
          'Володілець сайту та розпорядник персональних даних — Leonforge, фізична особа Пампуха Леонід (далі — «ми»).',
          `Зв’язатися з нами щодо будь-яких питань про дані: ${UA_CONTACT} або ${UA_PHONE}.`,
        ],
      },
      {
        heading: '2. Які дані ми збираємо',
        paragraphs: ['Ми збираємо лише те, що ви самі залишаєте або що потрібно для роботи сайту:'],
        list: [
          'Дані з форми заявки: ім’я, email, номер телефону та текст повідомлення.',
          'Технічні дані: IP-адреса, тип пристрою й браузера, сторінки, які ви відкривали, і джерело переходу.',
          'Дані аналітики: знеособлена статистика відвідувань (Google Analytics 4).',
          'Дані рекламних систем: інформація про те, що ви перейшли за рекламним посиланням (Google Ads, Meta Pixel).',
        ],
      },
      {
        heading: '3. Навіщо ми їх використовуємо',
        list: [
          'Щоб відповісти на вашу заявку, підготувати пропозицію й обговорити проєкт.',
          'Щоб укласти та виконати договір на розробку сайту.',
          'Щоб розуміти, які сторінки корисні, і покращувати сайт.',
          'Щоб оцінювати ефективність реклами (без профілювання, що створює юридичні наслідки для вас).',
        ],
        paragraphs: [
          'Правові підстави обробки: ваша згода (коли ви надсилаєте форму або погоджуєтесь на cookies), виконання договору та наш законний інтерес у покращенні сайту.',
        ],
        listFirst: true,
      },
      {
        heading: '4. Кому передаються дані',
        paragraphs: [
          'Ми не продаємо і не передаємо ваші дані третім особам для їхніх маркетингових цілей. Дані обробляють лише постачальники послуг, потрібні для роботи сайту:',
        ],
        list: [
          'Supabase — обробка та зберігання заявок із форми (сервери в ЄС).',
          'Telegram — доставка повідомлення про заявку нам.',
          'Google (Analytics 4, Ads) — аналітика та оцінка реклами.',
          'Meta (Facebook, Instagram Pixel) — оцінка реклами, лише після вашої згоди.',
          'Cloudflare — хостинг, доставка сайту і захист від атак.',
        ],
      },
      {
        heading: '5. Cookies та аналітика',
        paragraphs: [
          'Технічні cookies не потрібні: мова інтерфейсу й ваше рішення щодо згоди зберігаються локально у вашому браузері (localStorage) і не передаються нам.',
          'Аналітичні та рекламні інструменти (Google Analytics, Google Ads, Meta Pixel) вмикаються лише після вашої згоди в банері. Якщо ви відмовитесь, ми не встановлюємо рекламні cookies — сайт працюватиме так само.',
          'Згоду можна відкликати в будь-який момент: очистіть дані сайту в налаштуваннях браузера — банер з’явиться знову.',
        ],
      },
      {
        heading: '6. Скільки ми зберігаємо дані',
        list: [
          'Заявки з форми — до 24 місяців після останнього контакту, якщо ми не почали співпрацю.',
          'Дані про виконаний проєкт — протягом строку, потрібного для гарантійного та бухгалтерського обліку.',
          'Аналітичні дані — до 14 місяців (стандартний строк зберігання Google Analytics 4).',
        ],
      },
      {
        heading: '7. Ваші права',
        paragraphs: ['Ви маєте право:'],
        list: [
          'дізнатися, які ваші дані ми обробляємо, і отримати їхню копію;',
          'виправити неточні дані;',
          'вимагати видалення даних («право бути забутим»);',
          'обмежити обробку або заперечити проти неї;',
          'отримати дані в машиночитаному форматі (перенесення);',
          'відкликати згоду в будь-який момент;',
          'подати скаргу до наглядового органу: в Україні — Уповноважений Верховної Ради з прав людини, у Польщі — UODO, в інших країнах ЄС — місцевий орган захисту даних.',
        ],
      },
      {
        heading: '8. Безпека',
        paragraphs: [
          'Сайт працює через HTTPS, доступ до заявок має лише власник сайту, а дані передаються через захищені сервіси. Ми не зберігаємо дані банківських карток — оплата відбувається поза сайтом.',
        ],
      },
      {
        heading: '9. Діти',
        paragraphs: [
          'Сайт не призначений для осіб до 16 років, і ми свідомо не збираємо їхні дані. Якщо такі дані потрапили до нас, ми видалимо їх на перший запит.',
        ],
      },
      {
        heading: '10. Зміни до політики',
        paragraphs: [
          'Ми можемо оновлювати цю політику. Дата останнього оновлення завжди вказана вгорі сторінки. Суттєві зміни ми позначаємо на цій сторінці.',
        ],
      },
      {
        heading: '11. Контакти',
        paragraphs: [
          `З будь-якого питання щодо ваших даних напишіть на ${UA_CONTACT} або зателефонуйте ${UA_PHONE}. Відповідаємо протягом 30 днів, зазвичай — значно швидше.`,
        ],
      },
    ],
  },

  en: {
    metaTitle: 'Privacy policy — Leonforge',
    metaDescription:
      'What personal data leonforge.com collects, why, who receives it, how long it is stored and how to withdraw your consent.',
    title: 'Privacy policy',
    updated: 'Last updated: 3 December 2026',
    intro:
      'This policy explains what data leonforge.com collects, why it is needed, who receives it and how you can control it. We tried to write it in plain language.',
    sections: [
      {
        heading: '1. Who processes your data',
        paragraphs: [
          'The website owner and data controller is Leonforge, represented by Leonid Pampukha (referred to below as “we”).',
          `For any data-related question contact us at ${UA_CONTACT} or ${UA_PHONE}.`,
        ],
      },
      {
        heading: '2. What data we collect',
        paragraphs: ['We only collect what you provide yourself or what the site needs to work:'],
        list: [
          'Contact form data: name, email, phone number and the text of your message.',
          'Technical data: IP address, device and browser type, pages visited and referral source.',
          'Analytics data: aggregated, non-identifying traffic statistics (Google Analytics 4).',
          'Advertising data: information that you arrived from an ad (Google Ads, Meta Pixel).',
        ],
      },
      {
        heading: '3. Why we use it',
        list: [
          'To reply to your enquiry, prepare a proposal and discuss the project.',
          'To conclude and perform a website development agreement.',
          'To understand which pages are useful and improve the site.',
          'To measure advertising performance (no profiling that produces legal effects for you).',
        ],
        paragraphs: [
          'Legal bases: your consent (when you submit the form or accept cookies), performance of a contract, and our legitimate interest in improving the site.',
        ],
        listFirst: true,
      },
      {
        heading: '4. Who receives the data',
        paragraphs: [
          'We do not sell your data or share it with third parties for their own marketing. Data is processed only by service providers required to run the site:',
        ],
        list: [
          'Supabase — processing and storing form submissions (EU servers).',
          'Telegram — delivering the enquiry notification to us.',
          'Google (Analytics 4, Ads) — analytics and advertising measurement.',
          'Meta (Facebook, Instagram Pixel) — advertising measurement, only after your consent.',
          'Cloudflare — hosting, content delivery and attack protection.',
        ],
      },
      {
        heading: '5. Cookies and analytics',
        paragraphs: [
          'No cookies are required: the interface language and your consent choice are stored locally in your browser (localStorage) and are not sent to us.',
          'Analytics and advertising tools (Google Analytics, Google Ads, Meta Pixel) start only after you accept them in the banner. If you decline, no advertising cookies are set and the site works exactly the same.',
          'You can withdraw consent at any time by clearing this site’s data in your browser settings — the banner will appear again.',
        ],
      },
      {
        heading: '6. How long we keep data',
        list: [
          'Form enquiries — up to 24 months after the last contact, unless we start working together.',
          'Project data — for the period required for warranty and accounting records.',
          'Analytics data — up to 14 months (the Google Analytics 4 default retention).',
        ],
      },
      {
        heading: '7. Your rights',
        paragraphs: ['You have the right to:'],
        list: [
          'know what data of yours we process and receive a copy;',
          'correct inaccurate data;',
          'request erasure (“the right to be forgotten”);',
          'restrict or object to processing;',
          'receive your data in a machine-readable format (portability);',
          'withdraw consent at any time;',
          'lodge a complaint with a supervisory authority (your local data protection authority in the EU, UODO in Poland, or the Parliament Commissioner for Human Rights in Ukraine).',
        ],
      },
      {
        heading: '8. Security',
        paragraphs: [
          'The site runs over HTTPS, only the site owner has access to enquiries, and data is transferred through secure services. We never store card details — payment happens outside the site.',
        ],
      },
      {
        heading: '9. Children',
        paragraphs: [
          'The site is not intended for people under 16, and we do not knowingly collect their data. If such data reaches us, we will delete it on first request.',
        ],
      },
      {
        heading: '10. Changes to this policy',
        paragraphs: [
          'We may update this policy. The date of the last update is always shown at the top of the page. Material changes are highlighted on this page.',
        ],
      },
      {
        heading: '11. Contact',
        paragraphs: [
          `For any question about your data, email ${UA_CONTACT} or call ${UA_PHONE}. We reply within 30 days, usually much sooner.`,
        ],
      },
    ],
  },

  pl: {
    metaTitle: 'Polityka prywatności — Leonforge',
    metaDescription:
      'Jakie dane osobowe zbiera leonforge.com, w jakim celu, komu są przekazywane, jak długo są przechowywane i jak wycofać zgodę.',
    title: 'Polityka prywatności',
    updated: 'Ostatnia aktualizacja: 3 grudnia 2026',
    intro:
      'Ta polityka wyjaśnia, jakie dane zbiera leonforge.com, po co są potrzebne, komu są przekazywane i jak możesz nimi zarządzać. Staraliśmy się napisać ją prostym językiem.',
    sections: [
      {
        heading: '1. Kto przetwarza Twoje dane',
        paragraphs: [
          'Właścicielem strony i administratorem danych jest Leonforge, reprezentowany przez Leonida Pampukhę (dalej „my”).',
          `W sprawach dotyczących danych napisz na ${UA_CONTACT} lub zadzwoń ${UA_PHONE}.`,
        ],
      },
      {
        heading: '2. Jakie dane zbieramy',
        paragraphs: ['Zbieramy tylko to, co podajesz samodzielnie, oraz to, co jest potrzebne do działania strony:'],
        list: [
          'Dane z formularza: imię, e-mail, numer telefonu i treść wiadomości.',
          'Dane techniczne: adres IP, typ urządzenia i przeglądarki, odwiedzone podstrony i źródło przejścia.',
          'Dane analityczne: zagregowane statystyki ruchu (Google Analytics 4).',
          'Dane reklamowe: informacja, że przyszedłeś z reklamy (Google Ads, Meta Pixel).',
        ],
      },
      {
        heading: '3. W jakim celu',
        list: [
          'Aby odpowiedzieć na zapytanie, przygotować ofertę i omówić projekt.',
          'Aby zawrzeć i wykonać umowę na wykonanie strony.',
          'Aby wiedzieć, które podstrony są przydatne, i ulepszać stronę.',
          'Aby mierzyć skuteczność reklamy (bez profilowania wywołującego skutki prawne).',
        ],
        paragraphs: [
          'Podstawy prawne: Twoja zgoda (przy wysłaniu formularza lub akceptacji cookies), wykonanie umowy oraz nasz uzasadniony interes w ulepszaniu strony.',
        ],
        listFirst: true,
      },
      {
        heading: '4. Komu przekazujemy dane',
        paragraphs: [
          'Nie sprzedajemy danych i nie udostępniamy ich podmiotom trzecim do ich własnych celów marketingowych. Dane przetwarzają wyłącznie dostawcy potrzebni do działania strony:',
        ],
        list: [
          'Supabase — obsługa i przechowywanie zgłoszeń z formularza (serwery w UE).',
          'Telegram — dostarczenie powiadomienia o zgłoszeniu do nas.',
          'Google (Analytics 4, Ads) — analityka i pomiar reklam.',
          'Meta (Pixel Facebooka i Instagrama) — pomiar reklam, wyłącznie po Twojej zgodzie.',
          'Cloudflare — hosting, dostarczanie strony i ochrona przed atakami.',
        ],
      },
      {
        heading: '5. Cookies i analityka',
        paragraphs: [
          'Cookies techniczne nie są potrzebne: język interfejsu i Twoja decyzja o zgodzie są zapisywane lokalnie w przeglądarce (localStorage) i nie są do nas wysyłane.',
          'Narzędzia analityczne i reklamowe (Google Analytics, Google Ads, Meta Pixel) uruchamiają się dopiero po akceptacji w banerze. Jeśli odmówisz, nie ustawiamy cookies reklamowych, a strona działa identycznie.',
          'Zgodę możesz wycofać w każdej chwili, czyszcząc dane strony w ustawieniach przeglądarki — baner pojawi się ponownie.',
        ],
      },
      {
        heading: '6. Jak długo przechowujemy dane',
        list: [
          'Zgłoszenia z formularza — do 24 miesięcy od ostatniego kontaktu, jeśli nie rozpoczęliśmy współpracy.',
          'Dane projektu — przez okres wymagany do celów gwarancyjnych i księgowych.',
          'Dane analityczne — do 14 miesięcy (domyślny okres w Google Analytics 4).',
        ],
      },
      {
        heading: '7. Twoje prawa',
        paragraphs: ['Masz prawo do:'],
        list: [
          'wiedzy, jakie Twoje dane przetwarzamy, i otrzymania ich kopii;',
          'sprostowania nieprawidłowych danych;',
          'żądania usunięcia danych („prawo do bycia zapomnianym”);',
          'ograniczenia przetwarzania lub sprzeciwu wobec niego;',
          'otrzymania danych w formacie nadającym się do odczytu maszynowego (przenoszenie);',
          'wycofania zgody w każdej chwili;',
          'wniesienia skargi do organu nadzorczego (w Polsce — UODO, w innych krajach UE — miejscowy organ ochrony danych, w Ukrainie — Rzecznik Praw Obywatelskich Rady Najwyższej).',
        ],
      },
      {
        heading: '8. Bezpieczeństwo',
        paragraphs: [
          'Strona działa przez HTTPS, dostęp do zgłoszeń ma wyłącznie właściciel strony, a dane przesyłane są przez bezpieczne usługi. Nie przechowujemy danych kart płatniczych — płatność odbywa się poza stroną.',
        ],
      },
      {
        heading: '9. Dzieci',
        paragraphs: [
          'Strona nie jest przeznaczona dla osób poniżej 16 lat i nie zbieramy świadomie ich danych. Jeśli takie dane do nas trafią, usuniemy je na pierwsze żądanie.',
        ],
      },
      {
        heading: '10. Zmiany polityki',
        paragraphs: [
          'Możemy aktualizować tę politykę. Data ostatniej aktualizacji jest zawsze widoczna na górze strony. Istotne zmiany oznaczamy na tej podstronie.',
        ],
      },
      {
        heading: '11. Kontakt',
        paragraphs: [
          `W każdej sprawie dotyczącej danych napisz na ${UA_CONTACT} lub zadzwoń ${UA_PHONE}. Odpowiadamy w ciągu 30 dni, zwykle znacznie szybciej.`,
        ],
      },
    ],
  },
};

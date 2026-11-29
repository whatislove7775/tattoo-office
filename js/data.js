/* =========================================================================
   DATA — контент сайта.
   Всё редактируемое собрано здесь: мастера, работы, интерьер, архив, места.
   Картинок в репозитории нет: пока файла нет по указанному пути,
   подставляется сгенерированная заглушка (см. PLACEHOLDER ниже).
   ========================================================================= */
(function (global) {
  'use strict';

  /* Заглушки рисует js/placeholder.js — там же живут все варианты. */
  function placeholder(seed, label, kind) {
    return global.Placeholder.make(seed, label, kind);
  }

  /* --------------------------------- мастера ------------------------------ */
  /* Портфолио и черновики пока общие для всех резидентов: присланные работы
     не разделены по авторам. Когда появятся свои — задайте у мастера
     собственные portfolio / drafts вместо PORTFOLIO / DRAFTS. */
  function shots(prefix, n, capRu, capEn) {
    var out = [];
    for (var i = 1; i <= n; i++) {
      out.push({
        src: 'assets/works/' + prefix + '-' + i + '.png',
        cap: { ru: capRu + ' ' + i + '.png', en: capEn + ' ' + i + '.png' }
      });
    }
    return out;
  }

  var PORTFOLIO = shots('tattoo', 8, 'работа', 'work');
  var DRAFTS    = shots('draft',  7, 'эскиз',  'sketch');

  var MASTERS = [
    {
      id: 'zinaida',
      name: { ru: 'Зинаида Петровна', en: 'Zinaida Petrovna' },
      age: 21,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '2 года', en: '2 years' },
      bio: {
        ru: 'работает в стиле барокко. качественно, долго и с характером.',
        en: 'works in baroque. properly, slowly and with character.'
      },
      photo: 'assets/masters/master-1.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'mr-a',
      name: { ru: 'Mr.A', en: 'Mr.A' },
      age: 33,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '12 лет', en: '12 years' },
      bio: {
        ru: 'основатель офиса. орнаменты, блэкворк, всё, что режет глаз.',
        en: 'founder of the office. ornamental, blackwork, everything that cuts the eye.'
      },
      photo: 'assets/masters/master-2.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'sexova',
      name: { ru: 'Зинаида Сексова', en: 'Zinaida Sexova' },
      age: 24,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '4 года', en: '4 years' },
      bio: {
        ru: 'тонкие линии, шрифты, всё маленькое и злое.',
        en: 'fine line, lettering, everything small and mean.'
      },
      photo: 'assets/masters/master-3.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'kostya',
      name: { ru: 'Костя Офисный', en: 'Kostya Office' },
      age: 29,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '7 лет', en: '7 years' },
      bio: {
        ru: 'олдскул, традишнл, флэши по средам.',
        en: 'old school, traditional, flash days on wednesdays.'
      },
      photo: 'assets/masters/master-4.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'vera',
      name: { ru: 'Вера Никитична', en: 'Vera Nikitichna' },
      age: 26,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '5 лет', en: '5 years' },
      bio: {
        ru: 'реализм в сером, портреты животных и людей, которых уже нет.',
        en: 'black and grey realism, portraits of animals and people who are gone.'
      },
      photo: 'assets/masters/master-5.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'gleb',
      name: { ru: 'Глеб Факсов', en: 'Gleb Faxov' },
      age: 31,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '9 лет', en: '9 years' },
      bio: {
        ru: 'киберсигилизм, техно-орнамент, любит большие проекты.',
        en: 'cybersigilism, techno ornament, loves big projects.'
      },
      photo: 'assets/masters/master-6.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'nastya',
      name: { ru: 'Настя Скрепкина', en: 'Nastya Skrepkina' },
      age: 23,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '3 года', en: '3 years' },
      bio: {
        ru: 'акварель, ботаника, цвет. записывается на месяц вперёд.',
        en: 'watercolour, botanics, colour. booked a month ahead.'
      },
      photo: 'assets/masters/master-7.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'petr',
      name: { ru: 'Пётр Архивный', en: 'Petr Archive' },
      age: 38,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '15 лет', en: '15 years' },
      bio: {
        ru: 'японская традиция, рукава и спины. работает только по записи.',
        en: 'japanese traditional, sleeves and backpieces. by appointment only.'
      },
      photo: 'assets/masters/master-8.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'liza',
      name: { ru: 'Лиза Печатная', en: 'Liza Pechatnaya' },
      age: 25,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '6 лет', en: '6 years' },
      bio: {
        ru: 'графика, гравюра, всё чёрное и очень плотное.',
        en: 'graphics, engraving, everything black and very dense.'
      },
      photo: 'assets/masters/master-9.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    },
    {
      id: 'sasha',
      name: { ru: 'Саша Штампов', en: 'Sasha Shtampov' },
      age: 27,
      city: { ru: 'Москва', en: 'Moscow' },
      exp: { ru: '8 лет', en: '8 years' },
      bio: {
        ru: 'леттеринг и шрифты. пишет на коже так же, как на бумаге.',
        en: 'lettering and type. writes on skin the same way as on paper.'
      },
      photo: 'assets/masters/master-10.png',
      portfolio: PORTFOLIO,
      drafts: DRAFTS
    }
  ];

  /* -------------------------------- интерьер ------------------------------ */
  var INTERIOR = {
    scan: 'assets/interior/1.jpg',
    photos: [
      { src: 'assets/interior/1.jpg', cap: { ru: 'общая зона', en: 'common area' } },
      { src: 'assets/interior/2.jpg', cap: { ru: 'кабинет №1', en: 'room no.1' } },
      { src: 'assets/interior/3.jpg', cap: { ru: 'кабинет №2', en: 'room no.2' } },
      { src: 'assets/interior/4.jpg', cap: { ru: 'переговорная', en: 'meeting room' } }
    ]
  };

  /* --------------------------------- архив -------------------------------- */
  var ARCHIVE = [
    {
      date: '2026-05-17', kind: 'guest',
      title: { ru: 'Гостевая: Петр Архивный', en: 'Guest spot: Petr Archive' },
      text: { ru: 'Три дня японской традиции, восемь рукавов, ноль перерывов.',
              en: 'Three days of japanese traditional, eight sleeves, zero breaks.' }
    },
    {
      date: '2026-03-08', kind: 'flash',
      title: { ru: 'Флэш-день «Канцелярия»', en: 'Flash day “Stationery”' },
      text: { ru: 'Скрепки, печати, штампы и факсы на коже. 40 работ за сутки.',
              en: 'Paper clips, seals, stamps and faxes on skin. 40 pieces in a day.' }
    },
    {
      date: '2025-11-22', kind: 'popup',
      title: { ru: 'Поп-ап в книжном на Литейном', en: 'Pop-up at the bookshop on Liteyny' },
      text: { ru: 'Мини-тату по эскизам из старых советских инструкций.',
              en: 'Mini tattoos based on sketches from old soviet manuals.' }
    },
    {
      date: '2025-09-14', kind: 'party',
      title: { ru: 'Открытие второго этажа', en: 'Second floor opening' },
      text: { ru: 'Четыре новых рабочих места, один диджей, ноль жалоб соседей.',
              en: 'Four new workstations, one dj, zero complaints from neighbours.' }
    },
    {
      date: '2025-06-01', kind: 'guest',
      title: { ru: 'Гостевая: Berlin / KREUZ', en: 'Guest spot: Berlin / KREUZ' },
      text: { ru: 'Обмен резидентами с берлинской студией. Две недели, два языка.',
              en: 'Resident exchange with a Berlin studio. Two weeks, two languages.' }
    },
    {
      date: '2025-02-14', kind: 'flash',
      title: { ru: 'Антивалентинки', en: 'Anti-valentines' },
      text: { ru: 'Только чёрные сердца и служебные записки.',
              en: 'Black hearts and internal memos only.' }
    }
  ];

  var ARCHIVE_KINDS = {
    guest: { ru: 'гостевая', en: 'guest spot' },
    flash: { ru: 'флэш',     en: 'flash day' },
    popup: { ru: 'поп-ап',   en: 'pop-up' },
    party: { ru: 'событие',  en: 'event' }
  };

  /* ---------------------------- рабочие места ----------------------------- */
  var WORKSPACES = [
    { id: 'ws1', name: { ru: 'Кабинет 1 — у окна',   en: 'Room 1 — by the window' }, price: 900 },
    { id: 'ws2', name: { ru: 'Кабинет 2 — тихий',    en: 'Room 2 — quiet' },         price: 900 },
    { id: 'ws3', name: { ru: 'Кабинет 3 — большой',  en: 'Room 3 — large' },         price: 1100 },
    { id: 'ws4', name: { ru: 'Кабинет 4 — угловой',  en: 'Room 4 — corner' },        price: 800 }
  ];

  /* Рабочий день офиса, по часам. */
  var HOURS = [];
  for (var h = 0; h < 24; h++) HOURS.push(h);

  var CONTACTS = {
    tg: '@tattoooffice',
    mail: 'hello@tattoo.office',
    phone: '+7 (000) 000-00-00',
    mapUrl: 'https://yandex.ru/maps/'
  };

  MASTERS.forEach(function(master,index) { master.resident = Boolean(master.photo); });

  global.DATA = {
    defaultAvatar: "assets/default-avatar.svg",
    masters: MASTERS,
    interior: INTERIOR,
    archive: ARCHIVE,
    archiveKinds: ARCHIVE_KINDS,
    workspaces: WORKSPACES,
    hours: HOURS,
    contacts: CONTACTS,
    placeholder: placeholder,
    masterById: function (id) {
      var key = String(id || '').toLowerCase();
      return MASTERS.find(function (master) {
        return master.id === key || master.username?.toLowerCase() === key;
      }) || null;
    }
  };
})(window);

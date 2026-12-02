import {availableBookingHour, bookingWheelsHTML, mountBookingWheels} from "./booking-wheels.js";
import {billableBookingRate, bookingFeeForRate} from "./booking-pricing.js";
import {bindFileUpload} from "./file-upload.js";
import {mountGallery} from "./profile-media.js";
import {mountAboutEditor} from "./master-about-editor.js";
import {openLocationMap} from "./location-map.js";
import * as AP from "./admin-pro.js";
import * as UX from "./admin-ux.js";
const $ = (s, r = document) => r.querySelector(s),
  $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const ADMIN_TELEGRAM = "https://t.me/artasimnsupport";
const managerLink = (label = "Написать в поддержку") => `<a href="${ADMIN_TELEGRAM}" target="_blank" rel="noopener noreferrer">${label}</a>`;
const money = (n) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format((n || 0) / 100);
const dateLabel = (d) =>
  new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    timeZone: "Europe/Moscow",
  }).format(new Date(d));
const timeLabel = (d) =>
  new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  }).format(new Date(d));
const bookingTimeRange = (hour, duration) =>
  `${String(hour).padStart(2, "0")}:00—${String((hour + duration) % 24).padStart(2, "0")}:00${hour + duration >= 24 ? " (следующий день)" : ""}`;
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(
    new Date(),
  );
const addDate = (d, n) =>
  new Date(new Date(d + "T12:00:00Z").getTime() + n * 86400000)
    .toISOString()
    .slice(0, 10);
// Ссылка, по которой админ смены входит только по паролю.
const shiftLoginLink = () => location.origin + location.pathname + "#/admin/shift";
const roleName = {
  resident: "Club member",
  guest: "Мастер",
  admin: "Управление сайтом",
};
const statusName = {
  pending: "Ожидает предоплаты",
  confirmed: "Подтверждено",
  invoiced: "Выставлен счёт",
  completed: "Завершено",
  cancelled: "Отменено",
  expired: "Резерв истёк",
  cancel_requested: "Отмена на рассмотрении",
  awaiting_date: "Ожидает новую дату",
  refund_pending: "Возврат оформляется",
  refunded: "Возвращено",
  refund_review: "Возврат на проверке",
  void: "Резерв истёк",
  paid: "Оплачено",
  authorized: "Средства заблокированы",
  release_pending: "Снимаем блокировку",
  released: "Блокировка снята",
  review: "На проверке",
  new: "Новое",
  done: "Обработано",
  in_progress: "В работе",
  no_show: "Неявка",
};
let me = null,
  pub = null,
  routeVersion = 0,
  adminTab = "home",
  cabTab = "bookings",
  profileTab = "portfolio";
let draft = {
  city: null,
  step: 0,
  date: addDate(today(), 1),
  duration: 3,
  hour: null,
  resourceId: null,
  extras: [],
};
// Студии по городам: названия, статус «открыта для записи», тарифы.
const CITY_IDS = ["spb", "msk"],
  CITY_LABELS = { spb: "Санкт-Петербург", msk: "Москва" };
const cityInfo = (id) => pub.settings.cities?.[id] || { open: id === "spb", address: id === "spb" ? pub.settings.address : "" };
const cityRatesOf = (id, s = pub.settings) => (id && id !== "spb" && s.cities?.[id]?.rates) || s.rates;
const roleRates = () => (pub.bookingRates || cityRatesOf(draft.city))[me?.role === "resident" ? "resident" : "guest"];
const resourceCity = (r) => r?.city || "spb";
let adminCity = "spb";
let month = draft.date.slice(0, 7),
  availability = null,
  bookingResult = null;
let activeBookingWheels;
const storage = {
  get: (k, f) => {
    try {
      return JSON.parse(localStorage.getItem("office." + k)) ?? f;
    } catch {
      return f;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem("office." + k, JSON.stringify(v));
    } catch {}
  },
};
let noticeTimer;
function notify(s) {
  $("#notice").textContent = s;
  $("#notice").hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($("#notice").hidden = true), 6000);
}
const API_BASE = window.OFFICE_API_BASE || "/api", DEMO = API_BASE !== "/api";
// Тестовый режим: журнал своих изменений хранится в браузере, чтобы любая копия
// тестового сервера (новая или перезапущенная) повторила их и ничего не потерялось.
const demoJournal = {
  read() { try { return JSON.parse(localStorage.getItem("to.demoJournal") || "[]"); } catch { return []; } },
  write(list) { try { localStorage.setItem("to.demoJournal", JSON.stringify(list.slice(-300))); } catch {} },
  replaying: null,
};
const demoHeaders = () => { const list = demoJournal.read(); return list.length ? { "X-Demo-Count": String(list.length), "X-Demo-Last": list[list.length - 1].id } : {}; };
async function demoReplay() {
  demoJournal.replaying ||= fetch(API_BASE + "/__demo/replay", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ journal: demoJournal.read() }) }).finally(() => { demoJournal.replaying = null; });
  await demoJournal.replaying;
}
async function api(path, method = "GET", body, retried) {
  const journaled = DEMO && method !== "GET" && !/^\/(auth|__demo)\//.test(path) && JSON.stringify(body || {}).length < 200000;
  const entry = journaled ? (crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2, 10)) : null;
  const r = await fetch(API_BASE + path, {
    method,
    credentials: "same-origin",
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(DEMO ? demoHeaders() : {}), ...(entry ? { "X-Demo-Entry": entry } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (DEMO && r.status === 428 && retried !== "journal") { await demoReplay(); return api(path, method, body, "journal"); }
  // Тестовый режим: если запрос попал в только что запущенную копию сервера, повторяем его один раз.
  if (DEMO && !retried && method === "GET" && [401, 403].includes(r.status)) { await new Promise((ok) => setTimeout(ok, 300)); return api(path, method, body, true); }
  const data = await r.json();
  if (!r.ok) {
    const registerConflict = path === "/auth/register" && r.status === 409;
    throw Error(registerConflict ? "Не удалось создать профиль. Проверьте адрес почты или попробуйте другой." : data.error || "Ошибка сервера");
  }
  if (entry && r.headers.get("X-Demo-Actor")) { const list = demoJournal.read(); list.push({ id: entry, m: method, p: path, b: body, a: r.headers.get("X-Demo-Actor") }); demoJournal.write(list); }
  return data;
}
function go(path) {
  if (location.hash === "#/" + path) {
    if ($("#office-view")) render();
    else window.TO?.go(location.hash);
  } else location.hash = "#/" + path;
}
// Keep one return destination while switching between legal documents.
let legalReturnRoute = "#/masters";
try {
  const saved = sessionStorage.getItem("to.legalReturnRoute");
  if (saved?.startsWith("#/") && !saved.startsWith("#/legal/")) legalReturnRoute = saved;
} catch {}
let previousSiteRoute = location.hash || "#/masters";
window.addEventListener("hashchange", () => {
  const next = location.hash || "#/masters";
  if (next.startsWith("#/legal/") && !previousSiteRoute.startsWith("#/legal/")) {
    legalReturnRoute = previousSiteRoute;
    try { sessionStorage.setItem("to.legalReturnRoute", legalReturnRoute); } catch {}
  }
  previousSiteRoute = next;
});
function head(title, back, headingId = "") {
  const heading = title === "Tattoo Office Private Club" ? '<span class="club-heading-label">Tattoo Office Private Club</span><span class="club-heading-help"></span>' : esc(title);
  const marker = $("#view").hasAttribute("data-menu-section") ? '<span class="bullet" aria-hidden="true"></span>' : '<img src="assets/pin-active.svg" alt="">';
  return `<div class="window-head">${marker}<h1${headingId ? ` id="${esc(headingId)}"` : ""}>${heading}</h1>${back ? `<a class="back" href="#/${esc(back)}">← Назад</a>` : ""}</div>`;
}
function icon(name) {
  const paths = {gift:'M20 12v8H4v-8M2 7h20v5H2zM12 7v13M12 7H7.5A2.5 2.5 0 1 1 10 4.5L12 7zm0 0h4.5A2.5 2.5 0 1 0 14 4.5L12 7z',receipt:'M5 3v18l3-2 4 2 4-2 3 2V3l-3 2-4-2-4 2-3-2zM9 9h6M9 13h6'};
  return `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || ''}"/></svg>`;
}
function catalogHelp(item) {
  const descriptions = {
    "Защитная плёнка": "Защитная плёнка для сеанса. Добавьте нужное количество в штуках.",
    "Набор расходников": "Комплект расходных материалов для сеанса. Состав набора уточните у администратора.",
    "Сборка места": "Помощь с подготовкой рабочего места перед сеансом.",
    "Разборка места": "Помощь с разборкой рабочего места после сеанса.",
  };
  const text = descriptions[item.name] || (item.kind === "service" ? "Дополнительная услуга к аренде рабочего места. Детали уточните у администратора." : "Дополнительный расходный материал для сеанса. Количество указывается в штуках.");
  return `<span data-help data-help-inline data-help-label="${esc(item.name)}">${esc(text)}</span>`;
}
function win(title, body, back = "") {
  return `<section class="window">${head(title, back)}${body}</section>`;
}
function testNote() {
  return "";
}
function field(name, label, value = "", type = "text", extra = "") {
  const monetary = type === "number" && /^(price|deposit|amount|balance|resident_\d+|guest_\d+)$/.test(name);
  return `<label class="field${monetary ? ' field--money' : ''}"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" ${monetary ? 'data-plain-number inputmode="decimal"' : ''} ${extra}>${monetary ? '<span class="field__currency" aria-hidden="true">₽</span>' : ''}</label>`;
}
function textarea(name, label, value = "") {
  return `<label class="field"><span>${label}</span><textarea name="${name}">${esc(value)}</textarea></label>`;
}
function select(name, label, options, value) {
  return `<label class="field"><span>${label}</span><select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
}
function formError(f, e) {
  let el = $(".form-error", f);
  if (!el) {
    el = document.createElement("p");
    el.className = "form-error";
    el.setAttribute("role", "alert");
    f.append(el);
  }
  el.textContent = e.message;
  el.scrollIntoView({ block: "nearest" });
}
function onForm(id, fn) {
  const f = $(id);
  if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const b = $("[type=submit]", f);
    if (f.getAttribute("aria-busy") === "true") return;
    f.setAttribute("aria-busy", "true");
    if (b) b.disabled = true;
    try {
      await fn(Object.fromEntries(new FormData(f)), f);
    } catch (error) {
      formError(f, error);
    } finally {
      f.removeAttribute("aria-busy");
      if (b) b.disabled = false;
    }
  };
}
function modal(html) {
  $("#dialog-content").innerHTML = `<div class="office-feature">${html}</div>`;
  if (!$("#dialog").open) $("#dialog").showModal();
}
$("#dialog").addEventListener("click", (e) => {
  if (e.target === $("#dialog")) $("#dialog").close();
});
async function refresh() {
  if (window.OFFICE_PUBLIC_ONLY) {
    const response = await fetch("public-data.json");
    if (!response.ok) throw new Error("Не удалось загрузить данные сайта");
    pub = await response.json(); me = null; paintShell(); return;
  }
  const [publicData,account,directory]=await Promise.all([api("/public"),api("/me"),api("/directory")]);
  pub=publicData;me=account.user;
  syncMasters();
  window.DATA.masters.splice(0,window.DATA.masters.length,...directory.masters.map(m=>({...m,
    name:{ru:m.name,en:m.name},city:{ru:m.city,en:m.city},exp:{ru:m.exp,en:m.exp},bio:{ru:m.bio,en:m.bio},photo:m.avatar,
    portfolio:m.portfolio.map(w=>({...w,cap:{ru:w.cap||'',en:w.cap||''}})),drafts:m.drafts.map(w=>({...w,cap:{ru:w.cap||'',en:w.cap||''}}))})));
  paintShell();
}
function accountAvatar() {
  return me.profile?.avatar || window.DATA.masters.find(m => m.id === me.publicProfileId)?.photo || window.DATA.defaultAvatar;
}
function paintShell() {
  const el = document.getElementById("loginPanel");
  if (!el) return;
  const en = window.I18N?.get() === "en";
  el.classList.toggle("login--user", !!me);
  el.classList.toggle("login--guest", !me);
  el.classList.toggle("login--admin", me?.role === "admin");
  const logoutButton = document.getElementById("menuLogout");
  logoutButton.hidden = !me;
  logoutButton.onclick = async () => {
    logoutButton.disabled = true;
    try { await api("/auth/logout", "POST"); await refresh(); document.body.classList.remove("mobile-menu-open"); document.getElementById("mobileMenuToggle").setAttribute("aria-expanded","false"); go("masters"); }
    catch (error) { notify(error.message); }
    finally { logoutButton.disabled = false; }
  };
  document.body.classList.toggle("admin-session", me?.role === "admin" && location.hash === "#/admin");
  document.getElementById("accountLogoutDock").append(logoutButton);
  el.innerHTML = me
    ? `<div class="who"><img class="office-initial" src="${esc(accountAvatar())}" alt=""><span class="who__text"><span class="who__name" title="${esc(me.name)}"><a class="who__label" href="#/${me.role === "admin" ? "admin" : "cabinet"}">${esc(me.name)}</a>${me.role === "resident" ? '<button type="button" class="resident-info-trigger" aria-label="Tattoo Office Club member" aria-haspopup="dialog" aria-controls="resident-info-popover" aria-expanded="false"><img class="resident-mark" src="assets/resident-mark.svg?v=clean-2" width="16" height="16" alt=""></button>' : ""}</span><small title="${esc(me.email || "Админ смены")}">${esc(me.email || "Админ смены")}</small></span></div>`
    : `<a class="login__master" href="#/login/master">Login as <u>tattoo master</u></a>`;
  if (me) el.querySelector(".who").append(logoutButton);
  if (me?.role === "admin") {
    // Аватар и имя администратора открывают раздел «Профиль»; выход — только иконкой.
    const who = el.querySelector(".who");
    who.classList.add("who--link");
    who.onclick = (e) => {
      if (e.target.closest("#menuLogout")) return;
      e.preventDefault();
      adminTab = "profile";
      document.body.classList.remove("mobile-menu-open");
      if (location.hash === "#/admin") render(); else go("admin");
    };
  }
}
const legacyMasters=window.DATA.masters.slice();
const masters = Array.from({ length: 10 }, (_, i) => ({
  id: i + 1,
  name: window.I18N.pick(window.DATA.masters[i].name),
  filename: `tattooartist_${String(i + 1).padStart(2, "0")}.png`,
  photo: `assets/masters/master-${i + 1}.png`,
}));
function syncMasters(content = pub?.content || []) {
  const assetNames = works => (works || []).map(work => (typeof work === "string" ? work : work.src || "").split("/").pop().replace(/\.[^.]+$/, ""));
  for (const m of masters) {
    const c = content.find(entry => entry.id === "master-" + m.id)?.data;
    const original = legacyMasters[m.id - 1];
    m.name = c?.title || window.I18N.pick(original.name);
    m.featured = c?.featured !== false;
    m.bookingLink = c?.bookingLink ?? original.bookingLink ?? "";
    m.bio = c?.body || window.I18N.pick(original.bio);
    m.specialty = c?.specialty ?? original.specialty ?? "";
    m.portfolio = c?.portfolio?.length ? c.portfolio.slice() : assetNames(original.portfolio);
    m.drafts = c?.drafts?.length ? c.drafts.slice() : assetNames(original.drafts);
  }
}
const positions = [
  [18, 7],
  [36, 36],
  [2, 90],
  [59, 32],
  [77, 14],
  [100, 0],
  [98, 55],
  [23, 100],
  [49, 84],
  [82, 100],
];
function mastersPage() {
  const saved = storage.get("favorites", []),
    layout = storage.get("layout", "desk");
  return `<section class="desktop"><div class="desktop-toolbar"><span>Наши люди / <span id="master-count">10</span></span><span class="spacer"></span><input id="search" aria-label="Найти мастера" placeholder="найти в офисе…"><button id="favorites">☆ избранное (${saved.length})</button><button id="layout">${layout === "list" ? "рабочий стол" : "списком"}</button><button id="reset-layout" title="Вернуть расположение фотографий">↺</button></div><div class="desktop-board ${layout === "list" ? "list" : ""}" id="board">${masters.map((m, i) => `<button class="portrait" data-id="${m.id}" style="--x:${positions[i][0]}%;--y:${positions[i][1]}%;z-index:${i + 1}" aria-label="Открыть: ${m.name}"><img src="${m.photo}" alt="Портрет мастера ${m.id}" draggable="false"><span class="portrait-meta">открыть личное дело ↗</span><span class="filename">${m.filename}${saved.includes(m.id) ? " ☆" : ""}</span></button>`).join("")}</div><div class="desktop-bottom"><span>10 личных дел. У каждого — свой почерк.</span><span>фотографии можно переставлять ↔</span></div></section>`;
}
function mountMasters() {
  let favOnly = false;
  const board = $("#board");
  const filter = () => {
    const q = $("#search").value.toLowerCase(),
      saved = storage.get("favorites", []);
    $$(".portrait").forEach(
      (el, i) =>
        (el.hidden =
          !(
            masters[i].filename.includes(q) ||
            masters[i].name.toLowerCase().includes(q)
          ) ||
          (favOnly && !saved.includes(i + 1))),
    );
    $("#master-count").textContent = $$(".portrait").filter(
      (x) => !x.hidden,
    ).length;
  };
  $("#search").oninput = filter;
  $("#favorites").onclick = () => {
    favOnly = !favOnly;
    $("#favorites").textContent = (favOnly ? "★" : "☆") + " избранное";
    filter();
  };
  $("#layout").onclick = () => {
    storage.set("layout", board.classList.contains("list") ? "desk" : "list");
    render();
  };
  $("#reset-layout").onclick = () => {
    storage.set("positions", {});
    render();
  };
  const saved = storage.get("positions", {});
  let z = 20;
  $$(".portrait").forEach((el, i) => {
    let moved = false,
      start = null;
    if (innerWidth > 760 && !board.classList.contains("list")) {
      el.style.left =
        (positions[i][0] / 100) * (board.clientWidth - el.clientWidth) + "px";
      el.style.top =
        (positions[i][1] / 100) * (board.clientHeight - el.clientHeight) + "px";
    }
    if (saved[el.dataset.id]) {
      el.style.left = saved[el.dataset.id].x + "%";
      el.style.top = saved[el.dataset.id].y + "%";
    }
    el.onclick = () => {
      if (!moved) go("master/" + el.dataset.id);
    };
    el.onpointerdown = (e) => {
      moved = false;
      if (
        window.isMobileLayout() ||
        e.pointerType !== "mouse" ||
        board.classList.contains("list") ||
        e.button !== 0
      )
        return;
      start = {
        x: e.clientX,
        y: e.clientY,
        left: el.offsetLeft,
        top: el.offsetTop,
      };
      el.setPointerCapture(e.pointerId);
      el.style.zIndex = ++z;
    };
    el.onpointermove = (e) => {
      if (!start) return;
      const dx = e.clientX - start.x,
        dy = e.clientY - start.y;
      if (Math.hypot(dx, dy) > 6) moved = true;
      if (moved) {
        el.style.left =
          Math.max(
            0,
            Math.min(board.clientWidth - el.offsetWidth, start.left + dx),
          ) + "px";
        el.style.top =
          Math.max(
            0,
            Math.min(board.clientHeight - el.offsetHeight, start.top + dy),
          ) + "px";
      }
    };
    el.onpointerup = () => {
      if (start && moved) {
        saved[el.dataset.id] = {
          x: (el.offsetLeft / board.clientWidth) * 100,
          y: (el.offsetTop / board.clientHeight) * 100,
        };
        storage.set("positions", saved);
      }
      start = null;
    };
    el.onpointercancel = () => (start = null);
  });
}
function masterPage(id) {
  const m = masters.find((x) => x.id === Number(id));
  if (!m) return win("Личное дело", "Мастер не найден", "masters");
  return win(
    "Masters / " + m.name,
    `${testNote()}<div class="profile-grid"><div><img class="profile-photo" src="${m.photo}" alt="${m.name}"><h2>${m.name}</h2>${m.specialty ? `<p>${esc(m.specialty)}</p>` : ""}<p class="small muted">${m.bio ? esc(m.bio) : "Портрет из архива студии. Имя, стиль и авторство работ предстоит подтвердить."}</p><button class="chrome" id="save-master">${storage.get("favorites", []).includes(m.id) ? "★ в избранном" : "☆ запомнить мастера"}</button><div class="note-paper">Хорошие совпадения начинаются со знакомства.<br><br>${managerLink()}</div></div><div><div class="tabs"><button aria-selected="true" data-gallery="tattoo">📎 portfolio</button><button aria-selected="false" data-gallery="draft">◉ drafts</button></div><p data-help class="small muted">Общий архив работ студии — распределение по авторам ещё не заполнено.</p><div class="gallery" id="gallery"></div></div></div>`,
    "masters",
  );
}
function mountMaster(id) {
  const m = masters.find((x) => x.id === Number(id));
  if (!m) return;
  $("#save-master").onclick = () => {
    let a = storage.get("favorites", []);
    a = a.includes(m.id) ? a.filter((x) => x !== m.id) : [...a, m.id];
    storage.set("favorites", a);
    $("#save-master").textContent = a.includes(m.id)
      ? "★ в избранном"
      : "☆ запомнить мастера";
  };
  function gallery(kind) {
    const own = m[kind === "tattoo" ? "portfolio" : "drafts"];
    $("#gallery").innerHTML = (
      own.length
        ? own
        : Array.from(
            { length: kind === "tattoo" ? 8 : 7 },
            (_, i) => kind + "-" + (i + 1),
          )
    )
      .map(
        (file, i) =>
          `<button data-photo="assets/works/${file}.png"><img src="assets/works/${file}.png" alt="${kind === "tattoo" ? "Работа" : "Эскиз"} ${i + 1}" loading="lazy"><span>${file}.png</span></button>`,
      )
      .join("");
    const photos = $$("[data-photo]").map((b) => ({
      src: b.dataset.photo,
      caption: b.querySelector("span")?.textContent || "Работа",
    }));
    $$("[data-photo]").forEach((b, i) => {
      b.onclick = () => window.PhotoViewer.open(photos, i);
    });
  }
  $$("[data-gallery]").forEach(
    (b) =>
      (b.onclick = () => {
        $$("[data-gallery]").forEach((x) =>
          x.setAttribute("aria-selected", x === b),
        );
        gallery(b.dataset.gallery);
      }),
  );
  gallery("tattoo");
}
// Выбор офиса: Санкт-Петербург работает, Москва пока строится (*soon).
function officePicker() {
  return `<label class="space-picker"><span class="space-picker__label">ОФИС</span><select id="space-picker" aria-label="Выбрать офис"><option value="spb">Санкт-Петербург</option><option value="msk" disabled data-note="*soon">Москва</option></select></label>`;
}
const interiorPhotos = [1,2,3,4].map(i => ({ src:`assets/interior/${i}.jpg` }));
function mountInteriorPhotos() {
  const carousel = $(".interior-photos");
  const track = $(".interior-photos__track", carousel);
  const slides = $$("[data-interior]", track);
  const dots = $$(".interior-photos__dot", carousel);
  const currentSlide = () => Math.min(slides.length - 1, Math.max(0, Math.round(track.scrollLeft / track.clientWidth)));
  const showSlide = index => {
    track.scrollTo({
      left: index * track.clientWidth,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };
  const step = direction => showSlide((currentSlide() + direction + slides.length) % slides.length);
  let active = 0;
  track.addEventListener("scroll", () => {
    const current = currentSlide();
    if (current === active) return;
    dots[active].removeAttribute("aria-current");
    dots[current].setAttribute("aria-current", "true");
    active = current;
  }, { passive: true });
  dots.forEach((dot, index) => dot.onclick = () => showSlide(index));
  $(".interior-photos__prev", carousel).onclick = () => step(-1);
  $(".interior-photos__next", carousel).onclick = () => step(1);
  track.onkeydown = event => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    step(event.key === "ArrowLeft" ? -1 : 1);
  };
  slides.forEach((slide,i) => slide.onclick = () => window.PhotoViewer.open(interiorPhotos,i));
}
function interiorPage() {
  const configured = pub.content.find((c) => c.id === "interior")?.data;
  const description = configured?.body || "Тихие рабочие места, общая зона для разговоров и пространство для подготовки. Здесь можно провести весь сеанс — от первого эскиза до последней фотографии работы.";
  return win(
    "Interior",
    `<div class="showcase-head"><div><h2>Пространство Tattoo Office</h2><p>${esc(description)}</p></div>${officePicker()}</div>
    <div class="interior-showcase"><section class="studio-tour" id="studio-model" aria-label="3D-карта студии в Санкт-Петербурге">
      <iframe loading="lazy" src="/assets/studio-tour/v1/explore.html?v=12" title="Интерактивная карта Tattoo Office в Санкт-Петербурге"></iframe>
    </section>
    <aside class="interior-dossier"><h3>Свет, воздух и место для работы.</h3><p>Высокие потолки, паркет и дневной свет. Перед сеансом можно спокойно обсудить эскиз; всё необходимое для работы находится рядом.</p><a class="chrome" href="#/booking">Забронировать место →</a></aside></div>
    <section class="interior-photos" aria-label="Фотографии пространства">
      <div class="interior-photos__viewport">
        <div class="interior-photos__track" tabindex="0">${interiorPhotos.map(({src},i) => `<button type="button" data-interior="${i}" aria-label="Открыть фотографию интерьера ${i+1}"><img src="${src}" alt="Интерьер студии, вид ${i+1}" loading="lazy" decoding="async"></button>`).join("")}</div>
        <button type="button" class="chrome interior-photos__prev" aria-label="Предыдущая фотография"><svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-left"></use></svg></button>
        <button type="button" class="chrome interior-photos__next" aria-label="Следующая фотография"><svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-right"></use></svg></button>
      </div>
      <div class="interior-photos__dots" role="group" aria-label="Выбор фотографии">${interiorPhotos.map((_, i) => `<button type="button" class="interior-photos__dot" aria-label="Показать фото ${i+1}"${i === 0 ? ' aria-current="true"' : ""}></button>`).join("")}</div>
    </section>`,
  );
}
const demoArchive = [
  {id:"demo-flash",data:{title:"Flash day",body:"Один день, готовые эскизы и свободный разговор о том, как идея становится татуировкой. В архиве остаются заметки мастеров и несколько кадров из офиса.",published:true,photo:3,date:"08.2026"}},
  {id:"demo-guest",data:{title:"Гость за рабочим столом",body:"Приглашённый мастер показывает эскизы, рассказывает о своей практике и проводит сеансы в кабинете Tattoo Office.",published:true,photo:2,date:"07.2026"}},
  {id:"demo-open",data:{title:"Открытый вечер в офисе",body:"Встреча без записи: знакомство с пространством, портфолио резидентов и короткие разговоры о будущих проектах.",published:true,photo:1,date:"06.2026"}},
];
function findPage() {
  const s=pub.settings, hasAddress=true, address=s.address||"Санкт-Петербург, ул. Кирочная, 24";
  const hours=s.openHour===0&&s.closeHour===24?"24/7 — Круглосуточно":`${String(s.openHour).padStart(2,"0")}:00—${String(s.closeHour).padStart(2,"0")}:00`;
  const intro=pub.content.find(c=>c.id==="find")?.data?.body||"Маршрут, часы и связь — всё в одной папке. Перед визитом договоритесь о встрече с мастером.";
  return win("How to find",`<div class="find-lead"><div><h2>Увидимся в офисе.</h2><p>${esc(intro)}</p></div>${officePicker()}</div><div class="find-grid"><figure class="location-map"><button class="location-map__open" type="button" id="location-map-open" aria-label="Открыть интерактивную карту маршрута"><img src="assets/location-map-v6.svg" alt="Tattoo Office на Кирочной, 24. Пеший маршрут от метро Чернышевская через переход на проспекте Чернышевского. Ориентиры: ВкусВилл, Хлебник и Пятёрочка."></button><figcaption><span class="location-map__legend"><i></i> 1–2 минуты пешком от метро<span data-help data-help-inline data-help-trigger="click" data-help-label="Маршрут от метро">1. Из метро «Чернышевская» выйдите на проспект Чернышевского и идите в сторону Кирочной улицы.

2. У Кирочной перейдите проспект по пешеходному переходу к стороне с «Хлебником».

3. Идите по Кирочной к дому 24. «Пятёрочка» на этой же стороне улицы поможет сориентироваться.

Маршрут показан до дома. Вход и детали встречи уточните у менеджера перед визитом.</span></span><a href="https://yandex.ru/maps/?text=${encodeURIComponent(address)}" target="_blank" rel="noopener noreferrer">Открыть в картах</a></figcaption></figure><div class="find-cards"><article class="find-card"><span class="find-card__number">АДРЕС</span><h3>${esc(address)}</h3><p>${hasAddress?"Рядом с метро «Чернышевская».":"Точный адрес и детали входа скоро появятся здесь."}</p></article><article class="find-card"><span class="find-card__number">ВРЕМЯ</span><h3>${esc(hours)}</h3><p>По предварительной записи. Время московское.</p></article><article class="find-card"><span class="find-card__number">СВЯЗЬ</span><h3>${managerLink()}</h3><p>Вопросы о студии и бронировании.</p></article><div class="find-bottom"><a class="chrome" href="#/interior">Посмотреть пространство ↗</a></div></div></div>`);
}
function archivePage() {
  const actual=pub.content.filter(c=>c.data?.published&&!/^master-/.test(c.id)&&!["interior","find","about"].includes(c.id));
  const posts=actual.length?actual:demoArchive;
  return win("Event Archive",`<div class="archive-intro"><div><h2>События остаются в деле.</h2><p>Встречи, гостевые смены и дни, которые хочется сохранить.</p></div>${actual.length?"":''}</div><div class="archive-grid">${posts.map((c,i)=>`<article class="archive-card"><div class="archive-card__photo"><img src="assets/interior/${c.data.photo||((i%4)+1)}.jpg" alt="Пространство Tattoo Office" loading="lazy"><span>${esc(c.data.date||"OFFICE NOTE")}</span></div><div class="archive-card__body"><h3>${esc(c.data.title)}</h3><p>${esc(c.data.body)}</p></div></article>`).join("")}</div>`);
}
function feedbackPage(path) {
  const greeting = path[0] === "book"
    ? "Расскажите об идее татуировки и оставьте контакт, по которому мы можем ответить."
    : "Привет! Расскажите, что нам улучшить в студии. Сообщение увидит команда Tattoo Office. Можно написать анонимно. Если хотите получить ответ, оставьте контакт.";
  return `<section class="window feedback-chat" aria-labelledby="feedback-chat-title">
    ${head("Feedback", "", "feedback-chat-title")}
    <div class="feedback-chat__telegram">${managerLink("Спросить в Telegram")}</div>
    <dl class="feedback-chat__recipient">
      <dt>Кому:</dt>
      <dd><strong>Tattoo Office</strong><span>tattoo1office@gmail.com</span></dd>
    </dl>
    <div class="feedback-chat__thread" role="log" aria-label="Сообщения" tabindex="0">
      <p class="feedback-chat__bubble">${greeting}</p>
    </div>
    <form id="feedback-form">
      <details class="feedback-chat__contact">
        <summary>Добавить контакт для ответа</summary>
        <input type="text" name="contact" aria-label="Email или Telegram для ответа" placeholder="Email или @username" maxlength="200">
      </details>
      <div class="feedback-chat__compose">
        <textarea name="message" rows="2" aria-label="Сообщение" placeholder="Сообщение…" minlength="5" maxlength="4000" required></textarea>
        <button type="submit" disabled>Отправить</button>
      </div>
      <p class="feedback-chat__error" role="alert" hidden></p>
    </form>
  </section>`;
}
function mountFeedback(path) {
  const form = $("#feedback-form");
  const input = form.elements.message;
  const button = form.querySelector("button[type=submit]");
  const thread = $(".feedback-chat__thread");
  const error = $(".feedback-chat__error", form);
  let sending = false;
  const updateButton = () => {
    button.disabled = sending || !input.value.trim();
    button.textContent = sending ? "Отправляем…" : "Отправить";
  };

  if (path[0] === "book") {
    const artist = window.DATA.masterById(path[1]);
    const name = artist?.name?.ru || artist?.name || "мастеру";
    input.value = `Хочу записаться к ${name}.\nМоя идея: `;
  }
  updateButton();
  input.addEventListener("input", () => {
    input.setCustomValidity("");
    error.hidden = true;
    updateButton();
  });
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (sending) return;
    const message = input.value.trim();
    if (message.length < 5) {
      input.setCustomValidity("Напишите хотя бы пять символов.");
      input.reportValidity();
      return;
    }
    sending = true;
    input.readOnly = true;
    error.hidden = true;
    form.setAttribute("aria-busy", "true");
    updateButton();
    try {
      await api("/feedback", "POST", {
        message,
        contact: form.elements.contact.value.trim(),
        anonymous: path[0] !== "book",
      });
      if (!form.isConnected) return;
      const sent = document.createElement("div");
      sent.className = "feedback-chat__sent";
      const bubble = document.createElement("p");
      bubble.className = "feedback-chat__bubble";
      bubble.textContent = message;
      const status = document.createElement("span");
      status.textContent = "Отправлено команде студии";
      sent.append(bubble, status);
      thread.append(sent);
      thread.scrollTop = thread.scrollHeight;
      input.value = "";
    } catch {
      error.textContent = "Не удалось отправить сообщение. Попробуйте ещё раз.";
      error.hidden = false;
    } finally {
      sending = false;
      input.readOnly = false;
      form.removeAttribute("aria-busy");
      updateButton();
    }
  };
}
function safetyPage() {
  const s = pub.settings;
  const icon = (name) => '<svg class="ui-icon" aria-hidden="true"><use href="#ui-' + name + '"></use></svg>';
  return win("Правила студии", `<section class="studio-rules">
    <div class="rules-intro"><h2>Работаем спокойно.<br>Оставляем чисто.</h2><p>Всё, что нужно знать перед сеансом в Tattoo Office.</p></div>
    <div class="rules-layout"><div class="rules-list">
      <article class="rules-row"><span class="rules-symbol">${icon("sun")}</span><div><h3>До сеанса</h3><p>Подготовьте и обработайте рабочее место. Одноразовые расходники открывайте при клиенте.</p></div></article>
      <article class="rules-row"><span class="rules-symbol">${icon("user")}</span><div><h3>Во время работы</h3><p>Уважайте личные границы клиента и работу соседних мастеров. Если планы меняются, предупредите команду заранее.</p></div></article>
      <article class="rules-row"><span class="rules-symbol">${icon("reset")}</span><div><h3>После сеанса</h3><p>Уберите и обработайте место, утилизируйте расходники по правилам студии. Сообщите администратору о завершении работы.</p></div></article>
    </div><aside class="rules-booking"><span class="rules-symbol">${icon("calendar")}</span><h3>Запись и отмена</h3>${pub.paidBooking ? `<p>Бронирование — до ${money(pub.paidBooking.amount)}. Эта сумма уменьшает стоимость доступа к месту. Остаток и дополнительные позиции оплачиваются в конце сеанса.</p><p>${bookingTermsLink}</p>` : pub.bookingHold ? `<p>При записи по карте блокируем 500 ₽ до начала сеанса. За визит мастер платит в конце.</p><p>${holdTermsLink}</p>` : `<dl><div><dt>Предоплата</dt><dd>${money(s.deposit)}</dd></div><div><dt>Отмена без потери предоплаты</dt><dd>За ${s.cancelHours} ч</dd></div></dl><p>При своевременной отмене предоплата возвращается на внутренний баланс.</p><p>При отмене менее чем за ${s.cancelHours} ч предоплата ${s.lateCancellation === "review" ? "возвращается только по решению администратора" : "не возвращается на баланс"}.</p>`}<a class="chrome" href="#/booking">Выбрать время →</a></aside></div>
    <p class="manager-contact">Вопросы о студии и бронировании — ${managerLink()}.</p><details class="rules-full"><summary>Полные правила студии<svg class="rules-toggle-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 2v12M2 8h12"/></svg></summary><div class="rules-full__text legal-document">${documentSections(s.rules, [], "h3")}</div></details>
  </section>`);
}

function aboutPage() {
  const body=pub.content.find(c=>c.id==="about")?.data?.body||"Tattoo Office — тату-студия и рабочее пространство для мастеров. У каждого здесь своё дело, а у пространства — общий ритм, порядок и место для новых идей.";
  return win("Tattoo Office",`<div class="brand-story"><div class="brand-story__copy"><h2>Tattoo Office</h2><p>${esc(body)}</p><div class="brand-story__actions">${managerLink()}<a class="chrome" href="#/masters">Познакомиться с мастерами →</a><a class="chrome" href="#/interior">Посмотреть пространство →</a></div></div><img src="assets/interior/3.jpg" alt="Рабочее пространство Tattoo Office"></div><a class="club-teaser" href="#/club"><span><b>The Tattoo Office Private Club</b><small>Клуб постоянных мастеров с особыми условиями аренды.</small></span><span aria-hidden="true">›</span></a>`);
}
function clubPage() {
  const rates = pub.settings.rates;
  const priceRows = [3, 6, 12].map((hours) => `<div class="club-prices__row"><span>${hours === 12 ? "От 6 до 12 часов" : `До ${hours} часов`}</span><s class="club-prices__old">${money(rates.guest[hours])}</s><b>${money(rates.resident[hours])}</b></div>`).join("");
  return win("Tattoo Office Private Club",`<p data-help data-help-for=".club-heading-help" data-help-label="Private Club">Private Club — мастера, которых мы регулярно видим в Tattoo Office. Они выбирают и поддерживают студию, а мы отвечаем взаимностью: специальными ценами, бонусами и привилегиями.

Статус участника присваивает команда студии; если надолго пропасть, его можно потерять.</p><div class="club-offer"><div class="club-offer__prices"><h2>Специальные цены для участников клуба!</h2><div class="club-prices"><div class="club-prices__row club-prices__row--head"><span>Время сеанса</span><b>Обычный тариф</b><b>Private Club</b></div>${priceRows}</div><div class="club-join"><h3>Как попасть?</h3><p>Работать в Tattoo Office.</p><a class="chrome" href="#/signup/master">Начать работать в офисе →</a></div></div><figure class="club-offer__frame"><img class="club-offer__photo" src="assets/club/private-club.jpg" alt="Мастер Tattoo Office Private Club"><figcaption>Tattoo Office Private Club</figcaption></figure></div>`);
}
function authPage(signup) {
  const role = location.hash.split('/')[2] === 'customer' ? 'customer' : 'master';
  if (!signup) {
    const caption = role === 'customer' ? 'Эх грустно как то...<br>Пойду забьюсь' : 'Кажется я обрёл дом...<br>Да что там дом - семью';
    return win(role === 'customer' ? 'Вход / Customer' : 'Вход / Tattoo master', '<form id="auth-form" class="auth-form auth-form--role"><div class="auth-illustration"><div class="auth-photo"><img class="auth-image" src="assets/auth/' + role + '.png" alt="' + (role === 'customer' ? 'Портрет клиента' : 'Собака') + '"></div><p class="auth-caption">' + caption + '</p></div>' + field('email','Почта','','email','required autocomplete="email" placeholder="девственник@mail.ru"') + field('password','Введите пароль','','password','required autocomplete="current-password" placeholder="пароль-пароль***"') + '<div class="auth-switch">' + (role === 'customer' ? '' : '<a href="#/signup/' + role + '">No account — Sign up</a>') + '<a href="#/forgot/' + role + '">Забыли пароль?</a></div><div class="auth-role-actions"><button type="submit" class="chrome">Войти</button>' + (pub.telegramEnabled ? '<a href="/api/auth/telegram">Войти через Telegram</a>' : '') + '</div></form>');
  }
  return win(
    signup ? "Новое личное дело" : "Войти в офис",
    `${testNote()}<form id="auth-form" class="auth-form">${!signup ? '<div class="auth-photo"><img class="auth-image" src="assets/auth/master.png" alt="Кажется, я обрёл дом"></div>' : ""}<h2>${signup ? "Будем знакомы." : "Вы на месте."}</h2><p data-help class="muted small">${role === "customer" ? "Создайте аккаунт клиента, чтобы сохранять свои записи." : "Создайте аккаунт мастера. Условия Private Club команда студии подключит после знакомства."}</p>${signup ? field("name", "Как вас зовут", "", "text", 'required autocomplete="name" maxlength="100"') : ""}${field("email", "Почта для входа и чеков", "", "email", 'required autocomplete="email"')}${field("password", "Пароль", "", "password", `required minlength="12" maxlength="128" autocomplete="${signup ? "new-password" : "current-password"}"`)}${signup ? '<p data-help class="small muted">Не менее 12 символов.</p><label class="check"><input name="rules" type="checkbox" required><span>Я прочитал(а) и принимаю <a href="#/safety" target="_blank">правила студии</a></span></label><label class="check"><input name="consent" type="checkbox" required><span>Я даю <a href="#/legal/data" target="_blank">согласие на обработку персональных данных</a></span></label>' : ""}<button type="submit" class="chrome">${signup ? "Создать Tattoo Office Pass" : "Войти"} →</button><div class="auth-switch"><a href="#/${signup ? "login" : "signup"}/${role}">${signup ? "Уже есть аккаунт? Войти" : "Первый раз? Создать аккаунт"}</a></div>${pub.telegramEnabled ? '<p class="auth-switch"><a href="/api/auth/telegram">Войти через Telegram ↗</a></p>' : ""}</form>`,
  );
}
function recoveryPage(reset) {
  const type = (location.hash.split('/')[2] || 'master').split('?')[0];
  return win(reset ? 'Новый пароль' : 'Восстановление доступа', `<form id="recovery-form" class="auth-form"><h2>${reset ? 'Задайте новый пароль.' : 'Забыли пароль?'}</h2><p data-help class="small muted">${reset ? 'Не менее 12 символов. После смены войдите заново.' : 'Отправим ссылку на почту вашего профиля.'}</p>${reset ? field('password','Новый пароль','','password','required minlength="12" maxlength="128" autocomplete="new-password"') : field('email','Почта','','email','required autocomplete="email"')}<button type="submit" class="chrome">${reset ? 'Сохранить пароль' : 'Получить ссылку'}</button><div class="auth-switch"><a href="#/${type === 'admin' ? 'admin/login' : 'login/' + type}">Назад ко входу</a></div></form>`);
}
function mountRecovery(reset) {
  onForm('#recovery-form', async d => {
    const accountType = (location.hash.split('/')[2] || 'master').split('?')[0];
    await api('/auth/' + (reset ? 'reset-password' : 'forgot-password'), 'POST', {...d, accountType, token: new URLSearchParams(location.hash.split('?')[1]).get('token')});
    if (reset) { await refresh(); go(accountType === 'admin' ? 'admin/login' : 'login/' + accountType); notify('Пароль изменён. Войдите заново.'); }
    else { document.querySelector('#recovery-form').innerHTML='<h2>Проверьте почту.</h2><p>Если такой профиль существует, письмо со ссылкой будет отправлено. Ссылка действует 30 минут.</p>'; }
  });
}
function adminAuthPage() {
  if (me?.role === 'admin') return win('Вход администратора','<div class="auth-form"><h2>Управление студией.</h2><p class="small muted">Вы вошли как администратор.</p><a class="chrome" href="#/admin">Открыть админ-панель →</a></div>');
  return win('Вход администратора', '<form id="admin-auth-form" class="auth-form"><h2>Управление студией.</h2><p data-help class="small muted">Служебный вход для команды Tattoo Office.</p>' + (DEMO ? field('email','Почта (тестовый режим)','owner@demo.tattoo-office','email','required autocomplete="username"') : '') + field('password','Пароль','','password','required autocomplete="current-password"') + '<button type="submit" class="chrome">Войти в админ-панель →</button><div class="auth-switch"><a href="#/forgot/admin">Забыли пароль?</a></div><div class="auth-switch"><a href="#/admin/shift">Вход для админа смены</a></div></form>');
}
// Отдельный простой вход админа смены: только пароль, который ему задал владелец.
function shiftAuthPage() {
  if (me?.role === 'admin') return win('Вход админа смены','<div class="auth-form"><h2>Админ смены.</h2><p class="small muted">Вы уже вошли как администратор.</p><a class="chrome" href="#/admin">Открыть админ-панель →</a></div>');
  return win('Вход админа смены', '<form id="shift-auth-form" class="auth-form"><h2>Админ смены.</h2><p data-help class="small muted">Введите пароль, который вам выдал владелец студии.</p>' + field('password','Пароль','','password','required minlength="12" maxlength="128" autocomplete="current-password"') + '<button type="submit" class="chrome">Войти в админ-панель →</button><div class="auth-switch"><a href="#/admin/login">Вход владельца</a></div></form>');
}
function mountShiftAuth() {
  onForm('#shift-auth-form', async d => {
    await api('/auth/shift-login', 'POST', { password: d.password });
    await refresh();
    if (me?.role !== 'admin') throw new Error('Пароль не подходит');
    go('admin');
  });
}
function mountAdminAuth() {
  onForm('#admin-auth-form', async d=>{
    try { await api('/auth/login','POST',{...d,email:DEMO ? d.email : '89615020777@mail.ru',accountType:'admin'}); }
    catch(error) { if(error.message === 'Email или пароль не совпадают') throw new Error('Пароль не совпадает. Проверьте раскладку и регистр.'); throw error; }
    await refresh();
    if (me?.role !== 'admin') {
      await api('/auth/logout','POST');
      await refresh();
      throw new Error('У этого аккаунта нет доступа администратора.');
    }
    go('admin');
  });
}
function mountAuth(signup) {
  onForm("#auth-form", async (d) => {
    await api("/auth/" + (signup ? "register" : "login"), "POST", {
      ...d,
      accountType: location.hash.split("/")[2] === "customer" ? "customer" : "master",
      rules: d.rules === "on",
      consent: d.consent === "on",
    });
    await refresh();
    notify(
      signup
        ? "Личное дело открыто. Добро пожаловать."
        : "С возвращением в офис.",
    );
    go(storage.get("returnTo", "cabinet"));
    storage.set("returnTo", "cabinet");
  });
}
const bookingTermsLink = '<a href="#/legal/booking-fee" target="_blank" rel="noopener">Условия бронирования</a>';
const holdTermsLink = bookingTermsLink.replace("/booking-fee", "/booking-hold");
const eligibleForOnlineBooking = () => !me?.loyalty?.freeNext && !me?.profile?.fullPrepay && !me?.depositWaived;
const selectedFee = () => eligibleForOnlineBooking() && pub.paidBooking;
const selectedHold = () => !selectedFee() && eligibleForOnlineBooking() && pub.bookingHold;
const paidBooking = b => b.policy?.bookingPayment === "booking_fee";
const trackedSession = b => paidBooking(b) || b.policy?.bookingPayment === "hold";
const feeNotice = amount => amount
  ? `Плата за бронь уменьшает стоимость доступа к месту. Остаток и дополнительные позиции оплачиваются в конце сеанса. Перенести оплаченную бронь можно более чем за ${pub.paidBooking.transferHours} ч до начала.`
  : "Сейчас оплата не требуется. Сумма к оплате за сеанс указана в расчёте.";
function bookingAmounts(rate, extras) {
  const total = rate + extras;
  if (selectedFee()) {
    const upfront = bookingFeeForRate(rate, pub.paidBooking.amount);
    return { total, upfront, due: total - upfront };
  }
  return { total, upfront: selectedHold() ? pub.bookingHold.amount : bookingDeposit(total), due: total };
}
const holdNotice = () => `Заблокируем на карте ${money(pub.bookingHold.amount)}. Оплата сеанса целиком в конце. При отмене за ${pub.bookingHold.cancelHours} ч или раньше снимем блокировку автоматически.`;
const bookingDeposit = (total) => me?.loyalty?.freeNext ? 0 : me?.role === "resident" && me.depositWaived ? 0 : me?.profile?.fullPrepay && total ? total : pub.settings.deposit;
// Наценка за ночь или выходные из правил цен (сервер считает так же) и скидка промокода.
let promoInfo = null;
const slotPercent = () => availability?.slots.find((x) => x.hour === draft.hour)?.pricePercent || 0;
const adjustedRate = () => {
  if (me?.loyalty?.freeNext) return 0;
  const base = roleRates()[draft.duration], pct = draft.hour === null ? 0 : slotPercent();
  return Math.max(0, Math.round((base * (100 + pct)) / 100 / 100) * 100);
};
function promoDiscountOf(rate) {
  if (!promoInfo) return 0;
  const discount = promoInfo.kind === "percent"
    ? Math.round((rate * Math.min(100, promoInfo.value)) / 100)
    : Math.min(rate, promoInfo.value);
  return selectedFee() ? rate - billableBookingRate(rate - discount) : discount;
}
const bookingExtrasTotal = () => draft.extras.reduce(
  (total, x) => total + (pub.catalog.find(c => c.id === x.id)?.price || 0) * x.qty,
  0,
);
function receipt() {
  const base = adjustedRate(),
    rate = base - promoDiscountOf(base),
    extras = bookingExtrasTotal(),
    r = pub.resources.find((x) => x.id === draft.resourceId),
    amounts = bookingAmounts(rate, extras);
  return `<aside class="receipt"><h3>Ваша запись</h3><div class="line"><span>Город</span><span>${esc(CITY_LABELS[draft.city] || "не выбран")}</span></div><div class="line"><span>Дата</span><span>${dateLabel(draft.date + "T12:00:00+03:00")}</span></div><div class="line"><span>Время</span><span>${draft.hour === null ? "не выбрано" : draft.hour + ":00"} / ${draft.duration} ч</span></div><div class="line"><span>Место</span><span>${esc(r?.name || "не выбрано")}</span></div><div class="line"><span>${me?.loyalty?.freeNext ? "20-е посещение · аренда" : "Тариф"}</span><span>${money(rate)}</span></div><div class="line"><span>Дополнительно</span><span>${money(extras)}</span></div><div class="total">${money(amounts.due)}</div><p class="small muted">${selectedFee() ? "к оплате в конце сеанса" : "предварительная стоимость"}</p><div class="line"><span>${selectedFee() ? "Бронирование сейчас" : selectedHold() ? "Блокировка на карте" : "Предоплата сейчас"}</span><b>${money(amounts.upfront)}</b></div><p class="small muted" style="margin-top:15px">${selectedFee() ? feeNotice(amounts.upfront) : selectedHold() ? holdNotice() : me?.depositWaived ? "Предоплата отключена. Расчёт наличными в студии." : `Из неё с баланса: ${money(Math.min(me?.balance || 0, bookingDeposit(rate + extras)))}. Остаток — после сеанса.`}</p></aside>`;
}
function calendarHTML() {
  const [y, m] = month.split("-").map(Number),
    first = new Date(y, m - 1, 1),
    count = new Date(y, m, 0).getDate(),
    offset = (first.getDay() + 6) % 7;
  return `<div class="calendar-head"><button id="prev-month" aria-label="Предыдущий месяц">‹</button><strong>${new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(first)}</strong><button id="next-month" aria-label="Следующий месяц">›</button></div><div class="calendar">${["ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ", "ВС"].map((x) => `<span class="weekday">${x}</span>`).join("")}${"<span></span>".repeat(offset)}${Array.from(
    { length: count },
    (_, i) => {
      const d = `${month}-${String(i + 1).padStart(2, "0")}`;
      return `<button data-day="${d}" class="${d === draft.date ? "selected" : ""}" ${d < today() || d > addDate(today(), selectedHold() ? pub.bookingHold.days : 180) ? "disabled" : ""}>${i + 1}</button>`;
    },
  ).join("")}</div>`;
}
function cityChoicePage() {
  return win(
    "Rent a workspace",
    `<div class="city-choice"><h2>В каком городе Вы хотите арендовать рабочее место?</h2><div class="city-choice__list">${CITY_IDS.map((id) => {
      const open = cityInfo(id).open;
      return `<div class="city-choice__row"><button type="button" class="city-choice__btn" data-city="${id}" ${open ? "" : 'disabled aria-describedby="city-soon-' + id + '"'}>${CITY_LABELS[id]}</button>${open ? "" : `<span class="city-choice__soon" id="city-soon-${id}"><b>*soon</b><small>We are building a new office</small></span>`}</div>`;
    }).join("")}</div></div>`,
  );
}
function bookingTimePicker() {
  const slots = availability?.slots || [];
  if (!slots.length) return '<p class="small muted">На этот день нет доступного времени. Выберите другую дату или более короткий тариф.</p>';
  const groups = [
    { name: "Ночь", from: 0, to: 6 },
    { name: "Утро", from: 6, to: 12 },
    { name: "День", from: 12, to: 18 },
    { name: "Вечер", from: 18, to: 24 },
  ];
  const openHour = draft.hour ?? slots.find(slot => slot.free.length && slot.hour >= 9)?.hour ?? slots.find(slot => slot.free.length)?.hour ?? slots[0].hour;
  return `<div class="booking-time-picker" aria-label="Выберите время начала сеанса">${groups.map(group => {
    const hours = slots.filter(slot => slot.hour >= group.from && slot.hour < group.to);
    if (!hours.length) return "";
    const availableCount = hours.filter(slot => slot.free.length).length;
    return `<details class="booking-time-group" ${openHour >= group.from && openHour < group.to ? "open" : ""}><summary><span>${group.name} <small>${String(group.from).padStart(2, "0")}:00–${String(group.to).padStart(2, "0")}:00</small></span><span class="booking-time-group__count">${availableCount} из ${hours.length} часов свободны</span></summary><div class="times">${hours.map(slot => `<button type="button" class="time ${draft.hour === slot.hour ? "selected" : ""}" data-hour="${slot.hour}" aria-pressed="${draft.hour === slot.hour}" ${slot.free.length ? "" : "disabled"}><strong>${String(slot.hour).padStart(2, "0")}:00</strong><span class="time__availability">${slot.free.length ? `${slot.free.length} ${slot.free.length === 1 ? "место" : slot.free.length < 5 ? "места" : "мест"}` : "Нет мест"}</span>${slot.pricePercent ? `<em class="pro-surcharge">${slot.pricePercent > 0 ? "+" : "−"}${Math.abs(slot.pricePercent)}%</em>` : ""}</button>`).join("")}</div></details>`;
  }).join("")}</div>`;
}
const catalogPriceLabel = item => item.price ? money(item.price) : "Бесплатно";
function bookingExtra(item) {
  const quantity = draft.extras.find(x => x.id === item.id)?.qty || 0;
  const details = item.unlimited ? " · без ограничений" : item.kind === "product" ? ` · в наличии ${item.stock} шт.` : "";
  const control = item.kind === "service" || item.unlimited
    ? `<input type="checkbox" data-extra="${item.id}" ${quantity ? "checked" : ""}>`
    : `<input aria-label="Количество: ${esc(item.name)}" type="number" min="0" max="${Math.min(100,item.stock)}" value="${quantity}" data-extra="${item.id}" ${item.stock ? "" : "disabled"}>`;
  return `<label class="extra"><span><span class="extra__name">${esc(item.name)}${catalogHelp(item)}</span><br><small class="muted">${catalogPriceLabel(item)}${details}</small></span>${control}</label>`;
}
function bookingWaitlistAction() {
  if (!me || !["resident", "guest"].includes(me.role) || !availability.slots.some(slot => !slot.free.length)) return "";
  return '<p class="pro-waitlist"><button type="button" class="chrome" id="waitlist-join">Нужное время занято? Встать в лист ожидания</button></p>';
}

function bookingWorkspaces() {
  const selected = availability.slots.find(slot => slot.hour === draft.hour);
  return `<div class="booking-resource-intro"><h3>Рабочее место</h3><p>${selected ? "Выберите свободное место на весь сеанс." : "Сначала выберите удобное время."}</p></div><div class="choices">${pub.resources
    .filter(r => r.active && resourceCity(r) === draft.city)
    .map(r => {
      const chosen = draft.resourceId === r.id, free = selected?.free.includes(r.id);
      return `<button type="button" class="choice resource-choice ${chosen ? "selected" : ""}" data-resource="${r.id}" aria-pressed="${chosen}" ${free ? "" : "disabled"}><img class="resource-choice__photo" src="${esc(resourcePhoto(r))}" alt="" loading="lazy"><span><b>${esc(r.name)}</b><small>${!selected ? "Сначала выберите время" : free ? "Свободно на весь сеанс" : "Занято"}</small></span><span class="resource-choice__state" aria-hidden="true">${chosen ? '<svg class="ui-icon" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>' : ""}</span></button>`;
    }).join("")}</div>`;
}

function bookingPage() {
  if (!draft.city) return cityChoicePage();
  const s = pub.settings,
    steps = ["Дата и тариф", "Время и место", "Всё для сеанса", "Проверка"];
  let body = "";
  if (draft.step === 0)
    body = `<h2>Когда встретимся?</h2><p data-help class="small muted">Выберите день и продолжительность. Время — московское.</p>${calendarHTML()}<div class="choices">${[3, 6, 12].map((h, i) => `<button data-duration="${h}" class="choice ${draft.duration === h ? "selected" : ""}"><span><b>${["Короткий", "Средний", "Большой"][i]}</b><small>до ${h} часов</small></span><em>${money(roleRates()[h])}</em></button>`).join("")}</div>`;
  if (draft.step === 1) {
    body = `<h2>Время и место</h2><p class="small muted">${dateLabel(draft.date + "T12:00:00+03:00")} · время московское</p>
      ${bookingWheelsHTML(availability.slots, draft.hour, draft.duration)}
      <div id="booking-time-desktop">${bookingTimePicker()}</div>
      <div id="booking-waitlist">${bookingWaitlistAction()}</div>
      <div id="booking-workspaces">${bookingWorkspaces()}</div>`;
  }
  if (draft.step === 2) {
    const items = pub.catalog.filter(x => !selectedFee() || x.onlineReceipt !== false);
    body = `<h2>Всё под рукой.</h2>${items.filter(x => !x.shop).map(bookingExtra).join("")}
      <details class="booking-shop"><summary>Tattoo Office Shop</summary>${items.some(x => x.shop) ? items.filter(x => x.shop).map(bookingExtra).join("") : '<p class="small muted">Товары скоро появятся.</p>'}</details>`;
  }
  if (draft.step === 3) {
    const base = adjustedRate(), discount = promoDiscountOf(base), rate = base - discount,
      extra = bookingExtrasTotal();
    const amounts = bookingAmounts(rate, extra);
    body = `<h2>Всё верно?</h2><div class="note-paper booking-review"><h3>${dateLabel(draft.date + "T12:00:00+03:00")} · ${bookingTimeRange(draft.hour, draft.duration)}</h3><p>${esc(CITY_LABELS[draft.city])} · ${esc(pub.resources.find((r) => r.id === draft.resourceId)?.name)}</p><p>До ${draft.duration} часов · ${money(base)}${slotPercent() ? ` <small class="muted">(${slotPercent() > 0 ? "наценка" : "скидка"} ${Math.abs(slotPercent())}% за ночь/выходной)</small>` : ""}</p>${discount ? `<p>Промокод ${esc(promoInfo.code)} · −${money(discount)}</p>` : ""}${draft.extras.map((x) => `<p class="small">${esc(pub.catalog.find((c) => c.id === x.id).name)} × ${x.qty}</p>`).join("")}<div class="booking-review__total"><span>${selectedFee() ? "К оплате в конце сеанса" : "Полная стоимость"}</span><strong>${money(amounts.due)}</strong></div><div class="booking-review__payment"><span>${selectedFee() ? "Бронирование сейчас" : selectedHold() ? "Блокировка на карте" : me?.profile?.fullPrepay ? "Полная предоплата" : "Предоплата"}</span><strong>${money(amounts.upfront)}</strong></div><p class="booking-review__split"><small>${selectedFee() ? `Всего ${money(amounts.total)}` : selectedHold() ? "Сумма временно недоступна на карте. Снимем блокировку при начале сеанса." : me?.depositWaived ? "Предоплата отключена. Расчёт наличными в студии." : `С баланса ${money(Math.min(me?.balance || 0, bookingDeposit(rate + extra)))}, картой ${money(Math.max(0, bookingDeposit(rate + extra) - (me?.balance || 0)))}`}</small></p></div>${me && !me.loyalty?.freeNext ? `<form class="pro-promo" id="promo-form"><label class="field"><span>Промокод или сертификат</span><input name="code" value="${esc(promoInfo?.code || "")}" maxlength="32" autocomplete="off"></label><div class="pro-promo__actions"><button type="submit" class="chrome">${promoInfo ? "Обновить" : "Применить"}</button>${promoInfo ? '<button type="button" class="chrome" id="promo-clear">Убрать</button>' : ""}</div></form>` : ""}<p class="small muted">${selectedFee() ? feeNotice(amounts.upfront) : selectedHold() ? holdNotice() : me?.depositWaived ? `Отмените запись заранее, не менее чем за ${s.cancelHours} ч.` : `При отмене не менее чем за ${s.cancelHours} ч предоплата возвращается на внутренний баланс. При отмене менее чем за ${s.cancelHours} ч предоплата ${s.lateCancellation === "review" ? "возвращается только по решению администратора" : "не возвращается на баланс"}.`}</p>${!me ? '<p class="booking-login-action"><a class="chrome" href="#/login" id="booking-login">Войти, чтобы продолжить →</a></p>' : `<label class="check"><input id="booking-agree" type="checkbox"><span>Принимаю <a href="#/safety" target="_blank" rel="noopener">правила студии</a>, <a href="#/legal/${selectedFee() ? "booking-fee" : selectedHold() ? "booking-hold" : "booking"}" target="_blank" rel="noopener">условия бронирования</a> и <a href="#/legal/offer" target="_blank" rel="noopener">оферту</a></span></label>`}`;
  }
  return win(
    "Rent a workspace",
    `${testNote()}<ol class="steps">${steps.map((x, i) => `<li${i === draft.step ? ' class="active" aria-current="step"' : ""}><b>${i + 1}</b>${x}</li>`).join("")}</ol><div class="booking-grid${draft.step === 3 ? " booking-grid--review" : ""}"><div>${body}</div>${draft.step === 3 ? "" : receipt()}</div><div class="booking-actions">
      <button type="button" class="booking-action" id="booking-back"><svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-left"/></svg><span>${draft.step ? "Назад" : "Город"}</span></button>
      <button type="button" class="booking-action booking-action--primary" id="booking-next" ${draft.step === 3 && !me ? "disabled" : ""}><span>${draft.step === 3 ? "Подтвердить" : "Далее"}</span><svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-right"/></svg></button>
    </div><p id="booking-error" class="form-error" role="alert"></p>`,
  );
}
function mountBookingTimeStep() {
  const root = $("[data-booking-wheels]");
  const desktop = $("#booking-time-desktop"), workspaces = $("#booking-workspaces");
  const waitlist = $("#booking-waitlist"), status = $("[data-wheel-status]", root);
  const next = $("#booking-next");
  let pendingDuration = null, requestedHour = draft.hour, request = 0;
  const isCurrent = () => root.isConnected && activeBookingWheels === wheels;

  function paintSelection() {
    workspaces.innerHTML = bookingWorkspaces();
    const oldReceipt = $(".receipt");
    if (oldReceipt) oldReceipt.outerHTML = receipt();
    for (const button of $$("[data-hour]", desktop)) {
      const selected = +button.dataset.hour === draft.hour;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    const slot = availability.slots.find(item => item.hour === draft.hour);
    status.textContent = slot ? bookingTimeRange(draft.hour, draft.duration) +
      (slot.pricePercent ? ` · ${slot.pricePercent > 0 ? "+" : "−"}${Math.abs(slot.pricePercent)}%` : "") :
      "Выберите другую дату или более короткий тариф.";
  }

  function selectHour(hour) {
    if (!isCurrent() || !availability.slots.some(item => item.hour === hour && item.free.length)) return;
    requestedHour = hour;
    if (pendingDuration !== null || hour === draft.hour) return;
    draft.hour = hour;
    draft.resourceId = null;
    $("#booking-error").textContent = "";
    paintSelection();
  }

  async function selectDuration(duration) {
    if (!isCurrent() || duration === (pendingDuration ?? draft.duration)) return;
    const token = ++request;
    pendingDuration = duration;
    next.disabled = true;
    workspaces.inert = true;
    waitlist.inert = true;
    root.setAttribute("aria-busy", "true");
    status.textContent = "Проверяем свободные места…";
    $("#booking-error").textContent = "";
    try {
      const result = await api("/availability?" + new URLSearchParams({ date: draft.date, duration, city: draft.city }));
      if (token !== request || !isCurrent()) return;
      const hour = availableBookingHour(result.slots, requestedHour);
      const slot = result.slots.find(item => item.hour === hour);
      if (hour !== draft.hour || !slot?.free.includes(draft.resourceId)) draft.resourceId = null;
      draft.duration = duration;
      draft.hour = requestedHour = hour;
      availability = result;
      wheels.setSlots(result.slots, hour);
      desktop.innerHTML = bookingTimePicker();
      waitlist.innerHTML = bookingWaitlistAction();
      paintSelection();
    } catch (error) {
      if (token !== request || !isCurrent()) return;
      requestedHour = draft.hour;
      wheels.setDuration(draft.duration);
      wheels.setHour(availableBookingHour(availability.slots, draft.hour));
      status.textContent = "Не удалось обновить свободное время.";
      $("#booking-error").textContent = error.message;
    } finally {
      if (token === request && isCurrent()) {
        pendingDuration = null;
        workspaces.inert = false;
        waitlist.inert = false;
        root.removeAttribute("aria-busy");
        next.disabled = false;
      }
    }
  }

  const wheels = mountBookingWheels(root, { onHour: selectHour, onDuration: selectDuration });
  activeBookingWheels = wheels;
  paintSelection();
  desktop.onclick = event => {
    const button = event.target.closest("[data-hour]:not([disabled])");
    if (!button) return;
    selectHour(+button.dataset.hour);
    wheels.setHour(draft.hour);
  };
  workspaces.onclick = event => {
    const button = event.target.closest("[data-resource]:not([disabled])");
    if (!button) return;
    const resource = button.dataset.resource;
    wheels.settle();
    if (pendingDuration !== null || !availability.slots.some(slot => slot.hour === draft.hour && slot.free.includes(resource))) return;
    draft.resourceId = resource;
    $("#booking-error").textContent = "";
    paintSelection();
    workspaces.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
  };
  waitlist.onclick = async event => {
    if (!event.target.closest("#waitlist-join") || pendingDuration !== null) return;
    const token = request;
    const { city, date, duration } = draft;
    const busy = availability.slots.filter(slot => !slot.free.length);
    if (!busy.length) return;
    try {
      const { items: mine } = await api("/waitlist");
      if (token !== request || !isCurrent()) return;
      dialogForm("Лист ожидания", `<p>${dateLabel(date + "T12:00:00+03:00")} · ${duration} ч · ${esc(CITY_LABELS[city])}</p>${select("hour", "Желаемое время", busy.map((x) => [x.hour, bookingTimeRange(x.hour, duration)]), busy[0].hour)}<p data-help class="small muted">Как только место освободится, придёт уведомление в кабинет, на почту и в Telegram. Забронировать нужно будет самостоятельно — кто первый, тот и занял.</p>${mine.length ? `<h3>Ваши заявки</h3><ul class="pro-waitlist-list">${mine.map((w) => `<li>${dateLabel(w.date + "T12:00:00+03:00")} · ${w.hour}:00 · ${w.duration} ч${w.notified_at ? " · место освобождалось" : ""} <button type="button" class="small" data-waitlist-remove="${w.id}"><u>убрать</u></button></li>`).join("")}</ul>` : ""}`, (d) => api("/waitlist", "POST", { city, date, duration, hour: Number(d.hour) }));
      $$("[data-waitlist-remove]").forEach((b) => (b.onclick = async () => { await api("/waitlist/" + b.dataset.waitlistRemove, "DELETE"); b.closest("li").remove(); notify("Заявка убрана"); }));
    } catch (error) {
      if (token === request && isCurrent()) notify(error.message);
    }
  };
  return () => {
    wheels.settle();
    return pendingDuration === null;
  };
}

async function mountBooking() {
  if (!draft.city) {
    $$("[data-city]").forEach(
      (b) =>
        (b.onclick = () => {
          draft.city = b.dataset.city;
          draft.step = 0;
          draft.hour = null;
          draft.resourceId = null;
          render();
        }),
    );
    return;
  }
  if (draft.step === 0) {
    $("#prev-month").onclick = () => {
      const d = new Date(month + "-15");
      d.setMonth(d.getMonth() - 1);
      month = d.toISOString().slice(0, 7);
      render();
    };
    $("#next-month").onclick = () => {
      const d = new Date(month + "-15");
      d.setMonth(d.getMonth() + 1);
      month = d.toISOString().slice(0, 7);
      render();
    };
    $$("[data-day]").forEach(
      (b) =>
        (b.onclick = () => {
          draft.date = b.dataset.day;
          draft.hour = null;
          draft.resourceId = null;
          render();
        }),
    );
    $$("[data-duration]").forEach(
      (b) =>
        (b.onclick = () => {
          draft.duration = +b.dataset.duration;
          draft.hour = null;
          draft.resourceId = null;
          render();
        }),
    );
  }
  let timeStep;
  if (draft.step === 1) timeStep = mountBookingTimeStep();
  onForm("#promo-form", async (d) => {
    promoInfo = d.code.trim() ? await api("/promo/check", "POST", { code: d.code }) : null;
    notify(promoInfo ? "Промокод применён" : "Промокод убран");
    render();
  });
  if ($("#promo-clear")) $("#promo-clear").onclick = () => { promoInfo = null; render(); };
  if (draft.step === 2)
    $$("[data-extra]").forEach(
      (el) =>
        (el.onchange = () => {
          const qty =
            el.type === "checkbox"
              ? el.checked
                ? 1
                : 0
              : Math.max(0, Number(el.value));
          draft.extras = draft.extras.filter((x) => x.id !== el.dataset.extra);
          if (qty) draft.extras.push({ id: el.dataset.extra, qty });
          const old = $(".receipt");
          if (old) old.outerHTML = receipt();
        }),
    );
  if ($("#booking-login"))
    $("#booking-login").onclick = () => storage.set("returnTo", "booking");
  $("#booking-back").onclick = () => {
    if (draft.step) {
      draft.step--;
    } else {
      draft.city = null;
      draft.hour = null;
      draft.resourceId = null;
    }
    render();
  };
  $("#booking-next").onclick = async (e) => {
    const b = e.currentTarget;
    if (timeStep && !timeStep()) return;
    b.disabled = true;
    try {
      if (draft.step === 1 && (!draft.resourceId || draft.hour === null))
        throw Error("Выберите свободное время и место");
      if (draft.step === 3) {
        if (!$("#booking-agree")?.checked)
          throw Error("Подтвердите условия бронирования");
        const base = adjustedRate();
        const amounts = bookingAmounts(base - promoDiscountOf(base), bookingExtrasTotal());
        bookingResult = await api("/bookings", "POST", {
          ...draft, promo: promoInfo?.code || undefined,
          bookingTermsVersion: selectedFee()?.version || selectedHold()?.version,
          ...(selectedFee() ? { expectedBookingFee:amounts.upfront, expectedBookingTotal:amounts.total } : {}),
        });
        promoInfo = null;
        draft.step = 0;
        draft.resourceId = null;
        draft.hour = null;
        draft.extras = [];
        await refresh();
        if (bookingResult.paymentId) go("payment/" + bookingResult.paymentId);
        else {
          notify("Место забронировано. Запись в личном кабинете.");
          go("cabinet");
        }
      } else {
        draft.step++;
        await render();
      }
    } catch (err) {
      $("#booking-error").textContent = err.message;
    } finally {
      b.disabled = false;
    }
  };
}
const paymentLabels = {
  deposit: "Предоплата рабочего места",
  hold: "Блокировка на карте для бронирования",
  booking_fee: "Бронирование рабочего места",
  final: "Итоговый счёт за сеанс",
  expense: "Счёт за расходы",
};
function paymentStatus(p) {
  if (p.kind === "hold" && p.status === "pending") return "Ожидает блокировки";
  return p.status === "pending" && p.kind !== "deposit" ? "Ожидает оплаты" : statusName[p.status] || p.status;
}
function expenseLines(items) {
  if (!items?.length) return "";
  return `<ul class="invoice-items">${items.map((x) => `<li><span>${esc(x.name)} × ${Number(x.qty)}</span><strong>${money(x.price * x.qty)}</strong></li>`).join("")}</ul>`;
}
async function paymentPage(id) {
  const { payment: p, provider, testPaymentAvailable, test } = await api("/payments/" + id);
  let actions = "";
  if (p.status === "pending") {
    if (provider === "cash") {
      actions = '<p class="note-paper">Расчёт наличными в студии. Администратор отметит оплату после получения денег.</p>';
    } else if (provider === "yookassa") {
      actions = `${test ? '<p class="small muted">Тестовый режим ЮKassa. Деньги не списываются.</p>' : ""}
        <button type="button" class="chrome payment-refresh" id="payment-refresh">Проверить статус</button>
        <button type="button" class="chrome payment-primary" id="card-pay">${p.kind === "hold" ? "Заблокировать 500 ₽" : "Оплатить через ЮKassa"}</button>`;
    } else if (testPaymentAvailable) {
      actions = '<div class="note-paper">Тестовая касса. Денежного списания и фискального чека не будет.</div><button class="chrome" id="test-pay">Проверить успешную оплату →</button>';
    } else {
      actions = `<p class="note-paper">Онлайн-оплата пока недоступна. <a href="${ADMIN_TELEGRAM}" target="_blank" rel="noopener noreferrer"><u>Связаться с администратором</u></a></p>`;
    }
  }
  const items = p.kind === "expense" ? p.items : p.kind === "final" ? p.booking_extras : [];
  const breakdown = p.kind === "final" && items?.length
    ? `<p class="small muted">Аренда ${money(p.rate)}${p.deposit ? ` · зачтено ${money(p.deposit)} предоплаты` : ""}</p>`
    : p.kind === "final" && paidBooking(p) ? `<p class="small muted">Доступ к рабочему месту · ${p.tariff} ч</p>` : "";
  const reserve = ["deposit", "hold", "booking_fee"].includes(p.kind) && p.status === "pending"
    ? `<p class="payment-sheet__note small muted">${p.expires_at ? "Резерв до " + timeLabel(p.expires_at) + " (МСК)." : "Место удерживается 15 минут с момента создания записи."}</p>`
    : "";
  const upgrade = p.kind === "final" && p.status === "pending" && !trackedSession(p)
    ? `<div>${select(
        "upgrade",
        "Если сеанс занял больше времени",
        [3, 6, 12].filter((h) => h >= p.tariff).map((h) => [h, "До " + h + " часов"]),
        p.tariff,
      )}<button class="chrome" id="upgrade-invoice" data-booking="${p.booking_id}">Пересчитать счёт</button></div>`
    : "";
  return win(
    "Оплата",
    `<div class="payment-sheet">
      <div class="payment-sheet__header"><a class="payment-back" href="#/cabinet">В кабинет</a><span class="payment-status">${paymentStatus(p)}</span></div>
      <div class="payment-sheet__details">
        <div class="payment-sheet__summary"><span class="eyebrow">Платёж № ${p.id.slice(0, 8)}</span><h2>${money(p.amount)}</h2><p>${paymentLabels[p.kind]}</p></div>
        <dl class="payment-booking"><div><dt>Студия</dt><dd>${esc(CITY_LABELS[p.city] || p.city)} · ${esc(p.resource_name)}</dd></div><div><dt>Сеанс</dt><dd>${dateLabel(p.starts_at)} · ${timeLabel(p.starts_at)}—${timeLabel(p.ends_at)} (МСК)</dd></div></dl>
        ${p.kind === "hold" ? `<p>500 ₽ временно блокируются на карте. За сеанс вы заплатите отдельно в конце. ${holdTermsLink}</p>` : ""}
        ${p.kind === "booking_fee" ? `<p>Оплата закрепляет выбранное время. ${p.policy?.bookingTermsVersion === "paid-booking-v2" ? "Эта сумма уменьшает стоимость доступа к месту. Остаток оплачивается в конце сеанса." : "Доступ к месту оплачивается отдельно в конце сеанса."} ${bookingTermsLink}</p>` : ""}
        ${breakdown}
        ${expenseLines(items)}
        ${upgrade}
        ${reserve}
      </div>
      ${actions ? `<div class="payment-sheet__actions">${actions}</div>` : ""}
    </div>`,
  );
}

const pointsWord = n => n%100>=11&&n%100<=14?"баллов":n%10===1?"балл":n%10>=2&&n%10<=4?"балла":"баллов";
let residentInfoCleanup=()=>{},residentInfoTriggers=[];
addEventListener("hashchange",()=>residentInfoCleanup());
function mountResidentInfo(){
  residentInfoCleanup();
  const triggers=$$('.ranking-resident,.resident-info-trigger');
  residentInfoTriggers=triggers;
  if(!triggers.length)return;
  const controller=new AbortController(),options={signal:controller.signal};
  const panel=document.createElement('div');
  panel.id='resident-info-popover';panel.className='resident-info-popover';panel.setAttribute('popover','manual');panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Tattoo Office Club member');
  panel.innerHTML=`<p>Участник Tattoo Office Private Club.</p>${managerLink('Хотите вступить?')}`;
  document.body.append(panel);
  let active=null,timer,returningFocus=false;
  const cancel=()=>clearTimeout(timer);
  const hide=()=>{cancel();if(panel.matches(':popover-open'))panel.hidePopover();active?.setAttribute('aria-expanded','false');};
  const position=()=>{
    if(!active||!panel.matches(':popover-open'))return;
    const r=active.getBoundingClientRect(),p=panel.getBoundingClientRect(),gap=10;
    panel.style.left=Math.max(12,Math.min(r.left,innerWidth-p.width-12))+'px';
    panel.style.top=Math.max(12,Math.min(r.bottom+gap+p.height>innerHeight-12?r.top-p.height-gap:r.bottom+gap,innerHeight-p.height-12))+'px';
  };
  const show=button=>{cancel();if(active!==button)active?.setAttribute('aria-expanded','false');active=button;active.setAttribute('aria-expanded','true');if(!panel.matches(':popover-open'))panel.showPopover();position();};
  const delayHide=()=>{cancel();timer=setTimeout(()=>{if(!panel.matches(':hover')&&!panel.contains(document.activeElement)&&!active?.matches(':focus-visible'))hide();},180);};
  for(const button of triggers){
    button.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')show(button);},options);
    button.addEventListener('pointerleave',delayHide,options);
    button.addEventListener('focus',()=>{if(!returningFocus)show(button);},options);
    button.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();show(button);},options);
    button.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hide();}else if((e.key==='Tab'&&!e.shiftKey)||e.key==='ArrowDown'){e.preventDefault();show(button);panel.querySelector('a').focus();}},options);
    button.addEventListener('blur',e=>{if(!panel.contains(e.relatedTarget))delayHide();},options);
  }
  panel.addEventListener('pointerenter',cancel,options);
  panel.addEventListener('pointerleave',delayHide,options);
  panel.addEventListener('focusout',e=>{if(!panel.contains(e.relatedTarget)&&e.relatedTarget!==active)hide();},options);
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'||(e.key==='Tab'&&e.shiftKey)){e.preventDefault();e.stopPropagation();const button=active;hide();returningFocus=true;button?.focus();returningFocus=false;}},options);
  panel.addEventListener('toggle',()=>{if(!panel.matches(':popover-open'))active?.setAttribute('aria-expanded','false');},options);
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!e.target.closest('.ranking-resident,.resident-info-trigger'))hide();},options);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.matches(':popover-open')){e.preventDefault();const restore=panel.contains(document.activeElement),button=active;hide();if(restore){returningFocus=true;button?.focus();returningFocus=false;}}},options);
  addEventListener('resize',position,options);
  addEventListener('scroll',position,{...options,capture:true});
  residentInfoCleanup=()=>{hide();controller.abort();panel.remove();residentInfoTriggers=[];residentInfoCleanup=()=>{};};
}

// Account cards and public profiles are also rendered by the main site router.
new MutationObserver(()=>{
  const next=$$('.ranking-resident,.resident-info-trigger');
  if(next.length!==residentInfoTriggers.length||next.some((el,i)=>el!==residentInfoTriggers[i]))mountResidentInfo();
}).observe(document.body,{childList:true,subtree:true});

async function rankingPage() {
  const {masters,prizeFund,previous,rules,year} = await api("/ranking?period=year");
  const ranked = masters.map(m => ({ ...m, profileUrl:window.Pages.masterProfilePath(m) }));
  const podiumCrown = rank => {
    if (![1,2,3].includes(rank)) return "";
    const fill={1:"#e6b422",2:"#aeb8c4",3:"#c9854b"}[rank];
    return `<svg class="ranking-crown" viewBox="0 0 24 24" role="img" aria-label="${rank}-е место"><path fill="${fill}" d="M11.2 3.6Q12 2.1 12.8 3.6l3.3 5.3q.55.85 1.3.3l3.2-2.4q1.5-1.1 1.15.85l-1.9 9.3q-.2 1-1.2 1H5.6q-1 0-1.2-1L2.25 7.45q-.35-1.95 1.15-.85l3.2 2.4q.75.55 1.3-.3ZM6 19h12a1.2 1.2 0 0 1 0 2.4H6a1.2 1.2 0 0 1 0-2.4Z"/></svg>`;
  };
  const rows = items => items.map(m => `<li data-ranking-place="${m.rank}" class="${m.score > 0 && m.rank <= 3 ? "ranking-podium" : ""}"><div class="ranking-row" data-profile-url="${esc(m.profileUrl)}"><span class="ranking-position" aria-label="Место ${m.rank}">${m.rank}.</span><a class="ranking-avatar" href="${esc(m.profileUrl)}"><img src="${esc(window.PhotoSources?.[m.avatar]?.small || m.avatar || window.DATA.defaultAvatar)}" alt="${esc(m.name)}" width="46" height="46" loading="lazy" decoding="async"></a><div class="ranking-person"><div class="ranking-name"><a class="ranking-name-text" href="${esc(m.profileUrl)}">${esc(m.name)}</a>${m.score>0?podiumCrown(m.rank):""}</div>${m.resident ? '<div class="ranking-meta"><button type="button" class="ranking-resident is-resident" aria-haspopup="dialog" aria-controls="resident-info-popover" aria-expanded="false"><span class="ranking-medal" aria-hidden="true"><img class="resident-mark" src="assets/resident-mark.svg?v=clean-2" width="16" height="16" alt=""></span>club member</button></div>' : ""}</div><strong class="ranking-sessions" title="Баллы за сеансы">${Number(m.score||0).toLocaleString("ru-RU")}<small>${pointsWord(m.score||0)}</small></strong></div></li>`).join("");
  const html = win("Top artists", `<div class="ranking-tools"><label class="field"><input aria-label="Поиск мастера" id="ranking-search" type="search" placeholder="Имя или никнейм" autocomplete="off"></label><a class="ranking-mobile-back" href="#/masters">← Назад</a><p class="ranking-prize-note">Будь в топе и получай призы от Tattoo Office. <button type="button" id="ranking-prizes" aria-haspopup="dialog">Подробнее</button></p></div><ol class="ranking-list ranking-list--compact">${rows(ranked.slice(0,30))}</ol><div class="empty" id="ranking-empty" role="status" ${ranked.length ? "hidden" : ""}>В рейтинге пока нет мастеров.</div>`, "masters");
  function mount() {
    $("#ranking-prizes").onclick=()=>{
      const prize=(value)=>value?esc(value):"Приз объявим позже";
      modal(`<h2>Призовой фонд · ${prizeFund.year}</h2>
        <p>${year < prizeFund.year ? "Первый призовой сезон начнётся 1 января 2027 года. Баллы за 2026 год остаются в личной статистике. " : ""}В зачёт идут сеансы с 1 января по 31 декабря ${prizeFund.year} года по московскому времени. Год сеанса определяется по дате его начала.</p>
        <h3>Как начисляются баллы</h3>
        <p>Баллы начисляются только за завершённые и полностью оплаченные сеансы. В расчёт входит стоимость рабочего места с учётом продлений и скидок. За ${money(rules.bookingRubles*100)} аренды рабочего места мастер получает ${rules.bookingPoints} ${pointsWord(rules.bookingPoints)}. Для другой стоимости баллы рассчитываются пропорционально и округляются до целого за каждый сеанс.</p>
        <h3>Кто получает призы</h3>
        <p>Участвуют мастера с открытым профилем в рейтинге Top artists. По окончании года здесь появятся итоги. Призы получат мастера на первом, втором и третьем местах с положительным числом баллов. При равенстве баллов выше место у того, чьё имя в рейтинге идёт первым по алфавиту. При совпадении имён порядок определяется по идентификатору профиля.</p>
        <h3>${prizeFund.examples?"Примеры призов":"Призы"}</h3><ol class="ranking-prizes-list">${prizeFund.prizes.map((p,i)=>`<li><strong>${i+1}-е место</strong><span>${prize(p)}</span></li>`).join("")}</ol><p>Организатор — ${esc(pub.settings.legalName || "Tattoo Office")}. Чтобы получить приз, ${managerLink("свяжитесь с администратором")}.</p>${previous?`<h3>Итоги ${previous.year} года</h3>${previous.winners.length?`<ol class="ranking-prizes-list">${previous.winners.map(w=>`<li><strong>${w.rank}. ${esc(w.name)}</strong><span>${w.score} ${pointsWord(w.score)}</span></li>`).join("")}</ol>`:"<p>В этом году призовых мест нет.</p>"}`:""}`);
    };
    const input = $("#ranking-search"), list = $(".ranking-list"), empty = $("#ranking-empty");
    input.oninput = () => {
      const query = input.value.trim().toLocaleLowerCase("ru").replace(/^@/, "");
      const visible = query ? ranked.filter(m => m.name.toLocaleLowerCase("ru").includes(query) || m.username?.toLowerCase().includes(query)) : ranked.slice(0,30);
      residentInfoCleanup();
      list.innerHTML = rows(visible);
      empty.textContent = query ? "Мастеры не найдены." : "В рейтинге пока нет мастеров.";
      empty.hidden = visible.length > 0;
      mountResidentInfo();
    };
    list.onclick = event => {
      const row = event.target.closest(".ranking-row");
      if (row && !event.target.closest("a,button")) location.hash = row.dataset.profileUrl;
    };
    mountResidentInfo();
  }
  return {html,mount};
}
function profileFormHTML() {
  const profile = me.profile || {};
  const master = me.accountType === "master";
  const cities = [["Москва", "Москва"], ["СПБ", "Санкт-Петербург"]];
  if (!profile.city) cities.unshift(["", "Выбрать город"]);
  return `<form id="profile-form" class="profile-form">
    <div class="profile-avatar-picker file-upload-zone">
      <span class="profile-avatar-preview"><img src="${esc(accountAvatar())}" alt=""></span>
      <div class="profile-avatar-picker__copy"><button class="chrome" type="button" id="avatar-choose">${profile.avatar ? "Заменить фото" : "Выбрать фото"}</button>
        <small>JPG, PNG или WebP до 5 МБ</small>
        <span id="avatar-upload-status" class="file-upload-status" role="status"></span>
      </div>
      <input type="file" id="profile-avatar-file" accept="image/jpeg,image/png,image/webp" hidden>
      <input type="hidden" name="avatar" value="${esc(profile.avatar || "")}">
    </div>
    <div class="form-grid">
      ${field("name", "Имя", me.name, "text", 'required maxlength="100" autocomplete="name"')}
      ${master ? `${select("city", "Город", cities, profile.city || "")}
        ${field("birthDate", "Дата рождения", profile.birthDate || "", "date", 'data-styled="true" autocomplete="bday" max="' + today() + '"')}
        ${field("experience", "Стаж", profile.experience || "", "text", 'maxlength="80" placeholder="Например, 5 лет"')}
        ${field("specialty", "Стиль", profile.specialty || "", "text", 'maxlength="100"')}
        ${field("status", "Статус", profile.status || "", "text", 'maxlength="100"')}
        <label class="field wide"><span>Краткое описание</span><textarea name="bio" maxlength="1000">${esc(profile.bio || "")}</textarea></label>` : ""}
    </div>
    <div class="profile-form__actions"><button class="chrome" type="submit">Сохранить</button></div>
  </form>`;
}

const profileSections = [["portfolio", "Работы"], ["drafts", "Эскизы"], ["about", "О себе"]];
function profileContentHTML() {
  return profileTab === "about"
    ? '<div id="profile-about"><p class="small muted" role="status">Загружаем раздел…</p></div>'
    : '<section id="profile-gallery" class="profile-gallery profile-gallery--tab"><p class="small muted" role="status">Загружаем фотографии…</p></section>';
}

function ownProfileCardHTML() {
  const master = me.accountType === "master", profile = me.profile || {};
  const id = me.publicProfileId || me.id;
  const username = me.username || window.DATA.masters.find(item => item.id === id)?.username;
  const path = window.Pages.masterProfilePath({ id, username });
  return `<div class="own-profile__card">
      <div class="own-profile__identity">
        <img class="own-profile__avatar" src="${esc(accountAvatar())}" alt="" width="68" height="68">
        <div class="own-profile__person">
          <h2>${esc(me.name)}${me.role === "resident" ? '<button type="button" class="resident-info-trigger" aria-label="Tattoo Office Club member" aria-haspopup="dialog" aria-controls="resident-info-popover" aria-expanded="false"><img class="resident-mark" src="assets/resident-mark.svg?v=clean-2" width="16" height="16" alt=""></button>' : ""}</h2>
          ${master ? `<p>${username ? "@" + esc(username) : "Tattoo Office Pass"}${profile.city ? " · " + esc(profile.city === "СПБ" ? "Санкт-Петербург" : profile.city) : ""}</p>` : ""}
        </div>

      </div>
      <div class="own-profile__actions">
        <button type="button" class="own-profile__edit" data-own-edit aria-haspopup="dialog">Редактировать</button>
        ${master ? `<a class="own-profile__view" href="${esc(path)}" data-profile-page-link target="_blank" rel="noopener noreferrer" aria-label="Открыть публичную страницу">Страница <svg class="ui-icon" aria-hidden="true"><use href="#ui-arrow-up-right"/></svg></a>
          ${window.Pages.masterShareButtonHTML()}` : ""}
        ${master ? '<a class="own-profile__settings" href="#/cabinet/profile/settings" data-profile-leave aria-label="Настройки профиля" title="Настройки профиля"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14m7-14v14m7-14v14"/><path d="M3 9h4m3 6h4m3-6h4" stroke-width="3"/></svg></a>' : ""}
      </div>
    </div>`;
}

function ownProfileHTML() {
  return `<section class="own-profile" aria-label="Ваш профиль">
    ${ownProfileCardHTML()}
    ${me.accountType === "master" ? `<div class="own-profile__tabs" role="tablist" aria-label="Публичная страница">${profileSections.map(([value, title]) => `<button type="button" id="profile-tab-${value}" role="tab" data-ptab="${value}" aria-controls="profile-pane" aria-selected="${profileTab === value}" tabindex="${profileTab === value ? 0 : -1}"><span class="pin" aria-hidden="true"></span>${title}</button>`).join("")}</div>
    <div class="own-profile__pane" id="profile-pane" role="tabpanel" aria-labelledby="profile-tab-${profileTab}">${profileContentHTML()}</div>` : ""}
  </section>`;
}

function profileSettingsHTML(personalPoints) {
  const master = me.accountType === "master";
  const disclosure = '<svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-right"/></svg>';
  const telegram = me.telegramLinked
    ? '<li class="profile-settings__static"><span>Telegram</span><small>Подключён</small></li>'
    : pub.telegramEnabled
      ? `<li><a href="/api/auth/telegram"><span>Подключить Telegram</span>${disclosure}</a></li>`
      : '';
  return `<div class="profile-settings">
    ${master ? `<section>
      <h2>Публичная страница</h2>
      <ul>
        <li><button type="button" data-edit-master-pass aria-haspopup="dialog"><span>Адрес профиля${me.username ? `<small>@${esc(me.username)}</small>` : ""}</span>${disclosure}</button></li>
        <li><label class="profile-settings__visibility"><span>Показывать в рейтинге</span><input type="checkbox" role="switch" id="profile-ranking-visible" ${me.profile?.rankingVisible !== false ? "checked" : ""}><span class="profile-settings__track" aria-hidden="true"></span></label></li>
        ${personalPoints ? `<li class="profile-settings__static"><span>Баллы Top artists<small>За завершённые и оплаченные сеансы</small></span><strong>${personalPoints.score.toLocaleString("ru-RU")}</strong></li>` : ""}
      </ul>
    </section>` : ""}
    <section>
      <h2>Аккаунт</h2>
      <ul>
        <li class="profile-settings__static"><span>Почта<small>${esc(me.email)}</small></span></li>
        ${telegram}
        <li><button type="button" id="profile-password" aria-haspopup="dialog"><span>Сменить пароль</span>${disclosure}</button></li>
      </ul>
    </section>
  </div>`;
}

async function cabinetProfilePage(settings) {
  if (!me) return authPage(false);
  const master = me.accountType === "master";
  const points = settings && master ? await api("/me/ranking").catch(() => null) : null;
  return win(settings ? "Настройки" : "Профиль", `<div class="cabinet-profile-page">${settings ? profileSettingsHTML(points) : ownProfileHTML() + (master ? "" : profileSettingsHTML(null))}</div>`, settings ? "cabinet/profile" : "cabinet");
}
function bookingTransferButton(booking, city) {
  return `<button type="button" class="chrome" data-pick-slot="${booking.id}" data-city="${esc(city)}" data-hours="${booking.tariff}">Выбрать новую дату</button>`;
}
function bookingBalanceSection(bookings, payments) {
  const fees = new Map(payments.filter(p => p.kind === "booking_fee" && p.status === "paid")
    .map(p => [p.booking_id, p]));
  const available = bookings.filter(b => b.status === "awaiting_date" && paidBooking(b) && fees.has(b.id));
  const amount = available.reduce((sum, b) => sum + fees.get(b.id).amount, 0);
  const cards = available.map(b => `<article class="note-paper"><div class="cabinet-expenses__head"><span>Бронь № ${b.id.slice(0,8)}</span><strong>${money(fees.get(b.id).amount)}</strong></div><p class="small muted">${esc(CITY_LABELS[b.policy.city])} · ${b.tariff} ч</p>${bookingTransferButton(b,b.policy.city)}</article>`).join("");
  return { amount, count:available.length, html:available.length
    ? `<section class="cabinet-expenses" aria-label="Оплаченные брони"><h3>Для бронирования</h3><p class="small muted">Выберите новое время по уже оплаченной брони.</p>${cards}</section>`
    : "" };
}
function shopSession(booking) {
  if (booking.status !== "confirmed" || booking.policy?.masterConfirm === "awaiting") return false;
  if (trackedSession(booking)) return Boolean(booking.started_at && !booking.finished_at);
  return Date.parse(booking.starts_at) <= Date.now() && Date.parse(booking.ends_at) > Date.now();
}
function shopPage(bookings) {
  const items = pub.catalog.filter(x => x.shop);
  const sessions = bookings.filter(shopSession);
  return `<section class="cabinet-expenses" aria-label="Tattoo Office Shop"><h3>Tattoo Office Shop</h3>
    ${sessions.length ? "" : '<p class="small muted">Товар можно добавить во время сеанса.</p>'}
    ${items.length ? items.map(x => `<article class="note-paper"><div class="cabinet-expenses__head"><span>${esc(x.name)}</span><strong>${catalogPriceLabel(x)}</strong></div><p class="small muted">${x.onlineReceipt === false ? "Оплата этой позиции пока недоступна" : x.stock ? `В наличии ${x.stock} шт.` : "Нет в наличии"}</p>
      <button type="button" class="chrome" data-shop-add="${x.id}" ${sessions.length && x.stock && x.price && x.onlineReceipt !== false ? "" : "disabled"}>Добавить в сеанс</button></article>`).join("") : '<p class="small muted">Товары скоро появятся.</p>'}</section>`;
}
function cabinetNavigation({ activeCount, completed, balance, unread }) {
  const groups = [
    ["Студия", [
      ["bookings", "Мои брони", '<use href="#ui-calendar"/>', activeCount],
      ["history", "Архив", '<use href="#ui-history"/>', completed],
      ["balance", "Баланс", '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18m-5 5h2"/>', money(balance)],
      ...(me.accountType === "master" ? [["shop", "Tattoo Office Shop", '<path d="M5 8h14l2 13H3L5 8zM9 10V6a3 3 0 0 1 6 0v4"/>']] : []),
    ]],
    ["Аккаунт", [
      ["notifications", "Входящие", '<path d="M3 15v4h18v-4l-3-9H6l-3 9zm0 0h6l1 2h4l1-2h6"/>', unread || null],
      ["profile", "Профиль", '<use href="#ui-user"/>'],
    ]],
  ];
  return `<nav class="cabinet-nav" aria-label="Разделы личного кабинета">${groups.map(([group, entries]) => `<section class="cabinet-nav__group" aria-label="${group}">
    <h3>${group}</h3>
    <ul>${entries.map(([key, title, shape, meta]) => {
      const row = `<span class="cabinet-nav__content">
        <span class="cabinet-nav__icon"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">${shape}</svg></span>
        <span class="cabinet-nav__label">${title}</span>
        <span class="cabinet-nav__value">${meta ?? ""}</span>
        <svg class="cabinet-nav__chevron ui-icon" aria-hidden="true"><use href="#ui-chevron-right"/></svg>
      </span>`;
      return key === "profile"
        ? `<li><a class="cabinet-nav__row" data-cabtab="profile" href="#/cabinet/profile">${row}</a></li>`
        : `<li><button type="button" class="cabinet-nav__row" data-cabtab="${key}" aria-controls="cabinet-panel" aria-pressed="${key === cabTab}">${row}</button></li>`;
    }).join("")}</ul>
  </section>`).join("")}</nav>`;
}

async function cabinetPage() {
  if (!me) return authPage(false);
  const data = await api("/bookings"),
    inbox = await api("/notifications"),
    active = data.bookings.filter((b) =>
      ["pending", "confirmed", "invoiced", "cancel_requested", "awaiting_date"].includes(
        b.status,
      ),
    ),
    done = data.bookings.filter((b) => b.status === "completed").length;
  const bookingBalance = bookingBalanceSection(active,data.payments);
  const running = active.find(b=>trackedSession(b) && b.started_at && !b.finished_at);
  const next = running || active.filter(b=>b.status !== "awaiting_date" && new Date(b.ends_at)>new Date()).sort((a,b)=>new Date(a.starts_at)-new Date(b.starts_at))[0];
  // Записи от администратора, которые ждут ответа мастера: «Подтвердить» или «Связаться с админом».
  const awaiting = active.filter((b) => b.policy?.masterConfirm === "awaiting");
  const awaitingBlock = awaiting.length ? `<section class="cabinet-confirm" aria-label="Записи ждут вашего подтверждения"><span class="eyebrow">НУЖНО ВАШЕ ПОДТВЕРЖДЕНИЕ</span>${awaiting.map((b) => `<article class="cabinet-confirm__item"><div><h3>${dateLabel(b.starts_at)} · ${timeLabel(b.starts_at)}—${timeLabel(b.ends_at)}</h3><p class="small muted">${esc(b.resource_name)} · до ${b.tariff} ч · без предоплаты. Администратор ${b.policy?.adminCreated && b.policy?.moved ? "перенёс" : "создал"} для вас эту запись.</p></div><div class="row"><button type="button" class="chrome pro-primary" data-master-confirm="${b.id}">Подтвердить</button><a class="chrome" href="${ADMIN_TELEGRAM}" target="_blank" rel="noopener noreferrer">Связаться с админом</a></div></article>`).join("")}</section>` : "";
  const pendingExpenses = data.payments.filter((p) => p.kind === "expense" && p.status === "pending");
  const expenseBlock = pendingExpenses.length ? `<section class="cabinet-expenses"><h3>Счета за расходы</h3>${pendingExpenses.map((p) => {
    const b = data.bookings.find((x) => x.id === p.booking_id);
    return `<article class="note-paper"><div class="cabinet-expenses__head"><span>${b ? dateLabel(b.starts_at) + " · " + esc(b.resource_name) : "Расходы по записи"}</span><strong>${money(p.amount)}</strong></div>${expenseLines(p.items)}<a class="chrome" href="#/payment/${p.id}">Открыть счёт</a></article>`;
  }).join("")}</section>` : "";
  let body = "";
  if (cabTab === "bookings")
    body = active.length
      ? active.filter(b => b !== next || !trackedSession(b)).map((b) => bookingItem(b, data.payments)).join("")
      : '<div class="empty">В вашем календаре пока тихо.<br><br><a href="#/booking">Забронировать первое место →</a></div>';
  if (cabTab === "shop") body = shopPage(active);
  if (cabTab === "history")
    body =
      data.bookings
        .filter((b) => !active.includes(b))
        .map((b) => bookingItem(b, data.payments))
        .join("") || '<div class="empty">Здесь будет история сеансов.</div>';
  if (cabTab === "balance")
    body = `<h3>Баланс</h3>${bookingBalance.html}${data.ledger.length || !bookingBalance.count ? `<p data-help class="small muted">Средства из истории операций используются для записей с предоплатой.</p><div class="table-wrap"><table><thead><tr><th>Дата</th><th>Операция</th><th>Сумма</th></tr></thead><tbody>${data.ledger.map((x) => `<tr><td>${dateLabel(x.created_at)}</td><td>${esc(x.description)}</td><td>${x.amount > 0 ? "+" : ""}${money(x.amount)}</td></tr>`).join("")}</tbody></table></div>${!data.ledger.length ? '<div class="empty">Операций пока нет.</div>' : ""}` : ""}`;
  if (cabTab === "notifications")
    body = inbox.notifications.length
      ? inbox.notifications
          .map((n) => notificationItem(n, data))
          .join("")
      : '<div class="empty">Входящих пока нет.</div>';
  const navigation = cabinetNavigation({
    activeCount: active.filter(booking => booking.status !== "awaiting_date").length,
    completed: done,
    balance: me.balance + bookingBalance.amount,
    unread: inbox.notifications.filter(item => !item.read_at).length,
  });
  const upcoming = next ? `<section class="cabinet-next"><span class="eyebrow">${running ? "Текущий сеанс" : "Ближайшая запись"}</span>${bookingItem(next,data.payments)}</section>` : "";
  return win(
    "Личный кабинет",
    `${testNote()}<div class="cabinet">
      <div class="cabinet-person">
        <img src="${esc(accountAvatar())}" alt="" width="47" height="47">
        <div class="cabinet-person__name"><strong>${esc(me.name)}</strong><span>${me.accountType === "master" ? "Tattoo Office Pass" : esc(me.email)}</span></div>
        <button id="logout" type="button" class="small cabinet-action">Выйти</button>
      </div>
      ${awaitingBlock}
      ${expenseBlock}
      ${navigation}
      <div id="cabinet-panel">
        <div class="cabinet-content">
          ${cabTab === "bookings" ? `<div class="cabinet-booking-quick"><a href="#/booking">Забронировать место <svg class="ui-icon" aria-hidden="true"><use href="#ui-arrow-up-right"/></svg></a></div>${upcoming}${loyaltyCard(data.loyalty, "")}` : ""}
          ${body}
        </div>
      </div>
    </div>`,
  );
}
function loyaltyCard(loyalty, accent) {
  const progress = loyalty?.progress || 0, cycle = loyalty?.cycle || 1;
  const stamps = Array.from({length:19},(_,i)=>`<span class="stamp ${i<progress?"used":""}" aria-label="Посещение ${i+1}${i<progress?" завершено":""}">${i<progress?"✓":String(i+1).padStart(2,"0")}</span>`).join("");
  return `<section class="stamp-card" style="${accent}"><div class="loyalty-heading"><div><h3>Каждое 20-е посещение — бесплатно</h3><p>${loyalty?.reserved ? "Бесплатное место уже забронировано" : progress === 19 ? "Следующая аренда места — в подарок" : `${19-progress} посещений до бесплатного места`}</p></div><span class="loyalty-counter">${progress}<small>/ 19</small></span></div><div class="stamps" aria-label="${progress} завершённых посещений в цикле ${cycle}">${stamps}<button class="stamp stamp--gift" type="button" id="loyalty-gift" aria-label="20-е посещение: условия бесплатной аренды" aria-haspopup="dialog">${icon("gift")}</button></div><div class="loyalty-foot"><span class="small muted">Цикл ${cycle}</span></div></section>`;
}
// Фото рабочего места: выбранное в Workspaces, иначе стандартное по порядку.
function resourcePhoto(r) {
  if (r?.photo) return r.photo;
  const index = pub.resources.findIndex((x) => x.id === r?.id);
  return `assets/interior/${[1,4,4,2][Math.max(0,index)%4]}.jpg`;
}
function placePhoto(booking) {
  return resourcePhoto(pub.resources.find((r) => r.id === booking.resource_id) || { id: booking.resource_id });
}
function notificationItem(n, data) {
  const lines = String(n.message || "").split("\n").map((line) => line.trim()).filter(Boolean);
  const text = lines.filter((line) => !/^https?:\/\/\S+\/#\/cabinet\/?$/.test(line));
  const code = text.join(" ").match(/Запись ([a-f0-9]{8})\b/i)?.[1];
  const matches = code ? data.bookings.filter(b=>b.id.startsWith(code)) : [];
  const booking = matches.length === 1 ? matches[0] : null;
  const expenseNotice = text[0] === "Выставлен счёт за расходы" || text[0] === "К записи добавлены расходы";
  const expenseDetails = text.slice(1).filter((line) => !/^Запись [a-f0-9]{8}$/i.test(line));
  const payments = booking ? data.payments.filter(p=>p.booking_id===booking.id&&p.status==='paid') : [];
  return `<article class="note-paper cabinet-notification ${booking?"cabinet-notification--booking":""}">${booking?`<img class="notification-photo" src="${placePhoto(booking)}" alt="${esc(booking.resource_name)}" loading="lazy">`:""}<div class="notification-summary"><span class="eyebrow">${dateLabel(n.created_at)}</span><h3>${esc(text[0] || "Уведомление")}</h3>${booking?`<p class="notification-place">${esc(booking.resource_name)}</p></div><div class="notification-details"><p>${dateLabel(booking.starts_at)} · ${timeLabel(booking.starts_at)}—${timeLabel(booking.ends_at)} (МСК)</p><p>До ${booking.tariff} ч · ${money(booking.total)}${booking.policy?.loyaltyFree?" · бесплатная аренда":""}</p>${expenseNotice ? expenseDetails.map(line => `<p>${esc(line)}</p>`).join("") : ""}${payments.map(p=>`<button type="button" class="receipt-link" data-payment-document="${p.id}">${icon("receipt")} ${paymentLabels[p.kind]} ${money(p.amount)} · ${pub.settings.mode==='test'?'Чек (тест)':'Чек'}</button>`).join("")}`:text.slice(1).map((line)=>`<p>${esc(line)}</p>`).join("")}</div></article>`;
}
function sessionDuration(start, end) {
  const minutes = Math.max(0, Math.floor((end - Date.parse(start)) / 60000));
  return `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`;
}
function bookingSession(b, fee) {
  const now = Date.now(), start = Date.parse(b.starts_at), end = Date.parse(b.ends_at);
  const running = b.status === "confirmed" && b.started_at && !b.finished_at;
  const canStart = b.status === "confirmed" && (b.policy?.bookingFee === 0 || fee?.status === "paid" || b.hold_status === "authorized") && !b.started_at && now < end;
  const intervals = b.segments?.length ? `<ul class="invoice-items"><li><span>${timeLabel(b.starts_at)}—${timeLabel(b.first_ends_at)}</span><strong>${esc(b.resource_name)}</strong></li>${b.segments.map(s => `<li><span>${timeLabel(s.startsAt)}—${timeLabel(s.endsAt)}</span><strong>${esc(s.resourceName)} · ${money(s.rate)}</strong></li>`).join("")}</ul>` : "";
  const status = fee ? "" : statusName[b.hold_status];
  return `${intervals}${status ? `<p class="small muted">${status} · 500 ₽</p>` : ""}
    ${running ? `<p>Сеанс идёт <strong data-session-elapsed="${esc(b.started_at)}">${sessionDuration(b.started_at,now)}</strong></p><p data-session-ended="${end}" ${now < end ? "hidden" : ""}>Забронированное время закончилось. Продлите сеанс, если место свободно, или завершите и оплатите.</p>` : ""}
    <div class="row">
      ${canStart ? `<button class="chrome" data-session-start="${b.id}" data-session-opens="${start}" data-session-closes="${end}" ${start > now ? "disabled" : ""}>Начать сеанс</button>` : ""}
      ${running && now < end + 15 * 60000 ? `<button class="chrome" data-session-extend="${b.id}">Продлить или сменить место</button>` : ""}
      ${running ? `<button class="chrome" data-session-expenses="${b.id}">Добавить расход</button><button class="chrome pro-primary" data-session-finish="${b.id}" data-total="${b.total}">Завершить и оплатить</button>` : ""}
    </div><p class="small">${paidBooking(b) ? bookingTermsLink : holdTermsLink}</p>`;
}
function bookingItem(b, payments) {
  const payment = payments.find(
    (p) => p.booking_id === b.id && p.kind !== "expense" && p.status === "pending",
  );
  const hold = b.policy?.bookingPayment === "hold";
  const fee = payments.find(p => p.booking_id === b.id && p.kind === "booking_fee");
  const city = b.policy?.city || resourceCity(pub.resources.find(r => r.id === b.resource_id));
  const waiting = b.status === "awaiting_date";
  const canRelease = fee?.status === "paid" && b.status === "confirmed" && Date.parse(b.starts_at) - Date.now() > 48 * 3600000;
  const needsFeeRefund = paidBooking(b) && b.policy.bookingFee !== 0;
  const canCancel = needsFeeRefund
    ? !b.started_at && ["confirmed","awaiting_date","no_show"].includes(b.status) ||
      b.status === "pending" && new Date(b.starts_at) > new Date()
    : ["pending", "confirmed"].includes(b.status) && new Date(b.starts_at) > new Date();
  const paidExpenses = payments.filter((p) => p.booking_id === b.id && p.kind === "expense" && p.status === "paid");
  return `<article class="booking-item"><div><h3>${waiting ? "Выберите новую дату" : `${dateLabel(b.starts_at)} · ${timeLabel(b.starts_at)}—${timeLabel(b.ends_at)}`}</h3><p>${esc(CITY_LABELS[city])}${waiting ? "" : ` · ${esc(b.resource_name)}`} · до ${b.tariff} ч ${b.session_no ? "· сеанс " + b.session_no + "/20" : ""}</p><p class="muted">${money(b.total)}${trackedSession(b) ? " · стоимость сеанса" : " · предоплата " + money(b.deposit)}</p>${fee && fee.status !== "pending" ? `<p class="small"><a href="#/payment/${fee.id}">Бронирование ${money(fee.amount)} · ${paymentStatus(fee)}</a></p>` : ""}${expenseLines(b.extras)}${trackedSession(b) && !waiting ? bookingSession(b, fee) : ""}${paidExpenses.map((p) => `<p><a href="#/payment/${p.id}"><u>Расходы · ${money(p.amount)} · оплачено</u></a></p>`).join("")}${b.policy?.masterConfirm === "awaiting" ? '<span class="badge badge--awaiting">Ждёт вашего подтверждения</span>' : `<span class="badge ${b.status === "confirmed" ? "good" : ""}">${statusName[b.status]}</span>`}</div><div class="row">${payment ? `<a href="#/payment/${payment.id}" class="chrome">${payment.kind === "hold" ? "Подтвердить блокировку" : "Оплатить " + money(payment.amount)}</a>` : ""}${canRelease ? `<button type="button" class="chrome" data-release-slot="${b.id}">Перенести бронь</button>` : ""}${waiting && fee?.status === "paid" ? bookingTransferButton(b,city) : ""}${canCancel ? `<button class="small cabinet-action" data-cancel="${b.id}" data-fee="${needsFeeRefund && b.status !== "pending"}" data-hold="${hold}" data-cancel-hours="${Number(b.policy?.cancelHours ?? pub.settings.cancelHours)}" data-late-cancellation="${esc(b.policy?.lateCancellation ?? pub.settings.lateCancellation)}"><u>${needsFeeRefund && b.status !== "pending" ? "Отказаться от брони" : "отменить"}</u></button>` : ""}</div></article>`;
}
// Фото и сохранение личного дела — и во вкладке, и в окне «Редактировать профиль».
function mountProfileForm() {
  const form = $("#profile-form");
  const zone = $(".profile-avatar-picker", form);
  const status = $("#avatar-upload-status", form);
  const choose = $("#avatar-choose", form);
  const submit = $('button[type="submit"]', form);
  bindFileUpload(zone, $("#profile-avatar-file", form), choose, async files => {
    const file = files[0];
    if (!file || choose.disabled || form.getAttribute("aria-busy") === "true") return;
    const show = (message, error = false) => {
      status.textContent = message;
      zone.classList.toggle("has-error", error);
    };
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      show("Выберите JPG, PNG или WebP до 5 МБ.", true);
      return;
    }
    choose.disabled = submit.disabled = true;
    show("Подготавливаем фото…");
    try {
      const value = await compressImage(file, 90000, 320);
      form.elements.avatar.value = value;
      $(".profile-avatar-preview img", form).src = value;
      choose.textContent = "Заменить фото";
      show("Фото выбрано.");
    } catch (error) {
      show(error.message || "Не удалось прочитать фото.", true);
    } finally {
      choose.disabled = submit.disabled = false;
    }
  });
  onForm("#profile-form", async ({ name, ...profile }) => {
    if (choose.disabled) throw Error("Дождитесь загрузки фотографии.");
    if (!profile.city) delete profile.city;
    if (profile.status === undefined) profile.status = me.profile?.status || "";
    await api("/me", "PATCH", { name, profile });
    await refresh();
    const card = $(".own-profile__card");
    if (card) {
      card.outerHTML = ownProfileCardHTML();
      mountProfileCard();
    }
    $("#dialog").close();
    $(".own-profile__edit")?.focus({ preventScroll: true });
    notify("Профиль сохранён");
  });
}

function mountProfileCard() {
  const card = $(".own-profile__card");
  if (!card) return;
  window.Pages.mountMasterPass(card, notify);
  $("[data-profile-leave]", card)?.addEventListener("click", event => {
    if (!canLeaveProfileEditor()) event.preventDefault();
  });
  $("[data-own-edit]", card).onclick = () => {
    profileDialog("Редактировать профиль", profileFormHTML());
    mountProfileForm();
  };
}

function profileDialog(title, body) {
  const dialog = $("#dialog");
  dialog.classList.add("profile-dialog");
  dialog.setAttribute("aria-labelledby", "profile-dialog-title");
  dialog.addEventListener("close", () => {
    dialog.classList.remove("profile-dialog");
    dialog.removeAttribute("aria-labelledby");
  }, { once: true });
  modal(`<h2 id="profile-dialog-title">${title}</h2>${body}`);
}

function canLeaveProfileEditor() {
  const editor = $("#profile-pane :is(#profile-gallery, #profile-about)");
  if (editor?.getAttribute("aria-busy") === "true") {
    notify("Дождитесь сохранения изменений");
    return false;
  }
  return editor?.dataset.dirty !== "1" || confirm("В профиле есть несохранённые изменения. Покинуть редактор?");
}

function mountProfileContent(pane) {
  const gallery = $("#profile-gallery", pane);
  const root = gallery || $("#profile-about", pane);
  const loading = gallery
    ? mountGallery(root, api, notify, refresh, profileTab)
    : mountAboutEditor(root, {api});
  loading.catch(() => {
    if (root.isConnected) root.innerHTML = '<p class="form-error" role="alert">Не удалось загрузить раздел.</p><button class="chrome" type="button" data-profile-reload>Повторить</button>';
    $("[data-profile-reload]", root)?.addEventListener("click", () => {
      pane.innerHTML = profileContentHTML();
      mountProfileContent(pane);
    }, { once: true });
  });
}

function mountCabinetProfile() {
  mountProfileCard();
  const back = $(".window-head .back");
  back?.addEventListener("click", event => {
    if (!canLeaveProfileEditor()) event.preventDefault();
  });
  const tabs = $$("[data-ptab]");
  const pane = $("#profile-pane");
  if (pane) {
    mountProfileContent(pane);
    const selectTab = button => {
      if (profileTab === button.dataset.ptab || !canLeaveProfileEditor()) return;
      profileTab = button.dataset.ptab;
      for (const tab of tabs) {
        tab.setAttribute("aria-selected", String(tab === button));
        tab.tabIndex = tab === button ? 0 : -1;
      }
      button.focus({ preventScroll: true });
      pane.setAttribute("aria-labelledby", button.id);
      pane.innerHTML = profileContentHTML();
      mountProfileContent(pane);
    };
    tabs.forEach((tab, index) => {
      tab.onclick = () => selectTab(tab);
      tab.onkeydown = event => {
        const choices = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 };
        if (!(event.key in choices)) return;
        event.preventDefault();
        selectTab(tabs[choices[event.key]]);
      };
    });
  }
  const address = $("[data-edit-master-pass]");
  if (address) address.onclick = editMasterPass;
  const ranking = $("#profile-ranking-visible");
  if (ranking) ranking.onchange = async () => {
    const visible = ranking.checked;
    ranking.disabled = true;
    try {
      await api("/me", "PATCH", { name: me.name, profile: { rankingVisible: visible, status: me.profile?.status || "" } });
      me.profile = { ...me.profile, rankingVisible: visible };
      notify(visible ? "Профиль показывается в рейтинге" : "Профиль скрыт из рейтинга");
    } catch (error) {
      ranking.checked = !visible;
      notify(error.message);
    } finally {
      ranking.disabled = false;
    }
  };
  const password = $("#profile-password");
  if (password) password.onclick = () => {
    profileDialog("Сменить пароль", `<form id="password-form" class="profile-form">
      ${field("current", "Текущий пароль", "", "password", 'required autocomplete="current-password"')}
      ${field("password", "Новый пароль", "", "password", 'required minlength="12" maxlength="128" autocomplete="new-password"')}
      <button class="chrome" type="submit">Изменить пароль</button>
    </form>`);
    onForm("#password-form", async data => {
      const accountType = me.accountType;
      await api("/me/password", "POST", data);
      $("#dialog").close();
      await refresh();
      go(`login/${accountType === "customer" ? "customer" : "master"}`);
      notify("Пароль изменён. Войдите заново.");
    });
  };
}
function editMasterPass() {
  modal(`<h2>Юзернейм Tattoo Office Pass</h2>
    <form id="master-pass-form">
      ${field("username", "Публичный юзернейм", me.username || "", "text", 'maxlength="33" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="my_tattoo" aria-describedby="pass-rules pass-status"')}
      <p class="small muted" id="pass-rules">От 5 до 32 символов: латинские буквы, цифры и нижнее подчёркивание. Чтобы убрать юзернейм, оставьте поле пустым.</p>
      <p class="pass-editor__status small muted" id="pass-status" role="status"></p>
      <button type="submit" class="chrome">Сохранить</button>
    </form>`);
  const form = $("#master-pass-form");
  const input = form.elements.username;
  const status = $("#pass-status");
  let timer;
  let revision = 0;
  input.oninput = () => {
    clearTimeout(timer);
    const request = ++revision;
    const username = input.value.trim().replace(/^@/, "");
    status.textContent = "";
    if (!/^[a-zA-Z0-9_]{5,32}$/.test(username)) return;
    timer = setTimeout(async () => {
      try {
        const { available } = await api("/me/username?username=" + encodeURIComponent(username));
        if (revision === request && form.isConnected)
          status.textContent = available ? "Юзернейм свободен" : "Юзернейм уже занят";
      } catch {
        if (revision === request && form.isConnected)
          status.textContent = "Проверим юзернейм при сохранении";
      }
    }, 300);
  };
  $("#dialog").addEventListener("close", () => { clearTimeout(timer); revision++; }, { once: true });
  onForm("#master-pass-form", async (data) => {
    await api("/me/username", "PATCH", { username: data.username });
    $("#dialog").close();
    await refresh();
    await render();
    notify("Tattoo Office Pass обновлён");
  });
  input.focus();
}
function mountBookingTransfers() {
  $$("[data-release-slot]").forEach(button => button.onclick = () =>
    dialogForm("Перенести бронь", "<p>Текущее время освободится. Оплаченная бронь появится в разделе «Баланс», откуда можно выбрать новую дату без доплаты за бронирование.</p>",
      async () => {
        await api("/bookings/" + button.dataset.releaseSlot + "/transfer", "POST", {});
        cabTab = "balance";
      }));
  $$("[data-pick-slot]").forEach(button => button.onclick = () => {
    const { pickSlot, city, hours } = button.dataset;
    modal(`<h2>Новая дата бронирования</h2><p>${hours} ч · ${esc(CITY_LABELS[city])} · время московское</p>${field("transfer-date","Дата",today(),"date",`min="${today()}" max="${addDate(today(),180)}"`)}<div id="transfer-slots" aria-live="polite"></div>`);
    const date = $('[name="transfer-date"]'), results = $("#transfer-slots");
    let version = 0;
    async function update() {
      const current = ++version;
      results.textContent = "Проверяю свободное время…";
      try {
        const availability = await api("/availability?" + new URLSearchParams({date:date.value,duration:hours,city}));
        if (current !== version || !results.isConnected) return;
        const slots = availability.slots.filter(slot => slot.free.length);
        if (!slots.length) { results.textContent = "На этот день свободных мест нет."; return; }
        results.innerHTML = select("transfer-hour","Время",slots.map(slot => [slot.hour,bookingTimeRange(slot.hour,Number(hours))]),slots[0].hour) +
          '<div id="transfer-place"></div><button type="button" class="chrome" id="confirm-transfer">Подтвердить перенос</button>';
        const time = results.querySelector('[name="transfer-hour"]');
        const showPlaces = () => {
          const places = slots.find(slot => slot.hour === Number(time.value)).free.map(id => [id,pub.resources.find(r => r.id === id)?.name || "Рабочее место"]);
          results.querySelector("#transfer-place").innerHTML = select("transfer-resource","Рабочее место",places,places[0][0]);
        };
        time.onchange = showPlaces;
        showPlaces();
        results.querySelector("#confirm-transfer").onclick = async ({currentTarget}) => {
          currentTarget.disabled = true;
          try {
            await api("/bookings/" + pickSlot + "/transfer","POST",{date:date.value,hour:Number(time.value),resourceId:results.querySelector('[name="transfer-resource"]').value});
            $("#dialog").close();
            cabTab = "bookings";
            await render();
            notify("Бронь перенесена");
          } catch (error) { notify(error.message); await update(); }
        };
      } catch (error) { if (current === version) results.textContent = error.message; }
    }
    date.onchange = update;
    update();
  });
}
function mountBookingSessions() {
  $$("[data-session-start]").forEach(button => button.onclick = async () => {
    button.disabled = true;
    button.dataset.starting = "true";
    try {
      await api("/bookings/" + button.dataset.sessionStart + "/start","POST");
      await render();
    } catch (error) { notify(error.message); delete button.dataset.starting; button.disabled = false; }
  });
  $$("[data-session-finish]").forEach(button => button.onclick = () => {
    modal(`<h2>Завершить сеанс?</h2><p>К оплате по текущему счёту ${money(Number(button.dataset.total))}. Проверьте время и расходы в кабинете перед завершением.</p><button class="chrome" id="finish-session">Завершить и оплатить</button>`);
    $("#finish-session").onclick = async event => {
      const confirm = event.currentTarget;
      confirm.disabled = true;
      try {
        const {paymentId} = await api("/bookings/" + button.dataset.sessionFinish + "/finish","POST",{expectedTotal:Number(button.dataset.total)});
        $("#dialog").close();
        if (paymentId) go("payment/" + paymentId);
        else await render();
      } catch (error) { notify(error.message); confirm.disabled = false; }
    };
  });
  $$("[data-session-extend]").forEach(button => button.onclick = () => {
    const path = "/bookings/" + button.dataset.sessionExtend + "/extension";
    modal(`<h2>Продлить сеанс</h2>${select("session-extension-hours","Дополнительное время",[[3,"3 часа"],[6,"6 часов"],[12,"12 часов"]],3)}<div id="session-extension-places" aria-live="polite"></div>`);
    const hours = $('[name="session-extension-hours"]'), places = $("#session-extension-places");
    let current = 0;
    const update = async () => {
      const duration = Number(hours.value), revision = ++current;
      places.textContent = "Проверяю места…";
      try {
        const quote = await api(path + "?duration=" + duration);
        if (current !== revision) return;
        if (!quote.resources.length) { places.textContent = "На это время свободных мест нет."; return; }
        places.innerHTML = `<p>${dateLabel(quote.start)} · ${timeLabel(quote.start)}—${timeLabel(quote.end)} (МСК)</p><p>Продление ${money(quote.rate)} · итого ${money(quote.total)}</p>${select("session-extension-resource","Рабочее место",quote.resources.map(r=>[r.id,r.name]),quote.resources[0].id)}<button type="button" id="confirm-extension" class="chrome">Подтвердить продление</button>`;
        $("#confirm-extension").onclick = async ({currentTarget}) => {
          currentTarget.disabled = true;
          try {
            await api(path,"POST",{duration,start:quote.start,rate:quote.rate,resourceId:$('[name="session-extension-resource"]').value});
            $("#dialog").close();
            await render();
          } catch (error) { notify(error.message); await update(); }
        };
      } catch (error) { if (current === revision) places.textContent = error.message; }
    };
    hours.onchange = update;
    update();
  });
  $$("[data-session-expenses]").forEach(button => button.onclick = () => {
    const items = pub.catalog.filter(x => x.price > 0 && x.onlineReceipt !== false && (x.kind === "service" || x.stock > 0));
    if (!items.length) { notify("В каталоге нет доступных позиций"); return; }
    const requestId = crypto.randomUUID();
    dialogForm("Добавить расход", select("id","Позиция",items.map(x=>[x.id,x.name + " · " + money(x.price)]),items[0].id) +
      field("qty","Количество",1,"number",'min="1" max="100" required'), d =>
        api("/bookings/" + button.dataset.sessionExpenses + "/session-expenses","POST",{requestId,items:[{id:d.id,qty:Number(d.qty)}]}));
  });
}
setInterval(() => {
  const now = Date.now();
  $$("[data-session-elapsed]").forEach(el => {
    el.textContent = sessionDuration(el.dataset.sessionElapsed,now);
  });
  $$("[data-session-ended]").forEach(el => { el.hidden = now < Number(el.dataset.sessionEnded); });
  $$("[data-session-opens]:not([data-starting])").forEach(button => {
    button.disabled = now < Number(button.dataset.sessionOpens) || now >= Number(button.dataset.sessionCloses);
  });
}, 10000);
function mountCabinet() {
  mountBookingSessions();
  mountBookingTransfers();
  $$("[data-shop-add]").forEach(button => button.onclick = async () => {
    button.disabled = true;
    try {
      const {bookings} = await api("/bookings");
      const sessions = bookings.filter(shopSession);
      const item = pub.catalog.find(x => x.id === button.dataset.shopAdd && x.shop);
      if (!item || !sessions.length) { notify("Сеанс или товар недоступен"); return; }
      const requestId = crypto.randomUUID();
      const choices = sessions.map(b => [b.id,`${b.resource_name} · ${dateLabel(b.starts_at)}, ${timeLabel(b.starts_at)}`]);
      dialogForm(esc(item.name), select("booking","Сеанс",choices,choices[0][0]) +
        field("qty","Количество",1,"number",`min="1" max="${Math.min(100,item.stock)}" required`),
        d => api("/bookings/" + d.booking + "/session-expenses","POST",{requestId,shop:true,items:[{id:item.id,qty:Number(d.qty)}]}));
    } catch (error) { notify(error.message); }
    finally { button.disabled = false; }
  });
  if (!me) {
    mountAuth(false);
    return;
  }
  $$("[data-master-confirm]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { await api(`/bookings/${b.dataset.masterConfirm}/master-confirm`, "POST", {}); notify("Запись подтверждена"); await render(); }
    catch (error) { b.disabled = false; notify(error.message); }
  }));
  if ($("#loyalty-gift")) $("#loyalty-gift").onclick = () => modal(`<h2>20-е посещение — бесплатно</h2><p>После 19 завершённых посещений следующая аренда места бесплатна по выбранному тарифу.</p><p>Расходники и дополнительные услуги оплачиваются отдельно. Отменённые брони не считаются.</p>`);
  $$(".cabinet-nav button[data-cabtab]").forEach(button => button.onclick = async () => {
    if (button.dataset.cabtab === cabTab) return;
    const restoreFocus = document.activeElement === button;
    cabTab = button.dataset.cabtab;
    await render();
    if (restoreFocus) $('.cabinet-nav [aria-pressed="true"]')?.focus({ preventScroll: true });
  });
  $$("[data-payment-document]").forEach(button=>button.onclick=async()=>{
    const {payment:p, test:remoteTest, mode, provider} = await api("/payments/"+button.dataset.paymentDocument);
    const test = remoteTest || mode === "test";
    modal(`<h2>${test?"Тестовая оплата":"Подтверждение оплаты"}</h2><p>${provider==='yookassa'?"ЮKassa":"Tattoo Office"} · ${money(p.amount)}</p><p>${paymentLabels[p.kind]}</p><p class="small muted">№ ${esc(p.checkout_id||p.id)}</p><p>${test?"Тестовая операция: деньги не списывались. Фискальный чек не сформирован.":"Фискальный чек пока недоступен на сайте. После регистрации касса отправит его на электронную почту плательщика."}</p>`);
  });
  $("#logout").onclick = async () => {
    await api("/auth/logout", "POST");
    await refresh();
    go("masters");
  };
  $$("[data-cancel]").forEach(
    (b) =>
      (b.onclick = () => {
        const hours = Number(b.dataset.cancelHours);
        const late = b.dataset.lateCancellation === "review"
          ? "Позднюю отмену рассмотрит администратор."
          : `При отмене менее чем за ${hours} часов предоплата не возвращается на баланс.`;
        modal(
          `<h2>Отменить запись?</h2><p>${b.dataset.fee === "true" ? "Запись будет снята. Студия рассмотрит вопрос возврата и сообщит решение в личном кабинете." : b.dataset.hold === "true" ? `За ${hours} ч или раньше ЮKassa получит запрос на снятие блокировки. Позднюю отмену рассмотрит администратор.` : `При отмене не менее чем за ${hours} часов предоплата вернётся на баланс. ${late}`}</p>${b.dataset.hold === "true" ? `<p>${holdTermsLink}</p>` : ""}<button class="chrome" id="confirm-cancel">Да, отменить</button>`,
        );
        $("#confirm-cancel").onclick = async (e) => {
          e.currentTarget.disabled = true;
          try {
            await api("/bookings/" + b.dataset.cancel + "/cancel", "POST");
            $("#dialog").close();
            await refresh();
            await render();
            notify("Статус записи обновлён");
          } catch (error) {
            notify(error.message);
            e.currentTarget.disabled = false;
          }
        };
      }),
  );

}
let adminCache = false, openManualAfterRender = false, adminData,
  adminDate = today(),
  usersFilter = "all",
  masterKind = "all",
  manualPick = null,
  usersTag = "",
  scheduleView = "day",
  listStatus = "all",
  adminScrollTo = "";
// Обращения доступны отдельно от основного меню; точка отмечает новые.
function paintFeedbackDock(hasNew) {
  let dock = document.getElementById("adminFeedbackDock");
  if (!dock) {
    dock = document.createElement("button");
    dock.type = "button";
    dock.id = "adminFeedbackDock";
    dock.className = "admin-feedback-dock";
    dock.dataset.keepCase = "";
    dock.dataset.sfx = "open";
    dock.onclick = () => {
      adminTab = "feedback";
      document.body.classList.remove("mobile-menu-open");
      if (location.hash === "#/admin") render(); else go("admin");
    };
    // На компьютере — в правой колонке сразу под панелью аккаунта (не наезжает на неё),
    // на телефоне — над подвалом.
    const place = () => {
      if (window.isMobileLayout?.()) {
        const bottom = document.querySelector(".site-bottom");
        bottom.insertBefore(dock, bottom.querySelector(".foot"));
      } else document.getElementById("loginPanel").after(dock);
    };
    place();
    matchMedia("(max-width:700px)").addEventListener("change", place);
  }
  dock.classList.toggle("has-new", hasNew);
  dock.setAttribute("aria-current", adminTab === "feedback" ? "page" : "false");
  dock.setAttribute("aria-label", hasNew ? "Обращения — есть новые обращения" : "Обращения");
  dock.innerHTML = `<span class="admin-feedback-dock__icon" aria-hidden="true"><svg viewBox="0 0 24 20"><rect x="2" y="3" width="20" height="14" rx="2.5"/><path d="m3 5 9 7 9-7"/></svg>${hasNew ? '<i class="admin-feedback-dock__dot"></i>' : ""}</span><u>Обращения</u>`;
}
const cityTabs = () =>
  `<div class="tabs admin-city-tabs" role="tablist" aria-label="Студия">${CITY_IDS.map((id) => `<button type="button" role="tab" data-admin-city="${id}" aria-selected="${id === adminCity}">${CITY_LABELS[id]}${cityInfo(id).open ? "" : " · скоро"}</button>`).join("")}</div>`;
const table = (heads, rows) =>
  `<div class="table-wrap"><table><thead><tr>${heads.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>${!rows.length ? '<div class="empty">Пока пусто.</div>' : ""}`;
async function adminPage() {
  if (!me) return adminAuthPage();
  if (me.role !== "admin")
    return win("Служебный вход", "У вас нет доступа к этому разделу.");
  try { if (!(adminCache && adminData)) adminData = await api("/admin"); adminCache = false; }
  catch (error) {
    // Сессия закончилась (или тестовый сервер перезапустился) — показываем вход, а не ошибку.
    await refresh();
    if (me?.role !== "admin") return adminAuthPage();
    adminData = await api("/admin");
  }
  syncMasters(adminData.content);
  const a = adminData,
    copyButton = (value,label) => `<button type="button" class="admin-copy" data-copy-value="${esc(value)}" data-copy-label="${label}" aria-label="Скопировать ${label}" title="Скопировать ${label}"><svg viewBox="0 0 24 24" aria-hidden="true"><path data-copy-motion d="M10 8h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/></svg></button>`,
    pointsValue = id => {
      const master = a.masterPoints?.find(m => m.id === id || m.userId === id);
      return master ? master.score.toLocaleString("ru-RU") : "—";
    },
    s = pub.settings,
    tabs = [
      ["home", "Main"],
      ["users", "Users"],
      ["schedule", "Calendar"],
      ["workspaces", "Рабочие места"],
      ["catalog", "Товары и услуги"],
      ["finance", "Платежи"],
      ["pricing", "Цены и промокоды"],
      ["settings", "Настройки"],
      ["feedback", "Обращения"], ["profile", "Профиль"],
    ];
  if (AP.isShift()) for (const hidden of ["finance", "pricing", "settings"]) tabs.splice(tabs.findIndex((t) => t[0] === hidden), 1);
  if (adminTab === "masters") { adminTab = "users"; usersFilter = "master"; }
  // Сохраняем переходы со старых кнопок к истории записей.
  if (adminTab === "bookings") { adminTab = "schedule"; scheduleView = "list"; }
  if (!tabs.some((x) => x[0] === adminTab)) adminTab = tabs[0][0];
  const menu = $("#menuList");
  // Обращения доступны отдельной кнопкой под меню.
  paintFeedbackDock(a.feedback.some((f) => f.status === "new"));
  // Профиль администратора открывается через аватар и имя.
  const groups = [
    {label:"Main", target:"home", tabs:["home"], icon:"home"},
    {label:"Calendar", target:"schedule", tabs:["schedule"], icon:"schedule"},
    {label:"Users", target:"users", tabs:["users"], icon:"users"},
    {label:"Finance", target:"finance", tabs:["finance","pricing"], icon:"finance"},
    {label:"Studio", target:"workspaces", tabs:["workspaces","catalog","settings"], icon:"workspaces"},
  ];
  for (const g of groups) g.tabs = g.tabs.filter((t) => tabs.some((x) => x[0] === t));
  for (let i = groups.length - 1; i >= 0; i--) if (!groups[i].tabs.length) groups.splice(i, 1); else if (!groups[i].tabs.includes(groups[i].target)) groups[i].target = groups[i].tabs[0];
  UX.bottomNav(groups, adminTab);
  const group = groups.find(g => g.tabs.includes(adminTab));
  const navigation = groups.map(g => [g.tabs.includes(adminTab) ? adminTab : g.target, g.label]);
  menu.innerHTML = navigation.map(([value, label]) => `<li class="menu__item" ${value === adminTab ? 'aria-current="true"' : ""}><span class="${value === adminTab ? "bullet" : "pin"}"></span><button class="menu__link" data-admintab="${value}" ${value === adminTab ? 'aria-current="page"' : ""}>${label}</button></li>`).join("");
  requestAnimationFrame(() => window.TO?.refreshLayout());
  let body = "", homeHead = "";
  if (adminTab === "home") {
    const icon = (name) => `<svg class="ui-icon" aria-hidden="true"><use href="#ui-${name}"></use></svg>`;
    const pencil = '<svg class="admin-shortcut__pencil" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17.6V20h2.4l9.1-9.1-2.4-2.4L5 17.6zm13.7-8.9a.9.9 0 0 0 0-1.3l-1.1-1.1a.9.9 0 0 0-1.3 0l-1 1 2.4 2.4 1-1z"/><rect x="3" y="21.2" width="18" height="1.6" rx=".8"/></svg>';
    const calendar = '<svg class="admin-shortcut__calendar" viewBox="0 0 28 28" aria-hidden="true"><defs><linearGradient id="calBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdfdfd"/><stop offset="1" stop-color="#dcdcdc"/></linearGradient><linearGradient id="calTop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bdbdbd"/><stop offset="1" stop-color="#8f8f8f"/></linearGradient></defs><rect x="3" y="5" width="22" height="21" rx="3" fill="url(#calBody)" stroke="#9a9a9a"/><path d="M3 8a3 3 0 0 1 3-3h16a3 3 0 0 1 3 3v2H3z" fill="url(#calTop)"/><g fill="#6f6f6f">' + [7, 11, 15, 19].map((x) => `<rect x="${x}" y="2" width="1.6" height="6" rx=".8"/>`).join("") + '</g><g stroke="#d0d0d0" stroke-width=".7">' + [15, 19, 23].map((y) => `<path d="M4 ${y}h20"/>`).join("") + '</g></svg>';
    homeHead = `<div class="admin-home admin-home--head"><div class="admin-home__titlebar"><h2 class="admin-main-title"><svg class="admin-main-title__icon" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="mainPerson" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9c9c9"/><stop offset="1" stop-color="#8e8e8e"/></linearGradient></defs><circle cx="16" cy="10" r="6.5" fill="url(#mainPerson)"/><path d="M3.5 29c0-6.6 5.6-11 12.5-11s12.5 4.4 12.5 11z" fill="url(#mainPerson)"/></svg><u>Admin panel</u></h2>${cityTabs()}</div><div class="admin-shortcuts" data-keep-case><button class="admin-shortcut" id="manual-booking"><span class="admin-shortcut__plus" aria-hidden="true">+</span><u>new booking</u></button><button class="admin-shortcut" id="add-user"><span class="admin-shortcut__plus" aria-hidden="true">+</span><u>new user</u></button><button class="admin-shortcut" data-admintab="${AP.isShift() ? "settings" : "pricing"}">${pencil}<u>edit plans</u></button><button class="admin-shortcut" data-admintab="schedule">${calendar}<u>Calendar</u></button><button class="admin-shortcut" data-admintab="bookings">${icon("history")}<u>Booking history</u></button><button class="admin-shortcut" data-admintab="catalog"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8 7 4h10l3 4v12H4zM4 8h16m-10 4h4"/></svg><u>Товары и услуги</u></button></div></div>`;
    body = `<div class="admin-home">${await api("/admin/overview").then(AP.overviewHTML, () => "")}</div>`;
  }
  if (adminTab === "profile") body = `<div class="admin-profile"><div class="admin-profile__top"><p class="small muted"><span>${AP.isShift() ? "Админ смены" : "Администратор"}</span><span class="admin-profile__email">${esc(me.email || "вход по паролю")}</span></p><button type="button" class="chrome admin-back" data-admintab="home"><svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-left"></use></svg>Назад</button></div><form id="admin-profile-form"><h3>Личные данные</h3>${field("name","Имя",me.name,"text",'required maxlength="100"')}<button type="submit" class="chrome">Сохранить профиль</button></form>${AP.isShift() ? '<div class="admin-shift-note"><h3>Безопасность</h3><p class="small muted">Пароль для входа админа смены задаёт владелец студии. Чтобы сменить пароль, обратитесь к нему.</p></div>' : `<form id="admin-password-form"><h3>Безопасность</h3>${field("current","Текущий пароль","","password",'required autocomplete="current-password"')}${field("password","Новый пароль","","password",'required minlength="12" maxlength="128" autocomplete="new-password"')}<button type="submit" class="chrome">Изменить пароль</button></form>`}</div>`;
  if (adminTab === "schedule") {
    const cityResources = a.resources.filter((r) => resourceCity(r) === adminCity),
      cityIds = new Set(cityResources.map((r) => r.id)),
      inactive = cityResources.filter((r) => !r.active),
      dayCount = a.bookings.filter((b) => cityIds.has(b.resource_id) && new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Moscow" }).format(new Date(b.starts_at)) === adminDate && !["cancelled", "expired"].includes(b.status)).length,
      listed = a.bookings.filter((b) => cityIds.has(b.resource_id) && (listStatus === "all" || (listStatus === "active" ? ["pending", "confirmed", "invoiced", "cancel_requested", "awaiting_date"].includes(b.status) : b.status === listStatus)));
    const statusOptions = [["all", "Все"], ["active", "Активные"], ["confirmed", "Подтверждено"], ["pending", "Ожидает предоплаты"], ["invoiced", "Выставлен счёт"], ["cancel_requested", "Отмена на рассмотрении"], ["awaiting_date", "Ожидает новую дату"], ["completed", "Завершено"], ["no_show", "Неявка"], ["cancelled", "Отменено"]];
    // Строка дня: слева календарь и список, по центру дата (или «Все бронирования»), справа ночь (или статус).
    const dayLine = `<div class="pro-dayline"><div class="pro-dayline__left">${scheduleView === "list" ? '<button type="button" class="date-open" data-schedule-view="day" aria-label="Календарь: расписание дня" title="Расписание дня"><svg class="ui-icon" aria-hidden="true"><use href="#ui-calendar"></use></svg></button>' : `<input id="admin-date" type="date" value="${adminDate}" aria-label="Дата расписания">`}<button type="button" class="date-open pro-listbtn" data-schedule-view="${scheduleView === "list" ? "day" : "list"}" aria-pressed="${scheduleView === "list"}" aria-label="${scheduleView === "list" ? "Вернуться к расписанию дня" : "Все бронирования"}" title="${scheduleView === "list" ? "Расписание дня" : "Все бронирования"}"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg></button></div><div class="pro-dayline__center">${scheduleView === "list" ? '<strong class="pro-daynav__label">Все бронирования</strong>' : `<span class="pro-dayswitch"><button type="button" class="pro-dayarrow" data-day-shift="-1" aria-label="Предыдущий день"><svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-left"></use></svg></button><strong class="pro-daynav__label">${UX.fullDate(adminDate + "T12:00:00+03:00")}</strong><button type="button" class="pro-dayarrow" data-day-shift="1" aria-label="Следующий день"><svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-right"></use></svg></button></span>`}</div><div class="pro-dayline__right">${scheduleView === "list" ? `<div class="pro-dayline__filters">${select("listStatus", "Статус", statusOptions, listStatus)}</div>` : UX.nightToggle(s)}</div></div>`;
    body = `${dayLine}${manualPick && scheduleView === "day" ? `<div class="pro-pick-hint" role="status"><span><b>Выделите ячейки</b> нужного места и времени и нажмите «+ Запись» — форма откроется с этим местом, датой и временем.</span><button type="button" class="chrome" id="manual-pick-cancel">Отмена</button></div>` : ""}${scheduleView === "day" ? `${inactive.length ? `<p class="small muted pro-meta">Не принимают записи: ${inactive.map((r) => `${esc(r.name)} <button class="small" data-edit-resource="${r.id}"><u>изменить</u></button>`).join(", ")}</p>` : ""}${UX.scheduleTimeline(a, s, adminDate, adminCity)}` : `<div class="pro-scroll"><div data-own-search id="admin-bookings">${table(
      ["Сеанс", "Мастер / место", "Сумма", "Статус", ""],
      listed.map(
        (b) =>
          `<tr><td><button type="button" class="pro-link" data-booking-open="${b.id}">${UX.fullDate(b.starts_at)}</button><br>${timeLabel(b.starts_at)}—${timeLabel(b.ends_at)} · № ${b.session_no || "—"}</td><td><button type="button" class="pro-link" data-user-card="${b.user_id}">${esc(b.user_name)}</button><br><span class="muted">${esc(CITY_LABELS[resourceCity(a.resources.find((r) => r.id === b.resource_id))])} · ${esc(b.resource_name)}</span></td><td>${money(b.total)}<br><small class="muted">аванс ${money(b.deposit)}</small></td><td>${UX.bookingBadge(b)}</td><td><button type="button" data-booking-open="${b.id}">Открыть</button></td></tr>`,
      ),
    )}</div><h3 style="margin-top:30px">Закрытые интервалы</h3><div data-own-search>${table(
      ["Период", "Причина", ""],
      a.blocks.filter((b) => !b.resource_id || cityIds.has(b.resource_id)).map(
        (b) =>
          `<tr><td>${UX.fullDate(b.starts_at)} ${timeLabel(b.starts_at)} — ${UX.fullDate(b.ends_at)} ${timeLabel(b.ends_at)}</td><td>${esc(b.reason)}</td><td>${b.external ? '<span class="muted">Изменить в Google Calendar</span>' : `<button data-delete-block="${b.id}">Открыть время</button>`}</td></tr>`,
      ),
    )}</div></div>`}`;
  }
  if (adminTab === "pricing") body = UX.pricingHTML(a, s, adminCity);
  if (adminTab === "workspaces") {
    // Рабочие места студии в выбранном городе — так их видят мастера при аренде.
    const list = a.resources.filter((r) => resourceCity(r) === adminCity);
    body = `${`<p class="small muted pro-city-note">Город: <b>${esc(CITY_LABELS[adminCity])}</b> · переключается на главном экране</p>`}<div class="admin-tools workspace-tools"><button class="chrome" id="add-resource">+ Рабочее место</button></div><p data-help class="small muted">Места показываются мастерам при аренде в выбранном городе — с этой фотографией и названием. Место можно временно выключить («Принимать записи») или удалить. Место с прошлыми записями при удалении скрывается, история записей сохраняется.</p>${list.length ? `<div class="workspace-list">${list.map((r) => `<article class="workspace-card${r.active ? "" : " is-off"}"><img class="workspace-card__photo" src="${esc(resourcePhoto(r))}" alt="" loading="lazy"><div class="workspace-card__copy"><h3>${esc(r.name)}</h3><small>${r.active ? "Принимает записи" : "Не принимает записи"}</small>${AP.placeInfo(r, a)}</div><div class="workspace-card__actions"><button type="button" data-edit-resource="${r.id}">Изменить</button>${AP.isShift() ? "" : `<button type="button" data-place-hours="${r.id}">Часы работы</button>`}<button type="button" class="workspace-delete" data-delete-resource="${r.id}">Удалить</button></div></article>`).join("")}</div>` : `<div class="empty">В городе ${esc(CITY_LABELS[adminCity])} пока нет рабочих мест. Добавьте первое кнопкой «+ Рабочее место».</div>`}`;
  }
  if (adminTab === "users") {
    // «Пользователи»: все аккаунты (мастера, админы, клиенты) и карточки мастеров на сайте.
    const isAdmin = (u) => u.role === "admin" || u.account_type === "admin",
      isMaster = (u) => !isAdmin(u) && u.account_type === "master",
      shift = AP.isShift();
    // Админ смены видит только тату-мастеров: все, резиденты Private Club и обычные профили.
    if (shift && !["all", "resident", "guest"].includes(usersFilter)) usersFilter = "all";
    if (!shift && ["resident", "guest"].includes(usersFilter)) usersFilter = "all";
    const shown = a.users.filter((u) => (shift && !isMaster(u) ? false : usersFilter === "master" ? isMaster(u) : usersFilter === "admin" ? isAdmin(u) : usersFilter === "resident" ? isMaster(u) && u.role === "resident" : usersFilter === "guest" ? isMaster(u) && u.role !== "resident" : true) && (!usersTag || AP.userTags(u).some(([k]) => k === usersTag))),
      roleLabel = (u) => (u.account_type === "customer" ? "Клиент" : (u.role === "admin" && u.staff_level === "shift" ? "Админ смены" : {resident:"Club member",guest:"Мастер",admin:"Администратор"}[u.role])) + (u.role === "resident" && u.deposit_waived ? '<br><small>Без предоплаты · наличные</small>' : "");
    // Строка как в Календаре: слева круглые переключатели и действия, по центру заголовок, справа метка и поиск.
    const ico = (d) => `<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`,
      usersIcons = { all: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.7 3.5 2.8 3.5 5.6", master: "M4 20l4-1L19 8a2.1 2.1 0 0 0-3-3L5 16zM14 7l3 3", admin: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM9 12l2 2 4-4" },
      usersTitle = (shift ? { all: "Все тату-мастера", resident: "Private Club", guest: "Обычный профиль" } : { all: "Все пользователи", master: "Тату-мастера", admin: "Админы" })[usersFilter] || "Все пользователи",
      tagOptions = [["", "Все метки"], ...AP.TAG_FILTERS.map(([value, label]) => [value, `${label} · ${a.users.filter((u) => AP.userTags(u).some(([k]) => k === value)).length}`])];
    // Тату-мастера: единый список — аккаунты мастеров и карточки из архива (masterPoints с сервера).
    const masterView = shift || usersFilter === "master", kind = shift ? usersFilter : masterKind;
    const masterRows = !masterView ? [] : (() => {
      const known = new Set(), rows = (a.masterPoints || []).map((mp) => {
        const u = mp.userId ? a.users.find((x) => x.id === mp.userId) : null;
        if (u) known.add(u.id);
        const cardNo = mp.archive ? legacyMasters.findIndex((x) => x.id === mp.id) + 1 : 0;
        return { mp, u, cardNo, resident: u ? u.role === "resident" : !!mp.resident, archived: !!mp.archived };
      });
      for (const u of a.users) if (isMaster(u) && !known.has(u.id)) rows.push({ mp: { id: u.id, name: u.name, avatar: "", onMain: false }, u, cardNo: 0, resident: u.role === "resident" });
      // Сразу по рейтингу; место — общее среди всех мастеров (не меняется от фильтра).
      rows.sort((x, y) => (y.mp.score || 0) - (x.mp.score || 0) || String(x.mp.name).localeCompare(String(y.mp.name), "ru"));
      // Архив не занимает место в рейтинге: места пересчитываются без него, баллы сохраняются.
      let place = 0;
      rows.forEach((r) => { r.rank = r.archived ? null : ++place; });
      return rows.filter((r) => (kind === "archive" ? r.archived && !shift : !r.archived && (kind === "resident" ? r.resident : kind === "guest" ? !r.resident : true)) && (!usersTag || (r.u && AP.userTags(r.u).some(([k]) => k === usersTag))));
    })();
    const mainCards = (a.masterPoints || []).filter((m) => m.onMain);
    const masterRow = ({ mp, u, cardNo, resident, rank, archived }) => {
      const name = u?.name || mp.name;
      const medal = archived ? " mu-row--archived" : rank === 1 ? " mu-row--gold" : rank === 2 ? " mu-row--silver" : rank === 3 ? " mu-row--bronze" : "";
      const photo = `<span class="mu-photo"><img src="${esc(mp.avatar || window.DATA.defaultAvatar)}" alt="">${resident ? '<img class="mu-photo__mark" src="assets/resident-mark.svg?v=clean-2" alt="Club member" title="Club member">' : ""}</span>`;
      const identity = `<div class="mu-identity">${photo}<div class="admin-user-identity"><span class="admin-user-name">${u ? `<button type="button" class="pro-link" data-user-card="${u.id}">${esc(name)}</button>` : `<span>${esc(name)}</span>`}${copyButton(name, "имя")}</span>${(() => { const mail = u?.email || `${mp.id}@archive.tattoo-office`; return `<span class="admin-user-email${u ? "" : " is-placeholder"}" title="${u ? esc(mail) : "Служебная почта карточки — аккаунт не привязан"}"><span>${esc(mail)}</span>${copyButton(mail, "email")}</span>`; })()}</div></div>`;
      const status = archived ? "archive" : resident ? "resident" : "guest";
      const access = shift ? `<div class="admin-user-role">${resident ? "Club member" : "Обычный профиль"}</div>` : `<div class="mu-status-select"><select data-master-status="${esc(mp.id)}" aria-label="Статус ${esc(name)}">${[["guest", "Обычный профиль"], ["resident", "Club member"], ["archive", "В архив"]].map(([v, l]) => `<option value="${v}" ${status === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>${u && !u.active ? '<span class="admin-user-status">Доступ закрыт</span>' : ""}`;
      const points = `<div class="mu-points"><b>${(mp.score || 0).toLocaleString("ru-RU")}</b><span class="mu-points__tools"><button type="button" class="mu-icon" data-points-history="${esc(mp.id)}" aria-label="История баллов: ${esc(name)}" title="История баллов"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2"/></svg></button></span></div>`;
      const main = archived ? '<span class="small muted" title="Мастер в архиве — на главную поставить нельзя">в архиве</span>' : shift ? `<span class="small">${mp.onMain ? "На главной" : "—"}</span>` : `<label class="mu-switch" title="${mp.onMain ? "Убрать с главной" : "Добавить на главную"}"><input type="checkbox" data-main-master="${esc(mp.id)}" ${mp.onMain ? "checked" : ""} aria-label="Карточка ${esc(name)} на главной"><span aria-hidden="true"></span></label>${mp.onMain && !mp.avatar ? '<small class="mu-warn">нет фото — карточка не видна</small>' : ""}`;
      // Все прежние действия — компактными значками с подсказками.
      const ico = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
      const act = (attr, label, path, extra = "") => `<button type="button" class="mu-act${extra}" ${attr} aria-label="${label}" title="${label}">${ico(path)}</button>`;
      const actions = `<div class="admin-user-actions mu-actions">${u ? act(`data-edit-user="${u.id}"`, "Права и почта", "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6.5 8-6.5M15.5 20.5l.6-2.6 4.6-4.6a1.6 1.6 0 0 1 2.3 2.3l-4.6 4.6z") : ""}${cardNo && !shift ? act(`data-edit-master="${cardNo}"`, "Личное дело карточки", "M4 5h16v14H4zM8 10h4M8 14h8M15 9.5h2") + act(`data-link-master="${cardNo}"`, u ? "Аккаунт привязан — сменить или отвязать" : "Привязать аккаунт", "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1", u ? " is-on" : "") : ""}${u && archived && !shift ? act(`data-delete-user="${u.id}"`, `Удалить пользователя ${esc(name)}`, "M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6", " admin-user-remove") : ""}</div>`;
      return `<tr class="mu-row${medal}"><td class="mu-rank">${rank ?? "—"}</td><td>${points}</td><td>${identity}</td><td>${access}</td><td><span class="admin-user-balance">${!u || u.balance === null ? "—" : money(u.balance)}</span></td><td>${main}</td><td>${actions}</td></tr>`;
    };
    body = `<div class="pro-dayline users-line"><div class="pro-dayline__left"><div class="tabs admin-city-tabs users-tabs" role="tablist" aria-label="Кого показать">${shift
      // Админ смены: три значка; у выбранного пункта значок сменяется подписью, бегунок ездит за курсором.
      ? [["all", ico(usersIcons.all), "Все тату-мастера"], ["guest", '<svg class="ui-icon" aria-hidden="true"><use href="#ui-user"></use></svg>', "Обычный профиль"], ["resident", '<img src="assets/resident-mark.svg?v=clean-2" width="17" height="17" alt="">', "Club members"]].map(([value, icon, label]) => `<button type="button" role="tab" class="users-tab--morph" data-users-filter="${value}" aria-selected="${usersFilter === value}" aria-label="${label}"><span class="users-tab__ico" aria-hidden="true">${icon}</span><span class="users-tab__txt" aria-hidden="true">${label}</span></button>`).join("")
      : [["all", ico(usersIcons.all), 'aria-label="Все пользователи" title="Все пользователи"'], ["master", "Тату-мастера", ""], ["admin", "Админы", ""]].map(([value, label, extra]) => `<button type="button" role="tab" data-users-filter="${value}" aria-selected="${usersFilter === value}" ${extra}>${label}</button>`).join("")}</div>${shift ? "" : `<span class="users-line__gap" aria-hidden="true"></span><button type="button" class="date-open pro-listbtn" id="add-user" aria-label="Новый пользователь" title="Новый пользователь">${ico("M12 5v14M5 12h14")}</button>`}${shift ? "" : `<button type="button" class="date-open pro-listbtn" id="broadcast" aria-label="Рассылка" title="Рассылка">${ico("M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM4 7l8 6 8-6")}</button>`}${masterView && !shift ? `<button type="button" class="date-open pro-listbtn" id="main-cards" aria-label="Карточки на главной" title="Карточки на главной · ${mainCards.length}">${ico("M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z")}</button>` : ""}</div><div class="pro-dayline__center"><strong class="pro-daynav__label">${usersTitle} <span class="users-line__count">${masterView ? masterRows.length : shown.length}</span></strong></div><div class="pro-dayline__right"><div class="pro-dayline__filters">${masterView && !shift ? select("masterKind", "Тату-мастера", [["all", "Все"], ["guest", "Обычный профиль"], ["resident", "Резиденты"], ["archive", "Архив"]], masterKind) : select("usersTag", "Метка", tagOptions, usersTag)}<input id="list-search" class="pro-list-search" type="search" placeholder="${masterView ? "Поиск мастера" : "Поиск"}" aria-label="${masterView ? "Поиск по тату-мастерам" : "Поиск по пользователям"}"></div></div></div><p data-help class="small muted">Нажмите на имя, чтобы открыть карточку: брони, оплаты, заметки, пароль, баланс и вход от имени пользователя.</p><div class="pro-scroll" data-own-search>${masterView ? `<div class="admin-users-list admin-users-list--masters">${table(["№", "Баллы", "Мастер", "Статус", "Баланс", "На главной", "Действия"], masterRows.map(masterRow))}</div>` : `<div class="admin-users-list">${table(
      ["Пользователь", "Роль и доступ", "Баллы", "Баланс", "Действия"],
      shown.map(
        (u) =>
          `<tr><td><div class="admin-user-identity"><span class="admin-user-name"><button type="button" class="pro-link" data-user-card="${u.id}">${esc(u.name)}</button>${copyButton(u.name,"имя")}</span>${u.staff_level === "shift" && !u.email ? `<span class="admin-user-email"><span>Вход по паролю</span>${copyButton(shiftLoginLink(),"ссылку для входа")}</span>` : `<span class="admin-user-email"><span>${esc(u.email)}</span>${copyButton(u.email,"email")}</span>`}<span class="pro-tags">${AP.tagChips(u)}</span></div></td><td><div class="admin-user-role">${roleLabel(u)}</div><span class="admin-user-status${u.active ? " is-active" : ""}">${u.active ? "Активен" : "Доступ закрыт"}</span></td><td>${pointsValue(u.id)}</td><td><span class="admin-user-balance">${u.balance === null ? "—" : money(u.balance)}</span></td><td><div class="admin-user-actions"><button type="button" data-edit-user="${u.id}">Изменить</button>${u.id!==me.id && (!isMaster(u) || a.masterPoints?.find((m) => m.userId === u.id)?.archived) ? `<button type="button" class="admin-user-remove" data-delete-user="${u.id}" aria-label="Удалить пользователя ${esc(u.name)}" title="Удалить пользователя"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6m4-6v6"/></svg></button>` : ""}</div></td></tr>`,
      ),
    )}</div>`}</div>`;
  }
  if (adminTab === "catalog")
    body = `<div class="admin-tools">${AP.isShift() ? '<p class="small muted">На смене доступны приход и списание. Названия и цены редактирует владелец студии.</p>' : '<button class="chrome" id="add-catalog">+ Товар или услуга</button>'}</div>${table(
      ["Позиция", "Тип", "Цена", "Остаток", ""],
      a.catalog.map(
        (x) =>
          `<tr><td><span class="extra__name">${esc(x.name)}${catalogHelp(x)}</span> ${x.active ? "" : "(скрыто)"}</td><td>${x.shop ? "Tattoo Office Shop" : x.kind === "product" ? "Товар" : "Услуга"}</td><td>${catalogPriceLabel(x)}</td><td>${x.unlimited ? "Без ограничений" : x.kind === "product" ? `<span class="${x.stock <= (x.min_stock ?? 5) ? "pro-low" : ""}">${x.stock}</span> <small class="muted">мин. ${x.min_stock ?? 5}</small>` : "—"}</td><td>${x.kind === "product" && !x.unlimited ? `<button data-stock="${x.id}">Приход / списание</button> ` : ""}${AP.isShift() ? "" : `<button data-edit-catalog="${x.id}">Изменить</button>`}</td></tr>`,
      ),
    )}${AP.catalogExtrasHTML(a)}`;
  if (adminTab === "finance") body = AP.financeHTML(a, s);
  if (adminTab === "feedback") body = AP.feedbackHTML(a);
  if (adminTab === "settings")
    body = `<form id="settings-form"><fieldset class="admin-group"><legend>Студия и контакты</legend><div class="form-grid">${field("studioName", "Название", s.studioName)}${field("website", "Сайт в документах", s.website || "https://tattoo-office.com", "url")}${field("phone", "Телефон", s.phone)}${field("email", "Email студии", s.email, "email")}${select("openHour", "Открытие · МСК", Array.from({length:24},(_,h)=>[h,String(h).padStart(2,"0")+":00"]),s.openHour)}${select("closeHour", "Закрытие · МСК", Array.from({length:24},(_,i)=>[i+1,i===23?"00:00 следующего дня":String(i+1).padStart(2,"0")+":00"]),s.closeHour)}<p class="small muted wide" id="studio-hours-summary" aria-live="polite"></p></div></fieldset><fieldset class="admin-group"><legend>Студия по городам</legend><p data-help class="small muted">У каждой студии свой адрес и свои рабочие места. Часы работы общие для всех городов.</p>${`<p class="small muted pro-city-note">Город: <b>${esc(CITY_LABELS[adminCity])}</b> · переключается на главном экране</p>`}<div class="form-grid">${field("cityAddress", "Адрес студии", cityInfo(adminCity).address || "")}<label class="check wide"><input name="cityOpen" type="checkbox" ${cityInfo(adminCity).open ? "checked" : ""}><span>Запись в этом городе открыта${adminCity === "spb" ? "" : " (если выключено — на сайте «*soon»)"}</span></label></div><p class="small muted">Тарифы, предоплата и наценки — в разделе «Finance → Цены и промокоды».</p></fieldset><fieldset class="admin-group"><legend>Бронирование</legend><div class="form-grid">${field("cancelHours", "Бесплатная отмена за, ч", s.cancelHours, "number", 'min="1" max="168"')}${field("reminderHours", "Напомнить за, ч", s.reminderHours, "number", 'min="1" max="168"')}${select(
      "lateCancellation",
      "Поздняя отмена",
      [
        ["review", "На рассмотрение администратора"],
        ["retain", "Удержать предоплату по регламенту"],
      ],
      s.lateCancellation,
    )}</div></fieldset>${AP.settingsFieldset(s)}<fieldset class="admin-group"><legend>Призовой фонд · ${pub.prizeFund.year}</legend>${pub.prizeFund.prizes.map((p,i)=>field("rankingPrize"+i,(i+1)+"-е место",p,"text",'maxlength="200" placeholder="Приз объявим позже"')).join("")}<label class="check"><input type="checkbox" name="prizeExamples" ${pub.prizeFund.examples?"checked":""}><span>Показывать как примеры призов</span></label></fieldset><fieldset class="admin-group"><legend>Рейтинговые баллы</legend><p class="small muted">Баллы начисляются за стоимость аренды после завершения и полной оплаты сеанса. Изменение ставки пересчитывает баллы открытого сезона и личную статистику.</p><div class="form-grid">${field("points_bookingPoints", "Баллы за базовую стоимость аренды", s.rankingRules?.bookingPoints ?? 70, "number", 'required min="0" max="100000" step="1" data-plain-number="true"')}${field("points_bookingRubles", "Базовая стоимость аренды, ₽", s.rankingRules?.bookingRubles ?? 3200, "number", 'required min="1" max="100000" step="1" data-plain-number="true"')}</div></fieldset><fieldset class="admin-group"><legend>Реквизиты и документы</legend><div class="form-grid">${field("legalName", "Наименование ИП / ООО", s.legalName)}${field("inn", "ИНН", s.inn)}${field("ogrnip", "ОГРНИП", s.ogrnip || "")}${field("bankName", "Банк", s.bankName || "")}${field("bankBik", "БИК", s.bankBik || "")}${field("bankCorrespondent", "Корреспондентский счёт", s.bankCorrespondent || "")}${field("bankAccount", "Расчётный счёт", s.bankAccount || "")}${field("legalAddress", "Юридический адрес", s.legalAddress)}${field("rulesVersion", "Версия правил", s.rulesVersion)}<div class="wide">${textarea("rules", "Правила студии", s.rules)}${textarea("privacy", "Политика обработки данных", s.privacy)}${textarea("consent", "Отдельное согласие на обработку данных", s.consent)}${textarea("offer", "Оферта", s.offer)}</div></div><label class="check"><input name="legalApproved" type="checkbox" ${s.legalApproved ? "checked" : ""}><span>Документы проверены владельцем студии</span></label></fieldset><fieldset class="admin-group"><legend>Онлайн-оплата</legend>${select("mode","Режим",[["test","Тестовый"],["live","Боевой"]],s.mode)}<p class="small muted">При включении сайт проверит боевой магазин и подключение «Чеков от ЮKassa».</p></fieldset><button type="submit" class="chrome">Сохранить настройки</button></form><h3 style="margin-top:35px">Подключения</h3>${table(
      ["Сервис", "Ключи"],
      Object.entries(a.integrations || {}).map(
        ([k, v]) =>
          `<tr><td>${esc(k)}</td><td>${v ? "заданы на сервере" : "не подключён"}</td></tr>`,
      ),
    )}<div class="note-paper">${s.mode === "live" && pub.paymentEnabled ? "Боевые платежи включены." : "Боевые платежи выключены."}</div>${AP.settingsLogHTML(a)}`;
  const strip = `<a class="admin-strip" href="#/admin" data-admintab="home"><svg class="admin-strip__icon" viewBox="0 0 32 32" aria-hidden="true"><defs><linearGradient id="adminPerson" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9c9c9"/><stop offset="1" stop-color="#8e8e8e"/></linearGradient></defs><circle cx="16" cy="10" r="6.5" fill="url(#adminPerson)"/><path d="M3.5 29c0-6.6 5.6-11 12.5-11s12.5 4.4 12.5 11z" fill="url(#adminPerson)"/></svg><u>Admin panel</u></a>`;
  void strip;
  // Главный экран: «Admin panel» и кнопки стоят на месте, прокручивается только сводка под ними.
  if (adminTab === "home") return `<section class="window admin-window--main">${homeHead}<div class="admin-content" data-admin-section="home">${body}</div></section>`;
  return win(
    group?.label || tabs.find(([value]) => value === adminTab)?.[1] || "Управление студией",
    `${group?.tabs.length > 1 ? `<nav class="admin-subnav" aria-label="${group.label}">${group.tabs.map(value=>`<button type="button" data-admintab="${value}" data-label="${tabs.find(t=>t[0]===value)[1]}" ${value === adminTab ? 'aria-current="page"' : ""}>${tabs.find(t=>t[0]===value)[1]}</button>`).join("")}</nav>` : ""}<div class="admin-content" data-admin-section="${adminTab}">${body}</div>`,
  );
}
// Сжимает фото в браузере до JPEG нужного размера перед загрузкой на сервер.
async function compressImage(file, max, longest) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, longest / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.75, 0.62, 0.5]) {
      const value = canvas.toDataURL("image/jpeg", quality);
      if (value.length <= max) return value;
    }
    throw Error("Фотография слишком большая. Попробуйте другую.");
  } finally { bitmap.close(); }
}
function dialogForm(title, html, submit) {
  modal(
    `<h2>${title}</h2><form id="dialog-form">${html}<button type="submit" class="chrome">Сохранить</button></form>`,
  );
  UX.enhanceSelects($("#dialog-form"));
  onForm("#dialog-form", async (d) => {
    const result = await submit(d);
    $("#dialog").close();
    // В админке после действия обновляем только данные админки (быстро, без мигания);
    // если изменение уже применено на месте — перерисовываем без запроса к серверу.
    if (location.hash.startsWith("#/admin")) { adminCache = !!result?.__cached; await render(); refresh().catch(() => {}); }
    else { await refresh(); await render(); }
    notify("Сохранено");
  });
}
function invoiceDialog(b) {
  const content = trackedSession(b) ? `<p>Итог за ${b.tariff} ч и добавленные позиции — ${money(b.total)}. Счёт появится в кабинете мастера.</p>`
    : select("duration","Тариф после сеанса",[3,6,12].filter(h => h >= b.tariff).map(h => [h,`До ${h} часов`]),b.tariff) +
      `<p class="small muted">Предоплата ${money(b.deposit)} будет вычтена. Счёт появится в кабинете мастера.</p>`;
  return dialogForm("Итоговый счёт", content, d =>
    api(`/admin/bookings/${b.id}/invoice`, "POST", {duration:trackedSession(b) ? b.tariff : Number(d.duration)}));
}
function cancellationDialog(b) {
  const content = paidBooking(b)
    ? select("decision","Оплата за бронь",[["refund","Вернуть через ЮKassa"],["close","Закрыть без возврата"]],"refund") +
      field("reason","Основание для решения","","text",'required minlength="5" maxlength="500"')
    : trackedSession(b) ? "<p>Бронь будет отменена. ЮKassa получит запрос на снятие блокировки 500 ₽.</p>"
    : select("credit","Предоплата",[["yes","Вернуть на внутренний баланс"],["no","Удержать по регламенту"]],"yes");
  return dialogForm("Решение по отмене",content,d => api(`/admin/bookings/${b.id}/resolve-cancel`,"POST",
    {credit:d.credit === "yes",decision:d.decision,reason:d.reason}));
}
function mountAdmin() {
  if (adminScrollTo) {
    const target = document.getElementById(adminScrollTo);
    adminScrollTo = "";
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }));
  }
  if (!me) {
    mountAdminAuth();
    return;
  }
  if (!adminData) return;
  const a = adminData;
  const head = $(".window-head");
  if (head && !$("#admin-search")) head.insertAdjacentHTML("beforeend", `<div class="admin-head-actions">${adminTab !== "home" && adminTab !== "profile" ? '<button class="chrome admin-back" data-admintab="home"><svg class="ui-icon" aria-hidden="true"><use href="#ui-chevron-left"></use></svg>Назад</button>' : ""}<button type="button" class="admin-search" id="admin-search" aria-label="Поиск по админке (Ctrl+K)"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg><span>Поиск</span></button></div>`);
  $$("[data-copy-value]").forEach(button => button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copyValue);
      window.InterfaceMotion?.confirmCopy(button);
      notify(button.dataset.copyLabel === "имя" ? "Имя скопировано" : button.dataset.copyLabel === "ссылку для входа" ? "Ссылка для входа скопирована" : "Email скопирован");
    } catch { notify("Не удалось скопировать. Выделите текст и скопируйте вручную."); }
  });
  $$("[data-delete-user]").forEach(button => button.onclick = () => {
    const user=a.users.find(u=>u.id===button.dataset.deleteUser);
    modal(`<h2>Удалить пользователя?</h2><p>${esc(user.name)} · ${esc(user.email)}</p><p>Пользователь исчезнет из списка и потеряет доступ к аккаунту. История броней и платежей сохранится.</p><div class="admin-delete-actions"><button type="button" class="chrome" id="confirm-delete-user">Удалить пользователя</button><button type="button" class="chrome" id="cancel-delete-user">Отмена</button></div>`);
    $("#cancel-delete-user").onclick=()=>$("#dialog").close();
    $("#confirm-delete-user").onclick=async event=>{
      event.currentTarget.disabled=true;
      try {
        await api("/admin/users/"+encodeURIComponent(user.id),"DELETE");
        $("#dialog").close();await refresh();await render();notify("Пользователь удалён");
      } catch(error) {notify(error.message);if($("#confirm-delete-user"))$("#confirm-delete-user").disabled=false;}
    };
  });
  $$("[data-points-history]").forEach(button => button.onclick = async () => {
    const master = a.masterPoints.find(m => m.id === button.dataset.pointsHistory);
    try {
      const { history, score } = await api("/admin/masters/" + encodeURIComponent(master.id) + "/points-history");
      const sign = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toLocaleString("ru-RU");
      modal(`<h2>История баллов</h2><p class="small muted">${esc(master.name)} · сейчас ${(score ?? master.score ?? 0).toLocaleString("ru-RU")} ${master.score === 1 ? "балл" : "баллов"}</p>${history.length ? `<div class="mu-history-wrap"><table class="mu-history"><thead><tr><th>Дата</th><th>Действие</th><th>За что</th><th>Как</th><th>Баллы</th></tr></thead><tbody>${history.map(h => `<tr><td>${h.at ? `${UX.fullDate(h.at)}<br><small>${timeLabel(h.at)}</small>` : "—"}</td><td>${esc(h.action)}</td><td>${esc(h.reason)}</td><td>${esc(h.method)}</td><td class="mu-history__pts${h.points < 0 ? " is-minus" : ""}">${sign(h.points)}</td></tr>`).join("")}</tbody></table></div>` : '<p>Баллов пока нет. Они начисляются автоматически за завершённые и полностью оплаченные сеансы.</p>'}`);
      $("#dialog").classList.add("mu-history-dialog");
      $("#dialog").addEventListener("close", () => $("#dialog").classList.remove("mu-history-dialog"), { once: true });
    } catch (error) { notify(error.message); }
  });
  const content = $(".admin-content");
  if (content) {
    const settings = content.querySelector("#settings-form");
    if (settings) {
      const fields = [...settings.querySelectorAll(":scope > fieldset")];
      const sections = [
        ["Студия и бронирование", fields.slice(0,3)],
        ["Автоматизация", fields.slice(3,4)],
        ["Рейтинг мастеров", fields.slice(4,6)],
        ["Документы и подключения", fields.slice(6)],
      ];
      sections.forEach(([title, nodes], index) => {
        const section = document.createElement("details");
        section.className = "admin-settings-section";
        section.open = index === 0;
        const summary = document.createElement("summary");
        summary.textContent = title;
        section.append(summary);
        nodes[0].before(section);
        section.append(...nodes);
        if (index === 3) while (settings.nextSibling) section.append(settings.nextSibling);
      });
      settings.addEventListener("invalid", event => {
        const section = event.target.closest("details");
        if (section) section.open = true;
      }, true);
    }
    $$(".table-wrap", content).forEach((wrap, tableIndex) => {
      const headers = $$("th", wrap).map(cell => cell.textContent.trim());
      const rows = $$("tbody tr", wrap);
      rows.forEach(row => $$("td", row).forEach((cell, index) => {
        cell.dataset.label = headers[index] || "Действия";
        const value = document.createElement("div");
        value.className = "admin-cell-value";
        value.append(...cell.childNodes);
        cell.append(value);
      }));
      if (rows.length > 1 && !wrap.closest("[data-own-search]")) {
        const toolbar = document.createElement("div");
        toolbar.className = "admin-list-tools";
        const label = document.createElement("label");
        label.className = "field";
        label.innerHTML = `<span>Поиск в списке</span><input type="search" placeholder="Имя, дата, статус…" aria-label="Поиск в списке ${tableIndex + 1}">`;
        const count = document.createElement("span");
        count.className = "small muted";
        const update = () => {
          const query = label.querySelector("input").value.trim().toLocaleLowerCase("ru");
          let visible = 0;
          rows.forEach(row => {
            row.hidden = !row.textContent.toLocaleLowerCase("ru").includes(query);
            if (!row.hidden) visible++;
          });
          count.textContent = `${visible} из ${rows.length}`;
        };
        label.querySelector("input").addEventListener("input", update);
        toolbar.append(label, count);
        wrap.before(toolbar);
        update();
      }
    });
    const summaries = {
      catalog: [["Расходники", a.catalog.filter(x => x.kind === "product" && x.active).length], ["Услуги", a.catalog.filter(x => x.kind !== "product" && x.active).length]],
      feedback: [["Новые обращения", a.feedback.filter(f => f.status === "new").length], ["В работе", a.feedback.filter(f => f.status === "in_progress").length], ["Обработано", a.feedback.filter(f => f.status === "done").length]]
    };
    function safemodeLabel() { return pub.settings.mode === "test" ? "Тестовые оплаты" : "Успешные оплаты"; }
    if (summaries[adminTab]) {
      const summary = document.createElement("div");
      summary.className = "admin-summary";
      summary.innerHTML = summaries[adminTab].map(([label, value]) => `<div><span>${esc(label)}</span><strong>${esc(String(value))}</strong></div>`).join("");
      content.prepend(summary);
    }
  }
  onForm("#admin-profile-form", async d => { await api("/me", "PATCH", {name:d.name}); await refresh(); notify("Профиль сохранён"); render(); });
  onForm("#admin-password-form", async d => { await api("/me/password", "POST", d); await refresh(); go("admin/login"); notify("Пароль изменён. Войдите заново."); });
  $$("[data-admin-city]").forEach(
    (b) =>
      (b.onclick = () => {
        adminCity = b.dataset.adminCity;
        render();
      }),
  );
  $$("[data-admintab]").forEach(
    (b) =>
      (b.onclick = () => {
        if (!UX.confirmLeave()) return;
        adminTab = b.dataset.admintab;
        document.body.classList.remove("mobile-menu-open");
        $("#mobileMenuToggle").setAttribute("aria-expanded", "false");
        render();
      }),
  );
  if ($("#admin-date"))
    $("#admin-date").onchange = (e) => {
      adminDate = e.target.value || today();
      render();
    };
  // После создания админа смены — ссылка для входа с кнопкой «Скопировать».
  const shiftLinkDialog = (name) => {
    modal(`<h2>Админ смены добавлен</h2><p class="small muted">${esc(name || "Админ смены")} входит по этой ссылке только по паролю, который вы задали. Передайте ссылку и пароль лично.</p><div class="shift-link"><code>${esc(shiftLoginLink())}</code><button type="button" class="chrome" id="shift-link-copy">Скопировать ссылку</button></div>`);
    $("#shift-link-copy").onclick = async () => { try { await navigator.clipboard.writeText(shiftLoginLink()); notify("Ссылка для входа скопирована"); } catch { notify("Не удалось скопировать. Выделите ссылку и скопируйте вручную."); } };
  };
  // Админ смены — только имя и пароль, без почты (внутренний адрес создаёт сервер).
  const shiftUser = (u) => !!u && (u.role === "admin" || u.account_type === "admin") && u.staff_level === "shift";
  const userForm = (u, defaultRole = "guest") => {
    const isShiftUser = shiftUser(u), roles = [...Object.entries(roleName).filter(([r]) => me.role === "admin" || r === "guest")];
    if (!AP.isShift() && (!u || isShiftUser)) roles.push(["shift", "Админ смены (вход только по паролю)"]);
    dialogForm(
      u ? (isShiftUser ? "Админ смены" : "Права и почта") : "Новое личное дело",
      `${!u ? field("name", "Имя", "", "text", "required") : ""}${isShiftUser ? '<p class="small muted">Почты нет: админ смены входит только по паролю на странице «Вход для админа смены». Пароль задаётся в карточке.</p>' : `<div class="user-form-email">${field("email", "Email", u?.email || "", "email", "required")}</div>`}${!u ? field("password", "Временный пароль", "", "password", 'required minlength="12" maxlength="128"') : ""}${select("role", "Роль", roles, isShiftUser ? "shift" : u?.role || defaultRole)}${(!u || u.account_type === "master") ? `<div class="user-form-booking">${field("bookingLink","Ссылка на чат в Telegram",u?.booking_link||"","url",'maxlength="2048" placeholder="https://t.me/имя"')}</div>` : ""}${u ? `<label class="check"><input name="depositWaived" type="checkbox" ${u.deposit_waived ? "checked" : ""}> Без предоплаты · расчёт наличными</label><p data-help class="small muted">Только для резидентов. Применяется к новым записям.</p><label class="check"><input name="active" type="checkbox" ${u.active ? "checked" : ""}> Доступ активен</label>` : ""}`,
      (d) => {
        const body = { ...d };
        if (isShiftUser) body.role = "admin";
        if (!u && body.role === "shift") { delete body.email; delete body.bookingLink; }
        return api("/admin/users" + (u ? "/" + u.id : ""), u ? "PATCH" : "POST", {
          ...body,
          ...(u ? { active: d.active === "on", depositWaived: d.role === "resident" && d.depositWaived === "on" } : {}),
        }).then((result) => { if (!u && body.role === "shift") setTimeout(() => shiftLinkDialog(d.name), 350); return result; });
      },
    );
    // В новой анкете при выборе «Админ смены» поле почты и ссылка Telegram скрываются.
    if (!u) {
      const roleSelect = $('#dialog [name="role"]'), sync = () => {
        const shift = roleSelect?.value === "shift", passLabel = $('#dialog [name="password"]')?.closest("label")?.querySelector("span");
        if (passLabel) passLabel.textContent = shift ? "Пароль для входа" : "Временный пароль";
        $$("#dialog .user-form-email, #dialog .user-form-booking").forEach((el) => { el.hidden = shift; const input = $("input", el); if (input) { input.disabled = shift; if (input.name === "email") input.required = !shift; } });
      };
      roleSelect?.addEventListener("change", sync); sync();
    }
  };
  if ($("#add-user")) $("#add-user").onclick = () => userForm(null, adminTab === "users" && usersFilter === "admin" ? "admin" : "guest");
  $$("[data-users-filter]").forEach(
    (b) =>
      (b.onclick = () => {
        usersFilter = b.dataset.usersFilter;
        render();
      }),
  );
  // Статус мастера: обычный профиль, резидент или архив — сохраняется сразу.
  $$("select[data-master-status]").forEach((sel) => (sel.onchange = async () => {
    const id = sel.dataset.masterStatus, status = sel.value;
    if (status === "archive" && !(await new Promise((ok) => { modal(`<h2>Перенести в архив?</h2><p>Мастер пропадёт с сайта: с главной, из рейтинга и с личной страницы. В админке он останется в разделе «Архив», вернуть можно в любой момент.</p><div class="pro-panel__actions"><button type="button" class="chrome pro-primary" id="archive-yes">В архив</button><button type="button" class="chrome" id="archive-no">Отмена</button></div>`); let done = false; $("#archive-yes").onclick = () => { done = true; $("#dialog").close(); ok(true); }; $("#archive-no").onclick = () => $("#dialog").close(); $("#dialog").addEventListener("close", () => { if (!done) ok(false); }, { once: true }); }))) { adminCache = true; await render(); return; }
    sel.disabled = true;
    try {
      await api("/admin/masters/" + encodeURIComponent(id) + "/status", "PATCH", { status });
      const mp = adminData.masterPoints?.find((m) => m.id === id);
      if (mp) { mp.archived = status === "archive"; if (status !== "archive") mp.resident = status === "resident"; if (mp.userId) { const u = adminData.users.find((x) => x.id === mp.userId); if (u && status !== "archive") u.role = status; } }
      notify({ guest: "Обычный профиль", resident: "Club member", archive: "Мастер в архиве" }[status]);
      adminCache = true; await render(); refresh().catch(() => {});
    } catch (error) { notify(error.message); adminCache = true; await render(); }
  }));
  $$("[data-master-kind]").forEach((b) => (b.onclick = () => { masterKind = b.dataset.masterKind; adminCache = true; render(); }));
  // «На главной»: сразу сохраняем выбор и обновляем список без перезагрузки.
  const setMain = async (id, onMain) => {
    await api("/admin/masters/" + encodeURIComponent(id) + "/main", "PATCH", { onMain });
    const mp = adminData.masterPoints?.find((m) => m.id === id);
    if (mp) mp.onMain = onMain;
    const dm = window.DATA.masters.find((m) => m.id === id);
    if (dm) dm.onMain = onMain;
    notify(onMain ? "Карточка добавлена на главную" : "Карточка убрана с главной");
  };
  $$("[data-main-master]").forEach((input) => (input.onchange = async () => {
    input.disabled = true;
    try { await setMain(input.dataset.mainMaster, input.checked); adminCache = true; await render(); }
    catch (error) { input.checked = !input.checked; input.disabled = false; notify(error.message); }
  }));
  if ($("#main-cards")) $("#main-cards").onclick = () => {
    const paint = () => {
      const cards = (adminData.masterPoints || []).filter((m) => m.onMain);
      modal(`<h2>Карточки на главной</h2><p class="small muted">Эти мастера стоят карточками на главной странице. Без фото карточка на главной не показывается. Добавить мастера — переключатель «На главной» в списке.</p>${cards.length ? `<div class="main-cards">${cards.map((m) => `<figure class="main-card${m.avatar ? "" : " is-empty"}"><img src="${esc(m.avatar || window.DATA.defaultAvatar)}" alt=""><figcaption><b>${esc(m.name)}</b><small>${m.resident ? "Club member" : "Обычный профиль"}${m.avatar ? "" : " · нет фото"}</small></figcaption><button type="button" class="small" data-main-remove="${esc(m.id)}">Убрать</button></figure>`).join("")}</div>` : '<p>Пока на главной нет карточек.</p>'}<p><a class="chrome" href="#/masters">Открыть главную ↗</a></p>`);
      $$("[data-main-remove]").forEach((b) => (b.onclick = async () => { b.disabled = true; try { await setMain(b.dataset.mainRemove, false); paint(); } catch (error) { b.disabled = false; notify(error.message); } }));
      $$('#dialog a[href="#/masters"]').forEach((link) => link.addEventListener("click", () => $("#dialog").close()));
    };
    paint();
    $("#dialog").addEventListener("close", () => { adminCache = true; render(); }, { once: true });
  };
  const masterKindSelect = $('.admin-content [name="masterKind"]');
  if (masterKindSelect) masterKindSelect.onchange = () => { masterKind = masterKindSelect.value; adminCache = true; render(); };
  const usersTagSelect = $('.admin-content [name="usersTag"]');
  if (usersTagSelect) usersTagSelect.onchange = () => { usersTag = usersTagSelect.value; render(); };
  $$("[data-users-tag]").forEach((b) => (b.onclick = () => { usersTag = usersTag === b.dataset.usersTag ? "" : b.dataset.usersTag; render(); }));
  AP.mount(adminTab);
  $$("[data-edit-user]").forEach(
    (b) =>
      (b.onclick = () =>
        userForm(a.users.find((u) => u.id === b.dataset.editUser))),
  );
  const catalogForm = (x) =>
    dialogForm(
      x ? "Карточка позиции" : "Новая позиция",
      `${field("name", "Название", x?.name || "", "text", "required")}${select(
        "kind",
        "Тип",
        [
          ["product", "Товар"],
          ["service", "Услуга"],
        ],
        x?.kind || "product",
      )}${field("price", "Цена, ₽", (x?.price || 0) / 100, "number", 'required min="0" step="1"')}${field("stock", "Остаток", x?.stock || 0, "number", 'required min="0" step="1"')}${field("minStock", "Минимальный остаток (предупреждение)", x?.min_stock ?? 5, "number", 'required min="0" step="1" data-plain-number="true"')}${x?.unlimited ? "" : `<label class="check"><input name="shop" type="checkbox" ${x?.shop ? "checked" : ""}><span>Показать в Tattoo Office Shop</span></label><label class="check"><input name="receiptUnmarked" type="checkbox" ${x?.receipt_unmarked ? "checked" : ""}><span>Товар без обязательной маркировки · доступен для онлайн-оплаты</span></label>`}<label class="check"><input name="active" type="checkbox" ${x?.active !== false ? "checked" : ""}> Активна для записи и начисления расходов</label>`,
      (d) =>
        api("/admin/catalog", "POST", {
          ...d,
          id: x?.id,
          price: Math.round(Number(d.price) * 100),
          stock: Number(d.stock),
          minStock: Number(d.minStock),
          shop: d.shop === "on",
          receiptUnmarked: d.receiptUnmarked === "on",
          active: d.active === "on",
        }),
    );
  if ($("#add-catalog")) $("#add-catalog").onclick = () => catalogForm();
  $$("[data-edit-catalog]").forEach(
    (b) =>
      (b.onclick = () =>
        catalogForm(a.catalog.find((x) => x.id === b.dataset.editCatalog))),
  );
  const resourceForm = (r) => {
    const presets = [1, 2, 3, 4].map((n) => `assets/interior/${n}.jpg`),
      current = r ? resourcePhoto(r) : presets[0],
      choices = presets.includes(current) ? presets : [current, ...presets],
      option = (src) => `<label class="photo-choice"><input type="radio" name="photoChoice" value="${esc(src)}" ${src === current ? "checked" : ""}><img src="${esc(src)}" alt="" loading="lazy"></label>`;
    dialogForm(
      r ? "Рабочее место" : "Новое рабочее место",
      `${field("name", "Название", r?.name || "", "text", 'required maxlength="100"')}<fieldset class="photo-picker"><legend>Фотография</legend><div class="photo-picker__grid" id="photo-choices">${choices.map(option).join("")}</div><input type="hidden" name="photo" value="${esc(current)}"><input type="file" id="workspace-photo-file" accept="image/jpeg,image/png,image/webp" hidden><button type="button" class="chrome" id="workspace-photo-upload">Загрузить своё фото</button><p class="small muted" id="workspace-photo-status" role="status" aria-live="polite">JPG, PNG или WebP до 12 МБ.</p></fieldset>${select("city", "Город", CITY_IDS.map((id) => [id, CITY_LABELS[id]]), r ? resourceCity(r) : adminCity)}${field("calendarId", "Google Calendar ID", r?.calendar_id || "")}<label class="check"><input name="active" type="checkbox" ${r?.active !== false ? "checked" : ""}> Принимать записи</label>`,
      (d) => {
        const { photoChoice, ...data } = d;
        return api("/admin/resources", "POST", { ...data, id: r?.id, active: d.active === "on" });
      },
    );
    const form = $("#dialog-form"), status = $("#workspace-photo-status"), file = $("#workspace-photo-file"), upload = $("#workspace-photo-upload");
    const choose = () => (form.elements.photo.value = form.querySelector('[name="photoChoice"]:checked')?.value || "");
    form.addEventListener("change", (e) => { if (e.target.name === "photoChoice") choose(); });
    upload.onclick = () => file.click();
    file.onchange = async () => {
      const picked = file.files[0];
      file.value = "";
      if (!picked) return;
      if (!["image/jpeg", "image/png", "image/webp"].includes(picked.type) || picked.size > 12 * 1024 * 1024) { status.textContent = "Выберите JPG, PNG или WebP до 12 МБ"; return; }
      upload.disabled = true; status.textContent = "Загружаем фотографию…";
      try {
        const image = await compressImage(picked, 900000, 1600), thumbnail = await compressImage(picked, 60000, 400);
        const { src } = await api("/admin/media", "POST", { image, thumbnail });
        $("#photo-choices").insertAdjacentHTML("afterbegin", option(src));
        form.querySelector(`[name="photoChoice"][value="${src}"]`).checked = true;
        choose();
        status.textContent = "Фото загружено. Нажмите «Сохранить».";
      } catch (error) { status.textContent = error.message; }
      finally { upload.disabled = false; }
    };
  };
  if ($("#add-resource")) $("#add-resource").onclick = () => resourceForm();
  $$("[data-delete-resource]").forEach(
    (b) =>
      (b.onclick = async () => {
        const r = a.resources.find((x) => x.id === b.dataset.deleteResource);
        if (!r || !confirm(`Удалить рабочее место «${r.name}»?`)) return;
        b.disabled = true;
        try {
          const result = await api("/admin/resources/" + r.id, "DELETE");
          await refresh();
          await render();
          notify(result.archived ? "Место удалено. История записей сохранена." : "Место удалено");
        } catch (error) {
          b.disabled = false;
          notify(error.message);
        }
      }),
  );
  $$("[data-edit-resource]").forEach(
    (b) =>
      (b.onclick = () =>
        resourceForm(a.resources.find((x) => x.id === b.dataset.editResource))),
  );
  const openBlock = (preset = {}) => {
    const hh = (h) => String(h % 24).padStart(2, "0") + ":00", from = preset.hour ?? 10, to = preset.hours ? from + preset.hours : 22;
    const endDate = to >= 24 ? addDate(adminDate, 1) : adminDate;
      dialogForm(
        "Закрыть время",
        `${select("resourceId", "Рабочее место", [["", "Все места во всех городах"], ...a.resources.map((r) => [r.id, CITY_LABELS[resourceCity(r)] + " · " + r.name])], preset.resourceId || "")}${field("startsAt", "Начало (время Москвы)", adminDate + "T" + hh(from), "datetime-local", "required")}${field("endsAt", "Конец (время Москвы)", endDate + "T" + hh(to), "datetime-local", "required")}${field("reason", "Причина (необязательно)", "", "text", 'maxlength="200"')}`,
        (d) =>
          api("/admin/blocks", "POST", {
            ...d,
            startsAt: d.startsAt + ":00+03:00",
            endsAt: d.endsAt + ":00+03:00",
          }).then((r) => {
            // Сразу показываем закрытое время, не дожидаясь повторной загрузки.
            if (!r?.id) return r;
            adminData.blocks.unshift({ id: r.id, resource_id: d.resourceId || null, starts_at: new Date(d.startsAt + ":00+03:00").toISOString(), ends_at: new Date(d.endsAt + ":00+03:00").toISOString(), reason: d.reason || "Закрыто", external: false });
            return { __cached: true };
          }),
      );
  };
  if ($("#add-block")) $("#add-block").onclick = () => openBlock();
  $$("[data-delete-block]").forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          await api("/admin/blocks/" + b.dataset.deleteBlock, "DELETE");
          render();
        } catch (e) {
          notify(e.message);
        }
      }),
  );
  const openManual = (preset = {}) => {
      dialogForm(
        "Новая запись без предоплаты",
        `${select(
          "userId",
          "Мастер",
          a.users
            .filter((u) => u.active && ["resident", "guest"].includes(u.role))
            .map((u) => [u.id, u.name]),
          preset.userId || "",
        )}<div class="manual-pick"><button type="button" class="chrome" id="manual-pick"><svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4"/></svg>Выделить в календаре</button><span class="small muted">Выберите место и время, выделив ячейки в расписании дня</span></div>${field("date", "Дата", preset.date || adminDate, "date", "required")}${select("hour", "Начало, МСК", Array.from({ length: 24 }, (_, h) => [h, String(h).padStart(2, "0") + ":00"]), preset.hour ?? 10)}${select(
          "duration",
          "Тариф",
          [
            [3, "До 3 часов"],
            [6, "До 6 часов"],
            [12, "До 12 часов"],
          ],
          preset.hours > 6 ? 12 : preset.hours > 3 ? 6 : 3,
        )}${select(
          "resourceId",
          "Место",
          a.resources.filter((r) => r.active).map((r) => [r.id, CITY_LABELS[resourceCity(r)] + " · " + r.name]),
          preset.resourceId || a.resources.find((r) => r.active && resourceCity(r) === adminCity)?.id || "",
        )}${select("repeat", "Повторять", [[1, "Не повторять"], [4, "Каждую неделю · 4 раза"], [8, "Каждую неделю · 8 раз"], [12, "Каждую неделю · 12 раз"]], 1)}<label class="check"><input type="checkbox" name="skipConfirm"><span>Без подтверждения мастера</span></label><p data-help class="small muted">Сервер проверит доступность. Предоплата не требуется. При повторе занятые даты пропускаются. Мастер получит уведомление в Telegram, на почту и в кабинет и подтвердит запись; пока он не ответит, запись в календаре отмечена как «Ждёт подтверждения мастера». Отметьте «Без подтверждения мастера», чтобы запись сразу стала подтверждённой.</p>`,
        (d) => AP.manualRepeat(d),
      );
      mountManualPick();
  };
  // «Выделить в календаре»: закрываем окно, открываем расписание выбранного дня и ждём выделения ячеек.
  const mountManualPick = () => {
    const pick = $("#manual-pick");
    if (!pick) return;
    pick.onclick = () => {
      const form = $("#dialog-form");
      manualPick = { userId: form?.elements.userId?.value || "", date: form?.elements.date?.value || adminDate };
      $("#dialog").close();
      adminDate = manualPick.date; adminTab = "schedule"; scheduleView = "day";
      render();
    };
  };
  // «new booking» на главном: окно новой записи открывается поверх календаря.
  if ($("#manual-booking")) $("#manual-booking").onclick = () => {
    if (adminTab !== "home") return openManual();
    adminTab = "schedule"; scheduleView = "day"; openManualAfterRender = true; render();
  };
  if (openManualAfterRender && adminTab === "schedule") { openManualAfterRender = false; openManual(); }
  adminContext.openManual = () => openManual();
  adminContext.shiftDay = (n) => { adminDate = addDate(adminDate, n); render(); };
  const bookFromPick = (p) => { const preset = manualPick ? { ...p, userId: manualPick.userId, date: adminDate } : p; manualPick = null; $(".pro-pick-hint")?.remove(); openManual(preset); };
  UX.mountTimeline({ onBook: bookFromPick, onClose: (p) => openBlock(p) });
  if ($("#manual-pick-cancel")) $("#manual-pick-cancel").onclick = () => { manualPick = null; $(".pro-pick-hint")?.remove(); };
  // Перенос записи от администратора: спросить, нужно ли подтверждение мастера.
  const askMoveConfirm = () => new Promise((resolve) => {
    modal(`<h2>Перенести запись</h2><p class="small muted">Эту запись создал администратор. Мастер получит уведомление о новом времени.</p><div class="pro-panel__actions"><button type="button" class="chrome pro-primary" data-move-choice="ask">Попросить мастера подтвердить</button><button type="button" class="chrome" data-move-choice="skip">Перенести без подтверждения</button></div>`);
    let done = false;
    $$("[data-move-choice]").forEach((b) => (b.onclick = () => { done = true; $("#dialog").close(); resolve(b.dataset.moveChoice); }));
    $("#dialog").addEventListener("close", () => { if (!done) resolve(null); }, { once: true });
  });
  UX.mountDrag({ onMove: async (id, t) => {
    const moving = adminData.bookings.find((x) => x.id === id);
    let skipConfirm = false;
    if (moving?.policy?.adminCreated) {
      const choice = await askMoveConfirm();
      if (!choice) { adminCache = true; await render(); return; }
      skipConfirm = choice === "skip";
    }
    await api(`/admin/bookings/${id}/move`, "POST", { resourceId: t.rid, hour: t.hour, date: adminDate, skipConfirm });
    if (moving?.policy?.adminCreated) moving.policy = { ...moving.policy, masterConfirm: skipConfirm ? "skipped" : "awaiting" };
    // Перенос уже виден на экране: обновляем данные на месте, без перезагрузки и мигания.
    const b = adminData.bookings.find((x) => x.id === id);
    if (b) { const dur = new Date(b.ends_at) - new Date(b.starts_at), start = new Date(`${adminDate}T${String(t.hour).padStart(2, "0")}:00:00+03:00`); b.resource_id = t.rid; b.resource_name = adminData.resources.find((r) => r.id === t.rid)?.name || b.resource_name; b.starts_at = start.toISOString(); b.ends_at = new Date(start.getTime() + dur).toISOString(); }
    notify("Запись перенесена");
    adminCache = true; await render();
  } });
  $$("[data-new-slot]").forEach((b) => (b.onclick = () => { const [resourceId, hour] = b.dataset.newSlot.split("|"); bookFromPick({ resourceId, hour: Number(hour) }); }));
  $$("[data-day-shift]").forEach((b) => (b.onclick = () => { adminDate = b.dataset.dayShift === "0" ? today() : addDate(adminDate, Number(b.dataset.dayShift)); render(); }));
  $$("[data-schedule-view]").forEach((b) => (b.onclick = () => { scheduleView = b.dataset.scheduleView; render(); }));
  const statusFilter = $('.admin-content [name="listStatus"]');
  if (statusFilter) statusFilter.onchange = () => { listStatus = statusFilter.value; render(); };
  const listSearch = $("#list-search");
  if (listSearch) listSearch.oninput = () => { const q = listSearch.value.trim().toLocaleLowerCase("ru"); $$("[data-own-search] tbody tr").forEach((row) => { row.hidden = !!q && !row.textContent.toLocaleLowerCase("ru").includes(q); }); };
  if ($("#tl-night")) $("#tl-night").onclick = () => { UX.toggleNight(); render(); };
  // Во вкладке тату-мастеров «Поиск» в шапке ищет только по мастерам — переводит в поле поиска списка.
  const mastersSearch = adminTab === "users" && (usersFilter === "master" || AP.isShift()) ? $("#list-search") : null;
  if ($("#admin-search")) { $("#admin-search").onclick = mastersSearch ? () => { mastersSearch.focus(); mastersSearch.select(); } : UX.openSearch; $("#admin-search").title = mastersSearch ? "Поиск по тату-мастерам" : "Поиск по админке · Ctrl+K"; }
  UX.mountPricing(adminCity);
  UX.guardForms();
  UX.bindKeys();
  $$("[data-cash-payment]").forEach(button => button.onclick = () => dialogForm("Подтвердить наличный расчёт", '<p>Отметьте оплату только после получения наличных. Запись будет закрыта как оплаченная.</p>', () => api("/admin/payments/" + button.dataset.cashPayment + "/cash", "POST", {})));
  $$("[data-invoice]").forEach(button => button.onclick = () => invoiceDialog(a.bookings.find(b => b.id === button.dataset.invoice)));
  $$("[data-resolve]").forEach(button => button.onclick = () => cancellationDialog(a.bookings.find(b => b.id === button.dataset.resolve)));
  $$("[data-feedback]").forEach(
    (b) =>
      (b.onclick = async () => {
        try {
          await api("/admin/feedback/" + b.dataset.feedback, "PATCH", {
            status: b.dataset.status,
          });
          render();
        } catch (e) {
          notify(e.message);
        }
      }),
  );
  $$("[data-featured-master]").forEach((input) => {
    input.onchange = async () => {
      const m = masters.find((x) => x.id === +input.dataset.featuredMaster);
      input.disabled = true;
      try {
        await api("/admin/content/master-" + m.id, "PUT", {
          title: m.name, body: m.bio, specialty: m.specialty,
          bookingLink: m.bookingLink,
          portfolio: m.portfolio, drafts: m.drafts,
          published: true, featured: input.checked,
        });
        await refresh();
        await render();
        notify("Главная страница обновлена");
      } catch (error) {
        input.checked = !input.checked;
        input.disabled = false;
        notify(error.message);
      }
    };
  });
  $$('[data-link-master]').forEach(button=>button.onclick=async()=>{
    const master=legacyMasters[Number(button.dataset.linkMaster)-1];
    const {userId}=await api('/admin/masters/'+master.id+'/account');
    dialogForm('Привязать аккаунт',`<p>Карточка: ${esc(window.I18N.pick(master.name))}</p>${select('userId','Аккаунт мастера',[['','Отвязать аккаунт'],...adminData.users.filter(u=>u.account_type==='master'&&u.role!=='admin'&&u.active).map(u=>[u.id,u.name+' · '+u.email])],userId||'')}<p class="small muted">После привязки имя, резидентство, портфолио и статистика будут браться из этого аккаунта.</p>`,d=>api('/admin/masters/'+master.id+'/account','PUT',{userId:d.userId}));
  });
  $$("[data-edit-master]").forEach(
    (b) =>
      (b.onclick = () => {
        const m = masters.find((x) => x.id === +b.dataset.editMaster);
        dialogForm(
          "Личное дело мастера",
          `${field("title", "Имя", m.name, "text", "required")}${field("specialty", "Стиль", m.specialty)}${field("bookingLink", "Ссылка на чат менеджера для записи", m.bookingLink, "url")}<p data-help class="small muted">Можно указать t.me/имя или готовую ссылку Telegram Business t.me/m/код. Для каждого мастера сохраните ссылку с его текстом на одного менеджера. В Business-ссылках сообщение задаётся в Telegram; такие ссылки открываются без изменений.</p>${textarea("body", "О мастере", m.bio)}${field("portfolio", "Работы: tattoo-1, tattoo-2…", m.portfolio.join(", "))}${field("drafts", "Эскизы: draft-1, draft-2…", m.drafts.join(", "))}<label class="check"><input name="featured" type="checkbox" ${m.featured ? "checked" : ""}><span>Показывать на главной</span></label><p data-help data-help-for="[name=drafts]" class="small muted">Доступны tattoo-1…8 и draft-1…7 из загруженного архива.</p>`,
          (d) =>
            api("/admin/content/master-" + m.id, "PUT", {
              ...d,
              published: true,
              featured: d.featured === "on",
              portfolio: d.portfolio
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
              drafts: d.drafts
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            }),
        );
      }),
  );
  const settingsForm = $("#settings-form");
  if (settingsForm) {
    const opening = settingsForm.elements.openHour, closing = settingsForm.elements.closeHour;
    const syncHours = () => {
      for (const option of closing.options) option.disabled = Number(option.value) <= Number(opening.value);
      if (Number(closing.value) <= Number(opening.value)) {
        closing.value = String(Number(opening.value) + 1);
        closing.dispatchEvent(new Event("change", {bubbles:true}));
      }
      $("#studio-hours-summary").textContent = Number(opening.value) === 0 && Number(closing.value) === 24
        ? "Студия работает круглосуточно. Время по Москве."
        : `Рабочий день — ${Number(closing.value) - Number(opening.value)} ч. Время по Москве.`;
    };
    opening.addEventListener("change", syncHours); closing.addEventListener("change", syncHours); syncHours();
  }
  onForm("#settings-form", async (d) => {
    const automation = AP.settingsPayload(d);
    const { cityAddress, cityOpen, ...rest } = d,
      city = { open: cityOpen === "on", address: cityAddress || "" };
    await api("/admin/settings", "PATCH", {
      ...rest,
      cities: { [adminCity]: city },
      openHour: Number(d.openHour),
      closeHour: Number(d.closeHour),
      cancelHours: Number(d.cancelHours),
      reminderHours: Number(d.reminderHours),
      prizeFund:{year:pub.prizeFund.year,prizes:[0,1,2].map(i=>d["rankingPrize"+i]),examples:d.prizeExamples==="on"},
      rankingRules:Object.fromEntries(["bookingPoints","bookingRubles"].map(k=>[k,Number(d["points_"+k])])),
      legalApproved: d.legalApproved === "on",
      ...automation,
    });
    await refresh();
    notify("Настройки студии сохранены");
    render();
  });
}
function documentSections(text, titles = [], tag = "h2") {
  return String(text || "").trim().split(/\n\s*\n/).filter(Boolean).map((block, i) => {
    const lines = block.trim().split("\n");
    const explicit = /^(?:\d+[.)]\s|#{1,3}\s)/.test(lines[0]);
    const heading = explicit ? lines.shift().replace(/^#{1,3}\s/, "") : titles[i];
    return `<section class="document-section">${heading ? `<${tag}>${esc(heading)}</${tag}>` : ""}${lines.filter(Boolean).map(line => `<p>${esc(line)}</p>`).join("")}</section>`;
  }).join("");
}
function legalPage(key) {
  const s = pub.settings;
  const titles = {privacy:"Политика обработки данных",offer:"Оферта",booking:"Условия бронирования","booking-fee":"Условия платного бронирования","booking-hold":"Условия бронирования с блокировкой",data:"Согласие на обработку данных",info:"Реквизиты"};
  const headings = {
    privacy:["Какие данные мы обрабатываем","Для чего нужны данные и кто имеет доступ","Ваши права и срок хранения"],
    offer:["Рабочее место и стоимость","Подтверждение и перенос записи","Работа в студии и дополнительные услуги","Отмена и возврат"],
    data:["На что вы даёте согласие","Обработка данных и отзыв согласия"],
  };
  const details = (title, rows) => `<section class="document-details"><h2>${title}</h2><dl>${rows.filter(([,value])=>value).map(([label,value,href])=>`<div><dt>${label}</dt><dd>${href ? `<a href="${esc(href)}">${esc(value)}</a>` : esc(value)}</dd></div>`).join("")}</dl></section>`;
  const website = s.website || "https://tattoo-office.com";
  const contacts = details("Реквизиты и контакты",[
    ["Исполнитель / оператор",s.legalName],
    ["ОГРНИП",s.ogrnip],["ИНН",s.inn],
    ["Юридический адрес",s.legalAddress],
    ["Сайт",website.replace(/^https?:\/\//,""),/^https?:\/\//.test(website)?website:null],
    ["Электронная почта",s.email,s.email?"mailto:"+s.email:null],
    ["Телефон поддержки",s.phone,s.phone?"tel:"+s.phone.replace(/[^+\d]/g,""):null],
  ]);
  const bank = details("Банковские реквизиты",[
    ["Банк",s.bankName],["БИК",s.bankBik],["Корреспондентский счёт",s.bankCorrespondent],["Расчётный счёт",s.bankAccount],
  ]);
  const bookingKey = key === "booking" && pub.paidBooking ? "booking-fee" : key === "booking" && pub.bookingHold ? "booking-hold" : key;
  const intro = key === "info"
    ? '<div class="document-intro"><p>Tattoo Office — тату-студия и рабочее пространство для мастеров.</p><p>The Tattoo Office Private Club — клуб постоянных мастеров Tattoo Office с особыми условиями аренды.</p></div>'
    : bookingKey === "booking-fee"
      ? `<p><a href="#/legal/offer">Открыть основную оферту</a></p>${documentSections(pub.paidBookingTerms,[])}`
      : bookingKey === "booking-hold"
      ? `<p>Для записей с блокировкой 500 ₽. <a href="#/legal/offer">Открыть основную оферту</a></p>${documentSections(pub.bookingTerms,[])}`
      : bookingKey === "booking"
      ? '<p>Стоимость, способ подтверждения записи и правила отмены указаны в <a href="#/legal/offer">оферте</a> и при оформлении.</p>'
      : `${key === "offer" ? '<p>Если при оформлении указана плата за бронирование, действуют <a href="#/legal/booking-fee">условия платного бронирования</a>. Для этих записей положения ниже о предоплате и внутреннем балансе не применяются. Для записей с блокировкой действуют <a href="#/legal/booking-hold">условия блокировки на карте</a>.</p>' : ""}${documentSections(s[key === "data" ? "consent" : key],headings[key])}`;
  return win(titles[key] || "Документы", `<article class="prose legal-document">${intro}${contacts}${["info","offer"].includes(key)?bank:""}</article>`, legalReturnRoute.slice(2));
}
let lastRenderKey = "";
// Админка после перезагрузки открывается на том же разделе, дне и месте прокрутки.
const savedAdmin = (() => { try { return JSON.parse(sessionStorage.getItem("to.admin")) || {}; } catch { return {}; } })();
if (savedAdmin.tab) adminTab = savedAdmin.tab;
if (savedAdmin.date) adminDate = savedAdmin.date;
if (savedAdmin.view) scheduleView = savedAdmin.view;
if (savedAdmin.city) adminCity = savedAdmin.city;
const saveAdmin = (extra = {}) => { try { sessionStorage.setItem("to.admin", JSON.stringify({ ...JSON.parse(sessionStorage.getItem("to.admin") || "{}"), tab: adminTab, date: adminDate, view: scheduleView, city: adminCity, ...extra })); } catch {} };
let scrollSaveBound = false, lastRenderHash = null;
// Живое обновление: календарь админа и кабинет мастера сами подхватывают изменения
// (мастер подтвердил запись, админ создал или перенёс запись). Не мешает, пока открыт диалог или идёт ввод.
let pulseVersion = null, pulseBusy = false;
setInterval(async () => {
  const live = location.hash.startsWith("#/admin") || location.hash === "#/cabinet";
  if (!me || !live || pulseBusy || document.visibilityState !== "visible") { if (!live) pulseVersion = null; return; }
  if ($("#dialog")?.open || document.body.classList.contains("pro-dragging") || document.activeElement?.matches?.("input,textarea,select")) return;
  if ($("#office-view [aria-busy]")) return;
  pulseBusy = true;
  const hash = location.hash;
  try {
    const { v } = await api("/pulse");
    if (hash !== location.hash) return;
    const [bookings, unread] = String(v).split(":"), [oldBookings, oldUnread] = String(pulseVersion ?? "").split(":");
    const first = pulseVersion === null;
    pulseVersion = v;
    if (first) return;
    // Перерисовываем только когда изменились записи; новые уведомления — только если открыты «Входящие».
    const bookingsChanged = bookings !== oldBookings, inboxChanged = unread !== oldUnread && location.hash.startsWith("#/cabinet") && cabTab === "notifications";
    if (bookingsChanged || inboxChanged) { if (location.hash.startsWith("#/admin")) adminCache = false; await render(); }
  } catch {} finally { pulseBusy = false; }
}, 15000);
async function render() {
  activeBookingWheels?.destroy();
  activeBookingWheels = null;
  if (!$("#office-view")) return;
  residentInfoCleanup();
  const version = ++routeVersion;
  const hash = location.hash || "#/masters";
  const path = hash.replace(/^#\//, "").split("/");
  paintShell();
  try {
    let html,
      mount = () => {};
    if (window.OFFICE_PUBLIC_ONLY && ["login", "signup", "cabinet", "admin", "booking", "payment", "feedback", "book"].includes(path[0])) {
      $("#office-view").innerHTML = win("Личный кабинет", '<div class="service-pending"><h2>Запись и личный кабинет скоро откроются.</h2><p>Команда подключает защищённое хранение аккаунтов и расписание. Пока можно познакомиться с мастерами и пространством.</p><div><a class="chrome" href="#/masters">Мастера →</a><a class="chrome" href="#/interior">Пространство →</a></div></div>');
      return;
    }
    switch (path[0]) {
      case "ranking":
        ({html,mount} = await rankingPage());
        break;
      case "masters":
      case "":
        html = mastersPage();
        mount = mountMasters;
        break;
      case "master":
        // Мастер, добавленный только что в админке, может ещё не быть в загруженном каталоге.
        if (!window.DATA.masterById(path[1]) && !window.OFFICE_PUBLIC_ONLY) await refresh();
        html = masterPage(path[1]);
        mount = () => mountMaster(path[1]);
        break;
      case "interior":
        html = interiorPage();
        mount = () => {
          window.StudioModel?.mount($("#studio-model"));
          mountInteriorPhotos();
        };
        break;
      case "booking":
        if (me) me.loyalty = (await api("/bookings")).loyalty;
        if (draft.city && draft.step === 1) {
          const result = await api(
            `/availability?date=${draft.date}&duration=${draft.duration}&city=${draft.city}`,
          );
          if (version !== routeVersion || location.hash !== hash) return;
          const preferred = draft.hour;
          availability = result;
          if (!result.slots.some(slot => slot.hour === preferred && slot.free.length) && (preferred !== null || window.isMobileLayout())) {
            draft.hour = window.isMobileLayout() ? availableBookingHour(result.slots, preferred) : null;
            draft.resourceId = null;
          } else if (draft.resourceId && !result.slots.some(slot => slot.hour === preferred && slot.free.includes(draft.resourceId))) {
            draft.resourceId = null;
          }
        }
        html = bookingPage();
        mount = mountBooking;
        break;
      case "forgot":
      case "reset":
        html = recoveryPage(path[0] === "reset");
        mount = () => mountRecovery(path[0] === "reset");
        break;
      case "login":
      case "signup":
        // Профиль создают только тату-мастера.
        if (path[0] === "signup" && path[1] === "customer") { location.hash = "#/signup/master"; return; }
        html = authPage(path[0] === "signup");
        mount = () => mountAuth(path[0] === "signup");
        break;
      case "cabinet":
        if (me?.role === "admin") { adminTab = "profile"; go("admin"); return; }
        if (path[1] === "profile") {
          html = await cabinetProfilePage(path[2] === "settings" && me?.accountType === "master");
          mount = me ? mountCabinetProfile : () => mountAuth(false);
        } else {
          html = await cabinetPage();
          mount = mountCabinet;
        }
        break;
      case "admin":
        html = path[1] === 'login' ? adminAuthPage() : path[1] === 'shift' ? shiftAuthPage() : await adminPage();
        mount = path[1] === 'login' ? mountAdminAuth : path[1] === 'shift' ? mountShiftAuth : mountAdmin;
        break;
      case "payment":
        html = await paymentPage(path[1]);
        mount = () => {
          if ($("#upgrade-invoice"))
            $("#upgrade-invoice").onclick = async () => {
              try {
                await api(
                  "/bookings/" +
                    $("#upgrade-invoice").dataset.booking +
                    "/upgrade",
                  "POST",
                  { duration: Number($("[name=upgrade]").value) },
                );
                render();
              } catch (e) {
                notify(e.message);
              }
            };
          if ($("#card-pay"))
            $("#card-pay").onclick = async () => {
              try {
                $("#card-pay").disabled = true;
                const config = await api("/payments/" + path[1] + "/checkout", "POST");
                if (config.confirmationUrl) window.location.assign(config.confirmationUrl);
                else await render();
              } catch (e) {
                notify(e.message || "Не удалось открыть кассу");
                $("#card-pay").disabled = false;
              }
            };
          if ($("#payment-refresh")) $("#payment-refresh").onclick = () => render();
          if ($("#test-pay"))
            $("#test-pay").onclick = async (e) => {
              e.currentTarget.disabled = true;
              try {
                await api("/payments/" + path[1] + "/test", "POST");
                await refresh();
                notify("Тестовая оплата подтверждена");
                go("cabinet");
              } catch (error) {
                notify(error.message);
                e.currentTarget.disabled = false;
              }
            };
        };
        break;
      case "find":
        html = findPage();
        mount = () => { $("#location-map-open").onclick = () => openLocationMap(pub.settings.address||"Санкт-Петербург, ул. Кирочная, 24"); };
        break;
      case "safety":
        html = safetyPage();
        mount = () => {
          const rules = $(".rules-full");
          rules.addEventListener("toggle", () => {
            if (!rules.open) return;
            requestAnimationFrame(() => {
              if (rules.isConnected && rules.open) $(".rules-full__text", rules).scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',block:'start'});
            });
          });
        };
        break;
      case "archive": {
        html = archivePage();
        break;
      }
      case "book":
      case "feedback":
        html = feedbackPage(path);
        mount = () => mountFeedback(path);
        break;
      case "about":
        html = aboutPage();
        break;
      case "club":
        html = clubPage();
        break;
      case "legal":
        html = legalPage(path[1]);
        break;
      default:
        html = win(
          "Страница не найдена",
          '<p>В этой папке пусто.</p><a href="#/masters">Вернуться в офис →</a>',
        );
    }
    if (version !== routeVersion || !$("#office-view")) return;
    // Обновление того же экрана (после сохранения, фильтра и т. п.) не сбрасывает прокрутку.
    // В админке на компьютере прокручивается только содержимое окна раздела, на телефоне — страница.
    const pickScroller = () => (location.hash.startsWith("#/admin") && matchMedia("(min-width:701px)").matches && ($("#office-view .tl-scroll") || $("#office-view .pro-scroll") || $("#office-view .admin-content"))) || $("#view");
    const key = location.hash + "|" + adminTab + "|" + scheduleView, top = pickScroller()?.scrollTop || 0, same = key === lastRenderKey;
    $("#office-view").innerHTML = html;
    // Окно «проявляется» только при переходе на другую страницу. Переключение вкладок, фильтров
    // и обновление после сохранения на той же странице не мигает.
    if (location.hash === lastRenderHash) $$("#office-view .window").forEach((w) => w.classList.add("is-steady"));
    lastRenderHash = location.hash;
    await mount();
    const first = !lastRenderKey, scroller = pickScroller();
    lastRenderKey = key;
    if (same && scroller) scroller.scrollTop = top;
    if (location.hash.startsWith("#/admin")) {
      if (first && scroller && savedAdmin.key === key) scroller.scrollTop = savedAdmin.scroll || 0;
      saveAdmin({ key });
      if (scroller && (scroller.id !== "view" || !scrollSaveBound)) { if (scroller.id === "view") scrollSaveBound = true; let t; scroller.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(() => location.hash.startsWith("#/admin") && saveAdmin({ scroll: scroller.scrollTop, key: lastRenderKey }), 150); }, { passive: true }); }
    }
    document.title =
      (path[0] === "masters"
        ? "Tattoo Office — наши люди"
        : $("#main h1")?.textContent || "Tattoo Office") + " / Tattoo Office";
  } catch (e) {
    if (version !== routeVersion || !$("#office-view")) return;
    $("#office-view").innerHTML = win(
      "Не удалось открыть страницу",
      `<p class="form-error">${esc(e.message)}</p><button class="chrome" id="retry">Попробовать снова</button>`,
    );
    $("#retry").onclick = render;
  }
}
const adminContext = {
  paidBooking, trackedSession, invoiceDialog, cancellationDialog, isShift: AP.isShift,
  api, esc, money, dateLabel, timeLabel, statusName, field, select, textarea, table, modal, dialogForm, onForm, notify, render, refresh, go, today, addDate, CITY_LABELS, resourceCity, paymentLabels, paymentStatus,
  state: () => ({ me, pub, adminData, adminDate, adminCity }),
  cityRatesOf, roleName, cityTabs, cityInfo, compressImage,
  promosHTML: (a) => AP.promosHTML(a),
  openUserCard: (id) => AP.userCard(id).catch((e) => notify(e.message)),
  openBooking: (id) => UX.bookingPanel(id),
  goTab: (tab) => { adminTab = tab; render(); },
  renderCached: () => { adminCache = true; return render(); },
};
AP.init(adminContext);
UX.init(adminContext);
// Тестовый режим (превью Vercel): своя база, вход в тестовые аккаунты одной кнопкой.
function demoBar() {
  const bar = document.createElement("aside");
  bar.className = "demo-bar";
  bar.setAttribute("aria-label", "Тестовый режим");
  const accounts = [["owner", "Владелец", "admin"], ["shift", "Админ смены", "admin"], ["master", "Мастер", "cabinet"], ["resident", "Club member", "cabinet"]];
  bar.innerHTML = `<b>Тестовый режим</b><span>данные не настоящие · войти как:</span>${accounts.map(([key, label]) => `<button type="button" data-demo-as="${key}" data-demo-go="${key === "customer" ? "masters" : accounts.find((a) => a[0] === key)[2]}">${label}</button>`).join("")}<button type="button" class="demo-bar__toggle" aria-label="Свернуть">–</button>`;
  document.body.append(bar);
  bar.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.classList.contains("demo-bar__toggle")) { bar.classList.toggle("is-collapsed"); b.textContent = bar.classList.contains("is-collapsed") ? "+" : "–"; return; }
    b.disabled = true;
    try {
      await api("/__demo/login?as=" + b.dataset.demoAs, "POST", {});
      await refresh();
      if (location.hash === "#/" + b.dataset.demoGo) render(); else go(b.dataset.demoGo);
      notify("Вы вошли как: " + me.name);
    } catch (error) { notify(error.message); }
    finally { b.disabled = false; }
  });
  // Загруженные в тесте фото тоже берутся из тестовой базы.
  const fix = (el) => { const src = el.getAttribute("src"); if (src?.startsWith("/api/") && !src.startsWith("/api/demo/")) el.setAttribute("src", "/api/demo/" + src.slice(5)); };
  new MutationObserver((list) => list.forEach((m) => { if (m.type === "attributes") fix(m.target); else m.addedNodes.forEach((n) => n.nodeType === 1 && [n, ...n.querySelectorAll("img")].forEach((el) => el.tagName === "IMG" && fix(el))); }))
    .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
}
if (DEMO) demoBar();
// Профиль мастера, которого только что добавили в админке: подгружаем свежий каталог и открываем страницу.
window.addEventListener("hashchange", async () => {
  const m = location.hash.match(/^#\/master\/([^/?#]+)/);
  if (!m || window.OFFICE_PUBLIC_ONLY || window.DATA.masterById(m[1])) return;
  await refresh();
  if (location.hash.startsWith("#/master/" + m[1])) window.TO?.go(location.hash);
});
// В админке вместо бегущей строки — «Admin panel»: ведёт на главный экран админки.
document.getElementById("fringeAdmin")?.addEventListener("click", (e) => {
  e.preventDefault();
  if (!UX.confirmLeave()) return;
  adminTab = "home";
  go("admin");
});
window.Office = { render, paintAccount: paintShell, current: () => me };
window.Store = {
  current: () => me,
  logout: async () => {
    await api("/auth/logout", "POST");
    await refresh();
  },
};
try {
  await refresh();
} catch (e) {
  notify("API недоступен: " + e.message);
}
window.dispatchEvent(new Event("office-ready"));

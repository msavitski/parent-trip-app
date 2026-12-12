/**
 * Building blocks shared by screens and sheets. All return Html (see ../html.js).
 *
 * @import { Event, Place, Ticket, Weather } from '../../../types/trip'
 * @import { TripDay, WeatherDay } from '../../../types/app'
 * @import { Html } from '../html.js'
 */
import { html, icon } from '../html.js';
import { fmt, meta, t, tr } from '../i18n.js';
import { state } from '../state.js';
import { currentHotelId, currentTrip, daysBetween, nowMin, parseDate, ticketsOf, toMin, tripToday } from '../trip.js';
import { dirUrl, mapUrl, store, telUrl } from '../util.js';
import {
  hasWeather,
  outfit,
  WEATHER_ICON,
  weatherFetchedAt,
  weatherPlace,
  weatherFor,
  weatherKind,
  weatherUnreachable,
} from '../weather.js';

/**
 * A screen: its header, which stays where it is, and its body, which scrolls under it. The app shell (app.js)
 * draws the two in different places; every screen, sheet and editor screen is built with this.
 * @typedef {{ head: Html, body: Html }} Screen
 * @param {Html} head  from pageHeader()
 * @param {Html} body
 * @returns {Screen}
 */
export const screen = (head, body) => ({ head, body });

/**
 * The header of a screen: a small eyebrow line, the title, an optional subtitle. A screen that opens over another
 * (a day, a sheet, an editor screen) has its Back button at the right end of the same row, and its action (Save)
 * just before it: the title starts at the same place on every screen and never shifts when a button appears.
 * @param {string} big
 * @param {string} [eyebrow]  defaults to the trip's title
 * @param {{ back?: string, backIcon?: string, action?: Html, after?: Html, titleId?: string, lead?: Html | string }} [options]
 *   lead: drawn in front of the title (default: a tab's own icon, on a tab's own page)
 *   back: the Back button's label (it is drawn as an icon, backIcon: 'left' or 'x'); action: a button at the end of
 *   the row (Save); after: under the row (an error); titleId: an id for the title (a dialog is named by it)
 */
export function pageHeader(big, eyebrow, { back, backIcon = 'left', action, after, titleId, lead } = {}) {
  // on one left edge: the trip's name (or the eyebrow given), then the title with what the screen is in front of it
  // (given: a day's date, an event's icon; else a tab's own icon)
  const shown = lead ?? (back ? '' : icon(TAB_ICONS[state.tab] ?? ''));
  return html`<div class="head"><div class="head-row">
    <div class="head-text">
    <p class="eyebrow"><span>${eyebrow ?? tr(currentTrip().title)}</span>${state.settings.demoTodayIsDay ? html`<span class="demo">${t('badge.demo')}</span>` : ''}</p>
    <div class="head-title">${shown ? html`<span class="head-ic" aria-hidden="true">${shown}</span>` : ''}<h1 class="big"${titleId ? html` id="${titleId}"` : ''}>${big}</h1></div></div>${action ? html`<div class="head-actions">${action}</div>` : ''}${
      back
        ? html`<button class="back" type="button" data-action="back" aria-label="${back}" title="${back}">${icon(backIcon)}</button>`
        : ''
    }</div>${after ?? ''}</div>`;
}

/** Each tab's icon: in the tab bar, and in front of the tab's own page title. @type {Record<string, string>} */
export const TAB_ICONS = {
  today: 'sun',
  days: 'calendar',
  lists: 'check',
  phrases: 'chat',
  help: 'buoy',
  edit: 'edit',
};

/**
 * What was saved of which collapsible sections are open or closed.
 * @returns {Record<string, boolean>}
 */
const savedFolds = () => {
  const saved = /** @type {unknown} */ (store.get('folds', null));
  return saved && typeof saved === 'object' ? /** @type {Record<string, boolean>} */ (saved) : {};
};

/**
 * Which collapsible sections are open or closed. Kept on the phone: a section closed once stays closed, the next
 * time and on the next screen that has it.
 */
let folds = savedFolds();

/**
 * A section was opened or closed: remember it. Only a change from how the section was drawn is a choice: a section
 * drawn open fires a toggle of its own when it appears, and that must not turn its default into the person's choice.
 * @param {HTMLDetailsElement} el
 */
export function rememberFold(el) {
  const id = el.dataset.fold;
  if (!id || String(el.open) === el.dataset.drawn) return;
  el.dataset.drawn = String(el.open);
  folds = { ...savedFolds(), [id]: el.open }; // read again first: another tab of this site may have kept its own choices
  store.set('folds', folds);
}

/**
 * A card that collapses to its heading (a list, a section of the Edit tab), so a long screen can be shortened to the
 * part being used.
 * @param {string} id  what rememberFold keeps it under
 * @param {string | Html} title
 * @param {Html} body
 * @param {{ open?: boolean, count?: string | number, countId?: string, list?: boolean, aside?: Html | string }} [options]
 *   open: whether it starts open, until the person has chosen; count: a small number or text after the heading (and
 *   countId, an id for it, when something updates it); list: the body is rows (they sit in the card, divided by lines);
 *   aside: buttons at the heading's other end (a tap on them doesn't open or close the section)
 */
export function fold(id, title, body, { open = false, count, countId, list = false, aside } = {}) {
  const shown = folds[id] ?? open;
  return html`<details class="fold${list ? ' fold--list' : ''}" data-fold="${id}" data-drawn="${shown}"${shown ? html` open` : ''}><summary><h2>${title}</h2>${aside ?? ''}${
    count === undefined ? '' : html`<span class="fold-count"${countId ? html` id="${countId}"` : ''}>${count}</span>`
  }${icon('chev', 'ic chev')}</summary><div class="fold-body">${body}</div></details>`;
}

/**
 * When a ticket is for, as one line: its date, then the time ("2 Nov · 07:15"), or the first and last day of one
 * valid for several days ("2 Nov – 4 Nov"), written the way the phone's language writes dates; its own words after
 * that, if it has any ("Gate B"), or instead of the date when it has none ("Open until 17:00").
 * @param {Ticket} ticket
 */
export function ticketWhen(ticket) {
  /** @param {string} iso */
  const day = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? fmt.short.format(parseDate(iso)) : iso);
  const words = ticket.when ? tr(ticket.when) : '';
  if (!ticket.date) return [ticket.time, words].filter(Boolean).join(' · '); // a time with no day: just the time
  const span = ticket.until ? `${day(ticket.date)} – ${day(ticket.until)}` : day(ticket.date);
  return [ticket.time ? `${span} · ${ticket.time}` : span, words].filter(Boolean).join(' · ');
}

/** @param {string} text */
export const noteBox = (text) => html`<p class="note">${icon('info')}<span>${text}</span></p>`;

/** A day hidden from the family, seen by the family: only its date, weather and "Plan coming later". @param {TripDay} day */
export const isSecret = (day) => !!day.hidden && state.role !== 'admin';

/** Under a hidden day's header: what the family sees, or (admin) that they don't see it. @param {TripDay} day */
export const hiddenNote = (day) =>
  day.hidden ? noteBox(isSecret(day) ? t('day.hiddenNote') : t('day.hiddenAdmin')) : '';

/** "in 2 h 15 min" @param {number} minutes */
function inText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const parts = [h ? `${h} ${t('time.h')}` : '', m || !h ? `${m} ${t('time.min')}` : ''].filter(Boolean);
  return t('time.in', { t: parts.join(' ') });
}

/** Up to this many tickets get a button each; an event with more gets one button that opens just those. */
const TICKET_BUTTONS = 3;

/** Map, Taxi and Ticket buttons of an event (one per ticket, named after it when there are several). @param {Event} e */
function eventActions(e) {
  const trip = currentTrip();
  const place = e.place ? trip.places[e.place] : undefined;
  const buttons = [];
  if (place) {
    buttons.push(
      html`<a class="btn" href="${mapUrl(place)}" target="_blank" rel="noopener">${icon('pin')}${t('action.map')}</a>`,
      html`<button class="btn" type="button" data-action="taxi" data-arg="${e.place}">${icon('car')}${t('action.taxi')}</button>`,
    );
  }
  const tickets = ticketsOf(e).filter((id) => trip.tickets[id]);
  if (tickets.length > TICKET_BUTTONS) {
    buttons.push(
      html`<button class="btn" type="button" data-action="tickets-of" data-arg="${tickets.join(',')}">${icon('ticket')}${t('action.ticketsMany', { n: tickets.length })}</button>`,
    );
  } else {
    for (const id of tickets) {
      const label = tickets.length > 1 ? tr(trip.tickets[id].title) : t('action.ticket');
      buttons.push(
        html`<button class="btn" type="button" data-action="ticket" data-arg="${id}">${icon('ticket')}${label}</button>`,
      );
    }
  }
  return buttons.length ? html`<div class="actions">${buttons}</div>` : '';
}

/**
 * Per event: '' | 'past' | 'now' | 'next' (only for today).
 * @param {TripDay} day
 * @param {boolean} live
 */
function eventStates(day, live) {
  if (!live) return day.events.map(() => '');
  const now = nowMin();
  const next = day.events.findIndex((e) => toMin(e.time) > now);
  const upto = next < 0 ? day.events.length : next;
  return day.events.map((e, i) =>
    i === next ? 'next' : i === upto - 1 && now - toMin(e.time) < 120 ? 'now' : i < upto ? 'past' : '',
  );
}

/**
 * The day's plan.
 * @param {TripDay} day
 * @param {boolean} live  mark past / now / next (today only)
 */
export function timeline(day, live) {
  const states = eventStates(day, live);
  return html`<ol class="timeline">${day.events.map(
    (e, i) => html`<li class="ev${states[i] ? ' ev--' + states[i] : ''}">
    <div class="ev-time">${e.time}</div><div class="ev-rail"></div>
    <div class="ev-body">
      ${states[i] === 'now' || states[i] === 'next' ? html`<span class="tag tag--${states[i]}">${t('badge.' + states[i])}</span>` : ''}
      <h3 class="ev-title">${icon(e.icon)}<span>${tr(e.title)}</span></h3>
      ${e.note ? html`<p>${tr(e.note)}</p>` : ''}
      ${states[i] === 'past' ? '' : eventActions(e)}
    </div></li>`,
  )}</ol>`;
}

/** The yellow "Next" sign on Today. @param {TripDay} day */
export function nextSign(day) {
  const now = nowMin();
  const e = day.events.find((ev) => toMin(ev.time) > now);
  if (!e) return html`<section class="sign sign--rest">${icon('moon')}<p>${t('today.nothingMore')}</p></section>`;
  return html`<section class="sign" aria-label="${t('badge.next')}">
    <div class="sign-head"><span class="sign-tag">${t('badge.next')}</span><span>${inText(toMin(e.time) - now)}</span></div>
    <div class="sign-main"><span class="sign-time">${e.time}</span><h2 class="sign-title">${tr(e.title)}</h2></div>
    ${eventActions(e)}</section>`;
}

/** The six big buttons on Today. */
export function tiles() {
  const trip = currentTrip();
  const family = trip.help.family[0];
  const hotelId = currentHotelId();
  const hotel = trip.places[hotelId];
  return html`<div class="tiles">
    <a class="tile" href="${telUrl(family.phone)}">${icon('phone')}<span>${t('tile.call', { name: family.name })}<small>${family.phone}</small></span></a>
    <button class="tile" type="button" data-action="taxi" data-arg="${hotelId}">${icon('car')}<span>${t('tile.taxi')}<small>${t('tile.taxi.sub')}</small></span></button>
    <a class="tile" href="${dirUrl(hotel)}" target="_blank" rel="noopener">${icon('nav')}<span>${t('tile.hotel')}<small>${t('tile.hotel.sub')}</small></span></a>
    <button class="tile" type="button" data-action="open" data-arg="tickets">${icon('ticket')}<span>${t('tile.tickets')}<small>${t('tile.tickets.sub', { count: Object.keys(trip.tickets).length })}</small></span></button>
    <button class="tile" type="button" data-action="open" data-arg="money">${icon('coins')}<span>${t('tile.money')}<small>${tr(trip.money.pair)}</small></span></button>
    <button class="tile tile--sos" type="button" data-action="tab" data-arg="help">${icon('buoy')}<span>${t('tile.help')}<small>${t('tile.help.sub')}</small></span></button>
  </div>`;
}

/**
 * A day in the Days list (and on Today before the trip). Tapping it opens the day in the Days tab.
 * @param {TripDay} day
 * @param {number} index
 */
export function dayCard(day, index) {
  const rel = daysBetween(tripToday(), day.when);
  const tag =
    rel === 0
      ? html`<span class="tag tag--today">${t('badge.today')}</span>`
      : rel < 0
        ? html`<span class="tag tag--done">${t('badge.done')}</span>`
        : html`<span></span>`;
  const secret = isSecret(day);
  return html`<button class="day${rel === 0 ? ' day--today' : ''}${secret ? ' day--secret' : ''}" type="button" data-action="day" data-arg="${index}">
    <span class="leaf"><small>${fmt.weekday.format(day.when)}</small><b>${day.when.getDate()}</b><small>${fmt.month.format(day.when)}</small></span>
    <span class="day-main"><span class="day-n">${t('day.n', { n: day.n })}${day.hidden && !secret ? html`<span class="hidden-mark">${icon('eyeOff')}${t('badge.hidden')}</span>` : ''}</span><span class="day-t">${secret ? t('day.hidden') : tr(day.title)}</span>${weatherMini(day.when, day.weather)}</span>
    ${tag}${icon('chev', 'ic chev')}</button>`;
}

/**
 * The app's language: the same switch as the edit forms' (a globe, then EN | RU, the chosen one filled), with each
 * language's own name as its tooltip. What it switches is said under it, by its screen.
 * @param {string[]} langs
 */
export const appLangSwitch = (langs) =>
  html`<span class="lang-switch" role="group" aria-label="${t('help.language')}">${icon('globe', 'ic lang-globe')}${langs.map(
    (l) =>
      html`<button type="button" lang="${l}" data-action="lang" data-arg="${l}" title="${meta(l, 'meta.name') || l}" aria-label="${meta(l, 'meta.name') || l}" aria-pressed="${l === state.lang}">${l.toUpperCase()}</button>`,
  )}</span>`;

/**
 * The header of a full-screen sheet: the same as any page's, with a Close button (the Back button, drawn as a cross).
 * @param {string} title @param {Html | string} [lead]  drawn in front of the title: where you are (the taxi's car)
 */
export const sheetHeader = (title, lead) =>
  pageHeader(title, undefined, { back: t('action.close'), backIcon: 'x', titleId: 'sheet-title', lead });

/** A day's date as a small leaf (weekday, day, month), as on the list of days: in front of the day's title. @param {Date} date */
export const dateLeaf = (date) =>
  html`<span class="head-leaf"><small>${fmt.weekday.format(date)}</small><b>${date.getDate()}</b><small>${fmt.month.format(date)}</small></span>`;

/* ---------- weather ---------- */

/** @param {number} celsius */
const temp = (celsius) => `${Math.round(celsius)}°`.replace('-', '−');

/** Wind in the language's usual unit (meta.windUnit: kmh, ms or mph). @param {number} kmh */
function wind(kmh) {
  const unit = meta(state.lang, 'meta.windUnit') || 'kmh';
  const value = unit === 'ms' ? kmh / 3.6 : unit === 'mph' ? kmh / 1.609 : kmh;
  return { value: Math.round(value), unit: t('wx.unit.' + unit) };
}

/** @param {Weather | null} [own] */
function updatedText(own) {
  const at = weatherFetchedAt(own);
  if (at == null) return '';
  const date = new Date(at);
  const when =
    daysBetween(date, new Date()) === 0
      ? t('wx.atTime', { time: fmt.time.format(date) })
      : `${fmt.short.format(date)}, ${fmt.time.format(date)}`;
  // and where it is for, as latitude and longitude: "for loc 55.16, 67.19."
  const place = weatherPlace(own);
  const coord = place ? `${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}` : '';
  return (
    t(coord ? 'wx.updatedFor' : 'wx.updated', { when, coord }) + (weatherUnreachable() ? ` · ${t('wx.offline')}` : '')
  );
}

/**
 * @param {string} iconName
 * @param {string | number} value
 * @param {string} label
 * @param {string} [unit]
 */
const weatherCell = (iconName, value, label, unit) => html`<div class="wx-cell"><dt>${label}</dt>
    <dd>${icon(iconName)}<b>${value}${unit ? html`<small>${unit}</small>` : ''}</b></dd></div>`;

/**
 * Max, min, wind, sunset and what to wear for one day.
 * @param {Date} date
 * @param {Weather | null} [own]  the day's `weather` (without one: the trip's place)
 */
export function weatherCard(date, own) {
  if (!hasWeather(own)) return '';
  /** @type {WeatherDay | null} */
  const w = weatherFor(date, own);
  if (!w) {
    // the real date, also in demo mode: the forecast is for the day's real date
    if (daysBetween(date, new Date()) > 1) return ''; // a day that has passed: it can't be asked for any more
    // a forecast that is already here but doesn't reach this day yet: "not yet"; none here yet: loading, or no internet
    const key =
      daysBetween(new Date(), date) > 14 || weatherFetchedAt(own) != null
        ? 'wx.notYet'
        : weatherUnreachable()
          ? 'wx.none'
          : 'wx.loading';
    return html`<section class="card wx wx--empty">${icon('cloud')}<p>${t(key)}</p></section>`;
  }
  const kind = weatherKind(w.code);
  const wear = outfit(w);
  const wd = wind(w.wind ?? 0);
  return html`<section class="card wx" aria-label="${t('wx.title')}">
    <div class="wx-head">${icon(WEATHER_ICON[kind], 'ic wx-ic')}<p><b>${t('wx.code.' + kind)}</b>${(w.rain ?? 0) >= 20 ? html`<span class="muted">, ${t('wx.rain', { p: w.rain ?? 0 })}</span>` : ''}</p></div>
    <dl class="wx-grid">${weatherCell('up', temp(w.max), t('wx.max'))}${weatherCell('down', w.min == null ? '–' : temp(w.min), t('wx.min'))}${weatherCell('wind', wd.value, t('wx.wind'), wd.unit)}${weatherCell('sunset', w.sunset || '–', t('wx.sunset'))}</dl>
    <div class="wear"><p class="label">${t('wear.title')}</p>
      <p class="wear-main">${icon('shirt')}<span>${t(wear.style)}</span></p>
      ${wear.extra.length ? html`<ul class="wear-list">${wear.extra.map((k) => html`<li>${t(k)}</li>`)}</ul>` : ''}</div>
    <p class="wx-upd">${updatedText(own)}</p></section>`;
}

/**
 * Small forecast in the Days list.
 * @param {Date} date
 * @param {Weather | null} [own]  the day's `weather`
 */
function weatherMini(date, own) {
  const w = weatherFor(date, own);
  if (!w) return '';
  return html`<span class="wx-mini">${icon(WEATHER_ICON[weatherKind(w.code)])}${temp(w.max)} / ${w.min == null ? '–' : temp(w.min)}</span>`;
}

/** @param {Place} place */
export const placeName = (place) => place.localName || tr(place.name);

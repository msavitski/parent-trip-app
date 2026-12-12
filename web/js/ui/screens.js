/**
 * Whole screens: the five tabs, the login form and the message/error screens.
 */
import { html, icon } from '../html.js';
import { cap, fmt, loginLangs, t, tr } from '../i18n.js';
import { state } from '../state.js';
import { canSpeak, currentHotelId, currentTrip, daysBetween, todayIndex, tripToday } from '../trip.js';
import { mapUrl, store, TEXT_SIZES, telUrl, textSize } from '../util.js';
import {
  appLangSwitch,
  dateLeaf,
  dayCard,
  fold,
  hiddenNote,
  isSecret,
  nextSign,
  noteBox,
  pageHeader,
  screen,
  tiles,
  timeline,
  weatherCard,
} from './components.js';

/** @type {Record<string, number[]>} ticked items per list, kept in memory too in case storage is blocked */
const checks = {};

/** Indexes of the ticked items of a list (a live array: change it, then call saveTicked). @param {string} listId */
export const ticked = (listId) => (checks[listId] ??= store.get('checks:' + listId, /** @type {number[]} */ ([])));

/** @param {string} listId */
export const saveTicked = (listId) => store.set('checks:' + listId, ticked(listId));

/** @param {string} listId */
export function clearTicked(listId) {
  checks[listId] = [];
  saveTicked(listId);
  for (const item of mine(listId)) item.done = false;
  saveMine(listId);
}

/**
 * The person's own items of a list: written in the language they use, kept on this phone only (not in the trip, so
 * not shared and not translated), and ticked with the same checkbox as the trip's items.
 * @typedef {{ id: string, text: string, done: boolean }} OwnItem
 */

/** @type {Record<string, OwnItem[]>} */
const own = {};

/** The own items of a list (a live array: change it, then call saveMine). @param {string} listId */
export const mine = (listId) => (own[listId] ??= store.get('mine:' + listId, /** @type {OwnItem[]} */ ([])));

/** @param {string} listId */
export const saveMine = (listId) => store.set('mine:' + listId, mine(listId));

/**
 * Add an item of one's own to a list.
 * @param {string} listId
 * @param {string} text
 * @returns {boolean}  false when there was nothing to add
 */
export function addMine(listId, text) {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (!clean) return false;
  mine(listId).push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: clean, done: false });
  saveMine(listId);
  return true;
}

/** @param {string} listId @param {string} id */
export function removeMine(listId, id) {
  own[listId] = mine(listId).filter((item) => item.id !== id);
  saveMine(listId);
}

/** How many items of a list are ticked, and how many there are, the person's own included. @param {{ id: string, items: unknown[] }} list */
export const listCount = (list) => ({
  x: ticked(list.id).length + mine(list.id).filter((item) => item.done).length,
  y: list.items.length + mine(list.id).length,
});

/**
 * The weather of today's real date at the trip's place, for when Today has no trip day to show (before and after the trip).
 */
function weatherToday() {
  const card = weatherCard(new Date());
  return card ? html`<section class="section"><h2>${t('today.weatherNow')}</h2>${card}</section>` : '';
}

function today() {
  const days = state.days;
  const first = days[0];
  const last = days[days.length - 1];
  const now = tripToday();
  const toStart = daysBetween(now, first.when);

  if (toStart > 0) return dayZero(toStart);
  if (daysBetween(last.when, now) > 0)
    return screen(pageHeader(t('today.welcomeHome')), html`${weatherToday()}${tiles()}`);

  const index = todayIndex();
  if (index < 0) return screen(pageHeader(t('today.freeDay')), html`${weatherCard(now)}${tiles()}`);

  const day = days[index];
  const big = t('today.dayXofY', { x: day.n, y: days.length });
  if (isSecret(day))
    return screen(pageHeader(big), html`${hiddenNote(day)}${weatherCard(day.when, day.weather)}${tiles()}`);
  return screen(
    pageHeader(big),
    html`${hiddenNote(day)}
    ${nextSign(day)}${weatherCard(day.when, day.weather)}${tiles()}${day.note ? noteBox(tr(day.note)) : ''}
    <section class="section"><h2>${t('today.plan')}</h2>${timeline(day, true)}</section>`,
  );
}

/**
 * Day 0: before the trip a greeting, the countdown, the trip's welcome note, the first day with its
 * weather and the rest of the days.
 * @param {number} toStart  days until the first day (1 = tomorrow)
 */
function dayZero(toStart) {
  const days = state.days;
  const first = days[0];
  const welcome = currentTrip().welcome;
  const count = toStart === 1 ? t('today.startsTomorrow') : t('today.startsIn', { count: toStart });
  return screen(
    pageHeader(t('today.greeting')),
    html`
    <section class="sign"><div class="sign-head"><span class="sign-tag">${t('today.dayZero')}</span><span>${cap(fmt.long.format(first.when))}</span></div>
      <h2 class="sign-title">${count}</h2></section>
    ${weatherToday()}${welcome ? noteBox(tr(welcome)) : ''}${tiles()}
    <section class="section"><h2>${t('today.firstDay')}</h2>${dayCard(first, 0)}${weatherCard(first.when, first.weather)}</section>
    <button class="btn" type="button" data-action="tab" data-arg="lists" style="align-self:flex-start">${icon('check')}${t('today.openPacking')}</button>
    ${days.length > 1 ? html`<section class="section"><h2>${t('today.nextDays')}</h2><ol class="days">${days.slice(1).map((day, i) => html`<li>${dayCard(day, i + 1)}</li>`)}</ol></section>` : ''}`,
  );
}

function days() {
  const all = state.days;
  if (state.dayOpen != null) {
    const day = all[state.dayOpen];
    const secret = isSecret(day);
    return screen(
      pageHeader(secret ? t('day.hidden') : tr(day.title), undefined, {
        back: t('days.back'),
        lead: dateLeaf(day.when),
      }),
      html`${hiddenNote(day)}
      ${weatherCard(day.when, day.weather)}${secret ? '' : html`${day.note ? noteBox(tr(day.note)) : ''}${timeline(day, daysBetween(day.when, tripToday()) === 0)}`}`,
    );
  }
  return screen(
    pageHeader(t('days.title')),
    html`<ol class="days">${all.map((day, i) => html`<li>${dayCard(day, i)}</li>`)}</ol>`,
  );
}

function lists() {
  return screen(
    pageHeader(t('lists.title')),
    html`<div class="stack">${currentTrip().lists.map((list) => {
      const done = ticked(list.id);
      return fold(
        'list:' + list.id,
        tr(list.title),
        html`<div class="list-body">
      <ul class="checks">${list.items.map(
        (item, j) => html`<li><label class="check" for="c-${list.id}-${j}">
        <input type="checkbox" id="c-${list.id}-${j}" data-list="${list.id}" data-item="${j}"${done.includes(j) ? html` checked` : ''}><span>${tr(item)}</span></label></li>`,
      )}${mine(list.id).map(
        (item) => html`<li class="check-mine"><label class="check" for="m-${list.id}-${item.id}">
        <input type="checkbox" id="m-${list.id}-${item.id}" data-list="${list.id}" data-mine="${item.id}"${item.done ? html` checked` : ''}><span>${item.text}</span></label>
        <button class="check-del" type="button" data-action="mine-remove" data-list="${list.id}" data-arg="${item.id}" aria-label="${t('lists.remove', { item: item.text })}">${icon('trash')}</button></li>`,
      )}</ul>
      <form class="add-item" data-add-item="${list.id}" novalidate>
        <input name="text" maxlength="200" enterkeyhint="done" autocomplete="off" aria-label="${t('lists.addLabel', { list: tr(list.title) })}" placeholder="${t('lists.addPlaceholder')}">
        <button class="btn" type="submit">${icon('plus')}<span>${t('lists.add')}</span></button></form>
      <button class="btn btn--quiet" type="button" data-action="reset-list" data-arg="${list.id}">${t('lists.reset')}</button></div>`,
        { open: true, count: t('lists.count', listCount(list)), countId: 'count-' + list.id },
      );
    })}</div>`,
  );
}

function phrases() {
  const speechLang = state.settings.speechLang;
  return screen(
    pageHeader(t('phrases.title')),
    html`<p class="muted">${t('phrases.sub')}</p><div class="stack">${currentTrip().phrases.map(
      (p, i) => html`<article class="card phrase">
    <p class="ph-mean">${tr(p.meaning)}</p>
    <p class="ph-local" lang="${speechLang}">${p.local}</p>
    <p class="ph-say">${tr(p.say)}</p>
    <div class="actions">${canSpeak() ? html`<button class="btn" type="button" data-action="say" data-arg="${p.local}">${icon('vol')}${t('action.hear')}</button>` : ''}
      <button class="btn" type="button" data-action="phrase" data-arg="${i}">${icon('max')}${t('action.show')}</button></div></article>`,
    )}</div>`,
  );
}

/**
 * Help, for a stressful moment: what to do must be on screen without scrolling. First a row of two calls (the
 * emergency number, red; us), then what to do if we get separated, then the hotel, then a row with the insurance and
 * the consulate. The app's own settings (language, text size, the password) come last, in a block of their own.
 */
function help() {
  const trip = currentTrip();
  const { help: h } = trip;
  const hotelId = currentHotelId();
  const hotel = trip.places[hotelId];
  const ins = h.insurance;
  const con = h.consulate;
  /** A tile that calls a number: the whole tile is the button. @param {string} cls @param {string} label @param {string} name @param {string} phone @param {string} [sub] */
  const callTile = (cls, label, name, phone, sub = '') =>
    html`<a class="call-tile ${cls}" href="${telUrl(phone)}"><span class="call-label">${label}</span><b class="call-name">${name}</b>${sub ? html`<span class="call-sub">${sub}</span>` : ''}<span class="call-num">${icon('phone')}<span>${phone}</span></span></a>`;
  const extras = [
    ins
      ? callTile('call-tile--info', t('help.insurance'), ins.company, ins.phone, `${t('help.policy')} ${ins.policy}`)
      : '',
    con ? callTile('call-tile--info', t('help.consulate'), tr(con.name), con.phone, tr(con.note)) : '',
  ].filter(Boolean);
  return screen(
    pageHeader(t('help.title')),
    html`
  <div class="call-row">
    <a class="call-tile call-tile--sos" href="${telUrl(h.emergency)}"><span class="call-label">${t('help.emergency')}</span>
      <span class="call-sub">${t('help.emergency.short')}</span><span class="call-sub">${t('help.emergency.free')}</span>
      <span class="call-num">${icon('phone')}<span>${h.emergency}</span></span></a>
    <div class="call-us">${h.family.map((f) => callTile('call-tile--us', t('help.family'), f.name, f.phone, t('help.family.apps')))}</div>
  </div>
  <section class="card lost"><h2 class="label">${t('help.lost')}</h2><ol class="steps">${h.lost.map((s) => html`<li><span>${withPhrases(tr(s), trip.phrases)}</span></li>`)}</ol></section>
  <section class="card hotel-card" aria-labelledby="hotel-h"><h2 class="label" id="hotel-h">${t('help.hotel')}</h2>
    <div class="hotel-row"><div class="hotel-text"><b>${tr(hotel.name)}</b><span>${hotel.address}</span></div>
    <div class="hotel-acts"><button class="btn btn--round btn--solid" type="button" data-action="taxi" data-arg="${hotelId}" aria-label="${t('tile.taxi')}" title="${t('tile.taxi')}">${icon('car')}</button>
      <a class="btn btn--round" href="${mapUrl(hotel)}" target="_blank" rel="noopener" aria-label="${t('action.map')}" title="${t('action.map')}">${icon('pin')}</a>
      </div></div>
    ${hotel.phone ? html`<a class="call-num call-num--pill" href="${telUrl(hotel.phone)}">${icon('phone')}<span>${hotel.phone}</span></a>` : ''}</section>
  ${extras.length ? html`<div class="call-row${extras.length < 2 ? ' call-row--one' : ''}">${extras}</div>` : ''}
  <section class="card settings" aria-labelledby="set-h"><h2 class="label" id="set-h">${t('help.settings')}</h2>
    ${
      state.languages.length > 1
        ? html`<div class="set-row"><div class="set-text"><b>${t('help.language')}</b><span class="lang-hint">${t('help.langHint')}</span></div>${langChips(state.languages)}</div>`
        : ''
    }
    <div class="set-row"><div class="set-text"><b>${t('help.textSize')}</b><span class="lang-hint">${t('help.textSizeNote')}</span></div>
      <div class="text-size" role="group" aria-label="${t('help.textSize')}">
      <button class="btn btn--round" type="button" data-action="text-size" data-arg="-1" aria-label="${t('help.textSmaller')}"${textSize() <= 0 ? html` disabled` : ''}>${icon('minus')}</button>
      <output class="text-size-level">${TEXT_SIZES[textSize()]}%</output>
      <button class="btn btn--round" type="button" data-action="text-size" data-arg="1" aria-label="${t('help.textLarger')}"${textSize() >= TEXT_SIZES.length - 1 ? html` disabled` : ''}>${icon('plus')}</button></div></div>
    <div class="set-row"><div class="set-text"><b>${t('help.phone')}</b><span class="lang-hint">${t('help.forgetNote')}</span></div>
      <button class="btn btn--quiet" type="button" data-action="forget">${icon('lock')}<span>${t('help.forget')}</span></button></div>
  </section>`,
  );
}

/**
 * A step's text, with any phrase of the Phrases tab it mentions ("Please call this number") made a button that opens
 * that phrase full screen, ready to show to someone.
 * @param {string} text
 * @param {{ meaning: import('../../../types/trip').TextRef }[]} phrases
 * @returns {import('../html.js').Html | string}
 */
function withPhrases(text, phrases) {
  for (const [i, p] of phrases.entries()) {
    const words = tr(p.meaning);
    let at = words ? text.indexOf(words) : -1;
    if (at < 0) continue;
    let end = at + words.length;
    // the quotation marks around it belong to it (“…”, «…», "…")
    if (/[“«"„']/.test(text[at - 1] ?? '') && /[”»"“']/.test(text[end] ?? '')) [at, end] = [at - 1, end + 1];
    return html`${text.slice(0, at)}<button class="phrase-link" type="button" data-action="phrase" data-arg="${i}">${icon('max')}${words}</button>${withPhrases(text.slice(end), phrases)}`;
  }
  return text;
}

/** The five tabs. */
export const SCREENS = { today, days, lists, phrases, help };

/** The app's language switch (see appLangSwitch). @param {string[]} langs */
const langChips = (langs) => appLangSwitch(langs);

/** Password form. @param {string | null} errorKey  e.g. 'login.changed' */
export const loginScreen = (errorKey) => html`<form class="login" id="login" novalidate>
    ${loginLangs.length > 1 ? html`<div class="login-lang">${appLangSwitch(loginLangs)}<p class="lang-hint">${t('login.langHint')}</p></div>` : ''}
    <span class="login-badge">${icon('plane')}</span>
    <h1 class="big">${t('login.title')}</h1>
    <p>${t('login.text')}</p>
    <label class="label" for="pw">${t('login.password')}</label>
    <div class="pw">
      <input id="pw" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false">
      <button class="pw-eye" type="button" data-action="toggle-password" aria-label="${t('login.show')}" aria-pressed="false">${icon('eye')}</button>
    </div>
    <p class="login-err" id="login-err" role="alert"${errorKey ? html` data-key="${errorKey}"` : html` hidden`}>${errorKey ? t(errorKey) : ''}</p>
    <button class="btn btn--solid btn--big" type="submit" id="login-go">${icon('unlock')}<span>${t('login.open')}</span></button>
    <p class="muted small">${t('login.once')}</p>
  </form>`;

/**
 * A message instead of the app (no trip file, unsupported browser, something broke).
 * @param {string} key
 * @param {boolean} [retry]  show a "Try again" button that reloads the app
 */
export const messageScreen = (
  key,
  retry = false,
) => html`<div class="login"><span class="login-badge">${icon('lock')}</span><h1 class="big">${t('login.title')}</h1>
    <p>${t(key)}</p>${retry ? html`<button class="btn btn--solid btn--big" type="button" data-action="retry">${t('login.retry')}</button>` : ''}</div>`;

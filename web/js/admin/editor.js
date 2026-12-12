/**
 * The Edit tab (admin only): forms for days, events, places and tickets, a JSON editor for everything
 * else, and Publish. Forms change state.draft; the other tabs show the draft until it is published.
 * Days can be hidden from the family (the eye in the list): their phones show "Plan coming later".
 *
 * This module draws screens and applies forms to the draft. Navigation and saving happen in
 * actions.js, so this module never imports app.js.
 *
 * @import { EditView, Payload, TicketImage } from '../../../types/app'
 * @import { Day, Event, TextRef } from '../../../types/trip'
 */
import { Html, html, icon, mount } from '../html.js';
import { fmt, meta, t, tr } from '../i18n.js';
import { state } from '../state.js';
import { addDays, isoDate, parseDate, ticketsOf, toMin } from '../trip.js';
import { dateLeaf, fold, pageHeader, screen } from '../ui/components.js';
import { fitTextareas } from '../util.js';
import { dropUnusedImages, isDirty, languagesOf, setText, setTicketImage, textIn } from './draft.js';
import { realDate } from './validate.js';

/** @returns {Payload} */
function draft() {
  if (!state.draft) throw new Error('Admin mode has no draft');
  return state.draft;
}
const langs = () => languagesOf(draft());
/** @param {string} lang */
const langName = (lang) => meta(lang, 'meta.name') || lang;

/* ---------- pieces ---------- */

/**
 * For fields that hold names, addresses and codes: words a dictionary doesn't know. The phone's keyboard must
 * leave them as typed, not "correct" them to a word it knows (or refuse a change to one it flagged).
 */
const PLAIN_TYPING = new Html('autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"');

/**
 * Whether a field has to be filled in, after its label: a red "Required" or a quiet "Optional".
 * @param {boolean} required
 */
const flag = (required) =>
  required
    ? html`<span class="flag flag--req">${t('edit.required')}</span>`
    : html`<span class="flag">${t('edit.optional')}</span>`;

/** The language the event form shows (its title and note): the one the admin chose last, else the first. */
let chosenLang = '';
const formLang = () => (langs().includes(chosenLang) ? chosenLang : langs()[0]);

/**
 * Choose which language the form's texts show. The other languages' boxes stay in the form (hidden, with what was
 * typed in them), so Save still takes all of them.
 * @param {string} lang
 */
export function setFormLang(lang) {
  if (!langs().includes(lang)) return;
  chosenLang = lang;
  const form = document.getElementById('edit-form');
  if (!form) return;
  for (const box of form.querySelectorAll('.lang-input[data-lang]'))
    if (box instanceof HTMLElement) box.hidden = box.dataset.lang !== lang;
  for (const button of form.querySelectorAll('[data-action="form-lang"]'))
    if (button instanceof HTMLElement) button.setAttribute('aria-pressed', String(button.dataset.arg === lang));
  // each label belongs to the box that is shown
  for (const label of form.querySelectorAll('label[data-for]'))
    if (label instanceof HTMLLabelElement) label.htmlFor = `${label.dataset.for}-${lang}`;
  fitTextareas(form);
}

/**
 * The switch between the languages of the event's texts: one segment each, the shown one pressed. A language whose
 * title is still empty has a dot (see markEmptyLangs), so a missing translation is seen without opening it. Not
 * drawn for one language.
 */
const langSwitch = () =>
  langs().length < 2
    ? ''
    : html`<span class="lang-switch" role="group" aria-label="${t('edit.event.language')}" title="${t('edit.event.language')}">${icon('globe', 'ic lang-globe')}${langs().map(
        (lang) =>
          html`<button type="button" data-action="form-lang" data-arg="${lang}" lang="${lang}" title="${langName(lang)}" aria-pressed="${lang === formLang()}">${lang.toUpperCase()}</button>`,
      )}</span>`;

/**
 * The line under a heading with the language switch, saying what it switches: "EN / RU: the language of the texts
 * in this card". Not drawn for one language.
 */
const langHint = () =>
  langs().length < 2
    ? ''
    : html`<p class="lang-hint">${icon('globe', 'ic')}<span>${t('edit.langHint', {
        langs: langs()
          .map((l) => l.toUpperCase())
          .join(' / '),
      })}</span></p>`;

/**
 * Whether the family sees the day, as on the list of days: the eye (shown) or the crossed-out eye (hidden), and what
 * it means in words. A checkbox in it keeps the form's value (name="hidden", ticked: hidden).
 * @param {boolean} hidden
 */
const eyeToggle = (hidden) =>
  html`<div class="field"><span class="label" aria-hidden="true">${t('edit.day.family')}</span>
    <label class="eye eye-toggle"><input class="visually-hidden" type="checkbox" name="hidden" role="switch" aria-label="${t('edit.day.hideShort')}"${hidden ? html` checked` : ''}>${icon('eye', 'ic eye-on')}${icon('eyeOff', 'ic eye-off')}<span class="eye-on" aria-hidden="true">${t('edit.day.seen')}</span><span class="eye-off" aria-hidden="true">${t('edit.day.unseen')}</span></label></div>`;

/**
 * Mark the languages of the event form whose title is still empty (a dot on their segment of the switch). Called
 * when the form is drawn and as the admin types.
 */
export function markEmptyLangs() {
  const form = document.getElementById('edit-form');
  if (!(form instanceof HTMLFormElement)) return;
  for (const button of form.querySelectorAll('[data-action="form-lang"]')) {
    if (!(button instanceof HTMLElement)) continue;
    const lang = button.dataset.arg ?? '';
    const box = form.elements.namedItem(`title.${lang}`);
    const empty = box instanceof HTMLInputElement && !box.value.trim();
    button.classList.toggle('is-empty', empty);
    button.setAttribute('aria-label', empty ? t('edit.event.langEmpty', { lang: langName(lang) }) : langName(lang));
  }
}

/**
 * A row in a list of things to edit.
 * @param {string} arg  what edit-open opens, e.g. "day:2"
 * @param {string} aside
 * @param {string} title
 * @param {string} [lead]  an icon name drawn before the aside (an event's icon)
 */
const rowButton = (arg, aside, title, lead = '') =>
  html`<button class="edit-row" type="button" data-action="edit-open" data-arg="${arg}"><span class="mono">${lead ? icon(lead, 'ic edit-row-ic') : ''}${aside}</span><span>${title}</span>${icon('chev', 'ic chev')}</button>`;

/** @param {string} arg @param {string} aside @param {string} title @param {string} [lead] */
const row = (arg, aside, title, lead = '') => html`<li>${rowButton(arg, aside, title, lead)}</li>`;

/** A day's date short, as in the list of days: "3 Nov" (as written when it is not a real date, see longDate). @param {string} iso */
const shortDate = (iso) => (realDate(iso) ? fmt.short.format(parseDate(iso)) : iso);

/**
 * A day in the list, with the eye that shows it to the family or hides it.
 * @param {Day} day
 * @param {number} index
 */
const dayRow = (day, index) =>
  html`<li class="edit-item${day.hidden ? ' edit-item--hidden' : ''}">${rowButton(`day:${index}`, shortDate(day.date), tr(day.title))}
    <button class="eye" type="button" data-action="edit-hide" data-arg="${index}" aria-pressed="${!day.hidden}" aria-label="${t('edit.day.shown')}" title="${t('edit.day.shown')}">${icon(day.hidden ? 'eyeOff' : 'eye')}</button></li>`;

const formError = () => html`<p class="form-err" id="form-err" role="alert" hidden></p>`;

/**
 * The pinned header of an Edit screen: Back, the title and Save (it belongs to the form further down) in one row,
 * and the error of a failed save under it, so none of them needs a scroll however long the form is.
 * @param {string} big
 * @param {string} [eyebrow]
 * @param {string} [saveKey]  the Save button's text
 * @param {Html | string} [lead]  drawn in front of the title (an event's icon, a ticket's)
 */
const editHeader = (big, eyebrow, saveKey = 'edit.save', lead = '') =>
  pageHeader(big, eyebrow, {
    back: t('edit.back'),
    lead,
    // icon only, like Back: a text button squeezes the title into a narrow column on a small phone
    action: html`<button class="btn btn--solid btn--round" type="submit" form="edit-form" aria-label="${t(saveKey)}" title="${t(saveKey)}">${icon('tick')}</button>`,
    after: formError(),
  });

/**
 * The last row of a section: add something to it.
 * @param {string} arg  what edit-open opens, e.g. "event:2:-1"
 * @param {string} label
 */
const addRow = (arg, label) =>
  html`<button class="edit-add" type="button" data-action="edit-open" data-arg="${arg}">${icon('plus')}<span>${label}</span></button>`;

/**
 * Delete what the screen edits (it asks again before deleting).
 * @param {string} arg  e.g. "day:2"
 * @param {string} label
 */
const deleteButton = (arg, label) =>
  html`<button class="btn btn--quiet edit-del" type="button" data-action="edit-delete" data-arg="${arg}">${icon('trash')}<span>${label}</span></button>`;

/** The latest Publish result. */
function notice() {
  const n = state.notice;
  if (!n) return state.pending ? html`<p class="note">${icon('info')}<span>${t('edit.pending')}</span></p>` : '';
  return html`<section class="card notice notice--${n.kind}" role="status"><p>${n.text}</p>${
    n.problems?.length
      ? html`<ul class="problems">${n.problems.map((p) => html`<li><span class="mono">${p.where}</span> ${p.message}</li>`)}</ul>`
      : ''
  }</section>`;
}

/* ---------- screens ---------- */

/**
 * Publish and Discard, in the pinned header of the overview: they are what this screen is for, and a long list of
 * days and places must not push them out of reach. Round icons, like the other header buttons; Discard asks twice,
 * and its label (hidden until then) says so.
 * @param {boolean} dirty  there are unpublished changes
 */
const publishButtons = (dirty) =>
  html`${
    dirty
      ? html`<button class="btn btn--quiet btn--round" type="button" data-action="discard" title="${t('edit.discard')}" aria-label="${t('edit.discard')}">${icon('trash')}</button>`
      : ''
  }<button class="btn btn--solid btn--round" type="button" data-action="publish" title="${state.publishing ? t('edit.publishing') : t('edit.publish')}" aria-label="${state.publishing ? t('edit.publishing') : t('edit.publish')}"${!dirty || state.publishing ? html` disabled` : ''}${state.publishing ? html` aria-busy="true"` : ''}>${icon('upload')}</button>`;

function home() {
  const trip = draft().trip;
  const dirty = isDirty();
  return screen(
    pageHeader(t('edit.title'), undefined, {
      action: publishButtons(dirty),
    }),
    html`
  ${dirty ? html`<p class="note note--warn" id="discard-note" role="status" hidden>${icon('info')}<span></span></p>` : ''}
  ${notice()}${dirty && !state.notice && !state.pending ? html`<p class="note" id="unpublished-note">${icon('info')}<span>${t('edit.unpublishedNote')}</span></p>` : ''}
  ${fold(
    'days',
    t('edit.days'),
    html`<p class="muted fold-note">${t('edit.daysNote')}</p>
    <ul class="edit-list">${trip.days.map(dayRow)}</ul>${addRow('day:-1', t('edit.addDay'))}`,
    { open: true, count: trip.days.length, list: true },
  )}
  ${fold(
    'places',
    t('edit.places'),
    html`<ul class="edit-list">${Object.entries(trip.places).map(([id, p]) => row(`place:${id}`, '', tr(p.name)))}</ul>
    ${addRow('place:', t('edit.addPlace'))}`,
    { count: Object.keys(trip.places).length, list: true },
  )}
  ${fold(
    'tickets',
    t('edit.tickets'),
    html`<ul class="edit-list">${Object.entries(trip.tickets)
      .reverse()
      .map(([id, tk]) => row(`ticket:${id}`, tk.code, tr(tk.title)))}</ul>
    ${addRow('ticket:', t('edit.addTicket'))}`,
    { count: Object.keys(trip.tickets).length, list: true },
  )}
  ${tripsSection()}
  ${fold(
    'more',
    t('edit.more'),
    html`<p class="muted fold-note">${t('edit.moreNote')}</p>
    <ul class="edit-list">${row('json:trip', '{ }', t('edit.json.trip'))}${langs().map((l) => row(`json:${l}`, '{ }', t('edit.json.texts', { lang: langName(l) })))}</ul>`,
    { list: true },
  )}`,
  );
}

/**
 * The Trips section of the overview: the past trips (archive.enc: only the admin password opens it), and the way
 * to put the current one away. When the archive could not be read, a note says why instead.
 */
function tripsSection() {
  const status = state.archiveStatus;
  const body =
    status === 'ok'
      ? html`<p class="muted fold-note">${t('edit.tripsNote')}</p>
    <ul class="edit-list">${state.archive.map((a) => row(`trip:${a.id}`, a.payload.trip.days?.[0]?.date ?? '', a.name))}</ul>${addRow('trip:', t('edit.tripArchiveNew'))}`
      : html`<p class="muted fold-note">${t(status === 'offline' ? 'edit.archiveOffline' : 'edit.archiveLocked')}</p>${
          status === 'offline'
            ? html`<button class="edit-add" type="button" data-action="archive-retry">${icon('refresh')}<span>${t('edit.archiveRetry')}</span></button>`
            : ''
        }`;
  return fold('trips', t('edit.trips'), body, { count: state.archive.length, list: true });
}

/**
 * A screen of the Trips section: put the current trip away and start a new one (id ""), or a past trip from the
 * archive, to switch to it or delete it. Every button asks twice, and changes only the draft until Publish.
 * @param {string} id
 */
function tripView(id) {
  const back = { back: t('edit.back') };
  const entry = state.archive.find((a) => a.id === id);
  if (!id) {
    return screen(
      pageHeader(t('edit.tripArchiveNew'), t('edit.trips'), { ...back, lead: icon('suitcase') }),
      html`<section class="card info"><p>${t('edit.tripArchiveNote')}</p>
    <div class="actions"><button class="btn btn--solid" type="button" data-action="trip-archive">${icon('suitcase')}<span>${t('edit.tripArchiveButton')}</span></button></div></section>`,
    );
  }
  if (!entry) return home(); // it is gone (switched to, or deleted): the overview, until Back closes this screen
  return screen(
    pageHeader(entry.name, t('edit.trips'), { ...back, lead: icon('suitcase') }),
    html`<section class="card info"><p>${t('edit.tripArchivedOn', { date: entry.archivedAt })}</p>
    <p class="muted">${t('edit.tripSwitchNote')}</p>
    <div class="actions"><button class="btn btn--solid" type="button" data-action="trip-switch" data-arg="${id}">${icon('suitcase')}<span>${t('edit.tripSwitch')}</span></button></div></section>
  <section class="card info"><p class="muted">${t('edit.tripDeleteNote')}</p>
    <div class="actions"><button class="btn btn--quiet" type="button" data-action="trip-delete" data-arg="${id}">${icon('trash')}<span>${t('edit.tripDelete')}</span></button></div></section>`,
  );
}

/** @param {Day} day */
const sortedEvents = (day) => day.events.map((e, j) => ({ e, j })).sort((a, b) => toMin(a.e.time) - toMin(b.e.time));

/**
 * The body of the day's Weather section: where its forecast is for, a place of its own (a day in another city) or
 * empty for the trip's place. Typed as latitude and longitude side by side (the trip's place, grey, when empty), or
 * chosen on the map.
 * @param {{ lat: number, lon: number } | null | undefined} own
 */
function weatherBody(own) {
  const main = draft().trip.weather;
  /** @param {string} name @param {string} labelKey @param {number | undefined} value @param {number | undefined} fallback */
  const coord = (name, labelKey, value, fallback) =>
    html`<div class="field"><label class="label" for="f-${name}">${t(labelKey)}</label>
      <input id="f-${name}" name="${name}" inputmode="decimal" value="${value ?? ''}" placeholder="${fallback ?? ''}" ${PLAIN_TYPING}></div>`;
  return html`<p class="field-hint">${t('edit.day.weatherHint')}</p>
    <div class="ev-pair ev-pair--even">${coord('lat', 'edit.day.lat', own?.lat, main?.lat)}${coord('lon', 'edit.day.lon', own?.lon, main?.lon)}</div>
    <div class="actions"><button class="btn" type="button" data-action="map-open" data-arg="weather">${icon('pin')}<span>${t('edit.day.weatherMap')}</span></button>
      <button class="btn btn--quiet" type="button" data-action="weather-clear"><span>${t('edit.day.weatherClear')}</span></button></div>`;
}

/**
 * A day, laid out like a ticket: sections that collapse (Day details with the language switch, Weather, Hotel), then
 * its events and Delete. A new day has nothing but these fields, so its sections are their own (open until the admin
 * closes them); an existing one is mostly opened to work on its events, and what the admin chose for its sections is
 * kept for the next day.
 * @param {number} index  -1 for a new day
 */
function dayView(index) {
  const days = draft().trip.days;
  const day = days[index];
  const isNew = !day;
  const date =
    day?.date ?? (days.length ? isoDate(addDays(parseDate(days[days.length - 1].date), 1)) : isoDate(new Date()));
  const id = (/** @type {string} */ name) => (isNew ? `${name}-new` : name);
  const hotels = Object.entries(draft().trip.places);
  return screen(
    editHeader(
      isNew ? t('edit.newDay') : tr(day.title),
      undefined,
      undefined,
      realDate(date) ? dateLeaf(parseDate(date)) : icon('calendar'),
    ),
    html`
  <form class="form form--event" id="edit-form" data-form="day" novalidate>
    ${fold(
      id('day-details'),
      t('edit.day.details'),
      html`${langHint()}
      <div class="day-when">
        <div class="field"><label class="label" for="f-date">${t('edit.day.date')}${flag(true)}</label>${pickerBox('date', 'date', date, true)}</div>
        ${eyeToggle(!!day?.hidden)}
      </div>
      ${switchedField('title', 'edit.day.title', day?.title, { required: true, big: true })}
      ${switchedField('note', 'edit.day.note', day?.note, { multiline: true })}`,
      { open: isNew, aside: langSwitch() },
    )}
    ${fold(id('day-weather'), html`${t('edit.day.weather')}${flag(false)}`, weatherBody(day?.weather), { open: isNew })}
    ${fold(
      id('day-hotel'),
      html`${t('edit.day.hotel')}${flag(false)}`,
      html`<p class="field-hint">${t('edit.day.hotelHint')}</p>
      <div class="field"><select id="f-hotel" name="hotel" aria-label="${t('edit.day.hotel')}"><option value="">${t('edit.day.hotelSame')}</option>${hotels.map(
        ([pid, p]) => html`<option value="${pid}"${pid === day?.hotel ? html` selected` : ''}>${tr(p.name)}</option>`,
      )}</select></div>`,
      { open: isNew },
    )}
  </form>
  ${
    isNew
      ? ''
      : fold(
          'day-events',
          t('edit.events'),
          html`<ul class="edit-list">${sortedEvents(day).map(({ e, j }) => row(`event:${index}:${j}`, e.time, tr(e.title), e.icon))}</ul>${addRow(`event:${index}:-1`, t('edit.addEvent'))}`,
          { open: true, count: day.events.length, list: true },
        )
  }
  ${isNew || days.length < 2 ? '' : deleteButton(`day:${index}`, t('edit.deleteDay'))}`,
  );
}

/**
 * The place row of the event form: a pin, the place's name and address; tapping it opens the list of places.
 * @param {string} id  the chosen place, or ''
 */
const placeRowBody = (id) => {
  const place = id ? draft().trip.places[id] : undefined;
  return html`<span class="lr-tile">${icon('pin', 'ic')}</span><span class="lr-main">${
    place
      ? html`<b>${tr(place.name)}</b><small>${place.address}</small>`
      : html`<b class="lr-none">${t('edit.event.placeNone')}</b>`
  }</span>${icon('chev', 'ic chev')}`;
};

/**
 * The tickets row: the ticked tickets as small tags (with their dates); tapping it opens the list of tickets.
 * @param {string[]} ids
 */
const ticketsRowBody = (ids) => {
  const all = draft().trip.tickets;
  return html`<span class="lr-tile">${icon('ticket', 'ic')}</span><span class="lr-main">${
    ids.length
      ? html`<span class="lr-tags">${ids.map((id) => (all[id] ? html`<span class="lr-tag">${tr(all[id].title)}</span>` : ''))}</span>`
      : html`<b class="lr-none">${t('edit.event.ticketsNone')}</b>`
  }</span>${icon('chev', 'ic chev')}`;
};

/**
 * The boxes of one translated text in a card with the language switch: one per language, only the one the switch
 * shows visible (the others are in the form too, hidden, so Save takes all of them).
 * @param {string} name
 * @param {TextRef | null | undefined} ref
 * @param {{ multiline?: boolean, required?: boolean, placeholderKey?: string }} [options]
 */
function switchedBoxes(name, ref, { multiline = false, required = false, placeholderKey = '' } = {}) {
  const shown = formLang();
  return langs().map((lang) => {
    const id = `f-${name}-${lang}`;
    const value = textIn(draft(), ref, lang);
    const hidden = lang === shown ? '' : html` hidden`;
    const placeholder = placeholderKey ? html` placeholder="${t(placeholderKey)}"` : '';
    return multiline
      ? html`<textarea id="${id}" name="${name}.${lang}" rows="3" lang="${lang}" data-lang="${lang}" class="lang-input"${placeholder}${hidden}>${value}</textarea>`
      : html`<input id="${id}" name="${name}.${lang}" lang="${lang}" data-lang="${lang}" class="lang-input" value="${value}"${placeholder}${required && lang === langs()[0] ? html` aria-required="true"` : ''}${hidden} ${PLAIN_TYPING}>`;
  });
}

/**
 * A translated field in a card with the language switch: its label outside the box (it stays when the box is
 * filled), then the boxes.
 * @param {string} name
 * @param {string} labelKey
 * @param {TextRef | null | undefined} ref
 * @param {{ multiline?: boolean, required?: boolean, placeholderKey?: string, big?: boolean }} [options]
 */
const switchedField = (name, labelKey, ref, options = {}) =>
  html`<div class="field${options.big ? ' ev-title' : ''}"><label class="label" data-for="f-${name}" for="f-${name}-${formLang()}">${t(labelKey)}${flag(!!options.required)}</label>${switchedBoxes(name, ref, options)}</div>`;

/**
 * A card whose heading has the language switch at its other end ("EVENT DETAILS  [EN | RU]").
 * @param {string} id @param {string} titleKey @param {Html} body
 */
const detailsCard = (id, titleKey, body) =>
  html`<section class="card ev-card" aria-labelledby="${id}">
    <div class="ev-card-head"><h2 class="label" id="${id}">${t(titleKey)}</h2>${langSwitch()}</div>${langHint()}${body}</section>`;

/**
 * The Event details card: the title and the note.
 * @param {Partial<Event>} ev
 */
const eventDetails = (ev) =>
  detailsCard(
    'ev-details-h',
    'edit.event.details',
    html`${switchedField('title', 'edit.event.title', ev.title, { required: true, big: true, placeholderKey: 'edit.event.titlePlaceholder' })}
    ${switchedField('note', 'edit.event.note', ev.note, { multiline: true, placeholderKey: 'edit.event.notePlaceholder' })}`,
  );

/**
 * A date or a time in a box with its icon and a chevron; the whole box opens the phone's picker. An optional one has
 * a Clear button (×) instead of the chevron once it is filled: a phone's picker can't always empty it.
 * @param {string} name @param {'date' | 'time'} type @param {string | null | undefined} value @param {boolean} [required]
 */
const pickerBox = (name, type, value, required = false) =>
  html`<div class="time-box${type === 'date' ? ' time-box--date' : ''}${value ? ' is-filled' : ''}">${icon(type === 'date' ? 'calendar' : 'clock', 'ic time-clock')}<input id="f-${name}" name="${name}" type="${type}" value="${value ?? ''}"${required ? html` aria-required="true"` : ''}>${
    required
      ? ''
      : html`<button class="box-clear" type="button" data-action="clear-field" data-arg="f-${name}" aria-label="${t('edit.clearField')}" title="${t('edit.clearField')}">${icon('x', 'ic')}</button>`
  }${icon('chevDown', 'ic time-chev')}</div>`;

/**
 * Show a date or time box's Clear button when it holds something (see pickerBox).
 * @param {HTMLInputElement} input
 */
export function syncPickerBox(input) {
  input.closest('.time-box')?.classList.toggle('is-filled', input.value !== '');
}

/**
 * A small card of the form: a label (with its star or Optional) over one control.
 * @param {string} forId  the control's id, or '' when it is not a box (the Type button)
 * @param {string} labelKey @param {boolean} required @param {Html} control @param {string} [hint]
 */
const miniCard = (forId, labelKey, required, control, hint = '') =>
  html`<div class="card ev-mini"><label class="label" for="${forId}">${t(labelKey)}${flag(required)}</label>${control}${hint ? html`<p class="field-hint">${hint}</p>` : ''}</div>`;

/**
 * The Type card's button: the icon on its tile, its name, and a chevron, so it reads as a choice to tap.
 * @param {string} name
 */
const typeButtonBody = (name) =>
  html`<span class="ev-type-tile">${icon(name, 'ic')}</span><span class="ev-type-name">${t('edit.icon.' + name)}</span>${icon('chevDown', 'ic ev-type-chev')}`;

/**
 * A card of the event form: its title inside ("PLACE  Optional"), then a row that opens a list.
 * @param {string} id @param {string} labelKey @param {string} action @param {Html} body
 */
const selectorSection = (id, labelKey, action, body) =>
  html`<section class="card ev-box"><h2 class="label" id="${id}-h">${t(labelKey)}${flag(false)}</h2>
    <button class="link-row" id="${id}" type="button" data-action="${action}" aria-describedby="${id}-h">${body}</button></section>`;

/**
 * An event: Type and Time side by side, the Event details card (title and note, with the language switch), then the
 * place and the tickets, each a section with a row that opens a list.
 * @param {number} dayIndex @param {number} index  -1 for a new event
 */
function eventView(dayIndex, index) {
  const trip = draft().trip;
  const day = trip.days[dayIndex];
  /** @type {Partial<Event>} */
  const ev = day.events[index] ?? { time: '09:00', icon: 'landmark' };
  const ticketIds = ticketsOf(ev);
  const iconName = ev.icon ?? 'landmark';
  return screen(
    editHeader(
      index < 0 ? t('edit.newEvent') : tr(ev.title),
      t('day.n', { n: dayIndex + 1 }),
      undefined,
      index < 0 ? icon('plus') : html`<span id="head-ev-icon">${icon(iconName)}</span>`,
    ),
    html`
  <form class="form form--event" id="edit-form" data-form="event" novalidate>
    <input type="hidden" name="icon" value="${iconName}"><input type="hidden" name="place" value="${ev.place ?? ''}">
    <div hidden>${Object.keys(trip.tickets).map((id) => html`<input type="checkbox" name="ticket" value="${id}"${ticketIds.includes(id) ? html` checked` : ''}>`)}</div>
    <div class="ev-top">
      <div class="card ev-mini"><span class="label" id="ev-icon-l">${t('edit.event.icon')}${flag(true)}</span>
        <button class="ev-type" id="ev-icon" type="button" data-action="pick-icon" aria-describedby="ev-icon-l">${typeButtonBody(iconName)}</button></div>
      ${miniCard('f-time', 'edit.event.time', true, pickerBox('time', 'time', ev.time, true))}
    </div>
    ${eventDetails(ev)}
    ${selectorSection('ev-place', 'edit.event.placeShort', 'pick-place', placeRowBody(ev.place ?? ''))}
    ${selectorSection('ev-tickets', 'edit.event.tickets', 'pick-tickets', ticketsRowBody(ticketIds))}
    ${index < 0 ? '' : deleteButton(`event:${dayIndex}:${index}`, t('edit.deleteEvent'))}
  </form>`,
  );
}

/**
 * A place, laid out like a ticket: Place details (its name with the language switch, its local name, its phone), then
 * Address (as written there, or chosen on the map), each a section that collapses.
 * @param {string} id  "" for a new place
 */
function placeView(id) {
  const place = draft().trip.places[id];
  /** @param {string} name @param {string} labelKey @param {string | null | undefined} value @param {boolean} required @param {string} [attrs] */
  const plain = (name, labelKey, value, required, attrs = '') =>
    html`<div class="field"><label class="label" for="f-${name}">${t(labelKey)}${flag(required)}</label>
      <input id="f-${name}" name="${name}" value="${value ?? ''}"${required ? html` aria-required="true"` : ''} ${PLAIN_TYPING} ${new Html(attrs)}></div>`;
  return screen(
    editHeader(place ? tr(place.name) : t('edit.newPlace'), t('edit.places'), undefined, icon('car')),
    html`
  <form class="form form--event" id="edit-form" data-form="place" novalidate>
    ${fold(
      'place-details',
      t('edit.place.details'),
      html`${langHint()}
      ${switchedField('name', 'edit.place.name', place?.name, { required: true, big: true })}
      ${plain('localName', 'edit.place.localName', place?.localName, false)}
      ${plain('phone', 'edit.place.phone', place?.phone, false, 'type="tel"')}`,
      { open: true, aside: langSwitch() },
    )}
    ${fold(
      'place-address',
      html`${t('edit.place.address')}${flag(true)}`,
      html`<p class="field-hint">${t('edit.place.addressHint')}</p>
      <div class="field"><input id="f-address" name="address" value="${place?.address ?? ''}" aria-required="true" aria-label="${t('edit.place.address')}" ${PLAIN_TYPING}></div>
      <button class="link-row" type="button" data-action="map-open"><span class="lr-tile">${icon('pin', 'ic')}</span><span class="lr-main"><b>${t('edit.place.chooseMap')}</b></span>${icon('chev', 'ic chev')}</button>`,
      { open: true },
    )}
  </form>`,
  );
}

/** File types a ticket can be made from (a PDF becomes an image). */
const TICKET_FILES = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,application/pdf,.pdf';

/**
 * "Only the first 6 of 9 pages were kept", or '' when the whole file is in the image.
 * @param {TicketImage | undefined} image
 */
export const pagesNote = (image) =>
  image?.pages && image.pages.kept < image.pages.total ? t('edit.ticket.pdfPages', image.pages) : '';

/**
 * A ticket, in three sections that collapse like the day's: Ticket details (its name and booking code, with the
 * language switch), When (date and time side by side, then in words: all optional) and the image.
 * A last day (a pass valid for days) is not asked here: one set in the JSON editor is kept as it is.
 * @param {Extract<EditView, { view: 'ticket' }>} v  id "": a new ticket
 */
function ticketView(v) {
  const payload = draft();
  const ticket = payload.trip.tickets[v.id];
  const image = v.image?.dataUrl ?? (ticket?.image ? payload.images[ticket.image] : null);
  const note = pagesNote(v.image);
  // choosing a file updates the picture in place (actions.js), so the text typed so far stays
  // a ticket made from an event's form starts from that event's day and time
  const date = ticket ? ticket.date : v.prefill?.date;
  const time = ticket ? ticket.time : v.prefill?.time;
  return screen(
    editHeader(ticket ? tr(ticket.title) : t('edit.newTicket'), t('edit.tickets'), undefined, icon('ticket')),
    html`
  <form class="form form--event" id="edit-form" data-form="ticket" novalidate>
    ${fold(
      'tk-details',
      t('edit.ticket.details'),
      html`${langHint()}
      ${switchedField('title', 'edit.ticket.title', ticket?.title, { required: true, big: true, placeholderKey: 'edit.ticket.titlePlaceholder' })}
      <div class="field"><label class="label" for="f-booking">${t('edit.ticket.code')}${flag(false)}</label>
        <input id="f-booking" name="booking" value="${ticket?.code ?? ''}" placeholder="${t('edit.ticket.codePlaceholder')}" ${PLAIN_TYPING}>
        <p class="field-hint">${t('edit.ticket.codeHint')}</p></div>`,
      { open: true, aside: langSwitch() },
    )}
    ${fold(
      'tk-when',
      html`${t('edit.ticket.whenHead')}${flag(false)}`,
      html`<p class="field-hint">${t('edit.ticket.whenNeed')}</p>
      <div class="ev-pair">
        <div class="field"><label class="label" for="f-date">${t('edit.ticket.date')}</label>${pickerBox('date', 'date', date)}</div>
        <div class="field"><label class="label" for="f-time">${t('edit.ticket.time')}</label>${pickerBox('time', 'time', time)}</div>
      </div>
      ${switchedField('when', 'edit.ticket.when', ticket?.when, { placeholderKey: 'edit.ticket.whenPlaceholder' })}
      <input type="hidden" name="until" value="${ticket?.until ?? ''}">`,
      { open: true },
    )}
    ${fold(
      'tk-image',
      html`${t('edit.ticket.imageHead')}${flag(false)}`,
      html`<img class="thumb" id="f-thumb" alt=""${image ? html` src="${image}"` : html` hidden`}>
      <p class="muted small" id="f-pages"${note ? '' : html` hidden`}>${note}</p>
      <label class="link-row" for="f-image"><span class="lr-tile">${icon('upload', 'ic')}</span><span class="lr-main"><b data-file-label>${t('edit.ticket.replaceImage')}</b><small>${t('edit.ticket.image')}</small></span>${icon('chev', 'ic chev')}</label>
      <input class="visually-hidden" id="f-image" type="file" accept="${TICKET_FILES}">`,
      { open: true },
    )}
    ${ticket ? deleteButton(`ticket:${v.id}`, t('edit.deleteTicket')) : ''}
  </form>`,
  );
}

/** @param {string} part  "trip" or a language code */
function jsonView(part) {
  const payload = draft();
  const value = part === 'trip' ? payload.trip : (payload.locales[part] ?? {});
  const title = part === 'trip' ? t('edit.json.trip') : t('edit.json.texts', { lang: langName(part) });
  return screen(
    editHeader(title, t('edit.more'), 'edit.json.apply', icon('code')),
    html`
  <p class="muted">${t('edit.json.note')}</p>
  <form class="card form" id="edit-form" data-form="json" novalidate>
    <textarea class="json" id="f-json" name="json" spellcheck="false" autocapitalize="none" autocomplete="off">${JSON.stringify(value, null, 2)}</textarea></form>`,
  );
}

/**
 * Put back what was typed in an event's form before a new ticket was made from it. Its screen is drawn again from
 * the draft, which doesn't have the typed text yet, so the form's fields get their values from the stash (the
 * ticket made meanwhile is in it, ticked). Called after every drawing of the Edit tab.
 */
export function restoreForm() {
  const here = state.edit[state.edit.length - 1];
  const form = document.getElementById('edit-form');
  if (here?.view !== 'event' || !here.stash || !(form instanceof HTMLFormElement)) return;
  /** @type {Map<string, string[]>} */
  const typedBefore = new Map();
  for (const [name, text] of here.stash) typedBefore.set(name, [...(typedBefore.get(name) ?? []), text]);
  delete here.stash;
  for (const el of form.elements) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement))
      continue;
    if (!el.name) continue;
    const saved = typedBefore.get(el.name) ?? [];
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio'))
      el.checked = saved.includes(el.value);
    else if (typedBefore.has(el.name)) el.value = saved[saved.length - 1];
  }
  fitTextareas(form);
}

/**
 * Make the event form's tile and two rows show what the form holds now: the icon's drawing, the chosen place, the
 * ticked tickets. They are picked in sheets (admin/pickers.js) that change the form's hidden fields, so this is
 * called after the Edit tab is drawn and whenever a sheet made a choice.
 */
export function refreshEvent() {
  markEmptyLangs(); // the event's and the ticket's language switch
  const form = document.getElementById('edit-form');
  if (!(form instanceof HTMLFormElement) || form.dataset.form !== 'event') return;
  const field = (/** @type {string} */ name) => {
    const el = form.elements.namedItem(name);
    return el instanceof HTMLInputElement ? el.value : '';
  };
  const tile = document.getElementById('ev-icon');
  if (tile) {
    mount(tile, typeButtonBody(field('icon') || 'landmark'));
    const head = document.getElementById('head-ev-icon');
    if (head) mount(head, icon(field('icon') || 'landmark'));
  }
  const place = document.getElementById('ev-place');
  if (place) mount(place, placeRowBody(field('place')));
  const tickets = document.getElementById('ev-tickets');
  if (tickets) {
    const ids = [...form.querySelectorAll('input[name="ticket"]:checked')].map(
      (box) => /** @type {HTMLInputElement} */ (box).value,
    );
    mount(tickets, ticketsRowBody(ids));
  }
}

/** The Edit tab: the innermost open editor screen, or the overview. */
export function editScreen() {
  const v = state.edit[state.edit.length - 1];
  if (!v) return home();
  switch (v.view) {
    case 'day':
      return dayView(v.day);
    case 'event':
      return eventView(v.day, v.event);
    case 'place':
      return placeView(v.id);
    case 'ticket':
      return ticketView(v);
    case 'json':
      return jsonView(v.part);
    case 'trip':
      return tripView(v.id);
  }
}

/* ---------- applying forms and buttons to the draft ---------- */

/**
 * "day:2", "event:2:-1", "place:hotel", "ticket:boat", "json:ru" -> an editor screen.
 * @param {string} arg
 * @returns {EditView | null}
 */
export function parseEditArg(arg) {
  const [view, a = '', b = ''] = arg.split(':');
  if (view === 'day') return { view, day: Number(a) };
  if (view === 'event') return { view, day: Number(a), event: Number(b) };
  if (view === 'place') return { view, id: a };
  if (view === 'ticket') return { view, id: a };
  if (view === 'json') return { view, part: a };
  if (view === 'trip') return { view, id: a };
  return null;
}

/**
 * Text typed into a text field, per language.
 * @param {FormData} data
 * @param {string} name
 */
const typed = (data, name) => Object.fromEntries(langs().map((l) => [l, String(data.get(`${name}.${l}`) ?? '')]));

/** @param {FormData} data @param {string} name */
const value = (data, name) => String(data.get(name) ?? '').trim();

/** @param {object} item  an event or a ticket @param {string} field @param {TextRef | null} ref */
function setOptional(item, field, ref) {
  const target = /** @type {Record<string, unknown>} */ (item);
  if (ref == null) delete target[field];
  else target[field] = ref;
}

/** A new id that isn't used yet. @param {string} prefix @param {Record<string, unknown>} taken */
function newId(prefix, taken) {
  for (;;) {
    const id = `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    if (!(id in taken)) return id;
  }
}

/**
 * Apply the open editor screen's form to the draft.
 * @param {HTMLFormElement} formEl
 * @returns {{ key: string, vars?: Record<string, string>, field?: string } | null}
 *   an error to show (and the id of the field it is about), or null when applied
 */
export function applyForm(formEl) {
  const v = state.edit[state.edit.length - 1];
  const payload = draft();
  const trip = payload.trip;
  const data = new FormData(formEl);
  const first = langs()[0];
  /** @param {string} name */
  const needText = (name) =>
    value(data, `${name}.${first}`)
      ? null
      : { key: 'edit.err.required', vars: { lang: langName(first) }, field: `f-${name}-${first}` };

  if (v?.view === 'json') {
    let parsed;
    try {
      parsed = JSON.parse(value(data, 'json'));
    } catch (error) {
      return { key: 'edit.json.invalid', vars: { error: error instanceof Error ? error.message : String(error) } };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { key: 'edit.json.notObject' };
    if (v.part === 'trip') payload.trip = parsed;
    else payload.locales[v.part] = parsed;
    return null;
  }

  if (v?.view === 'day') {
    const date = value(data, 'date');
    if (!realDate(date)) return { key: 'edit.err.dateForm', field: 'f-date' };
    if (trip.days.some((d, i) => d.date === date && i !== v.day))
      return { key: 'edit.err.dateTaken', vars: { date }, field: 'f-date' };
    const missing = needText('title');
    if (missing) return missing;
    // the day's own weather place: both numbers, or neither (then the trip's place is used)
    const lat = value(data, 'lat').replace(',', '.');
    const lon = value(data, 'lon').replace(',', '.');
    /** @type {{ lat: number, lon: number } | null} */
    let weather = null;
    if (lat || lon) {
      const [la, lo] = [Number(lat), Number(lon)];
      if (!lat || !Number.isFinite(la) || Math.abs(la) > 90) return { key: 'edit.err.coords', field: 'f-lat' };
      if (!lon || !Number.isFinite(lo) || Math.abs(lo) > 180) return { key: 'edit.err.coords', field: 'f-lon' };
      weather = { lat: la, lon: lo };
    }
    /** @type {Day} */
    const day = trip.days[v.day] ?? { date, title: '', events: [] };
    if (weather) day.weather = weather;
    else delete day.weather;
    const hotel = value(data, 'hotel');
    if (hotel) day.hotel = hotel;
    else delete day.hotel;
    day.date = date;
    day.title = /** @type {TextRef} */ (setText(payload, day.title || null, typed(data, 'title')));
    const note = setText(payload, day.note, typed(data, 'note'));
    if (note == null) delete day.note;
    else day.note = note;
    if (data.get('hidden')) day.hidden = true;
    else delete day.hidden;
    if (!trip.days.includes(day)) trip.days.push(day);
    trip.days.sort((a, b) => a.date.localeCompare(b.date));
    return null;
  }

  if (v?.view === 'event') {
    const time = value(data, 'time');
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { key: 'edit.err.timeForm', field: 'f-time' };
    const missing = needText('title');
    if (missing) return missing;
    const day = trip.days[v.day];
    /** @type {Event} */
    const ev = day.events[v.event] ?? /** @type {Event} */ ({ time, icon: 'landmark', title: '' });
    ev.time = time;
    ev.icon = /** @type {Event['icon']} */ (value(data, 'icon') || ev.icon);
    ev.title = /** @type {TextRef} */ (setText(payload, ev.title || null, typed(data, 'title')));
    setOptional(ev, 'note', setText(payload, ev.note, typed(data, 'note')));
    const place = value(data, 'place');
    // one ticket stays a plain id (as before), several become a list
    const tickets = data.getAll('ticket').map(String);
    if (place) ev.place = place;
    else delete ev.place;
    if (tickets.length > 1) ev.ticket = tickets;
    else if (tickets.length) ev.ticket = tickets[0];
    else delete ev.ticket;
    if (!day.events.includes(ev)) day.events.push(ev);
    day.events.sort((a, b) => toMin(a.time) - toMin(b.time));
    return null;
  }

  if (v?.view === 'place') {
    const missing = needText('name');
    if (missing) return missing;
    const address = value(data, 'address');
    if (!address) return { key: 'edit.err.address', field: 'f-address' };
    const id = v.id || newId('p', trip.places);
    const place = trip.places[id] ?? { name: '', address };
    place.name = /** @type {TextRef} */ (setText(payload, place.name || null, typed(data, 'name')));
    place.address = address;
    const localName = value(data, 'localName');
    const phone = value(data, 'phone');
    if (localName) place.localName = localName;
    else delete place.localName;
    if (phone) place.phone = phone;
    else delete place.phone;
    trip.places[id] = place;
    // made from an event's form: choose it there (the screen under this one), whatever else was typed stays
    const parent = state.edit[state.edit.length - 2];
    if (!v.id && v.forEvent && parent?.view === 'event') parent.stash = [...(parent.stash ?? []), ['place', id]];
    return null;
  }

  if (v?.view === 'ticket') {
    const missing = needText('title');
    if (missing) return missing;
    // when it is for: a date, a time, words, any of them or none, with no conditions between them (the pickers only
    // give real dates and times); a last day set in the JSON editor is kept as it is
    const date = value(data, 'date');
    const time = value(data, 'time');
    const until = value(data, 'until');
    const words = typed(data, 'when');
    // the code is optional: a ticket can be just a picture or a PDF (the model keeps it as an empty text)
    const code = value(data, 'booking');
    const id = v.id || newId('t', trip.tickets);
    const ticket = trip.tickets[id] ?? { title: '', code };
    ticket.title = /** @type {TextRef} */ (setText(payload, ticket.title || null, typed(data, 'title')));
    setOptional(ticket, 'when', setText(payload, ticket.when || null, words));
    for (const [field, text] of /** @type {const} */ ([
      ['date', date],
      ['time', time],
      ['until', until],
    ])) {
      if (text) ticket[field] = text;
      else delete ticket[field];
    }
    ticket.code = code;
    trip.tickets[id] = ticket;
    if (v.image) setTicketImage(payload, id, v.image);
    // made from an event's form: tick it there (the screen under this one), whatever else was typed stays
    const parent = state.edit[state.edit.length - 2];
    if (!v.id && v.forEvent && parent?.view === 'event') parent.stash = [...(parent.stash ?? []), ['ticket', id]];
    return null;
  }
  return null;
}

/**
 * Delete a day, an event or a ticket: "day:2", "event:2:3" or "ticket:boat".
 * @param {string} arg
 */
export function deleteFromDraft(arg) {
  const [kind, a = '', b = ''] = arg.split(':');
  const payload = draft();
  const trip = payload.trip;
  const days = trip.days;
  if (kind === 'day') {
    days.splice(Number(a), 1);
    // demo mode points at a day number: keep it pointing at a day that still exists
    const demo = trip.settings.demoTodayIsDay;
    if (demo && demo > days.length) trip.settings.demoTodayIsDay = days.length || null;
  }
  if (kind === 'event') days[Number(a)]?.events.splice(Number(b), 1);
  if (kind === 'ticket') {
    delete trip.tickets[a];
    // its events stay in the plan, without the Ticket button
    for (const day of days)
      for (const ev of day.events) {
        const left = ticketsOf(ev).filter((id) => id !== a);
        if (left.length > 1) ev.ticket = left;
        else if (left.length) ev.ticket = left[0];
        else delete ev.ticket;
      }
    dropUnusedImages(payload);
  }
}

/**
 * Show a day to the family, or hide it (they see "Plan coming later"; the admin password shows it all).
 * @param {number} index
 */
export function toggleHidden(index) {
  const day = draft().trip.days[index];
  if (!day) return;
  if (day.hidden) delete day.hidden;
  else day.hidden = true;
}

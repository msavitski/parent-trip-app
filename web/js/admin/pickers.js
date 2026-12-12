/**
 * The three sheets that choose things for an event's form: its icon, its place and its tickets. The event's form
 * stays on the Edit tab under the sheet (typed text and all); a sheet changes the form's hidden fields
 * (name="icon", name="place", the ticket checkboxes) and refreshEvent() makes the form show the choice.
 */
import { html, icon } from '../html.js';
import { t, tr } from '../i18n.js';
import { state } from '../state.js';
import { pageHeader, screen, ticketWhen } from '../ui/components.js';
import { EVENT_ICONS } from './icons.js';

/** The event's form under the sheet. */
const form = () => {
  const el = document.getElementById('edit-form');
  return el instanceof HTMLFormElement ? el : null;
};

/** @param {string} name */
const fieldValue = (name) => {
  const el = form()?.elements.namedItem(name);
  return el instanceof HTMLInputElement ? el.value : '';
};

/**
 * The header of a picker sheet. Choosing one icon or one place is a tap, and the tap goes back to the form; only the
 * tickets, where several can be ticked, have Save (the tick, as on every edit screen) to say "these".
 * @param {string} title
 * @param {boolean} [save]
 * @param {import('../html.js').Html | string} [lead]  where you are, in front of the title
 */
const pickHeader = (title, save = false, lead = '') =>
  pageHeader(title, t('edit.event.pickFor'), {
    lead,
    back: t('edit.back'),
    titleId: 'sheet-title',
    action: save
      ? html`<button class="btn btn--solid btn--round" type="button" data-action="pick-save" aria-label="${t('edit.save')}" title="${t('edit.save')}">${icon('tick')}</button>`
      : undefined,
  });

/** @param {string} labelKey */
const searchBox = (labelKey) =>
  html`<input class="pick-q" id="pick-q" type="search" placeholder="${t('edit.event.pickSearch')}" aria-label="${t(labelKey)}" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">`;

/** The icon sheet: every icon big, with its name, in the order of the Edit form; the chosen one is marked. */
export function pickIconSheet() {
  const current = fieldValue('icon');
  return screen(
    pickHeader(t('edit.event.icon'), false, icon(fieldValue('icon') || 'landmark')),
    html`<ul class="pick-icons">${EVENT_ICONS.map(
      (name) =>
        html`<li><button class="pick-icon" type="button" data-action="pick-icon-set" data-arg="${name}" aria-pressed="${name === current}">${icon(name, 'ic')}<span>${t('edit.icon.' + name)}</span></button></li>`,
    )}</ul>`,
  );
}

/** The place sheet: search, "none", every place with its address, and a way to make a new one. */
export function pickPlaceSheet() {
  const current = fieldValue('place');
  const places = Object.entries(state.draft?.trip.places ?? {});
  /** @param {string} id @param {string} name @param {string} address */
  const row = (id, name, address) =>
    html`<li data-text="${`${name} ${address}`.toLowerCase()}"><button class="pick-row" type="button" data-action="pick-place-set" data-arg="${id}" aria-pressed="${id === current}">${icon('pin', 'ic')}<span class="pick-main"><b>${name}</b>${address ? html`<small>${address}</small>` : ''}</span>${icon('tick', 'ic pick-check')}</button></li>`;
  return screen(
    pickHeader(t('edit.event.placeShort'), false, icon('car')),
    html`${searchBox('edit.event.place')}
    <ul class="pick-list" id="pick-list">${row('', t('edit.event.placeNone'), '')}${places.map(([id, p]) => row(id, tr(p.name), p.address))}</ul>
    <p class="muted small" id="pick-empty" hidden>${t('edit.event.pickEmpty')}</p>
    <button class="btn" type="button" data-action="event-new-place">${icon('plus')}<span>${t('edit.newPlace')}</span></button>`,
  );
}

/** The tickets sheet: search, every ticket with its date, tick as many as the event needs, make a new one. */
export function pickTicketsSheet() {
  const ticked = new Set(
    [...(form()?.querySelectorAll('input[name="ticket"]:checked') ?? [])].map(
      (box) => /** @type {HTMLInputElement} */ (box).value,
    ),
  );
  const all = Object.entries(state.draft?.trip.tickets ?? {}).reverse(); // newest first, like the Tickets list
  return screen(
    pickHeader(t('edit.event.tickets'), true, icon('ticket')),
    html`<p class="muted small">${t('edit.event.ticketsHint')}</p>
    ${all.length ? searchBox('edit.event.tickets') : ''}
    ${
      all.length
        ? html`<ul class="pick-list" id="pick-list">${all.map(
            ([id, tk]) =>
              html`<li data-text="${`${tr(tk.title)} ${ticketWhen(tk)}`.toLowerCase()}"><label class="pick-row pick-row--check"><input type="checkbox" data-pick-ticket="${id}"${ticked.has(id) ? html` checked` : ''}><span class="pick-main"><b>${tr(tk.title)}</b>${ticketWhen(tk) ? html`<small>${ticketWhen(tk)}</small>` : ''}</span></label></li>`,
          )}</ul>
    <p class="muted small" id="pick-empty" hidden>${t('edit.event.pickEmpty')}</p>`
        : html`<p class="muted small">${t('edit.event.noTickets')}</p>`
    }
    <button class="btn" type="button" data-action="event-new-ticket">${icon('plus')}<span>${t('edit.newTicket')}</span></button>`,
  );
}

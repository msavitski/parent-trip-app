/**
 * What taps and typing do. Buttons and links carry data-action="name" (and data-arg="…"); each name
 * maps to one handler below. Checkboxes, the money input and the login form have their own listeners.
 *
 * @import { SheetType, Tab } from '../../types/app'
 */
import { archiveAndStartNew, deleteArchived, loadArchive, switchToArchived } from './admin/archive.js';
import { discardDraft, readImage, saveDraft } from './admin/draft.js';
import {
  applyForm,
  deleteFromDraft,
  markEmptyLangs,
  pagesNote,
  parseEditArg,
  refreshEvent,
  setFormLang,
  syncPickerBox,
  toggleHidden,
} from './admin/editor.js';
import { pickResult, searchMap, useMapPlace } from './admin/map.js';
import { pendingArchive, publish } from './admin/publish.js';
import {
  applyLanguage,
  goBack,
  openDay,
  openEdit,
  openEditFromSheet,
  openSheet,
  refreshWeather,
  render,
  retargetSheet,
  scrollToTop,
  setTab,
  showScreen,
  start,
  useDraft,
  useOtherTrip,
} from './app.js';
import { icon, mount } from './html.js';
import { t } from './i18n.js';
import { state } from './state.js';
import { currentTrip } from './trip.js';
import {
  addMine,
  clearTicked,
  listCount,
  loginScreen,
  mine,
  removeMine,
  saveMine,
  saveTicked,
  ticked,
} from './ui/screens.js';
import { rememberFold } from './ui/components.js';
import { moneyCalc, zoomTicket } from './ui/sheets.js';
import { fitTextareas, setTextSize, speak, store, textSize } from './util.js';
import { deriveKey, forget, openTrip, remember } from './vault.js';

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** Say something to screen readers (the live region in index.html). @param {string} text */
const announce = (text) => {
  byId('live').textContent = text;
};

/**
 * A button that needs a second tap within 4 seconds (untick a whole list, forget the password). The label says "tap
 * again…" meanwhile and goes back to what it said; a screen reader is told too, because the label may be somewhere
 * else than the button (Discard's is in the header).
 * @param {HTMLElement} button
 * @param {HTMLElement} label  the element whose text changes
 * @param {string} confirmKey  text for "tap again…"
 * @param {() => void} onConfirm
 */
function confirmTwice(button, label, confirmKey, onConfirm) {
  if (button.dataset.armed) {
    announce('');
    onConfirm();
    return;
  }
  const normal = label.textContent ?? '';
  button.dataset.armed = '1';
  button.classList.add('btn--warn');
  label.textContent = t(confirmKey);
  announce(t(confirmKey));
  setTimeout(() => {
    announce('');
    if (!button.isConnected) return;
    delete button.dataset.armed;
    button.classList.remove('btn--warn');
    label.textContent = normal;
  }, 4000);
}

/** @type {Record<string, (el: HTMLElement, arg: string) => void>} */
const ACTIONS = {
  tab: (_, arg) => setTab(/** @type {Tab} */ (arg)),
  day: (_, arg) => openDay(Number(arg)),
  back: () => goBack(),
  open: (_, arg) => openSheet(/** @type {SheetType} */ (arg)),
  taxi: (_, arg) => openSheet('taxi', arg),
  ticket: (_, arg) => openSheet('ticket', arg),
  'tickets-of': (_, arg) => openSheet('tickets', arg),
  zoom: (_, arg) => zoomTicket(/** @type {'in' | 'out' | 'fit'} */ (arg)),
  phrase: (_, arg) => openSheet('phrase', Number(arg)),
  'swap-place': (_, arg) => retargetSheet(arg),
  say: (_, arg) => speak(arg, state.settings.speechLang),
  retry: () => location.reload(),

  lang(_, arg) {
    store.set('lang', arg);
    applyLanguage(arg);
    if (state.trip) render();
    else relabelLogin();
  },

  'reset-list': (el, arg) =>
    confirmTwice(el, el, 'lists.resetConfirm', () => {
      clearTicked(arg);
      render();
    }),

  // the person's own item of a list: delete it
  'mine-remove': (el, arg) => {
    removeMine(el.dataset.list ?? '', arg);
    render();
  },

  forget: (el) =>
    confirmTwice(el, /** @type {HTMLElement} */ (el.querySelector('span')), 'help.forgetConfirm', () =>
      forget().then(() => location.replace(location.pathname)),
    ),

  // the Text size buttons on Help: one step bigger or smaller (the screen is drawn again to show the new size)
  'text-size'(_, arg) {
    setTextSize(textSize() + Number(arg));
    render();
  },

  'toggle-password'(el) {
    const input = /** @type {HTMLInputElement} */ (byId('pw'));
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    el.setAttribute('aria-pressed', String(show));
    mount(el, icon(show ? 'eyeOff' : 'eye'));
    input.focus();
  },

  amount(_, arg) {
    const [side, value] = arg.split(':');
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('m-' + side));
    if (!input) return;
    input.value = value;
    moneyCalc(input);
  },

  /* ---------- admin: the Edit tab ---------- */

  'map-open': (_, arg) => openSheet('map', arg || undefined),
  'weather-clear'() {
    for (const id of ['f-lat', 'f-lon']) {
      const field = document.getElementById(id);
      if (field instanceof HTMLInputElement) field.value = '';
    }
  },
  'map-result': (_, arg) => pickResult(Number(arg)),
  'map-use'() {
    if (useMapPlace()) goBack();
  },

  'edit-open'(_, arg) {
    const editView = parseEditArg(arg);
    if (editView) openEdit(editView);
  },

  'edit-delete': (el, arg) =>
    confirmTwice(el, /** @type {HTMLElement} */ (el.querySelector('span')), 'edit.deleteConfirm', () => {
      deleteFromDraft(arg);
      changed();
    }),

  'edit-hide'(_, arg) {
    toggleHidden(Number(arg));
    changed(false);
  },

  // an event form's New ticket: what is typed in the form is kept, the ticket is made on its own screen (starting
  // from the event's day and time), and Save or Back return to the form, with the new ticket ticked
  'event-new-ticket'() {
    const here = stashEventForm();
    if (!here) return;
    const date = state.draft?.trip.days[here.day]?.date ?? '';
    openEditFromSheet({ view: 'ticket', id: '', forEvent: true, prefill: { date, time: here.time } });
  },
  // the same for a place made from the event's form (the places sheet's New place)
  'event-new-place'() {
    if (stashEventForm()) openEditFromSheet({ view: 'place', id: '', forEvent: true });
  },

  // the event form's icon, place and tickets are chosen in sheets; a choice goes into the form's hidden fields
  'pick-icon': () => openSheet('pick-icon'),
  'pick-place': () => openSheet('pick-place'),
  'pick-tickets': () => openSheet('pick-tickets'),
  // one icon, one place: the tap is the choice, and goes back to the form; the tickets (several) have Save
  'pick-icon-set'(el) {
    markPick(el);
    applyPicks();
    goBack();
  },
  'pick-place-set'(el) {
    markPick(el);
    applyPicks();
    goBack();
  },
  'pick-save'() {
    applyPicks();
    goBack();
  },
  // empty an optional date or time (a phone's picker can't always)
  'clear-field'(_, arg) {
    const input = document.getElementById(arg);
    if (!(input instanceof HTMLInputElement)) return;
    input.value = '';
    syncPickerBox(input);
  },
  // which language the event form's title and note show
  'form-lang': (_, arg) => setFormLang(arg),

  // the Trips section, when the archive could not be read: ask for it again
  async 'archive-retry'(el) {
    el.setAttribute('aria-busy', 'true');
    await loadArchive(await pendingArchive());
    render();
  },

  // the Trips section: put this trip away and start a new one, bring a past one back, delete a past one
  'trip-archive': (el) =>
    confirmTwice(el, /** @type {HTMLElement} */ (el.querySelector('span')), 'edit.tripArchiveConfirm', async () => {
      archiveAndStartNew();
      await useOtherTrip();
      changed();
    }),
  'trip-switch': (el, arg) =>
    confirmTwice(el, /** @type {HTMLElement} */ (el.querySelector('span')), 'edit.tripSwitchConfirm', async () => {
      switchToArchived(arg);
      await useOtherTrip();
      changed();
    }),
  'trip-delete': (el, arg) =>
    confirmTwice(el, /** @type {HTMLElement} */ (el.querySelector('span')), 'edit.tripDeleteConfirm', () => {
      deleteArchived(arg);
      changed();
    }),

  discard(el) {
    // the button keeps its size (it is round, in the header): it turns red, and a note under the header says to press
    // again (and a screen reader is told), then goes away
    const note = byId('discard-note');
    confirmTwice(el, /** @type {HTMLElement} */ (note.querySelector('span')), 'edit.discardConfirm', async () => {
      await discardDraft();
      state.notice = null;
      await useOtherTrip(); // the draft may have been another trip (archived or switched), with other languages
      render();
    });
    note.hidden = !el.dataset.armed;
    setTimeout(() => (note.hidden = true), 4000);
  },

  async publish() {
    if (state.publishing) return;
    state.publishing = true;
    state.notice = null;
    render();
    try {
      state.notice = await publish();
    } finally {
      state.publishing = false;
      useDraft();
      render();
      scrollToTop();
    }
  },
};

/**
 * The draft changed: keep it on this device, show it everywhere, and close the editor screen.
 * @param {boolean} [close]  false: stay on this screen (the eye in the list of days)
 */
function changed(close = true) {
  state.notice = null;
  useDraft();
  if (close) goBack();
  else render();
  // if the device can't keep it, say so (publishing still works from memory)
  saveDraft().then((kept) => {
    if (kept) return;
    state.notice = { kind: 'warn', text: t('edit.draftNotSaved') };
    render();
  });
}

/**
 * Keep what is typed in the event's form (it is drawn again when the screen of a new place or ticket closes), and
 * give back its day and time.
 * @returns {{ day: number, time: string } | null}  null when no event form is open
 */
function stashEventForm() {
  applyPicks(); // what was chosen in the sheet so far is kept too
  const form = document.getElementById('edit-form');
  const here = state.edit[state.edit.length - 1];
  if (!(form instanceof HTMLFormElement) || here?.view !== 'event') return null;
  const data = new FormData(form);
  here.stash = [...data].map(([name, text]) => [name, String(text)]);
  return { day: here.day, time: String(data.get('time') ?? '') };
}

/**
 * Mark one choice in a picker sheet (the others are unmarked).
 * @param {HTMLElement} el
 */
function markPick(el) {
  for (const other of el.closest('ul')?.querySelectorAll('[aria-pressed]') ?? [])
    other.setAttribute('aria-pressed', 'false');
  el.setAttribute('aria-pressed', 'true');
}

/** Put what is marked in the open picker sheet into the event form under it, and show it there. */
function applyPicks() {
  const type = state.sheets[state.sheets.length - 1]?.type;
  const form = document.getElementById('edit-form');
  if (!(form instanceof HTMLFormElement)) return;
  /** @param {string} name @param {string | undefined} value */
  const put = (name, value) => {
    const field = form.querySelector(`input[name="${name}"]`);
    if (field instanceof HTMLInputElement && value !== undefined) field.value = value;
  };
  if (type === 'pick-icon')
    put(
      'icon',
      document.querySelector('#sheet-view .pick-icon[aria-pressed="true"]')?.getAttribute('data-arg') ?? undefined,
    );
  if (type === 'pick-place')
    put(
      'place',
      document.querySelector('#sheet-view .pick-row[aria-pressed="true"]')?.getAttribute('data-arg') ?? undefined,
    );
  if (type === 'pick-tickets') {
    for (const box of document.querySelectorAll('#sheet-view input[data-pick-ticket]')) {
      if (!(box instanceof HTMLInputElement)) continue;
      const target = form.querySelector(`input[name="ticket"][value="${CSS.escape(box.dataset.pickTicket ?? '')}"]`);
      if (target instanceof HTMLInputElement) target.checked = box.checked;
    }
  }
  refreshEvent();
}

/** Save an editor form. @param {HTMLFormElement} form */
function onEditSubmit(form) {
  const error = applyForm(form);
  if (!error) {
    const weatherDay = state.edit[state.edit.length - 1]?.view === 'day';
    changed();
    if (weatherDay) refreshWeather(true); // a day may have a new place: fetch its forecast now
    return;
  }
  const box = byId('form-err');
  box.textContent = t(error.key, error.vars);
  box.hidden = false;
  // show which field it is: marked red, and the keyboard goes there
  for (const marked of form.querySelectorAll('[aria-invalid]')) marked.removeAttribute('aria-invalid');
  const field = error.field ? document.getElementById(error.field) : null;
  if (field) {
    // the field may be in a collapsed section: open it first, or it can't take the focus
    const folded = field.closest('details');
    if (folded) {
      folded.dataset.drawn = 'true'; // opened by us, not chosen: not to be remembered
      folded.open = true;
    }
    // the field may be in a language that is not shown: show it
    const hiddenLang = field.closest('.lang-input[hidden]');
    if (hiddenLang instanceof HTMLElement && hiddenLang.dataset.lang) setFormLang(hiddenLang.dataset.lang);
    field.setAttribute('aria-invalid', 'true');
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center' });
  } else box.scrollIntoView({ block: 'center' });
}

/**
 * A ticket image or PDF was chosen: show it; Save puts it in the draft. The picture is updated in place,
 * so the text typed into the form so far stays. A PDF takes a moment (and pdf.js the first time).
 * @param {HTMLInputElement} input
 */
async function onImage(input) {
  const top = state.edit[state.edit.length - 1];
  const file = input.files?.[0];
  if (!file || top?.view !== 'ticket') return;
  const box = byId('form-err');
  const label = input.labels?.[0]?.querySelector('[data-file-label]') ?? input.labels?.[0]?.querySelector('span');
  box.hidden = true;
  input.disabled = true;
  if (label) label.textContent = t('edit.ticket.reading');
  /** @type {Awaited<ReturnType<typeof readImage>>} */
  let image = null;
  let error = 'edit.err.imageType';
  try {
    image = await readImage(file, top.id);
  } catch (reason) {
    console.error(reason);
    error = 'edit.err.pdf';
  }
  input.value = '';
  if (state.edit[state.edit.length - 1] !== top || !input.isConnected) return; // the admin went elsewhere meanwhile
  input.disabled = false;
  if (label) label.textContent = t('edit.ticket.replaceImage');
  if (!image) {
    box.textContent = t(error);
    box.hidden = false;
    return;
  }
  top.image = image;
  const thumb = /** @type {HTMLImageElement} */ (byId('f-thumb'));
  thumb.src = image.dataUrl;
  thumb.hidden = false;
  const note = byId('f-pages');
  note.textContent = pagesNote(image);
  note.hidden = !note.textContent;
}

/** Tick or untick a checklist item. @param {HTMLInputElement} box */
function onCheck(box) {
  const listId = box.dataset.list ?? '';
  if (box.dataset.mine) {
    const own = mine(listId).find((item) => item.id === box.dataset.mine);
    if (own) own.done = box.checked;
    saveMine(listId);
  } else {
    const item = Number(box.dataset.item);
    const done = ticked(listId);
    const at = done.indexOf(item);
    if (box.checked && at < 0) done.push(item);
    if (!box.checked && at >= 0) done.splice(at, 1);
    saveTicked(listId);
  }
  const list = currentTrip().lists.find((l) => l.id === listId);
  if (list) byId('count-' + listId).textContent = t('lists.count', listCount(list));
}

/**
 * Add the typed item to the person's own items of a list, and keep the keyboard on the field for the next one.
 * @param {HTMLFormElement} form
 */
function onAddItem(form) {
  const listId = form.dataset.addItem ?? '';
  const input = /** @type {HTMLInputElement} */ (form.elements.namedItem('text'));
  if (!addMine(listId, input.value)) {
    input.focus();
    return;
  }
  render();
  // the screen was drawn again: find the same list's field and carry on typing there
  const next = document.querySelector(`form[data-add-item="${CSS.escape(listId)}"] input`);
  if (next instanceof HTMLInputElement) next.focus({ preventScroll: true });
}

/** The login form in the new language, keeping what was typed and the error shown. */
function relabelLogin() {
  const input = /** @type {HTMLInputElement | null} */ (byId('pw'));
  if (!input) return;
  const typed = input.value;
  const shown = input.type;
  const error = byId('login-err');
  const errorKey = error.hidden ? null : (error.dataset.key ?? null);
  showScreen(loginScreen(errorKey));
  const fresh = /** @type {HTMLInputElement} */ (byId('pw'));
  fresh.value = typed;
  if (shown === 'text') ACTIONS['toggle-password'](/** @type {HTMLElement} */ (document.querySelector('.pw-eye')), '');
}

/** Try the typed password. @param {SubmitEvent} event */
async function onLogin(event) {
  event.preventDefault();
  const enc = state.enc;
  const input = /** @type {HTMLInputElement} */ (byId('pw'));
  const go = /** @type {HTMLButtonElement} */ (byId('login-go'));
  const goLabel = /** @type {HTMLElement} */ (go.querySelector('span'));
  const error = byId('login-err');
  if (!enc || !input.value.trim()) {
    input.focus();
    return;
  }
  go.disabled = true;
  goLabel.textContent = t('login.opening');
  error.hidden = true;
  const key = await deriveKey(input.value, enc);
  const opened = await openTrip(key, enc);
  if (!opened) {
    go.disabled = false;
    goLabel.textContent = t('login.open');
    error.textContent = t('login.wrong');
    error.dataset.key = 'login.wrong';
    error.hidden = false;
    // the field stays open for the next try: tapping Open took the focus (and the keyboard) away from it
    input.focus();
    input.select();
    return;
  }
  remember(key, enc);
  start(opened);
}

/**
 * The search box of a picker sheet: show the rows that contain what was typed (every word of it).
 * @param {string} query
 */
function filterPicker(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const li of document.querySelectorAll('#pick-list > li')) {
    if (!(li instanceof HTMLElement)) continue;
    const text = li.dataset.text ?? '';
    li.hidden = !words.every((w) => text.includes(w));
    if (!li.hidden) shown++;
  }
  byId('pick-empty').hidden = shown > 0;
}

/** Attach the listeners once. */
export function listen() {
  document.addEventListener('click', (event) => {
    const el = /** @type {Element} */ (event.target).closest('[data-action]');
    if (!(el instanceof HTMLElement)) return;
    const action = ACTIONS[el.dataset.action ?? ''];
    if (action) action(el, el.dataset.arg ?? '');
  });
  document.addEventListener('change', (event) => {
    const el = event.target;
    if (el instanceof HTMLInputElement && el.dataset.list) onCheck(el);
    if (el instanceof HTMLInputElement && el.id === 'f-image') onImage(el);
    if (el instanceof HTMLInputElement && el.closest('.time-box')) syncPickerBox(el);
  });
  // a collapsible section (a list, a section of the Edit tab) was opened or closed: remember it, and measure the text
  // boxes it holds (the event does not bubble, so it is caught on the way down)
  document.addEventListener(
    'toggle',
    (event) => {
      if (event.target instanceof HTMLDetailsElement) {
        rememberFold(event.target);
        fitTextareas(event.target); // text boxes in a section that was closed could not be measured yet
      }
    },
    true,
  );
  document.addEventListener('input', (event) => {
    const el = event.target;
    if (el instanceof HTMLInputElement && el.dataset.money) moneyCalc(el);
    if (el instanceof HTMLTextAreaElement && el.parentElement) fitTextareas(el.parentElement);
    if (el instanceof HTMLInputElement && el.id === 'pick-q') filterPicker(el.value);
    if (el instanceof HTMLInputElement && el.name.startsWith('title.')) markEmptyLangs();
    if (el instanceof HTMLInputElement && el.closest('.time-box')) syncPickerBox(el);
  });
  addEventListener('resize', () => fitTextareas());
  // the keyboard's check mark (Done) is an Enter key; outside a form it does nothing, so close the keyboard here
  document.addEventListener('keydown', (event) => {
    const el = event.target;
    if (event.key === 'Enter' && el instanceof HTMLInputElement && el.dataset.money) {
      event.preventDefault();
      el.blur();
    }
  });
  // moving to the other amount: select what the converter put there, so typing replaces it instead of adding to it
  document.addEventListener('focusin', (event) => {
    const el = event.target;
    if (el instanceof HTMLInputElement && el.dataset.money) setTimeout(() => el.select(), 0);
  });
  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.id === 'login') onLogin(event);
    if (form.id === 'map-search') {
      event.preventDefault();
      searchMap();
    }
    if (form.dataset.addItem !== undefined) {
      event.preventDefault();
      onAddItem(form);
    }
    if (form.id === 'edit-form') {
      event.preventDefault();
      onEditSubmit(form);
    }
  });
}

# Trip data format

A trip is a folder (`private/` for your real trip, `example/` for the demo):

```
trip.json5                  dates, times, places, phone numbers, tickets: no readable text
locales/<lang>/trip.json    the trip's words, one file per language
tickets/                    ticket images (PNG, JPG, WEBP, GIF or SVG; a PDF becomes one in the app's Edit tab)
```

`trip.json5` is [JSON5](https://json5.org): JSON plus comments, unquoted keys and trailing commas. Its shape is
defined in `tools/src/trip_tools/model.py`; `schema/trip.schema.json` gives autocompletion in JetBrains IDEs through
the first line `$schema: "../schema/trip.schema.json"`. Run `trip check` after every edit.

## Text: keys and placeholders

Fields that people read hold a **translation key**, never the text itself:

```js
{ title: "ticket.flightOut", when: ["when.dayTime", { day: 1, time: "10:40" }], code: "QX7K2P" }
```

```json
"when.dayTime": "Day {day} · {time}"      // locales/en/trip.json
"when.dayTime": "День {day} · {time}"     // locales/ru/trip.json
```

- A plain string is a key; `[key, {values}]` fills its `{placeholders}`. `trip check` reports a placeholder without a
  value, and a key that doesn't exist.
- Keys look like `group.name` (`d1.title`, `ev.hagia.note`) and can be reused (`ev.breakfast` on several days).
- Not translated, because they're the same in every language or meant for locals: addresses and `localName` (taxi
  card; maps search the address, and the local name only when there's no address), the phrases' `local` text, names,
  phone numbers, booking codes, `taxi.ask`.

## Plurals

A key used with a `count` value picks a plural form by the language's rules: `key.one`, `key.few`, `key.many`,
`key.other` (English needs only `one` and `other`). Example: `today.startsIn` in `web/locales/ru/app.json`.

## Languages

`settings.languages` lists the languages; the first is the fallback for missing words. Each needs
`web/locales/<lang>/app.json` (UI words, public) and `locales/<lang>/trip.json` in the data folder. The app follows
the phone's language unless `settings.language` forces one, or the language is chosen on the Help page.

To add a language (e.g. Belarusian): copy `web/locales/en/` to `web/locales/be/` and the data folder's
`locales/en/` to `locales/be/`, translate both, set `meta.locale` to `be-BY` (and `meta.windUnit`: `kmh`, `ms` or
`mph`), add `"be"` to `settings.languages`, and run `trip check` and `trip precache` (it lists the language on the login
screen). Cyrillic languages switch to the Golos Text font.

## Main fields

| Field                             | Notes                                                                                                                                                                                                                                                                                          |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings.demoTodayIsDay`         | Demo only: this day counts as today (days keep their real dates and weather). `null` for a real trip (`trip check` warns).                                                                                                                                                                     |
| `settings.speechLang`             | The destination's language for "Hear it", e.g. `tr-TR`                                                                                                                                                                                                                                         |
| `id`                              | Optional: who this trip is. The app writes it when you archive a trip or switch trips (Edit → Trips); a phone that sees it change starts with empty checklists. Leave it out otherwise, and keep it when you edit                                                                              |
| `welcome`                         | Optional greeting on Today before the trip starts (Day 0)                                                                                                                                                                                                                                      |
| `weather`                         | `{ lat, lon }` of the destination, the default for days without their own; remove it to hide the weather                                                                                                                                                                                       |
| `places`                          | Keyed by id; events, the taxi card and `help.hotel` refer to these ids                                                                                                                                                                                                                         |
| `tickets`                         | Keyed by id; `image` is a path inside the data folder; `code` may be `""` (a ticket that is just a picture or a PDF shows no code)                                                                                                                                                             |
| `tickets[].date`, `time`, `until` | When the ticket is for: the day (`2026-11-03`), the time on it (`10:40`), and for a pass valid for several days the last day. The app writes them in the viewer's language ("3 Nov · 10:40"), so there is nothing to translate. Pick them in the app's Edit tab with the date and time pickers |
| `tickets[].when`                  | The same in words (`"Open until 17:00"`), translated like any text. Shown after the date, or instead of it. All are optional, with no conditions between them                                                                                                                                  |
| `days[].weather`                  | Optional `{ lat, lon }` for a day in another city: its forecast, clothing advice and sunset are for that place (a hidden day's place is kept for the family, so it shows where it is)                                                                                                          |
| `days[].hotel`                    | Optional place id: where the family sleeps from this day on, until a later day names another. Today's Way-to-hotel and taxi buttons and the Help page use it; before the first one, `help.hotel` applies                                                                                       |
| `days[].hidden`                   | `true`: only the admin password shows (and decrypts) the day; the family sees "Plan coming later", its weather, no tickets or places of its own                                                                                                                                                |
| `days[].events[]`                 | `time` (24 h, local), `icon` (plane, train, bus, car, ship, walk, coffee, food, bed, suitcase, moon, landmark), `title`, optional `note`, `place`, `ticket` (an id, or a list: `["busMum", "busDad"]`)                                                                                         |
| `help.family`                     | At least one contact; the first gets the big Call button                                                                                                                                                                                                                                       |
| `lists[].id`                      | Also the storage key of the ticks: don't rename it during a trip                                                                                                                                                                                                                               |
| `money.rate`                      | 1 home currency = this many local                                                                                                                                                                                                                                                              |

Times are local times at the destination; phones switch time zone when they land.

## Removed fields

- `days[].events[].meet` ("Where we meet", 0.0.12). It was used for one event in a trip, and `note` does the same job. A trip
  that still has it fails `trip check` ("extra inputs are not permitted"): move its text into the event's `note` and
  delete the line. The app does this by itself when you Publish (the text goes at the end of the note).

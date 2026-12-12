/* Types of the app's own data (the trip's types are generated in trip.d.ts). Used by JSDoc in web/js. */
import type { Day, Trip } from './trip';

/**
 * web/trip.enc (see tools/src/trip_tools/vault.py). Version 1: one password; version 2: family + admin;
 * version 3: version 2 with the hidden days apart, for the admin key only.
 */
export interface EncFile {
  v: number;
  kdf: string;
  iter: number;
  salt: string;
  /** The payload (v3: the family part): encrypted with the password key (v1) or the data key (v2, v3). */
  iv: string;
  data: string;
  /** v2, v3: the data key, wrapped by each password's key (admin: data key + admin key). */
  slots?: Partial<Record<Role, { iv: string; key: string }>>;
  /** v2, v3: the admin settings, encrypted with the admin key. */
  admin?: { iv: string; data: string };
  /** v3: the hidden part (the whole trip, and the ticket images only hidden days use), encrypted with the admin key. */
  hidden?: { iv: string; data: string };
}

/** Which password opened the trip. */
export type Role = 'family' | 'admin';

/** Where a file is published on GitHub. */
export interface RepoTarget {
  /** "owner/name" */
  repo: string;
  branch: string;
  /** File (site) or folder (trip data, "" = root) inside the repository. */
  path: string;
}

/** The admin settings inside trip.enc (set by `trip admin`). */
export interface AdminConfig {
  token?: string;
  /** The day the token stops working, "2026-12-01" (set by `trip admin`, which asks GitHub). The app warns before it. */
  tokenExpires?: string;
  /** GitHub API address (only changed for testing). */
  api?: string;
  /** The public site repository and the trip.enc file in it. */
  site?: RepoTarget;
  /** The private repository with the readable trip data. */
  data?: RepoTarget;
  /** The key of web/archive.enc (the past trips), base64. Made by the app when the first trip is archived. */
  archiveKey?: string;
}

/** trip.enc opened with one password. The keys stay in memory only. */
export interface Opened {
  role: Role;
  /** The trip as this password sees it: the admin's has the hidden days merged in (v3). */
  payload: Payload;
  dataKey: Uint8Array<ArrayBuffer>;
  adminKey: Uint8Array<ArrayBuffer> | null;
  admin: AdminConfig | null;
}

/** A screen inside the Edit tab (admin only). */
export type EditView =
  | { view: 'day'; day: number }
  /** event -1: a new event. stash: what was typed in its form while a new ticket is made (EditView 'ticket', forEvent) */
  | { view: 'event'; day: number; event: number; stash?: [string, string][] }
  /** id "": a new place */
  | { view: 'place'; id: string; forEvent?: boolean }
  /**
   * id "": a new ticket. image: chosen but not saved yet. forEvent: made from an event's form (the screen under this
   * one): it is ticked there when saved. prefill: the date and time to start from (the event's).
   */
  | { view: 'ticket'; id: string; image?: TicketImage; forEvent?: boolean; prefill?: { date: string; time: string } }
  /** "trip", or a language code for that language's trip texts */
  | { view: 'json'; part: string }
  /** id "": archive this trip and start a new one; otherwise a trip from the archive */
  | { view: 'trip'; id: string };

/** A ticket image read from a file in the Edit tab. */
export interface TicketImage {
  /** Where it goes in the trip data folder, e.g. "tickets/boat-m1x2y3.png". */
  path: string;
  dataUrl: string;
  /** Made from a PDF: how many of its pages are in the image. */
  pages?: { kept: number; total: number };
}

/** A trip put away in web/archive.enc: only the admin password can open it. */
export interface ArchivedTrip {
  /** The trip's own id (`trip.id`). */
  id: string;
  /** Its title in the first language, and the day it was archived ("2026-11-12"), to tell them apart in a list. */
  name: string;
  archivedAt: string;
  /** The whole trip, hidden days and ticket images included. */
  payload: Payload;
}

/** web/archive.enc: AES-256-GCM of `{ trips: ArchivedTrip[] }` with the archive key (admin settings). */
export interface ArchiveFile {
  v: number;
  iv: string;
  data: string;
}

/** Something to fix before publishing. */
export interface Problem {
  where: string;
  message: string;
}

/** What the Edit tab says after Publish. */
export interface EditNotice {
  kind: 'ok' | 'warn' | 'error';
  text: string;
  problems?: Problem[];
}

/** What trip.enc decrypts to (see tools/src/trip_tools/bundle.py). */
export interface Payload {
  trip: Trip;
  /** Trip strings per language. */
  locales: Record<string, Strings>;
  /** Ticket image path -> data: URL. */
  images: Record<string, string>;
}

export type Strings = Record<string, string>;
export type Vars = Record<string, string | number>;

/** A trip day with its calendar date and events sorted by time. */
export interface TripDay extends Day {
  /** 1-based day number. */
  n: number;
  /** Local midnight of the day's real date (also in demo mode). */
  when: Date;
}

/** One day of the saved Open-Meteo forecast. */
export interface WeatherDay {
  code: number | null;
  max: number;
  min: number | null;
  feelsMax: number | null;
  feelsMin: number | null;
  /** km/h */
  wind: number | null;
  gust: number | null;
  /** chance of rain, % */
  rain: number | null;
  /** "18:22", local time at the forecast's place */
  sunset: string;
}

/** The saved forecast of one place. */
export interface WeatherPlace {
  /** When it was fetched (ms). */
  at: number;
  days: Record<string, WeatherDay>;
}

/**
 * localStorage "trip:weather". Older versions kept one place as `{ at, lat, lon, days }`: it is read as one entry of `places`.
 */
export interface WeatherCache {
  /** "lat,lon" -> its forecast. */
  places: Record<string, WeatherPlace>;
}

export type Tab = 'today' | 'days' | 'lists' | 'phrases' | 'help' | 'edit';
export type SheetType =
  'taxi' | 'tickets' | 'ticket' | 'money' | 'phrase' | 'map' | 'pick-icon' | 'pick-place' | 'pick-tickets';

/** An open full-screen sheet. */
export interface Sheet {
  type: SheetType;
  /** Place id, ticket id or phrase index; for the tickets list, the ticket ids to show ("a,b"), none = all. */
  arg?: string | number;
}

/** One currency of the money sheet. */
export type MoneySide = 'local' | 'home';

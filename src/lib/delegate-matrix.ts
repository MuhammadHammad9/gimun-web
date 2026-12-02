import { parseTable } from '@/lib/csv';
import { countryKey } from '@/lib/geo/centroids';

export { seatMatches } from '@/lib/seat-search';
export { matrixCsv } from '@/lib/matrix-csv';

/**
 * The country matrix of one committee: which delegate sits for which country
 * (or crisis portfolio). The secretariat keeps it in a spreadsheet; the admin
 * reads that sheet (CSV, or cells pasted from Excel) into the committee.
 */
export type SeatStatus = 'available' | 'assigned' | 'reserved';
export interface Seat {
  country: string;
  status: SeatStatus;
  delegate?: string;
  delegation?: string;
  institute?: string;
}
export interface ImportedSeat {
  country: string;
  delegate?: string;
  delegation?: string;
  institute?: string;
  /** Spreadsheet line, for the preview. */
  line: number;
}
export type MatrixColumn = 'country' | 'delegate' | 'delegation' | 'institute';
export interface MatrixRead {
  seats: ImportedSeat[];
  /** Lines with a name or delegation but no country. */
  skipped: number[];
  columns: Partial<Record<MatrixColumn, string>>;
  error?: string;
}

const HEADERS: [MatrixColumn, RegExp][] = [
  ['country', /country|personalit|portfolio|allocat|assigned|seat/],
  ['delegation', /delegation|category|team|group/],
  ['institute', /institut|universit|college|school|organi[sz]ation/],
  ['delegate', /delegate|participant|student|name/],
];

/** Which column holds what, from the header row. */
function columnsOf(header: string[]) {
  const found: Partial<Record<MatrixColumn, number>> = {};
  const used = new Set<number>();
  for (const [column, pattern] of HEADERS) {
    const index = header.findIndex((cell, i) => !used.has(i) && pattern.test(cell.toLowerCase()));
    if (index >= 0) { found[column] = index; used.add(index); }
  }
  return found;
}

const spaced = (value: string | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

/** "muhammad WALEED" -> "Muhammad Waleed"; a name already in mixed case is kept. */
export function cleanName(value: string): string {
  const name = spaced(value).replace(/^["']+|["']+$/g, '');
  if (!/[a-z]/i.test(name) || (name !== name.toUpperCase() && name !== name.toLowerCase())) return name;
  return name.toLowerCase().replace(/(^|[\s\-'(.])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
}

const SMALL = new Set(['of', 'the', 'and', 'for', 'de', 'da', 'del']);
/** Spacing tidied; an all-lower-case name gets capitals; "USA" and "DRC" stay. */
export function cleanCountry(value: string): string {
  const country = spaced(value);
  if (country !== country.toLowerCase()) return country;
  return country.split(' ').map((word, i) => (i > 0 && SMALL.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))).join(' ');
}

/** Reads a matrix sheet: a header row, then one delegate per line. */
export function readMatrix(text: string): MatrixRead {
  const rows = parseTable(text);
  const headerAt = rows.slice(0, 10).findIndex((row) => columnsOf(row).country !== undefined);
  if (headerAt < 0) {
    return { seats: [], skipped: [], columns: {}, error: 'No country column found. The first row should name the columns, for example Delegate, Delegation, Institute, Assigned Country.' };
  }
  const header = rows[headerAt];
  const at = columnsOf(header);
  const columns = Object.fromEntries(Object.entries(at).map(([column, index]) => [column, spaced(header[index])])) as MatrixRead['columns'];
  const seats: ImportedSeat[] = [];
  const skipped: number[] = [];
  rows.slice(headerAt + 1).forEach((row, i) => {
    const cell = (column: MatrixColumn) => (at[column] === undefined ? '' : spaced(row[at[column]!]));
    const line = headerAt + i + 2;
    const country = cleanCountry(cell('country'));
    const delegate = cleanName(cell('delegate'));
    const delegation = cell('delegation');
    const institute = cell('institute');
    if (!country) {
      if (delegate || delegation) skipped.push(line);
      return;
    }
    seats.push({ country, line, ...(delegate && { delegate }), ...(delegation && { delegation }), ...(institute && { institute }) });
  });
  return { seats, skipped, columns };
}

export type MatrixChange =
  | { kind: 'added' | 'updated' | 'cleared'; country: string }
  | { kind: 'renamed'; country: string; from: string }
  | { kind: 'combined'; country: string; lines: number[] }
  | { kind: 'removed'; country: string };

const join = (values: (string | undefined)[], separator: string) => [...new Set(values.filter(Boolean))].join(separator) || undefined;

/**
 * Puts a sheet into a committee's list. A country already on the list keeps its
 * place and takes the sheet's spelling ("USA" becomes "United States of
 * America") and delegate; a country seated twice in the sheet lists both
 * delegates; new countries are added at the end. With `replace`, countries the
 * sheet does not mention are removed, otherwise they stay as they are.
 */
export function mergeMatrix(existing: Seat[], seats: ImportedSeat[], { replace = false } = {}): { list: Seat[]; changes: MatrixChange[] } {
  const groups = new Map<string, ImportedSeat[]>();
  for (const seat of seats) {
    const key = countryKey(seat.country);
    groups.set(key, [...(groups.get(key) ?? []), seat]);
  }
  const changes: MatrixChange[] = [];
  const incoming = new Map<string, Seat>();
  for (const [key, group] of groups) {
    const delegate = join(group.map((s) => s.delegate), ' & ');
    const seat: Seat = { country: group[0].country, status: delegate ? 'assigned' : 'available' };
    if (delegate) seat.delegate = delegate;
    const delegation = join(group.map((s) => s.delegation), ' / ');
    const institute = join(group.map((s) => s.institute), ' / ');
    if (delegation) seat.delegation = delegation;
    if (institute) seat.institute = institute;
    incoming.set(key, seat);
    if (group.length > 1) changes.push({ kind: 'combined', country: seat.country, lines: group.map((s) => s.line) });
  }

  const list: Seat[] = [];
  const placed = new Set<string>();
  const take = (key: string, old: Seat | undefined) => {
    const next = incoming.get(key)!;
    placed.add(key);
    // A seat the database reserved stays reserved until a delegate is named.
    const status: SeatStatus = next.delegate ? 'assigned' : old?.status === 'reserved' ? 'reserved' : 'available';
    if (!old) changes.push({ kind: 'added', country: next.country });
    else if (old.country !== next.country) changes.push({ kind: 'renamed', country: next.country, from: old.country });
    else if (old.delegate && !next.delegate) changes.push({ kind: 'cleared', country: next.country });
    else if (old.delegate !== next.delegate || old.delegation !== next.delegation || old.institute !== next.institute) changes.push({ kind: 'updated', country: next.country });
    return { ...next, status };
  };

  const source = replace ? [] : existing;
  for (const old of source) {
    const key = countryKey(old.country);
    if (incoming.has(key) && !placed.has(key)) list.push(take(key, old));
    else if (!incoming.has(key)) list.push(old);
  }
  const byKey = new Map(existing.map((old) => [countryKey(old.country), old]));
  for (const key of incoming.keys()) if (!placed.has(key)) list.push(take(key, byKey.get(key)));
  if (replace) for (const old of existing) if (!incoming.has(countryKey(old.country))) changes.push({ kind: 'removed', country: old.country });
  return { list, changes };
}

export type ManualSeat = { country: string; delegate?: string; delegation?: string; institute?: string };
export type Placed = { list: Seat[]; index: number; added: boolean; conflict?: Seat };

/**
 * Adds one seat typed in by hand. A country already on the list (however it is
 * spelled) gets the delegate instead of a second row. When that seat already
 * has a delegate nothing changes and the seat comes back as `conflict`, until
 * the editor chooses to replace them or seat both (a double delegation).
 */
export function placeSeat(list: Seat[], entry: ManualSeat, how?: 'replace' | 'second'): Placed {
  const country = cleanCountry(entry.country);
  const delegate = cleanName(entry.delegate ?? '') || undefined;
  const delegation = spaced(entry.delegation) || undefined;
  const institute = spaced(entry.institute) || undefined;
  const index = list.findIndex((seat) => countryKey(seat.country) === countryKey(country));
  if (index < 0) {
    const seat: Seat = { country, status: delegate ? 'assigned' : 'available' };
    if (delegate) seat.delegate = delegate;
    if (delegation) seat.delegation = delegation;
    if (institute) seat.institute = institute;
    return { list: [...list, seat], index: list.length, added: true };
  }
  const old = list[index];
  if (old.delegate && delegate && !how) return { list, index, added: false, conflict: old };
  const both = how === 'second' && old.delegate && delegate;
  const next: Seat = { ...old };
  if (delegate) next.delegate = both ? `${old.delegate} & ${delegate}` : delegate;
  if (delegation) next.delegation = both ? join([old.delegation, delegation], ' / ') : delegation;
  if (institute) next.institute = both ? join([old.institute, institute], ' / ') : institute;
  if (next.delegate) next.status = 'assigned';
  return { list: list.map((seat, i) => (i === index ? next : seat)), index, added: false };
}

/**
 * A seat's status on the website: the allocation desk and reservations first,
 * then a delegate named in the matrix, otherwise open.
 */
export function seatStatus(seat: Pick<Seat, 'delegate'>, desk: { assigned: boolean; reserved: boolean }): SeatStatus {
  if (desk.assigned || seat.delegate) return 'assigned';
  return desk.reserved ? 'reserved' : 'available';
}

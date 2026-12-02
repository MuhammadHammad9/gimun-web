import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv } from '../../src/lib/csv';
import { cleanCountry, cleanName, matrixCsv, mergeMatrix, placeSeat, readMatrix, seatStatus, type Seat } from '../../src/lib/delegate-matrix';
import { parseTable } from '../../src/lib/csv';
import { seatMatches } from '../../src/lib/seat-search';
import { registry } from '../../src/lib/content/registry';
import { describeIssues, issueWhere } from '../../src/app/admin/labels';
import { withoutBlankRows, type Schema } from '../../src/app/admin/SchemaForm';
import { z } from 'zod';

// The secretariat's sheet, as Excel saves it.
const SHEET = [
  '#,Delegate,Delegation / Category,Institute,Assigned Country / Personality',
  '1,Muhammad Waleed,BAHRIA AEGIS,,United States of America',
  '2,Shazia Fatima,Bahria Arcanes,,Germany',
  '3,Afreed  Abbass ,Bahria Fortis,,Democratic Republic of the Congo',
  '8,SULAIMAN UL HAQ,FCCU,FCCU,United Kingdom',
  '9,muhammad afeen,Individual,private,colombia',
  '10,Zanjabela Dilawar,NDU1,,Russian Federation',
  '13,Someone Unplaced,NDU3,,',
].join('\r\n');

describe('reading the country matrix sheet', () => {
  it('finds the columns by their headers and tidies names', () => {
    const read = readMatrix(SHEET);
    expect(read.error).toBeUndefined();
    expect(read.columns).toEqual({ country: 'Assigned Country / Personality', delegation: 'Delegation / Category', institute: 'Institute', delegate: 'Delegate' });
    expect(read.seats.map((s) => [s.delegate, s.country])).toEqual([
      ['Muhammad Waleed', 'United States of America'],
      ['Shazia Fatima', 'Germany'],
      ['Afreed Abbass', 'Democratic Republic of the Congo'],
      ['Sulaiman Ul Haq', 'United Kingdom'],
      ['Muhammad Afeen', 'Colombia'],
      ['Zanjabela Dilawar', 'Russian Federation'],
    ]);
    expect(read.seats[3]).toMatchObject({ delegation: 'FCCU', institute: 'FCCU', line: 5 });
    expect(read.skipped).toEqual([8]);
  });

  it('reads cells pasted from a spreadsheet (tab separated)', () => {
    const pasted = 'Delegate\tAssigned Country / Personality\nAyesha Fatima\tFrance\nSuha Aftab\tRwanda';
    expect(detectDelimiter(pasted)).toBe('\t');
    expect(readMatrix(pasted).seats.map((s) => s.country)).toEqual(['France', 'Rwanda']);
  });

  it('reads semicolon CSV and keeps commas inside quotes', () => {
    expect(detectDelimiter('Delegate;Country\nA;B')).toBe(';');
    expect(parseCsv('a\tb\n"x,y"\tz', '\t')).toEqual([['a', 'b'], ['x,y', 'z']]);
    expect(readMatrix('Name,Country\n"Khan, Ali",Pakistan').seats[0]).toMatchObject({ delegate: 'Khan, Ali', country: 'Pakistan' });
  });

  it('explains a sheet without a country column', () => {
    expect(readMatrix('Name,Email\nA,a@example.test').error).toMatch(/No country column/);
  });

  it('leaves mixed-case names and acronyms as typed', () => {
    expect(cleanName('Abdul Moiz Haider Bukhari')).toBe('Abdul Moiz Haider Bukhari');
    expect(cleanName('o\'brien-SMITH')).toBe('o\'brien-SMITH');
    expect(cleanName('AYESHA FATIMA')).toBe('Ayesha Fatima');
    expect(cleanCountry('USA')).toBe('USA');
    expect(cleanCountry('republic of the congo')).toBe('Republic of the Congo');
  });
});

describe('putting the sheet into a committee', () => {
  const existing: Seat[] = [
    { country: 'USA', status: 'available' },
    { country: 'Japan', status: 'reserved' },
    { country: 'France', status: 'available' },
  ];

  it('matches countries however they are written and keeps the rest', () => {
    const { list, changes } = mergeMatrix(existing, readMatrix('Delegate,Country\nMuhammad Waleed,United States of America\nAyesha Fatima,France\nSuha Aftab,Rwanda').seats);
    expect(list).toEqual([
      { country: 'United States of America', status: 'assigned', delegate: 'Muhammad Waleed' },
      { country: 'Japan', status: 'reserved' },
      { country: 'France', status: 'assigned', delegate: 'Ayesha Fatima' },
      { country: 'Rwanda', status: 'assigned', delegate: 'Suha Aftab' },
    ]);
    expect(changes).toEqual([
      { kind: 'renamed', country: 'United States of America', from: 'USA' },
      { kind: 'updated', country: 'France' },
      { kind: 'added', country: 'Rwanda' },
    ]);
  });

  it('lists both delegates of a double delegation on one seat', () => {
    const { list, changes } = mergeMatrix([], readMatrix('Delegate,Delegation,Country\nRabia Jamil,Bahria Fortis,China\nAli Raza,Bahria Fortis,china').seats);
    expect(list).toEqual([{ country: 'China', status: 'assigned', delegate: 'Rabia Jamil & Ali Raza', delegation: 'Bahria Fortis' }]);
    expect(changes[0]).toEqual({ kind: 'combined', country: 'China', lines: [2, 3] });
  });

  it('replaces the list when asked, reporting what goes', () => {
    const { list, changes } = mergeMatrix(existing, readMatrix('Delegate,Country\nA B,France').seats, { replace: true });
    expect(list.map((s) => s.country)).toEqual(['France']);
    expect(changes.filter((c) => c.kind === 'removed').map((c) => c.country)).toEqual(['USA', 'Japan']);
  });

  it('opens a seat whose delegate the sheet leaves blank', () => {
    const seated: Seat[] = [{ country: 'Germany', status: 'assigned', delegate: 'Shazia Fatima' }];
    const { list, changes } = mergeMatrix(seated, readMatrix('Delegate,Country\n,Germany').seats);
    expect(list).toEqual([{ country: 'Germany', status: 'available' }]);
    expect(changes).toEqual([{ kind: 'cleared', country: 'Germany' }]);
  });

  it('downloads the list as the sheet it came from and reads it back unchanged', () => {
    const { list } = mergeMatrix([], readMatrix(SHEET).seats);
    const rows = parseTable(matrixCsv(list));
    expect(rows[0]).toEqual(['#', 'Delegate', 'Delegation / Category', 'Institute', 'Assigned Country / Personality']);
    expect(rows[1]).toEqual(['1', 'Muhammad Waleed', 'BAHRIA AEGIS', '', 'United States of America']);
    expect(rows[4]).toEqual(['4', 'Sulaiman Ul Haq', 'FCCU', 'FCCU', 'United Kingdom']);
    expect(mergeMatrix([], readMatrix(matrixCsv(list)).seats).list).toEqual(list);
  });

  it('downloads a double delegation as two lines again', () => {
    const rows = parseTable(matrixCsv([{ country: 'China', status: 'assigned', delegate: 'Rabia Jamil & Ali Raza', delegation: 'Bahria Fortis / NDU2' }]));
    expect(rows.slice(1)).toEqual([['1', 'Rabia Jamil', 'Bahria Fortis', '', 'China'], ['2', 'Ali Raza', 'NDU2', '', 'China']]);
  });

  it('downloads just the header for an empty list', () => {
    expect(parseTable(matrixCsv([]))).toEqual([['#', 'Delegate', 'Delegation / Category', 'Institute', 'Assigned Country / Personality']]);
  });
});

describe('adding a seat by hand', () => {
  const list: Seat[] = [{ country: 'USA', status: 'available' }, { country: 'France', status: 'assigned', delegate: 'Ayesha Fatima' }];

  it('adds a new country at the end with a tidied name', () => {
    const placed = placeSeat(list, { country: 'rwanda', delegate: 'SUHA AFTAB', delegation: 'NDU2' });
    expect(placed).toMatchObject({ added: true, index: 2 });
    expect(placed.list[2]).toEqual({ country: 'Rwanda', status: 'assigned', delegate: 'Suha Aftab', delegation: 'NDU2' });
  });

  it('fills an open seat however the country is spelled', () => {
    const placed = placeSeat(list, { country: 'United States of America', delegate: 'Muhammad Waleed' });
    expect(placed).toMatchObject({ added: false, index: 0 });
    expect(placed.list[0]).toEqual({ country: 'USA', status: 'assigned', delegate: 'Muhammad Waleed' });
  });

  it('asks before touching a seat that already has a delegate', () => {
    const placed = placeSeat(list, { country: 'france', delegate: 'Zara Ali' });
    expect(placed.conflict).toEqual(list[1]);
    expect(placed.list).toBe(list);
    expect(placeSeat(list, { country: 'France', delegate: 'Zara Ali' }, 'replace').list[1].delegate).toBe('Zara Ali');
    expect(placeSeat(list, { country: 'France', delegate: 'Zara Ali' }, 'second').list[1].delegate).toBe('Ayesha Fatima & Zara Ali');
  });

  it('adds an open seat when no delegate is given', () => {
    expect(placeSeat([], { country: 'Japan' }).list).toEqual([{ country: 'Japan', status: 'available' }]);
  });
});

describe('the committee page', () => {
  const seat = { country: 'Democratic Republic of the Congo', delegate: 'Afreed Abbass', delegation: 'Bahria Fortis' };
  it('finds a seat by delegate, country or delegation', () => {
    expect(seatMatches(seat, 'afreed')).toBe(true);
    expect(seatMatches(seat, 'congo')).toBe(true);
    expect(seatMatches(seat, 'fortis abbass')).toBe(true);
    expect(seatMatches(seat, 'germany')).toBe(false);
    expect(seatMatches(seat, '  ')).toBe(true);
  });
  it('shows a named delegate as assigned, else the desk decides', () => {
    expect(seatStatus({ delegate: 'A' }, { assigned: false, reserved: false })).toBe('assigned');
    expect(seatStatus({}, { assigned: false, reserved: true })).toBe('reserved');
    expect(seatStatus({}, { assigned: false, reserved: false })).toBe('available');
  });
  it('reads committees saved before delegates existed exactly as before', () => {
    const old = { country: 'USA', status: 'available' };
    expect(registry.committees.shape.countryList.parse([old])).toEqual([old]);
    const named = { ...old, status: 'assigned', delegate: 'Muhammad Waleed', delegation: 'Bahria Aegis', institute: 'Bahria' };
    expect(registry.committees.shape.countryList.parse([named])).toEqual([named]);
  });
});

describe('publishing a committee with an empty chair row', () => {
  const schema = z.toJSONSchema(registry.committees, { io: 'input', unrepresentable: 'any' }) as Schema;
  it('drops rows added and left empty, keeps filled ones and text lists', () => {
    const data = { chairs: [{ name: '', role: '' }, { name: 'Sara Khan', role: 'Chair' }], topics: ['A', ''], countryList: [{ country: '', status: 'available' }, { country: 'France', status: 'available' }] };
    expect(withoutBlankRows(schema, data)).toEqual({ chairs: [{ name: 'Sara Khan', role: 'Chair' }], topics: ['A', ''], countryList: [{ country: 'France', status: 'available' }] });
  });
  it('keeps a half-filled row so the editor can finish it', () => {
    const data = { chairs: [{ name: '', role: 'Vice chair' }] };
    expect(withoutBlankRows(schema, data)).toEqual(data);
  });
  it('names the field in words instead of the validator path', () => {
    const result = registry.committees.shape.chairs.safeParse([{ name: '', role: '' }]);
    const issues = result.error!.issues.map((issue) => ({ ...issue, path: ['chairs', ...issue.path] }));
    expect(issueWhere(['data', 'chairs', 0, 'name'])).toBe('Chair 1 › Name');
    expect(describeIssues(issues)).toBe('Chair 1 › Name: Fill this in, or remove it. Chair 1 › Role: Fill this in, or remove it.');
  });
});

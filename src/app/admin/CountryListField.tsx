'use client';

import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Download, FileUp, PencilLine, Plus, Search, Trash2 } from 'lucide-react';
import { cleanName, mergeMatrix, placeSeat, readMatrix, seatMatches, type ManualSeat, type MatrixChange, type MatrixRead, type Seat } from '@/lib/delegate-matrix';
import { downloadMatrix } from '@/lib/matrix-csv';

const CHANGE_TEXT: Record<MatrixChange['kind'], string> = {
  added: 'New',
  updated: 'Updated',
  renamed: 'Renamed',
  combined: 'Two delegates',
  cleared: 'Delegate removed',
  removed: 'Removed',
};

type Mode = 'manual' | 'import' | null;
const BLANK: ManualSeat = { country: '', delegate: '', delegation: '', institute: '' };

/**
 * A committee's countries and the delegate seated for each, as one table.
 * Seats are added by hand one at a time, or many at once from the matrix
 * sheet (a CSV file, or cells pasted from Excel or Google Sheets), and the
 * list downloads as that same sheet. Nothing reaches the website until the
 * committee is published.
 */
export function CountryListField({ value, onChange, errors = {}, field = 'countryList', path = 'entry-countryList', fileName = 'country-matrix.csv' }: { value: unknown; onChange: (v: unknown) => void; errors?: Record<string, string>; field?: string; path?: string; fileName?: string }) {
  const list = useMemo(() => (Array.isArray(value) ? value : []) as Seat[], [value]);
  const [mode, setMode] = useState<Mode>(list.length ? null : 'manual');
  const [find, setFind] = useState('');
  const [note, setNote] = useState('');

  // Manual entry
  const [draft, setDraft] = useState<ManualSeat>(BLANK);
  const [conflict, setConflict] = useState<Seat | null>(null);
  const [flash, setFlash] = useState<number | null>(null);
  const countryInput = useRef<HTMLInputElement>(null);

  // CSV import
  const [pasted, setPasted] = useState('');
  const [read, setRead] = useState<(MatrixRead & { source: string }) | null>(null);
  const [replace, setReplace] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const named = list.filter((seat) => seat.delegate).length;
  const merged = useMemo(() => (read && !read.error ? mergeMatrix(list, read.seats, { replace }) : null), [list, read, replace]);

  const update = (index: number, key: keyof Seat, text: string) => {
    onChange(list.map((seat, i) => {
      if (i !== index) return seat;
      const next = { ...seat } as Record<string, unknown>;
      if (key === 'country' || text.trim()) next[key] = text;
      else delete next[key];
      // Naming a delegate fills the seat; clearing the name opens it again.
      if (key === 'delegate') next.status = text.trim() ? 'assigned' : seat.status === 'assigned' ? 'available' : seat.status;
      return next as unknown as Seat;
    }));
  };

  function open(next: Mode) {
    const opening = mode !== next;
    setMode(opening ? next : null);
    setNote('');
    setConflict(null);
    // Start typing straight away: the first field of the panel takes focus.
    if (opening) requestAnimationFrame(() => (next === 'manual' ? countryInput.current : fileInput.current)?.focus());
  }

  function addManual(how?: 'replace' | 'second') {
    if (!draft.country.trim()) { setNote('Type the country or portfolio first.'); countryInput.current?.focus(); return; }
    const placed = placeSeat(list, draft, how);
    if (placed.conflict) { setConflict(placed.conflict); setNote(''); return; }
    onChange(placed.list);
    const seat = placed.list[placed.index];
    setNote(placed.added
      ? `Added ${seat.country}${seat.delegate ? ` with ${seat.delegate}` : ' as an open seat'}.`
      : `Updated ${seat.country}${seat.delegate ? `: ${seat.delegate}` : ''}.`);
    setFlash(placed.index);
    setTimeout(() => setFlash(null), 2400);
    setDraft(BLANK);
    setConflict(null);
    countryInput.current?.focus();
  }

  // Enter adds the seat; inside the editor it would otherwise publish the committee.
  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    addManual();
  };
  const type = (key: keyof ManualSeat, text: string) => { setDraft({ ...draft, [key]: text }); setConflict(null); };

  function readText(text: string, source: string) {
    const result = readMatrix(text);
    setRead(!result.error && !result.seats.length ? { ...result, source, error: 'No rows with a country were found under the header.' } : { ...result, source });
  }

  function load(file: File) {
    const reader = new FileReader();
    reader.onerror = () => setRead({ seats: [], skipped: [], columns: {}, source: file.name, error: 'That file could not be read. Save the sheet as CSV and try again.' });
    reader.onload = () => readText(String(reader.result ?? ''), file.name);
    reader.readAsText(file);
  }

  function apply() {
    if (!merged || !read) return;
    onChange(merged.list);
    const delegates = merged.list.filter((seat) => seat.delegate).length;
    setNote(`${read.seats.length} rows from ${read.source} applied: ${merged.list.length} countries, ${delegates} with a delegate. Publish the committee to show them on the website.`);
    closeImport();
  }

  function closeImport() {
    setMode(null);
    setRead(null);
    setPasted('');
    setReplace(false);
    if (fileInput.current) fileInput.current.value = '';
  }

  const changeOf = (country: string) => merged?.changes.find((c) => c.country === country);
  const shown = list.map((seat, index) => ({ seat, index })).filter(({ seat }) => seatMatches(seat, find));

  return (
    <fieldset className="schema-list seat-matrix">
      <legend>Countries and delegates</legend>
      <small className="admin-field-hint">
        One row per seat. Add delegates by hand, or import the whole matrix sheet at once; either way you can edit any row in the table. Visitors can search the committee page by name or country, and download the list.
      </small>

      <div className="seat-matrix__tools" role="group" aria-label="Add seats">
        <button type="button" className={mode === 'manual' ? 'seat-matrix__mode' : 'secondary seat-matrix__mode'} aria-pressed={mode === 'manual'} onClick={() => open('manual')}>
          <PencilLine size={15} aria-hidden="true" /> Add manually
        </button>
        <button type="button" className={mode === 'import' ? 'seat-matrix__mode' : 'secondary seat-matrix__mode'} aria-pressed={mode === 'import'} onClick={() => open('import')}>
          <FileUp size={15} aria-hidden="true" /> Import CSV (automatic)
        </button>
        <button type="button" className="secondary" disabled={!list.length} onClick={() => downloadMatrix(list, fileName)}>
          <Download size={15} aria-hidden="true" /> Download list (CSV)
        </button>
        <span className="seat-matrix__count">{list.length} {list.length === 1 ? 'country' : 'countries'} · {named} with a delegate</span>
      </div>
      {note && <p role="status" className="seat-matrix__note">{note}</p>}

      {mode === 'manual' && (
        <div className="seat-matrix__panel">
          <p className="admin-muted">Type one seat and press <strong>Add to list</strong> (or Enter). A country already on the list gets the delegate instead of a second row.</p>
          <div className="seat-matrix__entry">
            <label>Country or portfolio <span className="schema-required" aria-hidden="true">*</span>
              <input ref={countryInput} value={draft.country} onChange={(e) => type('country', e.target.value)} onKeyDown={onEnter} placeholder="e.g. United Kingdom" autoComplete="off" />
            </label>
            <label>Delegate
              <input value={draft.delegate} onChange={(e) => type('delegate', e.target.value)} onKeyDown={onEnter} placeholder="Full name" autoComplete="off" />
            </label>
            <label>Delegation / Category
              <input value={draft.delegation} onChange={(e) => type('delegation', e.target.value)} onKeyDown={onEnter} placeholder="e.g. Bahria Aegis" autoComplete="off" />
            </label>
            <label>Institute
              <input value={draft.institute} onChange={(e) => type('institute', e.target.value)} onKeyDown={onEnter} placeholder="Optional" autoComplete="off" />
            </label>
          </div>
          {conflict ? (
            <div className="seat-matrix__conflict" role="alert">
              <span><strong>{conflict.country}</strong> already has <strong>{conflict.delegate}</strong>.</span>
              <button type="button" onClick={() => addManual('replace')}>Replace with {cleanName(draft.delegate ?? '') || 'the new name'}</button>
              <button type="button" className="secondary" onClick={() => addManual('second')}>Seat both (double delegation)</button>
              <button type="button" className="secondary" onClick={() => setConflict(null)}>Cancel</button>
            </div>
          ) : (
            <div className="seat-matrix__tools">
              <button type="button" onClick={() => addManual()}><Plus size={15} aria-hidden="true" /> Add to list</button>
              <button type="button" className="secondary" onClick={() => { setDraft(BLANK); setMode(null); }}>Done</button>
            </div>
          )}
        </div>
      )}

      {mode === 'import' && (
        <div className="seat-matrix__panel">
          <p className="admin-muted">
            The first row must name the columns: <strong>Delegate</strong>, <strong>Delegation / Category</strong>, <strong>Institute</strong> and <strong>Assigned Country / Personality</strong> (similar names work too; a <strong>#</strong> column is ignored). The file from Download list has exactly these columns. In Excel use File › Save As › CSV, or copy the cells, header included, and paste them below. Nothing changes until you press Apply.
          </p>
          <label>
            CSV file
            <input ref={fileInput} type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); }} />
          </label>
          <label>
            Or paste rows copied from Excel or Google Sheets
            <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={'#\tDelegate\tDelegation / Category\tInstitute\tAssigned Country / Personality\n1\tMuhammad Ali\tBahria Aegis\t\tUnited States of America'} />
          </label>
          <div className="seat-matrix__tools">
            <button type="button" className="secondary" disabled={!pasted.trim()} onClick={() => readText(pasted, 'the pasted rows')}>Read pasted rows</button>
            <button type="button" className="secondary" onClick={closeImport}>Cancel</button>
          </div>

          {read?.error && <p role="alert">{read.error}</p>}
          {merged && read && !read.error && (
            <div className="seat-matrix__preview">
              <p role="status">
                <strong>{read.seats.length}</strong> rows read from {read.source}
                {read.skipped.length > 0 && <> · {read.skipped.length} skipped with no country (line {read.skipped.slice(0, 6).join(', ')}{read.skipped.length > 6 ? '…' : ''})</>}
                {' '}· columns used: {Object.values(read.columns).map((header) => `“${header}”`).join(', ')}.
              </p>
              <label className="schema-check">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                <span>Replace the whole list<small className="admin-field-hint">Countries that are not in the sheet are removed. Leave it off to keep them as open seats.</small></span>
              </label>
              <div className="admin-table">
                <table>
                  <thead><tr><th>Country</th><th>Delegate</th><th>Delegation</th><th>Change</th></tr></thead>
                  <tbody>
                    {merged.list.map((seat, i) => {
                      const change = changeOf(seat.country);
                      return (
                        <tr key={i} data-change={change?.kind}>
                          <td>{seat.country}</td>
                          <td>{seat.delegate || <span className="admin-muted">Open seat</span>}</td>
                          <td>{[seat.delegation, seat.institute].filter(Boolean).join(' · ') || '—'}</td>
                          <td>{change ? <span className="admin-status">{CHANGE_TEXT[change.kind]}{change.kind === 'renamed' ? ` from ${change.from}` : ''}</span> : <span className="admin-muted">Unchanged</span>}</td>
                        </tr>
                      );
                    })}
                    {merged.changes.filter((c) => c.kind === 'removed').map((c) => (
                      <tr key={`removed-${c.country}`} data-change="removed"><td><s>{c.country}</s></td><td colSpan={2} className="admin-muted">Not in the sheet</td><td><span className="admin-status">Removed</span></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="seat-matrix__tools">
                <button type="button" onClick={apply}>Apply to this committee</button>
                <button type="button" className="secondary" onClick={closeImport}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      {list.length > 12 && (
        <label className="seat-matrix__find">
          <span className="sr-only">Find in this list</span>
          <Search size={15} aria-hidden="true" />
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a country or delegate in this list" />
        </label>
      )}

      {list.length === 0 ? (
        <p className="admin-muted schema-list__empty">No countries yet. Add them by hand or import the matrix sheet.</p>
      ) : (
        <div className="admin-table seat-matrix__table">
          <table>
            <thead>
              <tr><th scope="col">#</th><th scope="col">Country *</th><th scope="col">Delegate</th><th scope="col">Delegation</th><th scope="col">Institute</th><th scope="col"><span className="sr-only">Remove</span></th></tr>
            </thead>
            <tbody>
              {shown.map(({ seat, index }) => {
                const error = errors[`${field}.${index}.country`];
                return (
                  <tr key={index} data-flash={flash === index ? '' : undefined}>
                    <td className="seat-matrix__index">{index + 1}</td>
                    <td>
                      <input id={`${path}-${index}-country`} aria-label={`Country ${index + 1}`} aria-invalid={Boolean(error)} value={seat.country ?? ''} onChange={(e) => update(index, 'country', e.target.value)} />
                      {error && <span className="admin-field-error">{error}</span>}
                    </td>
                    <td><input aria-label={`Delegate for country ${index + 1}`} value={seat.delegate ?? ''} onChange={(e) => update(index, 'delegate', e.target.value)} /></td>
                    <td><input aria-label={`Delegation for country ${index + 1}`} value={seat.delegation ?? ''} onChange={(e) => update(index, 'delegation', e.target.value)} /></td>
                    <td><input aria-label={`Institute for country ${index + 1}`} value={seat.institute ?? ''} onChange={(e) => update(index, 'institute', e.target.value)} /></td>
                    <td>
                      <button type="button" className="secondary seat-matrix__remove" onClick={() => onChange(list.filter((_, i) => i !== index))} aria-label={`Remove country ${index + 1}`}>
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown.length === 0 && <p className="admin-muted">Nothing in this list matches “{find}”.</p>}
        </div>
      )}
    </fieldset>
  );
}

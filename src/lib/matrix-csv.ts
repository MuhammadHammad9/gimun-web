import { csv } from '@/lib/csv';

/** The secretariat's matrix sheet: the columns the import reads and the download writes. */
export const MATRIX_COLUMNS = ['#', 'Delegate', 'Delegation / Category', 'Institute', 'Assigned Country / Personality'] as const;

type Row = { country: string; status?: string; delegate?: string; delegation?: string; institute?: string };

/**
 * The list as the sheet it came from: one line per delegate, numbered, so a
 * country seated twice ("Rabia Jamil & Ali Raza") is two lines again, and the
 * file can be edited in Excel and imported back unchanged.
 */
export function matrixCsv(list: Row[]): string {
  const lines: Record<(typeof MATRIX_COLUMNS)[number], string>[] = [];
  for (const seat of list) {
    const delegates = seat.delegate ? seat.delegate.split(' & ') : [''];
    const pick = (value: string | undefined, i: number) => {
      const parts = (value ?? '').split(' / ');
      return parts.length === delegates.length ? parts[i] : value ?? '';
    };
    delegates.forEach((delegate, i) => lines.push({
      '#': String(lines.length + 1),
      Delegate: delegate,
      'Delegation / Category': pick(seat.delegation, i),
      Institute: pick(seat.institute, i),
      'Assigned Country / Personality': seat.country,
    }));
  }
  return lines.length ? csv(lines) : `﻿${MATRIX_COLUMNS.map((c) => `"${c}"`).join(',')}`;
}

/** Saves the list as a CSV file in the visitor's downloads. */
export function downloadMatrix(list: Row[], fileName: string): void {
  const url = URL.createObjectURL(new Blob([matrixCsv(list)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

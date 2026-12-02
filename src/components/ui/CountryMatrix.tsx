'use client';

import { useRef, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useFlip } from '@/components/motion/useFlip';
import { FilterBar } from '@/components/ui/FilterBar';
import { seatMatches } from '@/lib/seat-search';
import { downloadMatrix } from '@/lib/matrix-csv';

type Status = 'available' | 'assigned' | 'reserved';

interface CountryItem {
  country: string;
  status: Status;
  delegate?: string;
  delegation?: string;
  institute?: string;
}

const STATUS_LABEL: Record<Status, string> = {
  available: 'Available',
  assigned: 'Assigned',
  reserved: 'Reserved',
};

/**
 * Every seat in a committee, who sits in it once the matrix is out, and whether
 * it can still be requested. Visitors find a seat by country or by delegate.
 * Status is carried by words and by the marker's shape (filled, hollow,
 * struck), never by colour alone. Cells glide into place when the filter changes.
 * The whole list downloads as the same CSV sheet the secretariat imports.
 */
export function CountryMatrix({ countryList, fileName = 'country-matrix.csv' }: { countryList: CountryItem[]; fileName?: string }) {
  const [filter, setFilter] = useState<'all' | Status>('all');
  const [search, setSearch] = useState('');
  const grid = useRef<HTMLUListElement>(null);
  const { prime, capture } = useFlip(grid, '.seat');

  const counts = {
    all: countryList.length,
    available: countryList.filter((c) => c.status === 'available').length,
    assigned: countryList.filter((c) => c.status === 'assigned').length,
    reserved: countryList.filter((c) => c.status === 'reserved').length,
  };
  const named = countryList.some((item) => item.delegate);
  const prompt = named ? 'Find a delegate or country' : 'Find a country or portfolio';
  const shown = countryList.filter((item) => (filter === 'all' || item.status === filter) && seatMatches(item, search));

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between" onPointerEnter={prime} onFocusCapture={prime}>
        <FilterBar
          label="Filter seats by status"
          options={(['all', 'available', 'assigned', 'reserved'] as const).map((value) => ({
            value,
            label: value === 'all' ? 'All' : STATUS_LABEL[value],
            count: counts[value],
          }))}
          activeValue={filter}
          onChange={(value) => {
            capture();
            setFilter(value);
          }}
        />
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
        <label className="relative block w-full sm:w-72">
          <span className="sr-only">{prompt}</span>
          <Search aria-hidden="true" strokeWidth={1.75} className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-3" />
          <input
            type="search"
            value={search}
            placeholder={prompt}
            onChange={(event) => {
              capture();
              setSearch(event.target.value);
            }}
            className="w-full rounded-full border border-line-2 bg-raised py-2.5 pl-10 pr-4 text-small text-text placeholder:text-text-4 focus:border-line-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          />
        </label>
        <button type="button" className="seat-download" onClick={() => downloadMatrix(countryList, fileName)}>
          <Download aria-hidden="true" strokeWidth={1.75} className="size-4" />
          Download list<span className="sr-only"> of all {countryList.length} seats as a CSV file</span>
        </button>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {shown.length} of {countryList.length} seats shown
      </p>

      <ul ref={grid} className="seats" data-named={named ? '' : undefined}>
        {shown.map((item) => (
          <li key={`${item.country}|${item.delegate ?? ''}`} className="seat" data-status={item.status} data-named={item.delegate ? '' : undefined}>
            <span className="seat__name">{item.country}</span>
            {item.delegate && (
              <span className="seat__who">
                <span className="seat__delegate">{item.delegate}</span>
                {(item.delegation || item.institute) && <span className="seat__from">{[item.delegation, item.institute].filter(Boolean).join(' · ')}</span>}
              </span>
            )}
            <span className="seat__status">
              <span className="seat__marker" aria-hidden="true" />
              {STATUS_LABEL[item.status]}
            </span>
          </li>
        ))}
      </ul>

      {shown.length === 0 && <p className="mt-6 rounded-2xl border border-dashed border-line-2 p-8 text-center text-small text-text-3">{named ? 'No delegate or country matches that search or filter.' : 'No seats match that search or filter.'}</p>}
    </div>
  );
}

/**
 * Whether a committee seat matches a visitor's search: every word must appear
 * in its country, delegate, delegation or institute. Kept apart from the matrix
 * import so the committee page does not ship the country list.
 */
export function seatMatches(seat: { country: string; delegate?: string; delegation?: string; institute?: string }, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = [seat.country, seat.delegate, seat.delegation, seat.institute].filter(Boolean).join(' ').toLowerCase();
  return words.every((word) => haystack.includes(word));
}

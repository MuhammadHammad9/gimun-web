import Image from 'next/image';

export type Person = { id?: string; name: string; role: string; photo?: string; bio?: string };

/**
 * Whether next/image may resize a photo: a file on this site or in this
 * project's media bucket (the hosts next.config allows). Any other address
 * would make next/image throw and take the page down, so it is shown as is.
 */
function optimizable(src: string) {
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  try {
    const bucket = process.env.NEXT_PUBLIC_SUPABASE_URL && new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin;
    const link = new URL(src);
    return Boolean(bucket) && link.origin === bucket && link.pathname.startsWith('/storage/v1/object/public/media/');
  } catch {
    return false;
  }
}

/** "Sara Khan" -> "SK", for someone without a portrait. */
function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
}

/**
 * People as portrait cards: a committee's chairs, the moot court's
 * adjudicators. Portraits show once anyone has one; the others keep the frame
 * with their initials, so the cards line up.
 */
export function PersonCards({ people, tone = 'gimun' }: { people: Person[]; tone?: 'gimun' | 'gmc' }) {
  const withPhotos = people.some((person) => person.photo);
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {people.map((person) => (
        <li key={person.id ?? person.name} className={tone === 'gmc' ? 'glance chair chair--gmc' : 'glance chair'}>
          {withPhotos && (
            <div className="chair__photo">
              {person.photo ? (
                optimizable(person.photo) ? (
                  <Image src={person.photo} alt={`Portrait of ${person.name}`} fill sizes="(min-width: 1024px) 24rem, (min-width: 640px) 45vw, 90vw" className="chair__img" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element -- an address next/image is not set up for would fail the whole page
                  <img src={person.photo} alt={`Portrait of ${person.name}`} loading="lazy" decoding="async" className="chair__img chair__img--plain" />
                )
              ) : (
                <span className="chair__initials" aria-hidden="true">{initials(person.name)}</span>
              )}
            </div>
          )}
          <p className="font-display text-[1.375rem] font-medium text-text">{person.name}</p>
          <p className="mt-1 font-mono text-[0.8125rem] text-text-3">{person.role}</p>
          {person.bio && <p className="mt-4 text-small text-text-2">{person.bio}</p>}
        </li>
      ))}
    </ul>
  );
}

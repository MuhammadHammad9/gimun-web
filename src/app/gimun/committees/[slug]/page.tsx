import type { Metadata } from 'next';
import Image from 'next/image';
import { ViewTransition } from 'react';
import { notFound, permanentRedirect } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { TransitionLink as Link } from '@/components/motion/TransitionLink';
import { ChapterHead } from '@/components/sections/Chapter';
import { Closing } from '@/components/sections/Closing';
import { ChapterRail } from '@/components/story/ChapterRail';
import { COMMITTEE_TYPE, seatsOpen } from '@/components/sections/Placards';
import { Steps } from '@/components/sections/Steps';
import { Button } from '@/components/ui/Button';
import { CommitteeEmblem } from '@/components/ui/CommitteeEmblem';
import { CountryMatrix } from '@/components/ui/CountryMatrix';
import { PageHero } from '@/components/ui/PageHero';
import { getCommitteeBySlug, getCommittees, getCopy, getDocuments, getSiteConfig } from '@/lib/content';
import { chapterNumbers, fill } from '@/lib/copy';
import { constructMetadata } from '@/lib/metadata';
import { canRegister } from '@/lib/phase';
import { formatEventDate, getEventYear } from '@/lib/site-config';
import { DocumentLink } from '@/components/ui/DocumentLink';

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

/** "Sara Khan" -> "SK", for a chair without a portrait. */
function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
}

interface CommitteePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: CommitteePageProps): Promise<Metadata> {
  const { slug } = await params;
  const committee = await getCommitteeBySlug(slug);
  const year = getEventYear(await getSiteConfig());
  if (!committee) {
    return await constructMetadata({ title: `Committee Not Found | GIMUN ${year}`, path: `/gimun/committees/${slug}` });
  }
  return await constructMetadata({
    title: `${committee.name} | GIMUN ${year} Committee`,
    description: committee.shortDescription,
    path: `/gimun/committees/${committee.slug}`,
  });
}

export async function generateStaticParams() {
  const committees = await getCommittees();
  return committees.map((c) => ({ slug: c.slug }));
}

export default async function CommitteeDetailPage({ params }: CommitteePageProps) {
  const { slug } = await params;
  const [committee, committees, site, documents, copy] = await Promise.all([getCommitteeBySlug(slug), getCommittees(), getSiteConfig(), getDocuments(), getCopy('committee')]);
  if (!committee) notFound();
  // Old links may use the internal id (com-unsc); send them to the one canonical URL.
  if (committee.slug !== slug) permanentRedirect(`/gimun/committees/${committee.slug}`);

  const open = canRegister(site, 'gimun');
  // Only a real background guide; never another document type under that label.
  const guide = documents.find((d) => d.id === committee.backgroundGuideDocId && d.type === 'background-guide');
  const total = committee.countryList?.length ?? 0;
  const index = committees.findIndex((c) => c.slug === committee.slug);
  const previous = index > 0 ? committees[index - 1] : undefined;
  const next = index >= 0 && index < committees.length - 1 ? committees[index + 1] : undefined;
  const agenda = copy('committee-agenda');
  const chairs = copy('committee-chairs');
  const seatsCopy = copy('committee-seats');
  const closing = copy('committee-closing');
  // The seats chapter appears once the committee has a country list.
  const chapter = chapterNumbers(copy, ['committee-agenda', 'committee-chairs', ...(total ? ['committee-seats'] : []), 'committee-closing']);
  const vars = { committee: committee.slug.toUpperCase(), name: committee.name };
  const withPhotos = committee.chairs.some((chair) => chair.photo);
  const apply = { label: open ? 'Register for GIMUN' : 'Registration status', href: '/register#gimun' };

  return (
    <>
      <ChapterRail />
      <PageHero
        variant="gimun"
        breadcrumbs={[
          { label: 'GIMUN', href: '/gimun' },
          { label: 'Committees', href: '/gimun/committees' },
          { label: committee.slug.toUpperCase() },
        ]}
        meta={[COMMITTEE_TYPE[committee.type] ?? 'Committee', total ? `${seatsOpen(committee)} of ${total} seats open` : 'Countries allocated by the secretariat']}
        title={committee.name}
        description={committee.shortDescription}
        actionsSlot={
          <div className="flex flex-wrap items-center gap-3">
            <Button href={apply.href} variant="track-gimun" size="lg" withArrow>
              {apply.label}
            </Button>
            {guide && (
              <DocumentLink document={guide} className="text-link">
                Background guide ({guide.fileSize}, revised {formatEventDate(guide.versionDate, { month: 'short' })})
              </DocumentLink>
            )}
          </div>
        }
        art={
          <div className="committee-hero-art">
            <CommitteeEmblem slug={committee.slug} className="committee-hero-art__emblem" large />
            <ViewTransition name={`committee-mark-${committee.slug}`} share="morph" default="none">
              <p className="committee-mark" aria-hidden="true">
                {committee.slug.toUpperCase()}
              </p>
            </ViewTransition>
          </div>
        }
      />

      <section className="handoff__sheet tone-deep chapter" aria-labelledby="agenda-title">
        <div className="wrap steps-split">
          <div className="steps-split__head">
            <ChapterHead
              id="agenda-title"
              chapter={chapter['committee-agenda']}
              act={agenda.kicker}
              split={false}
              title={fill(agenda.title, vars)}
              lead={fill(agenda.lead, vars)}
            />
          </div>
          <Steps
            accent="gimun"
            steps={committee.topics.map((topic, i) => ({
              title: topic,
              body: committee.topicDescriptions[i] || fill(agenda.note, vars),
            }))}
          />
        </div>
      </section>

      {!chairs.hidden && (
      <section className="chapter" aria-labelledby="chairs-title">
        <div className="wrap">
          <ChapterHead id="chairs-title" chapter={chapter['committee-chairs']} act={chairs.kicker} title={fill(chairs.title, vars)} />
          {committee.chairs.length === 0 ? (
            <p className="max-w-2xl text-lead text-text-2">{fill(chairs.note, vars)}</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {committee.chairs.map((chair) => (
                <li key={chair.id ?? chair.name} className="glance chair">
                  {/* Portraits once any chair has one; the others keep the frame with their initials. */}
                  {withPhotos && (
                    <div className="chair__photo">
                      {chair.photo ? (
                        optimizable(chair.photo) ? (
                          <Image src={chair.photo} alt={`Portrait of ${chair.name}`} fill sizes="(min-width: 1024px) 24rem, (min-width: 640px) 45vw, 90vw" className="chair__img" />
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element -- an address next/image is not set up for would fail the whole page
                          <img src={chair.photo} alt={`Portrait of ${chair.name}`} loading="lazy" decoding="async" className="chair__img chair__img--plain" />
                        )
                      ) : (
                        <span className="chair__initials" aria-hidden="true">{initials(chair.name)}</span>
                      )}
                    </div>
                  )}
                  <p className="font-display text-[1.375rem] font-medium text-text">{chair.name}</p>
                  <p className="mt-1 font-mono text-[0.8125rem] text-text-3">{chair.role}</p>
                  {chair.bio && <p className="mt-4 text-small text-text-2">{chair.bio}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      )}

      {!seatsCopy.hidden && total > 0 && (
      <section className="chapter chapter--flush-top" aria-labelledby="seats-title">
        <div className="wrap">
          <ChapterHead
            id="seats-title"
            chapter={chapter['committee-seats']}
            act={seatsCopy.kicker}
            title={fill(seatsCopy.title, vars)}
            lead={fill(seatsCopy.lead, vars)}
          />
          <CountryMatrix countryList={committee.countryList} fileName={`${committee.slug.toUpperCase()} country matrix.csv`} />
        </div>
      </section>
      )}

      <Closing
        id="seat-title"
        chapter={chapter['committee-closing']}
        act={closing.kicker}
        title={fill(closing.title, vars)}
        lead={fill(closing.lead, vars)}
        actions={[
          { ...apply, variant: 'track-gimun' },
          { label: 'All committees', href: '/gimun/committees', variant: 'secondary' },
        ]}
      />

      <nav aria-label="Other committees" className="chapter chapter--flush-top">
        <div className="wrap grid gap-4 border-t border-line pt-10 sm:grid-cols-2">
          {previous ? (
            <Link href={`/gimun/committees/${previous.slug}`} className="committee-step">
              <ArrowLeft aria-hidden="true" strokeWidth={1.75} className="size-4" />
              <span>
                <span className="committee-step__label">Previous committee</span>
                <span className="committee-step__name">{previous.name}</span>
              </span>
            </Link>
          ) : (
            <Link href="/gimun/committees" className="committee-step">
              <ArrowLeft aria-hidden="true" strokeWidth={1.75} className="size-4" />
              <span>
                <span className="committee-step__label">Back to</span>
                <span className="committee-step__name">All committees</span>
              </span>
            </Link>
          )}
          {next && (
            <Link href={`/gimun/committees/${next.slug}`} className="committee-step committee-step--next">
              <span>
                <span className="committee-step__label">Next committee</span>
                <span className="committee-step__name">{next.name}</span>
              </span>
              <ArrowRight aria-hidden="true" strokeWidth={1.75} className="size-4" />
            </Link>
          )}
        </div>
      </nav>
    </>
  );
}

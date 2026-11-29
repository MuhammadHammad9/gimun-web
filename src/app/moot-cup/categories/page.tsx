import type { Metadata } from 'next';
import { ScalesArt } from '@/components/art/LineArt';
import { LiveArt } from '@/components/art/LiveArt';
import { TransitionLink as Link } from '@/components/motion/TransitionLink';
import { ChapterHead } from '@/components/sections/Chapter';
import { HelpCallout } from '@/components/ui/HelpCallout';
import { PageHero } from '@/components/ui/PageHero';
import { getCopy, getDocuments, getMootCategories, getSiteConfig } from '@/lib/content';
import { fill } from '@/lib/copy';
import { constructMetadata } from '@/lib/metadata';
import { canRegister } from '@/lib/phase';
import { formatEventDate, formatPublishedDate, getEventYear } from '@/lib/site-config';
import { DocumentLink } from '@/components/ui/DocumentLink';

export async function generateMetadata(): Promise<Metadata> {
  return await constructMetadata({
    title: `Problem Categories & Compromis | GMC ${getEventYear(await getSiteConfig())}`,
    path: '/moot-cup/categories',
    description: `The areas of law for GMC ${getEventYear(await getSiteConfig())} and the official case problem (compromis).`,
  });
}

export default async function MootCategoriesPage() {
  const [categories, documents, site, copy] = await Promise.all([getMootCategories(), getDocuments(), getSiteConfig(), getCopy('categories')]);
  const hero = copy('categories-hero');
  const list = copy('categories-list');
  const help = copy('categories-help');
  const vars = { cases: categories.length };
  const open = canRegister(site, 'mootCup');
  const problem = documents.find((d) => d.track === 'moot-cup' && d.type === 'proposition');

  return (
    <>
      <PageHero
        variant="moot"
        breadcrumbs={[{ label: 'GMC', href: '/moot-cup' }, { label: 'Problem categories' }]}
        meta={[`${categories.length} categories`, `GMC ${getEventYear(site)}`]}
        title={fill(hero.title, vars)}
        accentPhrase={hero.accentPhrase}
        description={fill(hero.lead, vars)}
        actionsSlot={
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {problem && (
              <DocumentLink document={problem} className="text-link">
                The compromis ({problem.fileSize}, revised {formatEventDate(problem.versionDate, { month: 'short' })})
              </DocumentLink>
            )}
            <Link href="/moot-cup/rules" className="text-link">
              Rules &amp; memorials
            </Link>
          </div>
        }
        art={
          <LiveArt className="mx-auto hidden w-full max-w-[18rem] text-accent-gmc opacity-50 lg:block">
            <ScalesArt live className="w-full" />
          </LiveArt>
        }
      />

      <section className="handoff__sheet tone-deep chapter" aria-labelledby="categories-title">
        <div className="wrap">
          <ChapterHead
            id="categories-title"
            title={fill(list.title, vars)}
            lead={fill(list.lead, vars)}
          />
          <ol className="motions">
            {categories.map((category, index) => (
              <li key={category.id} id={category.id} className="motion-row scroll-mt-28">
                <span className="motion-row__rank text-accent-gmc!">{String(index + 1).padStart(2, '0')}</span>
                <div className="min-w-0">
                  <h3 className="motion-row__name">{category.name}</h3>
                  <p className="motion-row__purpose">{category.description}</p>
                </div>
                <dl className="motion-row__facts">
                  <div>
                    <dt>Area</dt>
                    <dd>{category.areaOfLaw}</dd>
                  </div>
                  <div>
                    <dt>Revised</dt>
                    <dd>{formatPublishedDate(category.lastUpdated)}</dd>
                  </div>
                  {open && (
                    <div>
                      <dt>Enter</dt>
                      <dd>
                        <Link href={'/register#moot-cup'} className="text-link">
                          Register in this category
                        </Link>
                      </dd>
                    </div>
                  )}
                </dl>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {!help.hidden && (
      <section className="chapter" aria-label="More help">
        <div className="wrap">
          <HelpCallout
            question={fill(help.title, vars)}
            actions={[
              { label: 'Rules & memorials', href: '/moot-cup/rules' },
              { label: 'Contact the host team', href: '/contact' },
            ]}
          />
        </div>
      </section>
      )}
    </>
  );
}

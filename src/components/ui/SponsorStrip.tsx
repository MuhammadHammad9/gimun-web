import React, { useId, type CSSProperties } from 'react';
import Image from 'next/image';
import { Pause, Play } from 'lucide-react';
import { TransitionLink as Link } from '@/components/motion/TransitionLink';
import { cn } from '@/lib/utils';
import type { Sponsor } from '@/lib/types';

export interface SponsorStripProps {
  sponsors: Sponsor[];
  /** Optional heading rendered above the marquee. Omit when the page supplies one. */
  title?: string;
  className?: string;
}

/**
 * Logo cells in one lane. Every cell has the same width (12rem from 640 px),
 * so 14 cells (about 2,700 px) are wider than any screen the site is read
 * on. With only a few partners, the set repeats until the lane is that full.
 */
const MIN_CELLS = 14;
/** Seconds per cell, so the strip drifts at the same speed however many partners there are. */
const SECONDS_PER_CELL = 2.5;

/**
 * Continuous partner marquee.
 *
 * Two identical lanes sit side by side and the track moves by exactly one
 * lane (-50%), so the loop has no jump. Each lane is filled to more than a
 * screen's width; a lane narrower than the screen is what left the strip
 * half empty and snapping back when there were only a few partners.
 *
 * Each partner is reachable once by keyboard and screen reader; the repeats
 * are hidden from both. Hovering or focusing pauses it, the button stops it
 * (WCAG 2.2.2), and under reduced motion it is a still, centred row. CSS
 * only, so this stays a server component.
 */
export function SponsorStrip({ sponsors: allSponsors, title, className }: SponsorStripProps) {
  const pauseId = useId();
  // A partner without a logo has nothing to show in a logo strip (and an
  // empty image source would throw).
  const sponsors = (allSponsors ?? []).filter((sponsor) => sponsor.logo);
  if (sponsors.length === 0) {
    return null;
  }

  const lane = Array.from({ length: Math.ceil(MIN_CELLS / sponsors.length) }, () => sponsors).flat();
  const style = { '--sponsor-duration': `${lane.length * SECONDS_PER_CELL}s` } as CSSProperties;

  return (
    <div className={cn('sponsor-strip w-full', className)} style={style}>
      {title && (
        <p className="mb-8 px-4 text-center font-mono text-meta uppercase tracking-[0.14em] text-text-4">
          {title}
        </p>
      )}

      <input id={pauseId} type="checkbox" className="marquee-pause sponsor-strip__pause sr-only" />
      <div className="sponsor-strip__row">
        <div className="marquee-clip sponsor-strip__viewport">
          <div className="sponsor-strip__track">
            {[0, 1].map((copy) => (
              <ul key={copy} className="sponsor-strip__lane" aria-hidden={copy === 1 || undefined} aria-label={copy === 0 ? 'Partners' : undefined}>
                {lane.map((sponsor, index) => {
                  const repeat = copy === 1 || index >= sponsors.length;
                  return (
                    <li
                      key={`${sponsor.id}-${index}`}
                      className="sponsor-strip__cell"
                      data-repeat={repeat ? '' : undefined}
                      aria-hidden={copy === 0 && repeat ? true : undefined}
                    >
                      <Link
                        href={sponsor.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        tabIndex={repeat ? -1 : undefined}
                        title={sponsor.name}
                        className="sponsor-strip__link"
                      >
                        <Image
                          src={sponsor.logo}
                          alt={repeat ? '' : sponsor.name}
                          width={400}
                          height={140}
                          sizes="(min-width: 640px) 168px, 120px"
                          loading="lazy"
                          className="sponsor-strip__logo"
                        />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ))}
          </div>
        </div>
        <label htmlFor={pauseId} className="sponsor-strip__toggle" title="Pause or play the logos">
          <Pause aria-hidden="true" strokeWidth={1.75} className="sponsor-strip__icon-pause size-3.5" />
          <Play aria-hidden="true" strokeWidth={1.75} className="sponsor-strip__icon-play size-3.5" />
          <span className="sr-only">Pause logo animation</span>
        </label>
      </div>
    </div>
  );
}

export default SponsorStrip;

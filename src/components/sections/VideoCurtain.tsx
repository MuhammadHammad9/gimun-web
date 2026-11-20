import type { Ref } from 'react';
import { cover, hideLabel, reveal, settle, type CurtainDom } from '@/lib/motion/curtain-waapi';
import { prefersReducedMotion } from '@/lib/motion/policy';
import { CURTAIN } from '@/lib/motion/tokens';

/**
 * The site's "stagger wipe" page curtain, scoped to a video: maroon panels
 * rise over the video, the next one loads and starts behind them, and the
 * panels carry on upward to reveal it. Only the video changes; the page and
 * its text stay where they are.
 *
 * Deliberately no `data-curtain` attributes: the page transition finds its
 * own overlay by those.
 */
export function VideoCurtain({ curtainRef, label = false }: { curtainRef: Ref<HTMLDivElement>; label?: boolean }) {
  return (
    <div ref={curtainRef} className="video-curtain" data-phase="idle" aria-hidden="true">
      <div className="video-curtain__panels">
        {Array.from({ length: 5 }, (_, index) => (
          <div className="video-curtain__panel" key={index} />
        ))}
      </div>
      <span className="video-curtain__loader" />
      {label && (
        <div className="video-curtain__copy">
          <p className="video-curtain__mask">
            <span className="video-curtain__line video-curtain__section" />
          </p>
          <p className="video-curtain__mask">
            <span className="video-curtain__line video-curtain__title" />
          </p>
        </div>
      )}
    </div>
  );
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function curtainDom(root: HTMLElement): CurtainDom | null {
  if (typeof root.animate !== 'function') return null;
  return {
    root,
    panels: [...root.querySelectorAll<HTMLElement>('.video-curtain__panel')],
    lines: [...root.querySelectorAll<HTMLElement>('.video-curtain__line')],
    section: root.querySelector<HTMLElement>('.video-curtain__section'),
    title: root.querySelector<HTMLElement>('.video-curtain__title'),
  };
}

/**
 * Closes the curtain, runs `between` (load and start the next video) while
 * it is shut, then opens it. Under reduced motion `between` runs straight
 * away and the videos cross-fade instead.
 */
export async function runCurtain(
  root: HTMLElement | null,
  between: () => Promise<void>,
  label?: { section: string; title: string },
): Promise<void> {
  const dom = root && !prefersReducedMotion() ? curtainDom(root) : null;
  if (!dom) {
    await between();
    return;
  }
  if (dom.section) dom.section.textContent = label?.section ?? '';
  if (dom.title) dom.title.textContent = label?.title ?? '';
  dom.root.dataset.phase = 'moving';
  await cover(dom);
  dom.root.dataset.phase = 'covered';
  // A loader shows only if the next video takes a moment.
  const slow = setTimeout(() => {
    dom.root.dataset.phase = 'loading';
  }, 450);
  try {
    await Promise.all([between(), wait(CURTAIN.minHold + (dom.lines.length ? 260 : 0))]);
  } finally {
    clearTimeout(slow);
  }
  dom.root.dataset.phase = 'moving';
  if (dom.lines.length) await hideLabel(dom);
  await reveal(dom);
  settle(dom);
  dom.root.dataset.phase = 'idle';
}

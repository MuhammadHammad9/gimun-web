/** Small, pure pieces of the featured video and its player window. */

export interface FeatureClip {
  src: string;
  title?: string;
}

/** "0:07", "2:05", "1:02:05". */
export function formatTime(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Wraps around both ends, so "next" after the last video is the first. */
export function wrapIndex(index: number, length: number): number {
  return length > 0 ? ((index % length) + length) % length : 0;
}

/** "02 / 03". */
export function counter(index: number, length: number): string {
  return `${String(index + 1).padStart(2, '0')} / ${String(length).padStart(2, '0')}`;
}

/**
 * Whether the visitor is "on" the section, for sound. Hysteresis keeps it
 * from flickering at the edge: sound comes on once the section fills more
 * than half the screen and goes off once it fills less than a third.
 */
export function soundZone(visibleShare: number, wasIn: boolean): boolean {
  return wasIn ? visibleShare >= 1 / 3 : visibleShare >= 0.55;
}

const MUTED_KEY = 'gimun_video_muted';
const VOLUME_KEY = 'gimun_video_volume';

const session = (): Storage | undefined => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};

/** The visitor muted the video themselves this visit: do not bring sound back on its own. */
export function readMutedChoice(): boolean {
  try {
    return session()?.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeMutedChoice(muted: boolean): void {
  try {
    if (muted) session()?.setItem(MUTED_KEY, '1');
    else session()?.removeItem(MUTED_KEY);
  } catch {
    // Private windows can refuse storage; the choice then lasts until reload.
  }
}

export function readVolume(): number {
  try {
    const value = Number(session()?.getItem(VOLUME_KEY));
    return Number.isFinite(value) && value > 0 && value <= 1 ? value : 1;
  } catch {
    return 1;
  }
}

export function writeVolume(volume: number): void {
  try {
    session()?.setItem(VOLUME_KEY, String(Math.min(1, Math.max(0, volume))));
  } catch {
    // See writeMutedChoice.
  }
}

/** Whether the page has had a click, tap or key press, which browsers require before sound. */
export function hasInteracted(): boolean {
  const activation = (globalThis.navigator as Navigator & { userActivation?: { hasBeenActive: boolean } } | undefined)?.userActivation;
  // Without the API (older Safari), try and let the browser decide.
  return activation ? activation.hasBeenActive : true;
}

/**
 * Resolves once `video` can play: true when ready, false on an error or
 * after `timeout` ms (a slow network should not keep a transition shut).
 */
export function whenPlayable(video: HTMLVideoElement, timeout = 12000): Promise<boolean> {
  if (video.readyState >= 3) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      video.removeEventListener('canplay', ready);
      video.removeEventListener('error', failed);
      resolve(ok);
    };
    const ready = () => done(true);
    const failed = () => done(false);
    const timer = setTimeout(() => done(video.readyState >= 2), timeout);
    video.addEventListener('canplay', ready);
    video.addEventListener('error', failed);
  });
}

/** Points `video` at `src` (only when it changed) and starts loading it. */
export function loadInto(video: HTMLVideoElement, src: string): void {
  if (video.getAttribute('src') === src) return;
  video.setAttribute('src', src);
  video.load();
}

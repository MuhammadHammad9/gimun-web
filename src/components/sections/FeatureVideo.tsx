'use client';

import { useEffect, useRef, useState } from 'react';
import { Maximize, Minimize, Pause, Play } from 'lucide-react';
import { lockScroll, requestRefresh, scrollTo, unlockScroll } from '@/lib/motion/bridge';
import { prefersReducedMotion } from '@/lib/motion/policy';

type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void; webkitSupportsFullscreen?: boolean };
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type WebkitDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };

const LOCK = 'feature-video';
const FULLSCREEN_CLASS = 'is-video-fullscreen';

const fullscreenElement = () => document.fullscreenElement ?? (document as WebkitDocument).webkitFullscreenElement ?? null;
/** Plays muted (the only kind of playback browsers allow without a click); `blocked` runs if the browser refuses. */
function playMuted(video: HTMLVideoElement | null, blocked: () => void) {
  if (!video) return;
  video.muted = true;
  video.play()?.catch(blocked);
}

/** Whether the whole stage (video plus its buttons) can go full screen; iPhone cannot. */
const elementFullscreen = (element: HTMLElement) =>
  Boolean(element.requestFullscreen || (element as WebkitElement).webkitRequestFullscreen) && document.fullscreenEnabled !== false;

/**
 * The featured video, playing muted on a loop behind a sheet's text.
 *
 * The file plays exactly as uploaded: nothing is re-encoded or resized, and
 * `object-fit: cover` only crops what falls outside the section. It starts
 * loading when the section comes near the screen, pauses while it is off
 * screen, and does not start by itself under reduced motion or data saver.
 *
 * Two buttons: play/pause (moving content needs a way to stop it) and full
 * screen. Full screen shows the whole frame and locks the page behind it,
 * so nothing scrolls underneath and the visitor comes back to the same place.
 */
export function FeatureVideo({ src, poster, label }: { src: string; poster?: string; label: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(true);
  // Set when the visitor pauses (or when motion is unwanted), so scrolling
  // back into view never restarts a video someone stopped.
  const held = useRef(false);
  const onScreen = useRef(false);
  const savedScroll = useRef(0);

  const play = () => playMuted(video.current, () => setPlaying(false));

  // Start near the screen, pause away from it.
  useEffect(() => {
    const element = stage.current;
    const media = video.current;
    if (!element || !media) return;
    media.muted = true;
    const blocked = () => setPlaying(false);
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    if (prefersReducedMotion() || saveData) held.current = true;
    setCanFullscreen(elementFullscreen(element) || typeof (media as WebkitVideo).webkitEnterFullscreen === 'function');
    if (typeof IntersectionObserver === 'undefined') {
      if (!held.current) playMuted(media, blocked);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen.current = entry.isIntersecting;
        if (entry.isIntersecting) {
          if (!held.current && media.paused) playMuted(media, blocked);
        } else if (!media.paused && fullscreenElement() !== element) {
          media.pause();
        }
      },
      { rootMargin: '25% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [src]);

  // Full screen: lock the page underneath and restore its place afterwards.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const root = document.documentElement;
    let locked = false;
    const release = () => {
      if (!locked) return;
      locked = false;
      root.classList.remove(FULLSCREEN_CLASS);
      unlockScroll(LOCK);
      if (Math.abs(window.scrollY - savedScroll.current) > 1) scrollTo(savedScroll.current, { immediate: true });
      requestRefresh();
    };
    const onChange = () => {
      const active = fullscreenElement() === element;
      setFullscreen(active);
      if (active && !locked) {
        locked = true;
        root.classList.add(FULLSCREEN_CLASS);
        lockScroll(LOCK);
      } else if (!active) {
        release();
        // Leaving full screen off screen (it can happen after a resize) should not keep it running.
        if (!onScreen.current) video.current?.pause();
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
      release();
    };
  }, []);

  const togglePlay = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) {
      held.current = false;
      play();
    } else {
      held.current = true;
      element.pause();
    }
  };

  const toggleFullscreen = async () => {
    const element = stage.current as WebkitElement | null;
    const media = video.current as WebkitVideo | null;
    if (!element || !media) return;
    const doc = document as WebkitDocument;
    try {
      if (fullscreenElement()) {
        await (document.exitFullscreen ? document.exitFullscreen() : doc.webkitExitFullscreen?.());
        return;
      }
      savedScroll.current = window.scrollY;
      // Asking for full screen is asking to watch it.
      held.current = false;
      if (elementFullscreen(element) && element.requestFullscreen) await element.requestFullscreen({ navigationUI: 'hide' });
      else if (elementFullscreen(element) && element.webkitRequestFullscreen) await element.webkitRequestFullscreen();
      // iPhone: only the video itself can go full screen, in the system player.
      else media.webkitEnterFullscreen?.();
      play();
    } catch {
      // Refused (no user gesture, or blocked by the browser): stay inline.
    }
  };

  return (
    <div ref={stage} className="feature-video" data-fullscreen={fullscreen ? '' : undefined}>
      <div className="feature-video__media" aria-hidden="true">
        <video
          ref={video}
          className="feature-video__video"
          src={src}
          poster={poster || undefined}
          muted
          loop
          playsInline
          preload="none"
          disablePictureInPicture
          tabIndex={-1}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
        />
        <div className="feature-video__shade" />
      </div>
      <div className="feature-video__controls" role="group" aria-label={label}>
        <button
          type="button"
          className="feature-video__button"
          onClick={togglePlay}
          aria-label={playing ? 'Pause the video' : 'Play the video'}
          title={playing ? 'Pause' : 'Play'}
        >
          {playing ? <Pause aria-hidden="true" strokeWidth={1.75} className="size-4" /> : <Play aria-hidden="true" strokeWidth={1.75} className="size-4 translate-x-px" />}
        </button>
        {canFullscreen && (
          <button
            type="button"
            className="feature-video__button"
            onClick={() => void toggleFullscreen()}
            aria-label={fullscreen ? 'Exit full screen' : 'Watch the video full screen'}
            title={fullscreen ? 'Exit full screen' : 'Full screen'}
          >
            {fullscreen ? <Minimize aria-hidden="true" strokeWidth={1.75} className="size-4" /> : <Maximize aria-hidden="true" strokeWidth={1.75} className="size-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

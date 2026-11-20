'use client';

import { useCallback, useEffect, useRef, useState, type ComponentType, type SyntheticEvent } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight, Maximize2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { prefersReducedMotion } from '@/lib/motion/policy';
import {
  counter,
  hasInteracted,
  loadInto,
  readMutedChoice,
  soundZone,
  whenPlayable,
  wrapIndex,
  writeMutedChoice,
  type FeatureClip,
} from '@/lib/feature-video';
import { VideoCurtain, runCurtain } from './VideoCurtain';
import type { VideoPlayerProps } from './VideoPlayer';

type PlayerState = { Player: ComponentType<VideoPlayerProps>; index: number; time: number; from: HTMLVideoElement | null };

/** The browser refused sound (as opposed to the play being interrupted by a pause or a new source). */
const refused = (error: unknown) => error instanceof DOMException && error.name === 'NotAllowedError';
/** Back to muted playback after a refusal, unless it should not be playing at all. */
function resumeMuted(video: HTMLVideoElement, play: boolean) {
  video.muted = true;
  if (play) video.play().catch(() => undefined);
}

// The player window loads on first use, or as soon as the visitor points at,
// touches or tabs to its button. Once loaded it is kept here, so the next
// click can open it synchronously (see openPlayer).
let playerModule: Promise<typeof import('./VideoPlayer')> | null = null;
let LoadedPlayer: ComponentType<VideoPlayerProps> | null = null;
const loadPlayer = () =>
  (playerModule ??= import('./VideoPlayer').then((module) => {
    LoadedPlayer = module.VideoPlayer;
    return module;
  }));

/**
 * The featured video(s), playing on a loop behind a sheet's text.
 *
 * - Files play exactly as uploaded: nothing is re-encoded or resized.
 * - It loads when the section comes near the screen and pauses away from it;
 *   under reduced motion or data saver it waits for the play button.
 * - Sound follows the visitor: on while the section fills the screen, off as
 *   soon as they leave it. Browsers allow sound only after a click, tap or
 *   key press on the page, so until then it stays muted and offers "Tap for
 *   sound". Muting it with the button is remembered for the visit.
 * - With more than one video, arrows switch between them behind the site's
 *   curtain: the next video loads and starts behind the panels, then they lift.
 * - The expand button opens a player window with sound and full controls.
 */
export function FeatureVideo({ clips, poster, label, heading }: { clips: FeatureClip[]; poster?: string; label: string; heading: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const media = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const curtain = useRef<HTMLDivElement>(null);
  const slotA = useRef<HTMLVideoElement>(null);
  const slotB = useRef<HTMLVideoElement>(null);
  const active = useRef(0);
  const indexRef = useRef(0);
  const [activeSlot, setActiveSlot] = useState(0);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [needsTap, setNeedsTap] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [caption, setCaption] = useState('');
  const [player, setPlayer] = useState<PlayerState | null>(null);

  // Paused by the visitor (or motion unwanted): scrolling back never restarts it.
  const held = useRef(false);
  const onScreen = useRef(false);
  const inZone = useRef(false);
  const userMuted = useRef(false);
  // The browser refused sound on this visit to the section; wait for a tap.
  const blocked = useRef(false);
  const windowOpen = useRef(false);
  const many = clips.length > 1;

  // Only ever read inside event handlers and effects, never during render.
  const shouldPlay = () => !windowOpen.current && !held.current && onScreen.current;
  const current = () => (active.current === 0 ? slotA.current : slotB.current);
  const spare = () => (active.current === 0 ? slotB.current : slotA.current);

  /** Brings sound on or off to match where the visitor is and what they chose. */
  const applySound = useCallback(() => {
    const video = active.current === 0 ? slotA.current : slotB.current;
    if (!video) return;
    const want = inZone.current && !userMuted.current && !windowOpen.current && !video.paused;
    if (!want) {
      video.muted = true;
      setNeedsTap(false);
      return;
    }
    if (!video.muted) return;
    if (blocked.current || !hasInteracted()) {
      setNeedsTap(true);
      return;
    }
    video.muted = false;
    video.play().then(
      () => setNeedsTap(false),
      (error: unknown) => {
        // Interrupted (paused, or the player window opened): nothing to fix.
        if (!refused(error)) return;
        // Refused (no click or tap yet): stay muted, keep playing, offer the tap.
        blocked.current = true;
        resumeMuted(video, shouldPlay());
        setNeedsTap(true);
      },
    );
  }, []);

  // First video in the first slot; nothing downloads until it is played.
  useEffect(() => {
    userMuted.current = readMutedChoice();
    if (slotA.current && clips[0]) loadInto(slotA.current, clips[0].src);
  }, [clips]);

  // Play near the screen, pause away from it.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    if (prefersReducedMotion() || saveData) held.current = true;
    const play = () => {
      const video = current();
      if (video && !held.current && !windowOpen.current && video.paused) video.play().catch(() => setPlaying(false));
    };
    if (typeof IntersectionObserver === 'undefined') {
      play();
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen.current = entry.isIntersecting;
        if (entry.isIntersecting) play();
        else current()?.pause();
      },
      { rootMargin: '25% 0px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Sound on while the section fills the screen, off once the visitor leaves.
  useEffect(() => {
    const section = stage.current?.parentElement;
    if (!section || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const viewport = entry.rootBounds?.height || window.innerHeight;
        const next = soundZone(Math.min(1, entry.intersectionRect.height / viewport), inZone.current);
        if (next === inZone.current) return;
        inZone.current = next;
        // One fresh try each time they come back.
        if (!next) blocked.current = false;
        applySound();
      },
      { threshold: Array.from({ length: 21 }, (_, step) => step / 20) },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, [applySound]);

  // Sound was refused: the visitor's next click, tap or key press anywhere turns it on.
  useEffect(() => {
    if (!needsTap) return;
    const onGesture = (event: Event) => {
      if (!inZone.current || userMuted.current || windowOpen.current) return;
      // The buttons decide for themselves.
      if (controls.current?.contains(event.target as Node)) return;
      const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
      if (activation && !activation.isActive) return;
      const video = current();
      if (!video || !video.muted || video.paused) return;
      video.muted = false;
      video.play().then(
        () => {
          blocked.current = false;
          setNeedsTap(false);
        },
        (error: unknown) => {
          if (refused(error)) resumeMuted(video, shouldPlay());
        },
      );
    };
    const events = ['pointerdown', 'pointerup', 'keydown', 'touchend'] as const;
    for (const type of events) document.addEventListener(type, onGesture, { capture: true, passive: true });
    return () => {
      for (const type of events) document.removeEventListener(type, onGesture, { capture: true });
    };
  }, [needsTap]);

  // "Now playing" fades after a few seconds.
  useEffect(() => {
    if (!caption) return;
    const timer = setTimeout(() => setCaption(''), 3600);
    return () => clearTimeout(timer);
  }, [caption]);

  const fromActive = (event: SyntheticEvent<HTMLVideoElement>) => event.currentTarget === current();
  const slotProps = (slot: 0 | 1) => ({
    className: 'feature-video__video',
    'data-active': activeSlot === slot ? '' : undefined,
    onPlay: (event: SyntheticEvent<HTMLVideoElement>) => {
      if (!fromActive(event)) return;
      setPlaying(true);
      applySound();
    },
    onPause: (event: SyntheticEvent<HTMLVideoElement>) => {
      if (fromActive(event)) setPlaying(false);
    },
    onVolumeChange: (event: SyntheticEvent<HTMLVideoElement>) => {
      if (fromActive(event)) setMuted(event.currentTarget.muted);
    },
  });

  const togglePlay = () => {
    const video = current();
    if (!video) return;
    if (video.paused) {
      held.current = false;
      video.play().catch(() => setPlaying(false));
    } else {
      held.current = true;
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = current();
    if (!video) return;
    if (video.muted) {
      // An explicit "sound on" (a click, so the browser allows it).
      userMuted.current = false;
      writeMutedChoice(false);
      blocked.current = false;
      inZone.current = true;
      video.muted = false;
      setNeedsTap(false);
      if (video.paused && !held.current) video.play().catch(() => undefined);
    } else {
      userMuted.current = true;
      writeMutedChoice(true);
      video.muted = true;
      setNeedsTap(false);
    }
  };

  const go = async (to: number) => {
    if (switching || !many) return;
    const target = wrapIndex(to, clips.length);
    const outgoing = current();
    const incoming = spare();
    if (target === indexRef.current || !outgoing || !incoming) return;
    setSwitching(true);
    // Choosing a video is choosing to watch it.
    held.current = false;
    incoming.muted = true;
    incoming.preload = 'auto';
    // Starts loading now, behind the curtain as it closes.
    loadInto(incoming, clips[target].src);
    const ready = whenPlayable(incoming);
    try {
      await runCurtain(curtain.current, async () => {
        const ok = await ready;
        if (!ok && incoming.error) return; // keep the current video rather than show a broken one
        incoming.currentTime = 0;
        outgoing.pause();
        outgoing.muted = true;
        active.current = active.current === 0 ? 1 : 0;
        indexRef.current = target;
        setActiveSlot(active.current);
        setIndex(target);
        setMuted(true);
        await incoming.play().catch(() => setPlaying(false));
      });
    } finally {
      setSwitching(false);
    }
    if (indexRef.current === target) setCaption(clips[target].title || `Video ${target + 1}`);
  };

  const openPlayer = async () => {
    const video = current();
    const show = (Player: ComponentType<VideoPlayerProps>) => {
      windowOpen.current = true;
      const time = video?.currentTime ?? 0;
      video?.pause();
      if (video) video.muted = true;
      setNeedsTap(false);
      return { Player, index: indexRef.current, time, from: video };
    };
    // Safari and iPhone allow sound only if playback starts within the click
    // itself, so when the window is already loaded it opens (and starts
    // playing, in a layout effect) before this click handler returns.
    if (LoadedPlayer) {
      const next = show(LoadedPlayer);
      flushSync(() => setPlayer(next));
      return;
    }
    const { VideoPlayer } = await loadPlayer();
    setPlayer(show(VideoPlayer));
  };

  const closePlayer = (closedIndex: number, time: number) => {
    setPlayer(null);
    windowOpen.current = false;
    const video = current();
    if (!video) return;
    if (closedIndex !== indexRef.current && clips[closedIndex]) {
      // Back on the video they were watching, at the same moment.
      loadInto(video, clips[closedIndex].src);
      indexRef.current = closedIndex;
      setIndex(closedIndex);
      video.addEventListener('loadedmetadata', () => (video.currentTime = time), { once: true });
    } else if (time > 0) {
      video.currentTime = time;
    }
    if (onScreen.current && !held.current) video.play().catch(() => undefined);
  };

  const originOf = () => media.current?.getBoundingClientRect() ?? null;

  return (
    <div ref={stage} className="feature-video">
      <div ref={media} className="feature-video__media" aria-hidden="true">
        {/* Two slots: the next video loads in the hidden one, behind the curtain. */}
        <video ref={slotA} {...slotProps(0)} poster={poster || undefined} muted loop playsInline preload="none" disablePictureInPicture tabIndex={-1} />
        <video ref={slotB} {...slotProps(1)} muted loop playsInline preload="none" disablePictureInPicture tabIndex={-1} />
        <div className="feature-video__shade" />
        {many && <VideoCurtain curtainRef={curtain} />}
      </div>

      <div ref={controls} className="feature-video__controls" role="group" aria-label={label}>
        {many && (
          <div className="feature-video__nav">
            <button type="button" className="feature-video__button" onClick={() => void go(indexRef.current - 1)} disabled={switching} aria-label="Previous video" title="Previous video">
              <ChevronLeft aria-hidden="true" strokeWidth={1.75} className="size-4" />
            </button>
            <span className="feature-video__count" aria-hidden="true">
              {counter(index, clips.length)}
            </span>
            <span className="sr-only" aria-live="polite">{`Video ${index + 1} of ${clips.length}${clips[index]?.title ? `: ${clips[index].title}` : ''}`}</span>
            <button type="button" className="feature-video__button" onClick={() => void go(indexRef.current + 1)} disabled={switching} aria-label="Next video" title="Next video">
              <ChevronRight aria-hidden="true" strokeWidth={1.75} className="size-4" />
            </button>
          </div>
        )}
        <button type="button" className="feature-video__button" onClick={togglePlay} aria-label={playing ? 'Pause the video' : 'Play the video'} title={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause aria-hidden="true" strokeWidth={1.75} className="size-4" /> : <Play aria-hidden="true" strokeWidth={1.75} className="size-4 translate-x-px" />}
        </button>
        <button type="button" className="feature-video__button" onClick={toggleMute} aria-label={muted ? 'Turn the sound on' : 'Mute the video'} title={muted ? 'Sound on' : 'Mute'}>
          {muted ? <VolumeX aria-hidden="true" strokeWidth={1.75} className="size-4" /> : <Volume2 aria-hidden="true" strokeWidth={1.75} className="size-4" />}
        </button>
        <button
          type="button"
          className="feature-video__button feature-video__button--open"
          onClick={() => void openPlayer()}
          onPointerEnter={() => void loadPlayer()}
          onPointerDown={() => void loadPlayer()}
          onFocus={() => void loadPlayer()}
          aria-haspopup="dialog"
          aria-label="Open the video player"
          title="Watch in the player"
        >
          <Maximize2 aria-hidden="true" strokeWidth={1.75} className="size-4" />
        </button>
      </div>

      {(needsTap || caption) && (
        <div className="feature-video__notes">
          {needsTap && (
            <button type="button" className="feature-video__tap" onClick={toggleMute}>
              <Volume2 aria-hidden="true" strokeWidth={1.75} className="size-3.5" />
              Tap for sound
            </button>
          )}
          {caption && !needsTap && (
            <p className="feature-video__caption" role="status">
              <span>Now playing</span> {caption}
            </p>
          )}
        </div>
      )}

      {player && (
        <player.Player
          clips={clips}
          startIndex={player.index}
          startTime={player.time}
          from={player.from}
          originOf={originOf}
          poster={poster}
          label={label}
          heading={heading}
          onClose={closePlayer}
        />
      )}
    </div>
  );
}

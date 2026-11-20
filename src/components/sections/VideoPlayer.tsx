'use client';

import { useCallback, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, LoaderCircle, Maximize, Minimize, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import { lockScroll, unlockScroll } from '@/lib/motion/bridge';
import { prefersReducedMotion } from '@/lib/motion/policy';
import { cssEase } from '@/lib/motion/tokens';
import { counter, formatTime, loadInto, readVolume, whenPlayable, wrapIndex, writeVolume, type FeatureClip } from '@/lib/feature-video';
import { VideoCurtain, runCurtain } from './VideoCurtain';

export interface VideoPlayerProps {
  clips: FeatureClip[];
  startIndex: number;
  startTime: number;
  /** The section's video, so the window can open on the very frame it showed. */
  from: HTMLVideoElement | null;
  /** Where the video sits on the page, to grow from and shrink back to. */
  originOf: () => DOMRect | null;
  poster?: string;
  label: string;
  heading: string;
  onClose: (index: number, time: number) => void;
}

type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type WebkitDocument = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void };

const LOCK = 'video-player';
const IDLE_AFTER = 2600;
const fullscreenElement = () => document.fullscreenElement ?? (document as WebkitDocument).webkitFullscreenElement ?? null;
async function exitFullscreen(): Promise<void> {
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else await (document as WebkitDocument).webkitExitFullscreen?.();
  } catch {
    // Already left.
  }
}
/** Undoes what opening did to the page; safe to run more than once. */
function releasePage(): void {
  unlockScroll(LOCK);
  document.documentElement.classList.remove('is-video-open');
}

/** The transform that puts `screen` (inside `win`) exactly over `origin`. */
function fromOrigin(win: DOMRect, screen: DOMRect, origin: DOMRect): string {
  const sx = origin.width / screen.width;
  const sy = origin.height / screen.height;
  const tx = origin.left - (win.left + (screen.left - win.left) * sx);
  const ty = origin.top - (win.top + (screen.top - win.top) * sy);
  return `translate(${tx}px, ${ty}px) scale(${sx}, ${sy})`;
}

/**
 * The featured video in a window of its own, like a streaming player: it
 * grows out of the section, plays with sound, and has a Leave button (or
 * Escape, or a click outside). The page behind it is locked and dimmed.
 *
 * Controls hide while the video plays and the pointer rests; any movement,
 * tap or key brings them back. Keyboard: Space or K play/pause, M mute,
 * F full screen, ← → seek 5 s, ↑ ↓ volume, N / P next and previous video.
 */
export function VideoPlayer({ clips, startIndex, startTime, from, originOf, poster, label, heading, onClose }: VideoPlayerProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const win = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const curtain = useRef<HTMLDivElement>(null);
  const snapshot = useRef<HTMLCanvasElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const indexRef = useRef(startIndex);
  const leaving = useRef(false);
  const finished = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lastPointer = useRef('mouse');

  const [index, setIndex] = useState(startIndex);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [time, setTime] = useState(startTime);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [waiting, setWaiting] = useState(true);
  const [idle, setIdle] = useState(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [frame, setFrame] = useState(() => Boolean(from?.videoWidth));
  const many = clips.length > 1;
  const clip = clips[index] ?? clips[0];

  /** Unlocks the page and hands the position back, exactly once. */
  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    releasePage();
    onClose(indexRef.current, video.current?.currentTime ?? 0);
  }, [onClose]);

  // Open: show the window, grow it out of the section, start with sound. A
  // layout effect, so that when the section opens the window synchronously
  // inside the visitor's click, play() runs inside that click too (Safari
  // and iPhone allow sound only then). It also measures before first paint.
  useLayoutEffect(() => {
    const element = dialog.current;
    const panel = win.current;
    const area = screen.current;
    const media = video.current;
    if (!element || !panel || !area || !media) return;

    // The section's current frame, shown until this video is playing. If it
    // cannot be drawn the canvas stays transparent and the poster shows.
    try {
      const canvas = snapshot.current;
      if (canvas && from && from.videoWidth) {
        canvas.width = from.videoWidth;
        canvas.height = from.videoHeight;
        canvas.getContext('2d')?.drawImage(from, 0, 0);
      }
    } catch {
      // Nothing to show; harmless.
    }

    if (!element.open) element.showModal();
    lockScroll(LOCK);
    document.documentElement.classList.add('is-video-open');
    playButton.current?.focus({ preventScroll: true });

    const reduce = prefersReducedMotion();
    backdrop.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: reduce ? 160 : 460, easing: cssEase('brand'), fill: 'backwards' });
    const origin = originOf();
    if (!reduce && origin && origin.width > 0 && origin.height > 0) {
      panel.animate([{ transform: fromOrigin(panel.getBoundingClientRect(), area.getBoundingClientRect(), origin) }, { transform: 'none' }], {
        duration: 680,
        easing: cssEase('expo'),
        fill: 'backwards',
      });
      for (const part of panel.querySelectorAll<HTMLElement>('[data-player-chrome]')) {
        part.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 360, delay: 320, easing: cssEase('lift'), fill: 'backwards' });
      }
    } else {
      panel.animate([{ opacity: 0, transform: reduce ? 'none' : 'translateY(14px) scale(0.985)' }, { opacity: 1, transform: 'none' }], {
        duration: reduce ? 160 : 420,
        easing: cssEase('expo'),
        fill: 'backwards',
      });
    }

    const level = readVolume();
    media.volume = level;
    setVolume(level);
    loadInto(media, clips[startIndex].src);
    media.addEventListener(
      'loadedmetadata',
      () => {
        if (startTime > 0 && startTime < media.duration) media.currentTime = startTime;
      },
      { once: true },
    );
    media.muted = false;
    media.play().catch(() => {
      // The browser wants a tap first: play muted and ask for it.
      media.muted = true;
      setSoundBlocked(true);
      media.play().catch(() => setPlaying(false));
    });

    const onFullscreen = () => setFullscreen(fullscreenElement() === panel);
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('webkitfullscreenchange', onFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('webkitfullscreenchange', onFullscreen);
      clearTimeout(idleTimer.current);
      // Not finish(): React may run this effect twice in development, and
      // closing is up to Leave, Escape or the dialog's own close event.
      releasePage();
    };
    // Runs once per opening; later changes come from the controls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Shrinks back into the section, then closes. */
  const leave = useCallback(async () => {
    if (leaving.current) return;
    leaving.current = true;
    const element = dialog.current;
    const panel = win.current;
    const area = screen.current;
    video.current?.pause();
    if (fullscreenElement()) await exitFullscreen();
    const reduce = prefersReducedMotion();
    const origin = originOf();
    const animations: Animation[] = [];
    if (backdrop.current) animations.push(backdrop.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: reduce ? 140 : 380, easing: cssEase('brand'), fill: 'forwards' }));
    if (panel && area) {
      const visible = origin && origin.width > 0 && origin.bottom > 0 && origin.top < window.innerHeight;
      animations.push(
        !reduce && visible && origin
          ? panel.animate([{ transform: 'none' }, { transform: fromOrigin(panel.getBoundingClientRect(), area.getBoundingClientRect(), origin), opacity: 0.4 }], {
              duration: 520,
              easing: cssEase('brand'),
              fill: 'forwards',
            })
          : panel.animate([{ opacity: 1 }, { opacity: 0, transform: reduce ? 'none' : 'translateY(10px) scale(0.985)' }], { duration: reduce ? 140 : 280, easing: cssEase('brand'), fill: 'forwards' }),
      );
      for (const part of panel.querySelectorAll<HTMLElement>('[data-player-chrome]')) animations.push(part.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }));
    }
    await Promise.race([Promise.all(animations.map((animation) => animation.finished.catch(() => undefined))), new Promise((resolve) => setTimeout(resolve, 700))]);
    element?.close();
    finish();
  }, [finish, originOf]);

  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      const media = video.current;
      if (media && !media.paused && !controlsRef.current?.matches(':hover, :focus-within')) setIdle(true);
    }, IDLE_AFTER);
  }, []);

  const togglePlay = useCallback(() => {
    const media = video.current;
    if (!media) return;
    if (media.paused) media.play().catch(() => setPlaying(false));
    else media.pause();
    wake();
  }, [wake]);

  const toggleMute = useCallback(() => {
    const media = video.current;
    if (!media) return;
    media.muted = !media.muted;
    if (!media.muted && media.volume === 0) media.volume = 0.6;
    setSoundBlocked(false);
    wake();
  }, [wake]);

  const changeVolume = (level: number) => {
    const media = video.current;
    if (!media) return;
    const next = Math.min(1, Math.max(0, level));
    media.volume = next;
    media.muted = next === 0;
    if (next > 0) writeVolume(next);
    setSoundBlocked(false);
  };

  const seek = (to: number) => {
    const media = video.current;
    if (!media || !Number.isFinite(media.duration)) return;
    media.currentTime = Math.min(media.duration, Math.max(0, to));
    wake();
  };

  const toggleFullscreen = async () => {
    const panel = win.current as WebkitElement | null;
    const media = video.current as WebkitVideo | null;
    if (!panel || !media) return;
    try {
      if (fullscreenElement()) await exitFullscreen();
      else if (panel.requestFullscreen && document.fullscreenEnabled !== false) await panel.requestFullscreen({ navigationUI: 'hide' });
      else if (panel.webkitRequestFullscreen) await panel.webkitRequestFullscreen();
      // iPhone: only the video itself can go full screen, in the system player.
      else media.webkitEnterFullscreen?.();
    } catch {
      // Refused by the browser: the window is already large.
    }
    wake();
  };

  const go = async (to: number) => {
    if (switching || !many) return;
    const target = wrapIndex(to, clips.length);
    const media = video.current;
    if (target === indexRef.current || !media) return;
    setSwitching(true);
    const wasMuted = media.muted;
    try {
      await runCurtain(
        curtain.current,
        async () => {
          media.pause();
          setFrame(false);
          loadInto(media, clips[target].src);
          indexRef.current = target;
          setIndex(target);
          setTime(0);
          setDuration(0);
          setBuffered(0);
          await whenPlayable(media);
          media.muted = wasMuted;
          await media.play().catch(() => undefined);
        },
        { section: `Up next · ${counter(target, clips.length)}`, title: clips[target].title || heading },
      );
    } finally {
      setSwitching(false);
      wake();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const target = event.target as HTMLElement;
    // Sliders and buttons keep their own keys.
    if (target instanceof HTMLInputElement && /^(Arrow|Home|End|Page)/.test(event.key)) return;
    if (target instanceof HTMLButtonElement && (event.key === ' ' || event.key === 'Enter')) return;
    const media = video.current;
    const actions: Record<string, () => void> = {
      ' ': togglePlay,
      k: togglePlay,
      m: toggleMute,
      f: () => void toggleFullscreen(),
      arrowright: () => media && seek(media.currentTime + 5),
      arrowleft: () => media && seek(media.currentTime - 5),
      arrowup: () => media && changeVolume((media.muted ? 0 : media.volume) + 0.1),
      arrowdown: () => media && changeVolume((media.muted ? 0 : media.volume) - 0.1),
      n: () => void go(indexRef.current + 1),
      p: () => void go(indexRef.current - 1),
    };
    const action = actions[event.key.toLowerCase()];
    if (!action || event.ctrlKey || event.metaKey || event.altKey) {
      wake();
      return;
    }
    event.preventDefault();
    action();
    wake();
  };

  const onScreenPointer = (event: PointerEvent<HTMLDivElement>) => {
    lastPointer.current = event.pointerType;
    wake();
  };

  // A tap on a touch screen first shows the controls; a click plays or pauses.
  const onScreenClick = () => {
    if (lastPointer.current !== 'mouse' && idle) {
      wake();
      return;
    }
    togglePlay();
  };

  const progress = duration > 0 ? (time / duration) * 100 : 0;
  const loaded = duration > 0 ? (buffered / duration) * 100 : 0;
  const level = muted ? 0 : volume;

  return createPortal(
    <dialog
      ref={dialog}
      className="player"
      aria-labelledby={titleId}
      data-idle={idle && playing ? '' : undefined}
      data-fullscreen={fullscreen ? '' : undefined}
      data-switching={switching ? '' : undefined}
      onCancel={(event) => {
        event.preventDefault();
        void leave();
      }}
      onClose={finish}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.target === dialog.current) void leave();
      }}
    >
      <div ref={backdrop} className="player__backdrop" onClick={() => void leave()} />
      <div ref={win} className="player__window">
        <header className="player__bar" data-player-chrome>
          <div className="player__heading">
            <span className="player__kicker">
              <span className="player__dot" aria-hidden="true" />
              {label}
              {many && <span className="player__count">{counter(index, clips.length)}</span>}
            </span>
            <h2 id={titleId} className="player__title">
              {clip.title || heading}
            </h2>
          </div>
          <button type="button" className="player__leave" onClick={() => void leave()} aria-label="Leave the player">
            <X aria-hidden="true" strokeWidth={1.75} className="size-4" />
            <span>Leave</span>
            <kbd>Esc</kbd>
          </button>
        </header>

        <div ref={screen} className="player__screen" onPointerMove={onScreenPointer} onPointerDown={onScreenPointer}>
          {frame && <canvas ref={snapshot} className="player__frame" aria-hidden="true" />}
          <video
            ref={video}
            className="player__video"
            poster={poster || undefined}
            playsInline
            loop
            preload="auto"
            disablePictureInPicture
            onClick={onScreenClick}
            onPlay={() => {
              setPlaying(true);
              wake();
            }}
            onPause={() => {
              setPlaying(false);
              setIdle(false);
            }}
            onPlaying={() => {
              setWaiting(false);
              setFrame(false);
            }}
            onWaiting={() => setWaiting(true)}
            onCanPlay={() => setWaiting(false)}
            onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
            onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
            onProgress={(event) => {
              const ranges = event.currentTarget.buffered;
              if (ranges.length) setBuffered(ranges.end(ranges.length - 1));
            }}
            onVolumeChange={(event) => {
              setMuted(event.currentTarget.muted);
              setVolume(event.currentTarget.volume);
            }}
          />
          <VideoCurtain curtainRef={curtain} label />

          {waiting && !switching && (
            <span className="player__spinner" aria-hidden="true">
              <LoaderCircle strokeWidth={1.5} />
            </span>
          )}
          {!playing && !waiting && !switching && (
            <button type="button" className="player__bigplay" onClick={togglePlay} aria-label="Play">
              <Play aria-hidden="true" strokeWidth={1.5} />
            </button>
          )}
          {soundBlocked && muted && (
            <button type="button" className="player__unmute" onClick={toggleMute}>
              <VolumeX aria-hidden="true" strokeWidth={1.75} className="size-4" />
              Sound is off. Tap to turn it on
            </button>
          )}

          <div ref={controlsRef} className="player__controls" data-player-chrome>
            <input
              type="range"
              className="player__seek"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(time, duration || 0)}
              onChange={(event) => seek(Number(event.target.value))}
              aria-label="Seek"
              aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
              style={{ '--progress': `${progress}%`, '--loaded': `${loaded}%` } as CSSProperties}
            />
            <div className="player__row">
              <div className="player__group">
                <button ref={playButton} type="button" className="player__control" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause (K)' : 'Play (K)'}>
                  {playing ? <Pause aria-hidden="true" strokeWidth={1.75} /> : <Play aria-hidden="true" strokeWidth={1.75} className="translate-x-px" />}
                </button>
                {many && (
                  <>
                    <button type="button" className="player__control" onClick={() => void go(indexRef.current - 1)} disabled={switching} aria-label="Previous video" title="Previous (P)">
                      <ChevronLeft aria-hidden="true" strokeWidth={1.75} />
                    </button>
                    <button type="button" className="player__control" onClick={() => void go(indexRef.current + 1)} disabled={switching} aria-label="Next video" title="Next (N)">
                      <ChevronRight aria-hidden="true" strokeWidth={1.75} />
                    </button>
                  </>
                )}
                <div className="player__volume">
                  <button type="button" className="player__control" onClick={toggleMute} aria-label={muted ? 'Turn the sound on' : 'Mute'} title={muted ? 'Sound on (M)' : 'Mute (M)'}>
                    {muted || volume === 0 ? <VolumeX aria-hidden="true" strokeWidth={1.75} /> : <Volume2 aria-hidden="true" strokeWidth={1.75} />}
                  </button>
                  <input
                    type="range"
                    className="player__level"
                    min={0}
                    max={1}
                    step={0.05}
                    value={level}
                    onChange={(event) => changeVolume(Number(event.target.value))}
                    aria-label="Volume"
                    aria-valuetext={`${Math.round(level * 100)}%`}
                    style={{ '--progress': `${level * 100}%` } as CSSProperties}
                  />
                </div>
                <span className="player__time">
                  {formatTime(time)} <span aria-hidden="true">/</span> {formatTime(duration)}
                </span>
              </div>
              <button type="button" className="player__control" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'Exit full screen' : 'Full screen'} title={fullscreen ? 'Exit full screen (F)' : 'Full screen (F)'}>
                {fullscreen ? <Minimize aria-hidden="true" strokeWidth={1.75} /> : <Maximize aria-hidden="true" strokeWidth={1.75} />}
              </button>
            </div>
          </div>
        </div>

        {many && (
          <ol className="player__list" data-player-chrome aria-label="Videos">
            {clips.map((item, position) => (
              <li key={`${item.src}-${position}`}>
                <button type="button" className="player__item" aria-current={position === index ? 'true' : undefined} onClick={() => void go(position)} disabled={switching}>
                  <span className="player__item-number">{String(position + 1).padStart(2, '0')}</span>
                  <span className="player__item-title">{item.title || `Video ${position + 1}`}</span>
                  {position === index && <span className="player__item-state">{playing ? 'Playing' : 'Paused'}</span>}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
    </dialog>,
    document.body,
  );
}

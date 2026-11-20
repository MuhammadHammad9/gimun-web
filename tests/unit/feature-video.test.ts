import { describe, expect, it } from 'vitest';
import { counter, formatTime, soundZone, wrapIndex } from '../../src/lib/feature-video';

describe('featured video helpers', () => {
  it('formats playback time like a player', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(7.9)).toBe('0:07');
    expect(formatTime(125)).toBe('2:05');
    expect(formatTime(3725)).toBe('1:02:05');
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(-3)).toBe('0:00');
  });

  it('wraps the playlist at both ends', () => {
    expect(wrapIndex(3, 3)).toBe(0);
    expect(wrapIndex(-1, 3)).toBe(2);
    expect(wrapIndex(1, 3)).toBe(1);
    expect(wrapIndex(5, 0)).toBe(0);
  });

  it('counts videos with two digits', () => {
    expect(counter(1, 3)).toBe('02 / 03');
  });

  it('turns sound on past half the screen and off below a third, without flickering in between', () => {
    expect(soundZone(0.5, false)).toBe(false);
    expect(soundZone(0.6, false)).toBe(true);
    expect(soundZone(0.4, true)).toBe(true);
    expect(soundZone(0.3, true)).toBe(false);
  });
});

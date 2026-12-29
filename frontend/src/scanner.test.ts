import { describe, expect, it, vi } from 'vitest';
import { CameraSession, cameraError, cameraSupport, playPreview } from './camera';
import {
  descriptorDistance,
  matchTemplate,
  stableMatch,
  REQUIRED_STABLE_MATCHES,
} from './faceMatching';
import { permissions } from './domain';
const descriptor = (value: number) => new Float32Array(128).fill(value);
const template = (userId: string, value: number) => ({
  userId,
  descriptors: [descriptor(value), descriptor(value), descriptor(value)],
});

describe('Local face matching', () => {
  it('exposes the scanner only to lecturers', () => {
    expect(permissions.lecturer).toContain('scanner');
    expect(permissions.student).not.toContain('scanner');
    expect(permissions.admin).not.toContain('scanner');
  });
  it('recognizes a close enrolled descriptor', () =>
    expect(matchTemplate(descriptor(0.01), [template('student', 0)])?.userId).toBe('student'));
  it('does not guess an identity for an unknown face', () =>
    expect(matchTemplate(descriptor(0.2), [template('student', 0)])).toBeNull());
  it('returns no match without enrollment', () =>
    expect(matchTemplate(descriptor(0), [])).toBeNull());
  it('rejects ambiguity between two enrolled identities', () =>
    expect(matchTemplate(descriptor(0), [template('a', 0), template('b', 0.001)])).toBeNull());
  it('rejects malformed and nonfinite descriptors', () => {
    expect(descriptorDistance(new Float32Array(3), descriptor(0))).toBe(Infinity);
    expect(matchTemplate(descriptor(NaN), [template('a', 0)])).toBeNull();
  });
  it('averages all enrollment samples instead of accepting one lucky match', () =>
    expect(
      matchTemplate(descriptor(0), [
        { userId: 'a', descriptors: [descriptor(0), descriptor(1), descriptor(1)] },
      ]),
    ).toBeNull());
  it('requires three consecutive matches and resets after an unknown face', () => {
    const one = stableMatch(null, 'a');
    const two = stableMatch(one, 'a');
    expect(two?.count).toBeLessThan(REQUIRED_STABLE_MATCHES);
    expect(stableMatch(two, 'a')?.count).toBe(REQUIRED_STABLE_MATCHES);
    expect(stableMatch(two, null)).toBeNull();
    expect(stableMatch(two, 'b')).toEqual({ userId: 'b', count: 1 });
  });
});

describe('Camera lifecycle', () => {
  const fakeStream = () => {
    const stop = vi.fn();
    return { stream: { getTracks: () => [{ stop }] } as unknown as MediaStream, stop };
  };
  it('requests video only and stops all tracks', async () => {
    const camera = new CameraSession();
    const { stream, stop } = fakeStream();
    const request = vi.fn().mockResolvedValue(stream);
    expect(await camera.open(request)).toBe(stream);
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
    camera.stop();
    expect(stop).toHaveBeenCalledOnce();
  });
  it('stops a stream if permission resolves after leaving the page', async () => {
    const camera = new CameraSession();
    const { stream, stop } = fakeStream();
    let finish!: (stream: MediaStream) => void;
    const pending = camera.open(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    camera.stop();
    finish(stream);
    expect(await pending).toBeNull();
    expect(stop).toHaveBeenCalledOnce();
  });
  it('stops the previous stream before reopening', async () => {
    const camera = new CameraSession();
    const first = fakeStream();
    const second = fakeStream();
    await camera.open(async () => first.stream);
    await camera.open(async () => second.stream);
    expect(first.stop).toHaveBeenCalledOnce();
    expect(second.stop).not.toHaveBeenCalled();
    camera.stop();
    expect(second.stop).toHaveBeenCalledOnce();
  });
  it('provides actionable permission and device errors', () => {
    expect(cameraError(new DOMException('', 'NotAllowedError'))).toMatch(/permission was blocked/);
    expect(cameraError(new DOMException('', 'NotFoundError'))).toMatch(/No camera found/);
    expect(cameraError(new DOMException('', 'NotReadableError'))).toMatch(/busy/);
  });
});

describe('Student mobile enrollment', () => {
  it('explains insecure and unsupported browser contexts', () => {
    expect(cameraSupport(false, false)).toContain('HTTPS');
    expect(cameraSupport(true, false)).toContain('Safari');
    expect(cameraSupport(true, true)).toBe('');
  });
  it('retries unsupported video settings without asking for audio', async () => {
    const stream = { getTracks: () => [] } as unknown as MediaStream;
    const get = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('', 'OverconstrainedError'))
      .mockResolvedValue(stream);
    expect(await new CameraSession().open(get)).toBe(stream);
    expect(get).toHaveBeenLastCalledWith({ audio: false, video: true });
  });
  it('does not retry denied permissions', async () => {
    const get = vi.fn().mockRejectedValue(new DOMException('', 'NotAllowedError'));
    await expect(new CameraSession().open(get)).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(get).toHaveBeenCalledOnce();
  });
  it('waits for a portrait frame before enabling capture', async () => {
    vi.useFakeTimers();
    try {
      const video = { play: async () => {}, readyState: 0, videoWidth: 0, videoHeight: 0 };
      const done = vi.fn();
      const playing = playPreview(video as unknown as HTMLVideoElement, {} as MediaStream).then(
        done,
      );
      await vi.advanceTimersByTimeAsync(200);
      expect(done).not.toHaveBeenCalled();
      Object.assign(video, { readyState: 3, videoWidth: 720, videoHeight: 1280 });
      await vi.advanceTimersByTimeAsync(100);
      await playing;
      expect(video).toMatchObject({ muted: true, playsInline: true });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

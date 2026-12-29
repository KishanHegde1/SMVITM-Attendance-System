/** Each generation owns its stream, including permission requests resolved after navigation. */
export class CameraSession {
  private generation = 0;
  private stream: MediaStream | null = null;
  async open(getMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>) {
    this.stop();
    const generation = this.generation;
    let stream: MediaStream;
    try {
      stream = await getMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch (error) {
      if (generation !== this.generation) return null;
      if (!(error instanceof Error) || error.name !== 'OverconstrainedError') throw error;
      stream = await getMedia({ audio: false, video: true });
    }
    if (generation !== this.generation) {
      stream.getTracks().forEach((track) => track.stop());
      return null;
    }
    this.stream = stream;
    return stream;
  }
  stop() {
    this.generation++;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}

export function cameraError(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  if (['NotAllowedError', 'SecurityError'].includes(name))
    return 'Camera permission was blocked. Allow the camera for this site in your browser, then try again.';
  if (name === 'TimeoutError')
    return 'Camera preview did not start. Close other camera apps and reopen this page in Chrome or Safari.';
  if (name === 'NotFoundError')
    return 'No camera found. Enable camera access in your browser and device settings.';
  if (name === 'NotReadableError')
    return 'The camera is busy or unavailable. Close other apps using it and try again.';
  if (name === 'OverconstrainedError')
    return 'This camera cannot use the requested video settings. Try another webcam.';
  return 'The camera could not start. Open the HTTPS site in Chrome or Safari and try again.';
}

export function cameraSupport(secure: boolean, available: boolean) {
  if (!secure)
    return 'Camera access needs HTTPS. Open the secure website instead of a local HTTP address.';
  if (!available)
    return 'This browser cannot access the camera. Open the website directly in Chrome or Safari.';
  return '';
}

export async function playPreview(video: HTMLVideoElement, stream: MediaStream) {
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setInterval> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new DOMException('Preview timed out', 'TimeoutError')),
        12000,
      );
    });
    await Promise.race([video.play(), timeout]);
    await Promise.race([
      new Promise<void>((resolve, reject) => {
        const check = () => {
          if (video.srcObject !== stream) reject(new Error('Camera stopped'));
          else if (video.readyState >= 2 && video.videoWidth && video.videoHeight) resolve();
        };
        poll = setInterval(check, 80);
        check();
      }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
    clearInterval(poll);
  }
}

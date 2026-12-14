/** Each generation owns its stream, including permission requests resolved after navigation. */
export class CameraSession {
  private generation = 0;
  private stream: MediaStream | null = null;
  async open(getMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>) {
    this.stop();
    const generation = this.generation;
    const stream = await getMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
    });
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
  if (name === 'NotFoundError')
    return 'No camera found. Connect a webcam or enable your laptop camera, then try again.';
  if (name === 'NotReadableError')
    return 'The camera is busy or unavailable. Close other apps using it and try again.';
  if (name === 'OverconstrainedError')
    return 'This camera cannot use the requested video settings. Try another webcam.';
  return 'The camera could not start. Use Chrome or Edge on localhost or HTTPS, then try again.';
}

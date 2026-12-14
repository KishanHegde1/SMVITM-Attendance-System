import type * as FaceApi from '@vladmandic/face-api';
let loading: Promise<typeof FaceApi> | null = null;

/** Lazy-load recognition only when the lecturer explicitly registers or scans a face. */
export function loadFaceEngine() {
  if (!loading) {
    loading = (async () => {
      const api = await import('@vladmandic/face-api');
      // The package's generated declarations omit these documented TFJS runtime methods.
      const tf = api.tf as unknown as {
        setBackend(name: string): Promise<boolean>;
        ready(): Promise<void>;
      };
      try {
        if (!(await tf.setBackend('webgl'))) await tf.setBackend('cpu');
      } catch {
        await tf.setBackend('cpu');
      }
      await tf.ready();
      await Promise.all([
        api.nets.tinyFaceDetector.loadFromUri('/models'),
        api.nets.faceLandmark68TinyNet.loadFromUri('/models'),
        api.nets.faceRecognitionNet.loadFromUri('/models'),
      ]);
      return api;
    })().catch((error) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

export async function detectFaces(video: HTMLVideoElement) {
  if (video.readyState < 2 || !video.videoWidth)
    throw new Error('The camera is still warming up. Try again in a moment.');
  const api = await loadFaceEngine();
  return api
    .detectAllFaces(video, new api.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.6 }))
    .withFaceLandmarks(true)
    .withFaceDescriptors();
}

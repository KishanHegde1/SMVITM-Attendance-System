import { useEffect, useRef, useState } from 'react';
import { Camera, ScanFace, ShieldCheck } from 'lucide-react';
import { CameraSession, cameraError, cameraSupport, playPreview } from './camera';
import { detectFaces, loadFaceEngine } from './faceEngine';
import { useCampus } from './context';
import { Panel, Badge } from './components';
import { collegeRequest } from './auth';

export default function RegisterFace() {
  const { user, store, refresh, commit, toast } = useCampus();
  const registered = store.templates?.includes(user.id);
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef(new CameraSession());
  const generation = useRef(0);
  const [consent, setConsent] = useState(false);
  const [stage, setStage] = useState<'idle' | 'opening' | 'ready' | 'sampling' | 'saving'>('idle');
  const [status, setStatus] = useState('');
  function stop() {
    generation.current++;
    camera.current.stop();
    if (video.current) video.current.srcObject = null;
  }
  useEffect(() => {
    function hide() {
      if (document.hidden) {
        stop();
        setStage((value) => (value === 'saving' ? value : 'idle'));
        setStatus('');
      }
    }
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      stop();
    };
  }, []);
  useEffect(() => {
    if (registered) {
      stop();
      setConsent(false);
      setStage('idle');
      setStatus('');
    }
  }, [registered]);

  async function open() {
    const issue = cameraSupport(window.isSecureContext, !!navigator.mediaDevices?.getUserMedia);
    if (issue) {
      setStatus(issue);
      return;
    }
    const token = ++generation.current;
    setStage('opening');
    setStatus('Waiting for camera permission...');
    try {
      const stream = await camera.current.open((c) => navigator.mediaDevices.getUserMedia(c));
      if (!stream || token !== generation.current || !video.current) return;
      setStatus('Starting the camera preview...');
      await playPreview(video.current, stream);
      if (token !== generation.current) return;
      setStage('ready');
      setStatus('Center your face in good light. Keep other people out of view.');
    } catch (e) {
      if (token === generation.current) {
        stop();
        setStage('idle');
        setStatus(cameraError(e));
      }
    }
  }

  async function capture() {
    if (!consent || stage !== 'ready') return;
    const token = ++generation.current;
    const samples: number[][] = [];
    setStage('sampling');
    setStatus('Loading face detection...');
    try {
      await loadFaceEngine();
      for (let i = 0; i < 3; i++) {
        if (token !== generation.current || !video.current) return;
        setStatus('Capturing sample ' + (i + 1) + ' of 3...');
        const faces = await detectFaces(video.current);
        if (token !== generation.current) return;
        if (faces.length !== 1) {
          setStage('ready');
          setStatus(
            faces.length
              ? 'Only one person should be visible. Try again.'
              : 'No clear face detected. Check your lighting and retry.',
          );
          return;
        }
        samples.push(Array.from(faces[0].descriptor));
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    } catch {
      if (token === generation.current) {
        stop();
        setStage('idle');
        setStatus(
          'Face detection could not start. Check your connection, then reopen the camera in Chrome or Safari.',
        );
      }
      return;
    }
    if (token !== generation.current) return;
    stop();
    setStage('saving');
    setStatus('Saving your encrypted template...');
    try {
      await collegeRequest('/academic/faces/self', { consent: true, samples });
      toast('Face registered for your student account.');
      setStatus('Registration saved.');
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setStatus(
        code === '409'
          ? 'A face or account is already registered. Contact the college for help.'
          : code === '422'
            ? 'Samples were inconsistent. Hold still and retry.'
            : code === '503'
              ? 'Face registration is unavailable. Contact the college.'
              : 'Could not confirm registration. Check your connection and refresh.',
      );
    } finally {
      await refresh();
      setStage('idle');
    }
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <div className="page-heading">
        <div>
          <div className="eyebrow">STUDENT ATTENDANCE</div>
          <h1>Register Face</h1>
        </div>
      </div>
      <Panel
        title={user.name}
        subtitle={user.email}
        action={
          <Badge tone={registered ? 'green' : 'gray'}>
            {registered ? 'Registered' : 'Not registered'}
          </Badge>
        }
      >
        <div style={{ display: 'grid', gap: 18, lineHeight: 1.6, fontSize: 14 }}>
          {registered ? (
            <>
              <ShieldCheck size={42} />
              <p>
                Your face is registered for attendance. Removing the template stops future matching
                until you register again.
              </p>
              <button
                className="button secondary"
                onClick={async () => {
                  if (
                    confirm('Delete your saved face template?') &&
                    (await commit('/faces/' + user.id + '/remove', {}))
                  )
                    toast('Face template removed.');
                }}
              >
                Delete my face template
              </button>
            </>
          ) : (
            <>
              <p>
                Three samples are converted into a face template on your device. Only the numerical
                samples are sent to the server. The encrypted template expires after 180 days. You
                can delete it here anytime.
              </p>
              <label style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <input
                  type="checkbox"
                  style={{ width: 18, height: 18, flexShrink: 0 }}
                  checked={consent}
                  disabled={stage !== 'idle'}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                I consent to storing my face template for attendance.
              </label>
              <video
                ref={video}
                autoPlay
                muted
                playsInline
                aria-label="My camera preview"
                style={{
                  display: ['opening', 'ready', 'sampling'].includes(stage) ? 'block' : 'none',
                  width: '100%',
                  objectFit: 'contain',
                  minHeight: 140,
                  maxHeight: '45vh',
                  background: '#111',
                  borderRadius: 16,
                  transform: 'scaleX(-1)',
                }}
              />
              <p role="status">{status}</p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                {stage === 'idle' ? (
                  <button className="button primary" disabled={!consent} onClick={open}>
                    <Camera size={18} />
                    Open camera
                  </button>
                ) : (
                  stage !== 'saving' && (
                    <>
                      {stage === 'ready' && (
                        <button className="button primary" onClick={capture}>
                          <ScanFace size={18} />
                          Capture and register
                        </button>
                      )}
                      <button
                        className="button secondary"
                        onClick={() => {
                          stop();
                          setStage('idle');
                          setStatus('');
                        }}
                      >
                        Stop camera
                      </button>
                    </>
                  )
                )}
              </div>
            </>
          )}
        </div>
      </Panel>
    </div>
  );
}

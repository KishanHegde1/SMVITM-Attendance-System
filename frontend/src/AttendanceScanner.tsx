import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  Check,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Fingerprint,
  LoaderCircle,
  Monitor,
  Pause,
  Radio,
  ScanFace,
  ShieldCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useCampus } from './context';
import { duties, initials, timeNow, today, uid } from './domain';
import { CameraSession, cameraError } from './camera';
import { detectFaces, loadFaceEngine } from './faceEngine';
import { descriptorDistance, REQUIRED_STABLE_MATCHES } from './faceMatching';
import { collegeRequest } from './auth';
import './scanner.css';

type CameraState = 'starting' | 'ready' | 'off' | 'error';
type Operation = 'idle' | 'loading' | 'enrolling' | 'scanning';
type ScanResult = { name: string; code: string; duplicate: boolean };
type Log = { id: string; time: string; text: string; kind: 'neutral' | 'success' | 'warning' };

export default function AttendanceScanner() {
  const { store, user, commit, refresh, navigate } = useCampus();
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraRef = useRef(new CameraSession());
  const taskRef = useRef(0);
  const mountedRef = useRef(false);
  const [camera, setCamera] = useState<CameraState>('off');
  const [operation, setOperation] = useState<Operation>('idle');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('Your attendance session is ready.');
  const classes = duties.filter(
    (duty) =>
      (duty.substitute ?? duty.facultyId) === user.id &&
      ['Lecture', 'Laboratory'].includes(duty.kind),
  );
  const [classId, setClassId] = useState(classes[0]?.id || '');
  const students = store.users.filter(
    (s) =>
      s.active &&
      s.role === 'student' &&
      classes.find((c) => c.id === classId)?.students?.includes(s.id),
  );
  const [studentId, setStudentId] = useState(students[0]?.id || '');
  const templates = store.templates || [];
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [aspectRatio, setAspectRatio] = useState(16 / 9);
  const [logs, setLogs] = useState<Log[]>([]);
  const [faceBox, setFaceBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const busy = operation !== 'idle';
  const activeTemplates = students.filter((s) => templates.includes(s.id));
  const present = students.filter((student) =>
    store.attendance.some(
      (record) =>
        record.userId === student.id &&
        record.classId === classId &&
        record.date === today() &&
        ['Present', 'Late', 'On duty'].includes(record.status),
    ),
  );
  const log = (text: string, kind: Log['kind'] = 'neutral') =>
    setLogs((items) => [{ id: uid(), time: timeNow(), text, kind }, ...items].slice(0, 12));

  const stopCamera = useCallback(() => {
    taskRef.current++;
    cameraRef.current.stop();
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamera('off');
    setOperation('idle');
    setFaceBox(null);
    setProgress(0);
    setStatus('Camera stopped. You can restart it whenever you’re ready.');
  }, []);

  const [source, setSource] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const startCamera = useCallback(async () => {
    const token = ++taskRef.current;
    setCamera('starting');
    setError('');
    setOperation('idle');
    setResult(null);
    setStatus('Allow camera access in your browser to begin.');
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      setCamera('error');
      setError(
        'Camera access needs localhost or HTTPS. Open this site on your laptop at http://localhost:5173.',
      );
      return;
    }
    try {
      const stream = await cameraRef.current.open((constraints) =>
        navigator.mediaDevices.getUserMedia(
          source ? { audio: false, video: { deviceId: { exact: source } } } : constraints,
        ),
      );
      if (!stream || !mountedRef.current || token !== taskRef.current) return;
      const video = videoRef.current;
      if (!video) {
        cameraRef.current.stop();
        return;
      }
      video.srcObject = stream;
      stream.getVideoTracks().forEach((track) =>
        track.addEventListener('ended', () => {
          if (mountedRef.current && videoRef.current?.srcObject === stream) {
            stopCamera();
            setError('The camera disconnected. Reconnect it and open the camera again.');
          }
        }),
      );
      await video.play();
      if (mountedRef.current && token === taskRef.current) {
        setAspectRatio(video.videoWidth / video.videoHeight || 16 / 9);
        setCamera('ready');
        void navigator.mediaDevices
          .enumerateDevices()
          .then((items) => {
            if (mountedRef.current && token === taskRef.current)
              setDevices(items.filter((d) => d.kind === 'videoinput'));
          })
          .catch(() => setDevices([]));
        setStatus('Camera ready. Register a face, then start the scan.');
      }
    } catch (cause) {
      if (!mountedRef.current || token !== taskRef.current) return;
      cameraRef.current.stop();
      setCamera('error');
      setError(cameraError(cause));
    }
  }, [stopCamera, source]);

  useEffect(() => {
    mountedRef.current = true;
    void startCamera();
    const onVisibility = () => {
      if (document.hidden) stopCamera();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      mountedRef.current = false;
      taskRef.current++;
      cameraRef.current.stop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [startCamera, stopCamera]);

  function stopScan() {
    taskRef.current++;
    setOperation('idle');
    setProgress(0);
    setFaceBox(null);
    setStatus('Scan paused. No new attendance will be recorded.');
  }

  async function prepare(token: number) {
    setError('');
    setResult(null);
    setOperation('loading');
    setProgress(0);
    setStatus('Preparing the local face models…');
    await loadFaceEngine();
    return mountedRef.current && token === taskRef.current;
  }

  async function enroll() {
    const student = students.find((member) => member.id === studentId);
    if (busy || camera !== 'ready' || !student || !consent) return;
    const token = ++taskRef.current;
    try {
      if (!(await prepare(token))) return;
      setOperation('enrolling');
      setStatus('Keep one face in view. Capturing three samples…');
      const descriptors: Float32Array[] = [];
      for (let i = 0; i < 3; i++) {
        if (token !== taskRef.current || !videoRef.current) return;
        const faces = await detectFaces(videoRef.current);
        if (token !== taskRef.current || !mountedRef.current) return;
        if (faces.length !== 1)
          throw new Error(
            faces.length
              ? 'More than one face is visible. Keep only the student being registered in the frame.'
              : 'No clear face found. Face the camera in good light, then try again.',
          );
        const descriptor = new Float32Array(faces[0].descriptor);
        if (descriptors[0] && descriptorDistance(descriptors[0], descriptor) > 0.4)
          throw new Error('The samples changed too much. Keep your face steady and try again.');
        descriptors.push(descriptor);
        setProgress(i + 1);
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      if (token !== taskRef.current || !mountedRef.current) return;
      if (
        !(await commit('/faces', {
          student: studentId,
          classId,
          consent,
          samples: descriptors.map((d) => Array.from(d)),
        }))
      )
        throw Error('Registration failed. Check for an existing template or missing server key.');
      setOperation('idle');
      setProgress(0);
      setConsent(false);
      setStatus(student.name + ' is registered. Start the scan when ready.');
      log(`Face template registered · ${student.name}`, 'success');
    } catch (cause) {
      if (token !== taskRef.current || !mountedRef.current) return;
      setOperation('idle');
      setProgress(0);
      setError(
        cause instanceof Error ? cause.message : 'Face registration failed. Please try again.',
      );
    }
  }

  async function scan() {
    if (busy || camera !== 'ready' || !activeTemplates.length || !classId) return;
    const token = ++taskRef.current;
    let samples: number[][] = [];
    try {
      if (!(await prepare(token))) return;
      setOperation('scanning');
      setStatus('Looking for a registered student…');
      const started = Date.now();
      while (mountedRef.current && token === taskRef.current && Date.now() - started < 45000) {
        const video = videoRef.current;
        if (!video) return;
        const faces = await detectFaces(video);
        if (token !== taskRef.current || !mountedRef.current) return;
        if (faces.length !== 1) {
          samples = [];
          setProgress(0);
          setFaceBox(null);
          setStatus(
            faces.length
              ? 'Multiple faces in view. Scan one student at a time.'
              : 'No face detected. Look toward the camera in good light.',
          );
        } else {
          const box = faces[0].detection.box;
          setFaceBox({
            x: box.x / video.videoWidth,
            y: box.y / video.videoHeight,
            width: box.width / video.videoWidth,
            height: box.height / video.videoHeight,
          });
          samples.push(Array.from(faces[0].descriptor));
          setProgress(samples.length);
          setStatus('Checking registered face...');
          if (samples.length === REQUIRED_STABLE_MATCHES) {
            const match = await collegeRequest('/academic/scan', { classId, samples });
            samples = [];
            if (token !== taskRef.current || !mountedRef.current) return;
            if (!match.student) {
              setStatus('No clear match. Try again.');
              setProgress(0);
              continue;
            }
            const student = students.find((s) => s.id === match.student)!;
            setResult({ name: student.name, code: student.code, duplicate: match.duplicate });
            setStatus(
              match.duplicate
                ? 'Already recorded for this class.'
                : 'Student present. Attendance saved.',
            );
            log(student.name + ' - Present', 'success');
            void refresh();
            setOperation('idle');
            return;
          }
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      if (mountedRef.current && token === taskRef.current) {
        setOperation('idle');
        setFaceBox(null);
        setStatus('No stable match within 45 seconds. Adjust your lighting and scan again.');
        log('Scan ended without a stable match.', 'warning');
      }
    } catch (cause) {
      if (!mountedRef.current || token !== taskRef.current) return;
      setOperation('idle');
      setFaceBox(null);
      setProgress(0);
      setError(
        cause instanceof Error
          ? (
              {
                409: 'Check today’s schedule or request a correction for an existing record.',
                503: 'Face matching is unavailable. Check the server key.',
                422: 'Keep your face steady and try again.',
              } as Record<string, string>
            )[cause.message] || cause.message
          : 'Face scanning could not complete. Please try again.',
      );
    }
  }

  return (
    <div className="attendance-studio">
      <div className="studio-heading">
        <div>
          <button className="studio-back" onClick={() => navigate('dashboard')}>
            <ArrowLeft size={14} />
            Workspace / Attendance intelligence
          </button>
          <h1>
            Presence, in focus<span>.</span>
          </h1>
          <p>A clear view of your classroom. One student at a time.</p>
        </div>
        <div className="studio-heading-actions">
          <span className="studio-pill">
            <span />
            STUDENT ATTENDANCE
          </span>
          <button className="studio-button muted-button" onClick={() => navigate('attendance')}>
            View records
            <ArrowRight size={15} />
          </button>
        </div>
      </div>
      <div className="studio-metrics">
        <div>
          <span>
            <Users size={15} />
            Class roster
          </span>
          <strong>
            {String(students.length).padStart(2, '0')}
            <small>active students</small>
          </strong>
        </div>
        <div>
          <span>
            <Fingerprint size={15} />
            Face templates
          </span>
          <strong>
            {String(activeTemplates.length).padStart(2, '0')}
            <small>registered students</small>
          </strong>
        </div>
        <div>
          <span>
            <CheckCircle2 size={15} />
            Present today
          </span>
          <strong>
            {String(present.length).padStart(2, '0')}
            <small>class records today</small>
          </strong>
        </div>
        <div>
          <span>
            <Video size={15} />
            Video source
          </span>
          <strong className="source-value">
            {devices.find((d) => d.deviceId === source)?.label || 'Default camera'}
            <small>Supervised capture</small>
          </strong>
        </div>
      </div>
      <div className="studio-grid">
        <section className="scan-workspace">
          <div className="scan-toolbar">
            <div>
              <span className={`source-dot ${camera === 'ready' ? 'live' : ''}`} />
              <b>Camera workspace</b>
              <span className="source-tag">CAM 01</span>
            </div>
            <span className="scan-private">
              <ShieldCheck size={13} /> On-device processing
            </span>
          </div>
          <div
            className={`camera-stage ${camera === 'ready' ? 'camera-live' : ''} ${busy ? 'is-scanning' : ''}`}
          >
            <div className="camera-video-layer" style={{ aspectRatio }}>
              <video ref={videoRef} autoPlay playsInline muted aria-label="Live camera preview" />
              {faceBox && (
                <div
                  className="detected-face"
                  style={{
                    left: `${(1 - faceBox.x - faceBox.width) * 100}%`,
                    top: `${faceBox.y * 100}%`,
                    width: `${faceBox.width * 100}%`,
                    height: `${faceBox.height * 100}%`,
                  }}
                >
                  <span>{result ? 'MATCHED' : progress ? 'CHECKING MATCH' : 'FACE DETECTED'}</span>
                </div>
              )}
            </div>
            {camera !== 'ready' && (
              <div className="camera-placeholder">
                <div className="scanner-orbit orbit-outer" />
                <div className="scanner-orbit orbit-inner" />
                <div className="scanner-crosshair">
                  <ScanFace size={60} strokeWidth={1} />
                </div>
                <div className="constellation-node node-one">
                  <Camera size={15} />
                  <span>Camera feed</span>
                </div>
                <div className="constellation-node node-two">
                  <Fingerprint size={15} />
                  <span>Face template</span>
                </div>
                <div className="constellation-node node-three">
                  <CheckCircle2 size={15} />
                  <span>Attendance</span>
                </div>
                <svg
                  className="constellation-lines"
                  viewBox="0 0 700 390"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path d="M130 110 Q240 100 350 185 T570 105" />
                  <path d="M350 185 Q450 260 555 310" />
                  <circle r="3">
                    <animateMotion
                      dur="5s"
                      repeatCount="indefinite"
                      path="M130 110 Q240 100 350 185 T570 105"
                    />
                  </circle>
                </svg>
                <div className="camera-placeholder-text">
                  <h2>
                    {camera === 'starting'
                      ? 'Connecting to your camera'
                      : camera === 'error'
                        ? 'Let’s get your camera connected'
                        : 'Your classroom, connected'}
                  </h2>
                  <p>
                    {camera === 'starting'
                      ? 'Allow camera access when your browser asks.'
                      : 'Open your camera to register a face and start scanning.'}
                  </p>
                  {camera !== 'starting' && (
                    <button className="studio-button" onClick={() => void startCamera()}>
                      <Camera size={16} />
                      Open camera
                    </button>
                  )}
                </div>
              </div>
            )}
            {camera === 'ready' && (
              <>
                <div className="camera-corner top-left" />
                <div className="camera-corner top-right" />
                <div className="camera-corner bottom-left" />
                <div className="camera-corner bottom-right" />
                {busy && <div className="scan-beam" />}
                <div className="feed-label">
                  <Radio size={13} />
                  LIVE PREVIEW <span>·</span> NO RECORDING
                </div>
                <div className="frame-guide">
                  <ScanFace size={18} />
                  {operation === 'enrolling'
                    ? 'Keep still for registration'
                    : 'Position one face inside the frame'}
                </div>
              </>
            )}
            {result && (
              <div className="match-result" role="status">
                <span className="match-check">
                  <Check size={26} />
                </span>
                <div>
                  <small>REGISTERED FACE MATCHED</small>
                  <h2>Student present</h2>
                  <p>
                    {result.name} <span>·</span> {result.code}
                  </p>
                  <small>
                    {result.duplicate
                      ? 'Already recorded today · No duplicate created'
                      : 'Attendance saved'}
                  </small>
                </div>
                <button
                  aria-label="Dismiss match result"
                  onClick={() => {
                    setResult(null);
                    setFaceBox(null);
                    setProgress(0);
                  }}
                >
                  <X size={17} />
                </button>
              </div>
            )}
          </div>
          <div className="scan-status" role="status">
            <span className={busy ? 'processing-dot' : ''} />
            <p>{status}</p>
            {busy && <span className="scan-progress">{progress}/3</span>}
          </div>
          {error && (
            <div className="scanner-error" role="alert">
              <CameraOff size={18} />
              <div>
                <b>Something needs your attention</b>
                <p>{error}</p>
              </div>
              <button onClick={() => setError('')} aria-label="Dismiss camera error">
                <X size={16} />
              </button>
            </div>
          )}
          <div className="scan-actions">
            <button
              className="studio-button muted-button"
              onClick={stopCamera}
              disabled={camera === 'off'}
            >
              <CameraOff size={16} />
              Stop camera
            </button>
            {busy ? (
              <button className="studio-button" onClick={stopScan}>
                <Pause size={16} />
                Pause scan
              </button>
            ) : (
              <button
                className="studio-button"
                onClick={() => void scan()}
                disabled={camera !== 'ready' || !activeTemplates.length || !classId}
              >
                <ScanFace size={17} />
                {result ? 'Scan next student' : 'Start face scan'}
              </button>
            )}
          </div>
          <div className="processing-flow">
            <span className={camera === 'ready' ? 'complete' : ''}>
              <Camera size={15} />
              Capture
            </span>
            <ChevronRight size={14} />
            <span className={activeTemplates.length ? 'complete' : ''}>
              <Fingerprint size={15} />
              Match template
            </span>
            <ChevronRight size={14} />
            <span className={result ? 'complete' : ''}>
              <CheckCircle2 size={15} />
              Mark present
            </span>
          </div>
        </section>
        <aside className="scan-sidebar">
          <section className="studio-panel">
            <div className="studio-panel-heading">
              <span className="studio-section-number">01</span>
              <h2>Session setup</h2>
              <Monitor size={17} />
            </div>
            <label className="studio-field">
              Teaching session
              <select
                value={classId}
                disabled={busy}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setStudentId(classes.find((c) => c.id === e.target.value)?.students?.[0] || '');
                  setConsent(false);
                  setResult(null);
                }}
              >
                {!classes.length && <option value="">No teaching sessions assigned</option>}
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} ({item.time})
                  </option>
                ))}
              </select>
            </label>
            <label className="studio-field">
              Source
              <select
                value={source}
                disabled={busy}
                onChange={(e) => {
                  setSource(e.target.value);
                  setConsent(false);
                }}
              >
                <option value="">Default camera</option>
                {devices
                  .filter((d) => d.deviceId)
                  .map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || 'Camera ' + (i + 1)}
                    </option>
                  ))}
              </select>
            </label>
            <div className="source-future">
              <Video size={15} />
              <div>
                <b>External camera</b>
                <span>
                  Use a supervised camera connected through a USB capture device or virtual camera.
                </span>
              </div>
            </div>
          </section>
          <section className="studio-panel">
            <div className="studio-panel-heading">
              <span className="studio-section-number">02</span>
              <h2>Register a student</h2>
              <Fingerprint size={17} />
            </div>
            <p className="studio-description">
              Select an enrolled student and capture three samples with their permission.
            </p>
            <label className="studio-field">
              Registered student
              <select
                value={studentId}
                disabled={busy}
                onChange={(e) => {
                  setStudentId(e.target.value);
                  setConsent(false);
                }}
              >
                {!students.length && <option value="">No students in this class</option>}
                {students.map((student) => (
                  <option value={student.id} key={student.id}>
                    {student.name} · {student.code}
                  </option>
                ))}
              </select>
            </label>
            <label className="scanner-consent">
              <input
                type="checkbox"
                checked={consent}
                disabled={busy}
                onChange={(e) => setConsent(e.target.checked)}
              />
              <span>
                The student consents to storing an encrypted face template for attendance for up to
                180 days.
              </span>
            </label>
            <button
              className="studio-button register-button"
              onClick={() => void enroll()}
              disabled={
                camera !== 'ready' ||
                busy ||
                !studentId ||
                !consent ||
                templates.includes(studentId)
              }
            >
              {operation === 'enrolling' || operation === 'loading' ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Fingerprint size={16} />
              )}{' '}
              {templates.includes(studentId) ? 'Already registered' : 'Register face'}
            </button>
            <div className="template-privacy">
              <ShieldCheck size={14} />
              <p>
                Only numerical face descriptors are sent to the server. Students can delete their
                template in Profile. No photos are uploaded.
              </p>
            </div>
          </section>
        </aside>
      </div>
      <div className="studio-bottom-grid">
        <section className="studio-panel roster-panel">
          <div className="studio-panel-heading">
            <span className="studio-section-number">03</span>
            <h2>Student roster</h2>
            <span className="studio-count">{students.length}</span>
          </div>
          {students.length ? (
            students.map((student) => {
              const enrolled = templates.includes(student.id);
              const recorded = store.attendance.find(
                (r) => r.userId === student.id && r.classId === classId && r.date === today(),
              );
              const isPresent =
                !!recorded && ['Present', 'Late', 'On duty'].includes(recorded.status);
              return (
                <div className="studio-roster-row" key={student.id}>
                  <span className="studio-avatar">{initials(student.name)}</span>
                  <div>
                    <b>{student.name}</b>
                    <small>{student.code}</small>
                  </div>
                  <span className={`studio-roster-status ${isPresent ? 'present' : ''}`}>
                    {recorded?.status || 'Not recorded'}
                  </span>
                  <span
                    className={`template-status ${enrolled ? 'enrolled' : ''}`}
                    title={
                      enrolled ? 'Registered face template' : 'Register a face template to scan'
                    }
                  >
                    <Fingerprint size={14} />
                    {enrolled ? 'Registered' : 'No template'}
                  </span>
                  <select
                    aria-label={'Mark attendance for ' + student.name}
                    disabled={busy || !!recorded}
                    value=""
                    onChange={(e) => {
                      const status = e.target.value;
                      if (status && confirm('Mark ' + student.name + ' as ' + status + '?'))
                        void commit('/attendance', { student: student.id, classId, status });
                    }}
                  >
                    <option value="">{recorded ? 'Recorded' : 'Mark...'}</option>
                    {['Present', 'Absent', 'Late', 'On duty', 'Review pending'].map((status) => (
                      <option key={status}>{status}</option>
                    ))}
                  </select>
                </div>
              );
            })
          ) : (
            <p className="studio-description">
              Ask the Principal to enroll students in this class.
            </p>
          )}
          <div className="roster-footnote">
            Attendance is recorded once per student per class each day.
          </div>
        </section>
        <section className="studio-panel event-panel">
          <div className="studio-panel-heading">
            <Activity size={17} />
            <h2>Session activity</h2>
            <span className="studio-count">{logs.length}</span>
          </div>
          {logs.length ? (
            <div className="studio-event-list">
              {logs.map((item) => (
                <div key={item.id} className={item.kind}>
                  <span />
                  <p>{item.text}</p>
                  <time>{item.time}</time>
                </div>
              ))}
            </div>
          ) : (
            <div className="studio-events-empty">
              <Cpu size={27} />
              <p>Your session starts here.</p>
              <span>Registration and match events will appear in real time.</span>
            </div>
          )}
        </section>
      </div>
      <div className="studio-note">
        <ShieldCheck size={15} />
        <span>No liveness check. Use supervised scans with consent.</span>
      </div>
    </div>
  );
}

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
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useCampus } from './context';
import { duties, initials, timeNow, today, uid } from './domain';
import { CameraSession, cameraError } from './camera';
import { detectFaces, loadFaceEngine } from './faceEngine';
import {
  descriptorDistance,
  matchTemplate,
  REQUIRED_STABLE_MATCHES,
  stableMatch,
  type FaceTemplate,
} from './faceMatching';
import './scanner.css';

type CameraState = 'starting' | 'ready' | 'off' | 'error';
type Operation = 'idle' | 'loading' | 'enrolling' | 'scanning';
type ScanResult = { name: string; code: string; duplicate: boolean };
type Log = { id: string; time: string; text: string; kind: 'neutral' | 'success' | 'warning' };

export default function AttendanceScanner() {
  const { store, user, setStore, navigate } = useCampus();
  const storeRef = useRef(store);
  storeRef.current = store;
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraRef = useRef(new CameraSession());
  const taskRef = useRef(0);
  const mountedRef = useRef(false);
  const [camera, setCamera] = useState<CameraState>('off');
  const [operation, setOperation] = useState<Operation>('idle');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('Your attendance session is ready.');
  const [templates, setTemplates] = useState<FaceTemplate[]>([]);
  const students = store.users.filter(
    (member) => member.active && member.role === 'student' && member.department === user.department,
  );
  const [studentId, setStudentId] = useState(students[0]?.id || '');
  const classes = duties.filter(
    (duty) => duty.facultyId === user.id && ['Lecture', 'Laboratory'].includes(duty.kind),
  );
  const [classId, setClassId] = useState(classes[0]?.id || '');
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
  const activeTemplates = templates.filter((template) =>
    students.some((student) => student.id === template.userId),
  );
  const present = students.filter((student) =>
    store.attendance.some(
      (record) =>
        record.userId === student.id &&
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
        navigator.mediaDevices.getUserMedia(constraints),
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
        setStatus('Camera ready. Register a face, then start the scan.');
      }
    } catch (cause) {
      if (!mountedRef.current || token !== taskRef.current) return;
      cameraRef.current.stop();
      setCamera('error');
      setError(cameraError(cause));
    }
  }, [stopCamera]);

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
      // Face descriptors live only in this component, never in localStorage or a server.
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
        const duplicate = matchTemplate(
          descriptor,
          activeTemplates.filter((template) => template.userId !== studentId),
        );
        if (duplicate)
          throw new Error(
            'This face is already registered to another student in this session. Clear that template before changing the assigned student.',
          );
        descriptors.push(descriptor);
        setProgress(i + 1);
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      if (token !== taskRef.current || !mountedRef.current) return;
      setTemplates((items) => [
        ...items.filter((template) => template.userId !== studentId),
        { userId: studentId, descriptors },
      ]);
      setOperation('idle');
      setProgress(0);
      setConsent(false);
      setStatus(`${student.name} is registered for this session. Start the scan when ready.`);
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

  function recordPresent(id: string) {
    const student = storeRef.current.users.find(
      (member) =>
        member.id === id &&
        member.active &&
        member.role === 'student' &&
        member.department === user.department,
    );
    if (!student) throw new Error('This student is no longer active in your department.');
    const previous = storeRef.current.attendance.find(
      (record) => record.userId === id && record.date === today(),
    );
    if (previous && !['Present', 'Late', 'On duty'].includes(previous.status))
      throw new Error(
        'This student already has a different attendance status today. Ask the principal to review the existing record.',
      );
    const className = classes.find((item) => item.id === classId)?.title;
    if (!className) throw new Error('Select a teaching session before taking attendance.');
    if (!previous)
      setStore((current) => {
        if (current.attendance.some((record) => record.userId === id && record.date === today()))
          return current;
        return {
          ...current,
          attendance: [
            ...current.attendance,
            {
              id: uid(),
              userId: id,
              date: today(),
              time: timeNow(),
              status: 'Present',
              activity: `${className} · Local face-match demo`,
            },
          ],
          audit: [
            {
              id: uid(),
              actor: user.id,
              action: 'Student present — local face demo',
              detail: `${student.name} (${student.code}), ${className}. Three consecutive local matches. Demo only; no liveness verification.`,
              date: new Date().toISOString(),
            },
            ...current.audit,
          ],
          notices: [
            {
              id: uid(),
              userId: id,
              title: 'Attendance recorded in the camera demo',
              text: `${className}: present at ${timeNow()} IST. Recorded by ${user.name}.`,
              date: new Date().toISOString(),
              read: false,
              page: 'attendance',
            },
            ...current.notices,
          ],
        };
      });
    setResult({ name: student.name, code: student.code, duplicate: !!previous });
    setStatus(
      previous
        ? 'Student present — attendance already recorded today.'
        : 'Student present — demo attendance recorded.',
    );
    log(`${student.name} · ${previous ? 'Already recorded' : 'Present'}`, 'success');
  }

  async function scan() {
    if (busy || camera !== 'ready' || !activeTemplates.length || !classId) return;
    const token = ++taskRef.current;
    let stable: { userId: string; count: number } | null = null;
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
          stable = null;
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
          const match = matchTemplate(new Float32Array(faces[0].descriptor), activeTemplates);
          stable = stableMatch(stable, match?.userId || null);
          setProgress(stable?.count || 0);
          if (!match) setStatus('Face not recognized. No attendance recorded.');
          else
            setStatus(
              `Checking registered face · ${Math.min(stable!.count, REQUIRED_STABLE_MATCHES)} of ${REQUIRED_STABLE_MATCHES}`,
            );
          if (stable && stable.count >= REQUIRED_STABLE_MATCHES) {
            recordPresent(stable.userId);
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
          ? cause.message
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
            LOCAL PROTOTYPE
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
            <small>this session only</small>
          </strong>
        </div>
        <div>
          <span>
            <CheckCircle2 size={15} />
            Present today
          </span>
          <strong>
            {String(present.length).padStart(2, '0')}
            <small>daily demo records</small>
          </strong>
        </div>
        <div>
          <span>
            <Video size={15} />
            Video source
          </span>
          <strong className="source-value">
            Laptop camera<small>CCTV integration · planned</small>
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
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                aria-label="Live laptop camera preview"
              />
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
                      : 'Open your laptop camera to register a face and start scanning.'}
                  </p>
                  {camera !== 'starting' && (
                    <button className="studio-button" onClick={() => void startCamera()}>
                      <Camera size={16} />
                      Open laptop camera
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
                      : 'Saved to demo attendance · Three stable matches'}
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
                  setResult(null);
                }}
              >
                {!classes.length && <option value="">No teaching sessions assigned</option>}
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="studio-field">
              Source
              <select value="laptop" disabled>
                <option value="laptop">Laptop camera · local device</option>
              </select>
            </label>
            <div className="source-future">
              <Video size={15} />
              <div>
                <b>Campus CCTV</b>
                <span>Available after backend integration</span>
              </div>
              <span className="planned-tag">PLANNED</span>
            </div>
          </section>
          <section className="studio-panel">
            <div className="studio-panel-heading">
              <span className="studio-section-number">02</span>
              <h2>Register a demo face</h2>
              <Fingerprint size={17} />
            </div>
            <p className="studio-description">
              Select a student, face the camera, and capture a temporary template before scanning.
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
                {!students.length && <option value="">No students in this department</option>}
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
              <span>I have permission to use this person’s face for this local demo.</span>
            </label>
            <button
              className="studio-button register-button"
              onClick={() => void enroll()}
              disabled={camera !== 'ready' || busy || !studentId || !consent}
            >
              {operation === 'enrolling' || operation === 'loading' ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <Fingerprint size={16} />
              )}{' '}
              {templates.some((template) => template.userId === studentId)
                ? 'Replace session template'
                : 'Register face for this session'}
            </button>
            <div className="template-privacy">
              <ShieldCheck size={14} />
              <p>
                No images are saved or uploaded. Face templates are cleared when you leave this
                screen.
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
              const enrolled = activeTemplates.some((template) => template.userId === student.id);
              const isPresent = present.some((member) => member.id === student.id);
              return (
                <div className="studio-roster-row" key={student.id}>
                  <span className="studio-avatar">{initials(student.name)}</span>
                  <div>
                    <b>{student.name}</b>
                    <small>{student.code}</small>
                  </div>
                  <span className={`studio-roster-status ${isPresent ? 'present' : ''}`}>
                    {isPresent ? 'Present today' : 'Not recorded'}
                  </span>
                  <span
                    className={`template-status ${enrolled ? 'enrolled' : ''}`}
                    title={
                      enrolled
                        ? 'Template registered for this session'
                        : 'Register a face template to scan'
                    }
                  >
                    <Fingerprint size={14} />
                    {enrolled ? 'Registered' : 'No template'}
                  </span>
                  {enrolled && (
                    <button
                      className="studio-icon-button"
                      disabled={busy}
                      onClick={() => {
                        setTemplates((items) =>
                          items.filter((template) => template.userId !== student.id),
                        );
                        setResult(null);
                        setFaceBox(null);
                        log(`Session template cleared · ${student.name}`);
                      }}
                      aria-label={`Clear face template for ${student.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              );
            })
          ) : (
            <p className="studio-description">
              Add demo students in the principal People screen to build this department’s roster.
            </p>
          )}
          <div className="roster-footnote">
            Daily demo attendance · repeat matches never create duplicate records.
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
        <span>
          Local prototype, not verified institutional attendance. No liveness check or CCTV
          connection. Use consenting participants and demo student accounts.
        </span>
      </div>
    </div>
  );
}

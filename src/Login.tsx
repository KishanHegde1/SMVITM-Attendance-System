import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCheck,
  GraduationCap,
  Mail,
  Moon,
  Pause,
  Play,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { Brand, InstitutionLogo } from './components';
import { roleLabels, type Role, type User } from './domain';

export default function Login({
  users,
  onLogin,
  theme,
  toggleTheme,
}: {
  users: User[];
  onLogin: (id: string) => void;
  theme: string;
  toggleTheme: () => void;
}) {
  const [role, setRole] = useState<Role>('student');
  const [email, setEmail] = useState(
    users.find((u) => u.role === 'student' && u.active)?.email || '',
  );
  const [error, setError] = useState('');
  const [motionPaused, setMotionPaused] = useState(false);
  const selectRole = (next: Role) => {
    setRole(next);
    setEmail(users.find((u) => u.role === next && u.active)?.email || '');
    setError('');
  };
  function submit(e: FormEvent) {
    e.preventDefault();
    const account = users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.role === role && u.active,
    );
    if (!account) {
      setError('Use an active demo Gmail account that matches your selected role.');
      return;
    }
    onLogin(account.id);
  }
  const alternate = users.find((u) => u.id === 'alternate' && u.active);
  return (
    <div className="access-page" data-motion={motionPaused ? 'paused' : 'playing'}>
      <header className="access-header">
        <Brand />
        <span className="access-header-label">
          SMVITM, BANTAKAL <i /> ACADEMIC YEAR 2026–27
        </span>
        <div className="access-controls">
          <button
            className="icon-button"
            aria-label={motionPaused ? 'Resume animations' : 'Pause animations'}
            title={motionPaused ? 'Resume animations' : 'Pause animations'}
            onClick={() => setMotionPaused(!motionPaused)}
          >
            {motionPaused ? <Play size={17} /> : <Pause size={17} />}
          </button>
          <button
            className="icon-button"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            onClick={toggleTheme}
          >
            {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
          </button>
        </div>
      </header>
      <main className="access-layout">
        <section className="access-story" aria-labelledby="access-title">
          <div className="access-glow" aria-hidden="true" />
          <span className="access-kicker">
            <span /> YOUR CAMPUS. CONNECTED.
          </span>
          <h1 id="access-title">
            Make your <br />
            presence <br />
            <em>count.</em>
          </h1>
          <p>
            A little less paperwork. A little more possibility.
            <br />
            Your attendance, classes, and campus life—all in one place.
          </p>
          <div className="access-preview" aria-hidden="true">
            <div className="access-preview-top">
              <span>
                <span className="access-logo-mark">
                  <InstitutionLogo />
                </span>{' '}
                SMVITM
              </span>
              <i />
              <i />
              <i />
            </div>
            <div className="access-preview-body">
              <div className="access-preview-nav">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="access-preview-content">
                <small>YOUR ACADEMIC DAY</small>
                <h3>A clearer view of campus.</h3>
                <div className="access-preview-stats">
                  <div>
                    <BookOpen size={16} />
                    <b>Classes</b>
                    <span>Plan your day</span>
                  </div>
                  <div>
                    <CheckCheck size={16} />
                    <b>Presence</b>
                    <span>Track your progress</span>
                  </div>
                </div>
                <div className="access-preview-bars">
                  {[35, 60, 48, 78, 62, 92, 82, 100, 88].map((height, i) => (
                    <i key={i} style={{ height: `${height}%`, animationDelay: `${i * 70}ms` }} />
                  ))}
                </div>
                <small>ILLUSTRATIVE WORKSPACE PREVIEW</small>
              </div>
            </div>
            <div className="access-scan-chip">
              <ScanFace size={24} />
              <span>
                Presence, in focus<small>Camera attendance demo</small>
              </span>
              <span className="access-chip-dot" />
            </div>
          </div>
          <div className="access-features">
            <span>
              <GraduationCap size={17} /> Students
            </span>
            <span>
              <BookOpen size={17} /> Lecturers
            </span>
            <span>
              <ShieldCheck size={17} /> Principal
            </span>
          </div>
        </section>
        <section className="access-form-panel" aria-labelledby="signin-title">
          <div className="access-emblem" aria-hidden="true">
            <span className="access-emblem-shadow" />
            <span className="access-emblem-orbit orbit-a" />
            <span className="access-emblem-orbit orbit-b" />
            <div className="access-emblem-core">
              <span className="access-emblem-back" />
              <span className="access-emblem-edge" />
              <span className="access-emblem-face">
                <InstitutionLogo />
              </span>
              <span className="access-emblem-shine" />
            </div>
            <span className="access-emblem-spark spark-a" />
            <span className="access-emblem-spark spark-b" />
          </div>
          <span className="access-form-kicker">ONE CAMPUS. YOUR SPACE.</span>
          <h2 id="signin-title">
            Welcome back<span>.</span>
          </h2>
          <p className="access-form-intro">Choose your role to enter your workspace.</p>
          <form onSubmit={submit}>
            <div className="access-roles" role="group" aria-label="Choose your role">
              {(['student', 'lecturer', 'admin'] as const).map((item) => {
                const Icon =
                  item === 'student' ? GraduationCap : item === 'lecturer' ? BookOpen : Users;
                return (
                  <button
                    type="button"
                    key={item}
                    aria-pressed={role === item}
                    className={role === item ? 'selected' : ''}
                    onClick={() => selectRole(item)}
                  >
                    <Icon size={21} />
                    <span>{roleLabels[item]}</span>
                    {role === item && <Check size={12} className="access-role-check" />}
                  </button>
                );
              })}
            </div>
            <label className="access-field" htmlFor="login-email">
              Gmail address
            </label>
            <div className="access-email">
              <Mail size={18} />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
                aria-invalid={!!error}
                aria-describedby={error ? 'login-error' : 'demo-note'}
              />
            </div>
            {error && (
              <p id="login-error" className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="access-submit" type="submit">
              Enter demo workspace <ArrowRight size={18} />
            </button>
          </form>
          <div className="access-demo" id="demo-note">
            <span>
              <Sparkles size={15} /> A little room to explore
            </span>
            <p>
              Your demo Gmail is filled in for you. No password needed. Changes stay in this
              browser.
            </p>
            {role === 'lecturer' && alternate && (
              <button
                className="text-link"
                onClick={() => {
                  setEmail(alternate.email);
                  setError('');
                }}
              >
                Try Rekha’s alternate lecturer account <ArrowRight size={14} />
              </button>
            )}
          </div>
          <div className="access-footnote">
            <ShieldCheck size={15} />
            <span>Frontend demo · Google sign-in connects later</span>
          </div>
        </section>
      </main>
      <footer className="access-footer">
        <span className="inline-brand">
          <InstitutionLogo /> SMVITM © 2026
        </span>
        <span>Built for the people who make a campus.</span>
        <span>
          <span className="access-status-dot" /> Local demo workspace
        </span>
      </footer>
    </div>
  );
}

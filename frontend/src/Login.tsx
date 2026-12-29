import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  LockKeyhole,
  UserRound,
  CheckCheck,
  GraduationCap,
  Mail,
  Moon,
  Pause,
  Play,
  ScanFace,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { Brand, InstitutionLogo } from './components';
import { auth, callbackURL } from './auth';
import type { useAccess } from './useAccess';

export default function Login({
  session,
  theme,
  toggleTheme,
}: {
  session: ReturnType<typeof useAccess>;
  theme: string;
  toggleTheme: () => void;
}) {
  const { access, refresh, logout, setAccess } = session;
  const [register, setRegister] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(access.kind === 'login' ? access.message || '' : '');
  const [motionPaused, setMotionPaused] = useState(false);
  const verify = access.kind === 'verify';
  const title = {
    'signout-failed': 'Sign-out incomplete',
    checking: 'Checking your session',
    login: register ? 'Create account' : 'Welcome back',
    profile: 'Complete your profile',
    pending: 'Awaiting HOD approval',
    disabled: 'Access restricted',
    verify: 'Verify your email',
    unavailable: 'Unable to connect',
    approved: 'Welcome',
  }[access.kind];
  async function run(task: () => Promise<void>, submittedEmail?: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (error) {
      const failure = error as { status?: number; code?: string; error?: { code?: string } };
      const code = failure.error?.code ?? failure.code;
      if (code === 'EMAIL_NOT_VERIFIED' || code === 'email_not_confirmed') {
        if (submittedEmail) {
          setAccess({ kind: 'verify', email: submittedEmail });
          return;
        }
      }
      if (failure.status === 429) setMessage('Too many attempts. Please wait and try again.');
      else if (verify) setMessage('Could not verify this email. Request a new code and try again.');
      else if (failure.status && failure.status < 500)
        setMessage(
          register
            ? 'Could not create this account. Check your details or sign in if already registered.'
            : 'Sign-in failed. Check your email and password and try again.',
        );
      else setMessage('Could not reach the sign-in service. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void run(
      async () => {
        const client = await auth();
        if (verify) {
          const otp = String(form.get('otp')).trim();
          const result = await client.$fetch('/email-otp/verify-email', {
            method: 'POST',
            body: { email: access.email, otp },
          });
          if (result.error) {
            setMessage('That code could not be verified. Try a new code.');
            return;
          }
          await refresh({
            kind: 'login',
            message: 'Email verified. Sign in to request college access.',
          });
          return;
        }
        const email = String(form.get('email')).trim();
        const password = String(form.get('password'));
        const name = String(form.get('name')).trim();
        if (register && !name) {
          setMessage('Enter your full name.');
          return;
        }
        const result = register
          ? await client.signUp.email({ email, password, name, callbackURL })
          : await client.signIn.email({ email, password, callbackURL });
        if (result.error) throw result.error;
        await refresh(
          register
            ? { kind: 'verify', email }
            : {
                kind: 'login',
                message: 'Could not start your session. Allow cookies and try again.',
              },
        );
      },
      String(form.get('email') || '').trim(),
    );
  }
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
                Presence, in focus<small>Student attendance</small>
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
            {title}
            <span>.</span>
          </h2>
          {access.kind === 'login' && (
            <>
              <p className="access-form-intro">
                {register
                  ? 'Use your college email to create your profile.'
                  : 'Sign in with your college-approved email.'}
              </p>
              <form onSubmit={submit} key={String(register)}>
                {register && (
                  <>
                    <label className="access-field" htmlFor="login-name">
                      Full name
                    </label>
                    <div className="access-email">
                      <UserRound size={18} />
                      <input
                        id="login-name"
                        name="name"
                        autoComplete="name"
                        maxLength={80}
                        required
                      />
                    </div>
                  </>
                )}
                <label className="access-field" htmlFor="login-email">
                  Email address
                </label>
                <div className="access-email">
                  <Mail size={18} />
                  <input
                    id="login-email"
                    type="email"
                    name="email"
                    autoComplete="username"
                    placeholder="you@example.com"
                    required
                  />
                </div>
                <label className="access-field" htmlFor="login-password">
                  Password
                </label>
                <div className="access-email">
                  <LockKeyhole size={18} />
                  <input
                    id="login-password"
                    type={show ? 'text' : 'password'}
                    name="password"
                    autoComplete={register ? 'new-password' : 'current-password'}
                    minLength={register ? 8 : undefined}
                    placeholder={register ? 'At least 8 characters' : 'Enter your password'}
                    required
                  />
                  <button
                    type="button"
                    className="access-show"
                    aria-label={show ? 'Hide password' : 'Show password'}
                    onClick={() => setShow(!show)}
                  >
                    {show ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <button disabled={busy} className="access-submit">
                  {busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}{' '}
                  <ArrowRight size={18} />
                </button>
              </form>
              <div className="access-divider">or</div>
              <button
                className="access-google"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await (
                      await auth()
                    ).signIn.social({ provider: 'google', callbackURL });
                    if (result.error)
                      setMessage('Could not start Google sign-in. Please try again.');
                  })
                }
              >
                <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.99.66-2.25 1.05-3.72 1.05-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84A11 11 0 0 0 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.16a11 11 0 0 0 0 9.88z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.37c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.55 10.55 0 0 0 12 1a11 11 0 0 0-9.84 6.06L5.84 9.9C6.71 7.3 9.14 5.37 12 5.37z"
                  />
                </svg>{' '}
                Continue with Google
              </button>
              <p className="access-switch">
                {register ? 'Already registered?' : 'First time here?'}{' '}
                <button
                  disabled={busy}
                  onClick={() => {
                    setRegister(!register);
                    setMessage('');
                    setShow(false);
                  }}
                >
                  {register ? 'Sign in' : 'Create account'}
                </button>
              </p>
            </>
          )}
          {verify && (
            <>
              <p className="access-form-intro">
                Check <b>{access.email}</b> for a verification code or link. If you used a link,
                sign in again.
              </p>
              <form onSubmit={submit}>
                <label className="access-field" htmlFor="otp">
                  Verification code
                </label>
                <div className="access-email">
                  <Mail size={18} />
                  <input
                    id="otp"
                    name="otp"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    required
                  />
                </div>
                <button disabled={busy} className="access-submit">
                  Verify email <ArrowRight size={18} />
                </button>
              </form>
              <p className="access-switch">
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const result = await (
                        await auth()
                      ).$fetch('/email-otp/send-verification-otp', {
                        method: 'POST',
                        body: { email: access.email, type: 'email-verification' },
                      });
                      setMessage(
                        result.error
                          ? 'Unable to send a code. Please try again later.'
                          : 'A new code was requested. Check your inbox.',
                      );
                    })
                  }
                >
                  Send a new code
                </button>
              </p>
            </>
          )}
          {access.kind === 'pending' && (
            <p className="access-form-intro" role="status">
              Your request for <b>{access.email}</b> is with the {access.department} department
              head. This page will open your dashboard automatically once approved. You only need
              approval once.
            </p>
          )}
          {access.kind === 'disabled' && (
            <p className="access-form-intro">
              Contact the college about access for <b>{access.email}</b>.
            </p>
          )}
          {access.kind === 'signout-failed' && (
            <>
              <p className="access-form-intro">
                Reconnect and retry sign-out before leaving this device.
              </p>
              <button className="access-submit" onClick={() => void logout()}>
                Retry sign-out <ArrowRight size={18} />
              </button>
            </>
          )}
          {access.kind === 'unavailable' && (
            <p className="access-form-intro">
              We couldn’t confirm your access. Check your connection and try again.
            </p>
          )}
          {(access.kind === 'unavailable' || access.kind === 'pending') && (
            <button
              className="access-submit"
              disabled={busy}
              onClick={() => void run(() => refresh())}
            >
              {busy ? 'Checking…' : access.kind === 'pending' ? 'Check approval' : 'Try again'}{' '}
              <ArrowRight size={18} />
            </button>
          )}
          {(verify || access.kind === 'pending' || access.kind === 'disabled') && (
            <p className="access-switch">
              <button disabled={busy} onClick={() => void logout()}>
                Back to sign in
              </button>
            </p>
          )}
          {message && (
            <p className="access-message" role="status">
              {message}
            </p>
          )}
          <div className="access-footnote">
            <ShieldCheck size={15} />
            Department approval required · Sessions last up to 24 hours
          </div>
        </section>
      </main>
      <footer className="access-footer">
        <span className="inline-brand">
          <InstitutionLogo /> SMVITM © 2026
        </span>
        <span>Built for the people who make a campus.</span>
        <span>
          <span className="access-status-dot" /> Campus access
        </span>
      </footer>
    </div>
  );
}

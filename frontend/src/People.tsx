import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, Search, RefreshCw, Database, LogOut, Sun, Moon } from 'lucide-react';
import { Brand, Panel, Modal, Empty, Badge } from './components';
import { collegeRequest } from './auth';
import './people.css';

export const labels = { student: 'Student', lecturer: 'Lecturer', handler: 'Database Handler' };
type Person = {
  email: string;
  name: string;
  role: keyof typeof labels;
  status: 'Active' | 'Invited' | 'Approval pending' | 'Removal pending';
};
export function usePeople() {
  const [rows, setRows] = useState<Person[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const load = useCallback(async () => {
    setState('loading');
    try {
      setRows(await collegeRequest('/people'));
      setState('ready');
    } catch {
      setRows([]);
      setState('failed');
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { rows, state, load };
}

export function HandlerHome({
  name,
  logout,
  toggleTheme,
  theme,
}: {
  name: string;
  logout: () => void;
  toggleTheme: () => void;
  theme: string;
}) {
  return (
    <div className="handler-home">
      <header>
        <Brand />
        <div className="directory-actions">
          <span>Welcome, {name}</span>
          <button className="icon-button" aria-label="Switch theme" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </button>
          <button className="button secondary" onClick={logout}>
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </header>
      <main>
        <PeopleView />
      </main>
    </div>
  );
}

export function PeopleView({ principal = false }: { principal?: boolean }) {
  const { rows, state, load } = usePeople();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const options = Object.entries(labels)
    .filter(([key]) => principal || key !== 'handler')
    .map(([key, label]) => (
      <option key={key} value={key}>
        {label}
      </option>
    ));
  const visible = rows.filter(
    (p) =>
      (!filter || p.role === filter) &&
      (p.name + ' ' + p.email).toLowerCase().includes(query.trim().toLowerCase()),
  );
  async function change(person: Omit<Person, 'status'>, action: 'add' | 'promote' | 'remove') {
    if (busy) return;
    if (
      action !== 'add' &&
      !window.confirm(
        action === 'remove'
          ? (principal ? 'Remove campus access for ' : 'Request removal of ') + person.email + '?'
          : 'Change ' + person.email + ' to Database Handler? This replaces their current role.',
      )
    )
      return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await collegeRequest('/people', { ...person, action });
      setOpen(false);
      setFilter('');
      setQuery('');
      setMessage(
        !principal
          ? 'Request sent to the Principal for approval.'
          : action === 'remove'
            ? 'Campus access removed.'
            : action === 'promote'
              ? 'Database Handler assigned.'
              : 'Member added. They can use this email to sign in.',
      );
      await load();
    } catch (e) {
      setError(
        e instanceof Error && e.message === '409'
          ? 'This email is already assigned or has changed. Refresh the directory.'
          : 'Could not save this change. Check your permissions and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void change(
      {
        name: String(form.get('name')).trim(),
        email: String(form.get('email')).trim(),
        role: form.get('role') as Person['role'],
      },
      'add',
    );
  }
  return (
    <section className="directory">
      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <Database size={14} /> {principal ? 'PRINCIPAL' : 'DATABASE HANDLER'}
          </div>
          <h1>People</h1>
          <p>
            {principal
              ? 'Manage campus access by verified email.'
              : 'The Principal reviews all additions and removals.'}
          </p>
        </div>
        <button
          className="button primary"
          disabled={busy}
          onClick={() => {
            setError('');
            setOpen(true);
          }}
        >
          <Plus size={17} />
          Add person
        </button>
      </div>
      <Panel
        title="Campus directory"
        subtitle={state === 'ready' ? rows.length + ' members' : ''}
        action={
          <button
            className="button secondary compact"
            disabled={busy || state === 'loading'}
            onClick={() => {
              setError('');
              void load();
            }}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        }
      >
        <div className="table-toolbar">
          <div className="input-icon">
            <Search size={17} />
            <input
              aria-label="Search people"
              placeholder="Search by name or email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by role"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All roles</option>
            {options}
          </select>
        </div>
        {!open && error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {message && <p role="status">{message}</p>}
        {state !== 'ready' ? (
          <p role="status">
            {state === 'loading' ? 'Loading directory…' : 'Directory unavailable. Please refresh.'}
          </p>
        ) : !visible.length ? (
          <Empty
            title={rows.length ? 'No matches' : 'No people added yet'}
            text={
              rows.length
                ? 'Try another search.'
                : principal
                  ? 'Add a person to grant access on their first verified sign-in.'
                  : 'Submit a new member for Principal approval.'
            }
          />
        ) : (
          visible.map((p) => (
            <div className="directory-row" key={p.email}>
              <div>
                <strong>{p.name}</strong>
                <div className="muted">{p.email}</div>
              </div>
              <span>{labels[p.role]}</span>
              <Badge tone={p.status === 'Active' ? 'green' : 'amber'}>{p.status}</Badge>
              {p.status.endsWith('pending') ? (
                <small>Awaiting Principal review</small>
              ) : (
                <div className="directory-actions">
                  {principal && p.role !== 'handler' && (
                    <button
                      className="button secondary compact"
                      disabled={busy}
                      onClick={() => void change(p, 'promote')}
                    >
                      Make Database Handler
                    </button>
                  )}
                  <button
                    className="button secondary compact"
                    disabled={busy}
                    onClick={() => void change(p, 'remove')}
                  >
                    {principal ? 'Remove' : 'Request removal'}
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </Panel>
      {open && (
        <Modal
          title="Add person"
          onClose={() => {
            if (!busy) {
              setOpen(false);
              setError('');
            }
          }}
        >
          <form className="directory-form" onSubmit={add}>
            <label className="form-field">
              Full name
              <input name="name" required maxLength={100} pattern=".*\S.*" autoComplete="off" />
            </label>
            <label className="form-field">
              Email address
              <input
                name="email"
                type="email"
                required
                maxLength={254}
                pattern=".+@.+[.].+"
                autoComplete="off"
              />
            </label>
            <label className="form-field">
              Role<select name="role">{options}</select>
            </label>
            <p className="muted">
              {principal
                ? 'Use this email to register or sign in with Google.'
                : 'Access starts only after the Principal approves this role and the email is verified.'}
            </p>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="modal-actions">
              <button
                className="button secondary"
                type="button"
                disabled={busy}
                onClick={() => {
                  setOpen(false);
                  setError('');
                }}
              >
                Cancel
              </button>
              <button className="button primary" disabled={busy}>
                {busy ? 'Saving…' : principal ? 'Add person' : 'Send for approval'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

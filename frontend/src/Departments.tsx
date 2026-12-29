import { useState, useEffect } from 'react';
import { collegeRequest, type Access } from './auth';
import { InstitutionLogo } from './components';
import './departments.css';

const departmentLabels: Record<string, string> = {
  'COMPUTER SCIENCE': 'Computer Science',
  EC: 'Electronics and Communication (EC)',
  MECHANICAL: 'Mechanical',
  CIVIL: 'Civil',
};
type Setup = Extract<Access, { kind: 'profile' }>;
export function SetupProfile({
  info,
  refresh,
  logout,
}: {
  info: Setup;
  refresh: () => Promise<void>;
  logout: () => void;
}) {
  const [role, setRole] = useState(info.assignedRole || 'student');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <main className="dept-setup">
      <section className="dept-panel">
        <header>
          <InstitutionLogo />
          <div>
            <small>SMVITM / First sign-in</small>
            <h1>Complete your profile</h1>
          </div>
        </header>
        <p>{info.email}</p>
        <p>
          {info.appointed
            ? 'Your department has been assigned by the principal.'
            : 'Your department head will review your details before you can enter the dashboard.'}
        </p>
        <form
          className="dept-grid"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setBusy(true);
            setError('');
            try {
              await collegeRequest('/apply', {
                phone: '',
                designation: '',
                section: '',
                semester: '',
                ...Object.fromEntries(form),
                role,
                department: info.department || form.get('department'),
              });
              await refresh();
            } catch (err) {
              setError(
                String(err).includes('409')
                  ? 'Check your ID and department. This ID may already be registered.'
                  : 'Unable to save. Check all required fields and try again.',
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Full name
            <input name="name" required maxLength={60} defaultValue={info.name} />
          </label>
          <label>
            Role
            <select
              value={role}
              disabled={!!info.assignedRole}
              onChange={(e) => setRole(e.target.value)}
            >
              <option value="student">Student</option>
              <option value="lecturer">Lecturer</option>
            </select>
          </label>
          <label>
            Department
            <select
              name="department"
              required
              disabled={!!info.department}
              defaultValue={info.department || ''}
            >
              <option value="" disabled>
                Select department
              </option>
              {info.departments.map((x) => (
                <option key={x} value={x}>
                  {departmentLabels[x] ?? x}
                </option>
              ))}
            </select>
          </label>
          <label>
            {role === 'student' ? 'USN' : 'Faculty ID'}
            <input key={role} name="code" required minLength={2} maxLength={100} />
          </label>
          {role === 'student' ? (
            <>
              <label>
                Semester
                <select name="semester" defaultValue="" required>
                  <option value="" disabled>
                    Select semester
                  </option>
                  {Array.from({ length: 8 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      Semester {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Section
                <input required maxLength={5} name="section" />
              </label>
            </>
          ) : (
            <label>
              Designation
              <input name="designation" required maxLength={100} />
            </label>
          )}
          <label>
            Phone (optional)
            <input name="phone" type="tel" maxLength={20} />
          </label>
          <div className="dept-wide">
            {!info.departments.length && (
              <p role="status">
                No departments are available. Refresh the page or contact the principal.
              </p>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="button primary" disabled={busy || !info.departments.length}>
              {busy ? 'Saving...' : info.appointed ? 'Save profile' : 'Submit to department HOD'}
            </button>
            <button className="button secondary" type="button" onClick={logout}>
              Sign out
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

type Staff = { id: string; name: string; email: string; department: string | null };
type Directory = { departments: { name: string; hod: string | null }[]; staff: Staff[] };
export function Departments() {
  const [data, setData] = useState<Directory>({ staff: [], departments: [] });
  const [dept, setDept] = useState('');
  const [person, setPerson] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      setData(await collegeRequest('/departments'));
    } catch {
      setMsg('Unable to load department heads.');
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function assign(department: string, lecturer: string | null) {
    if (
      !confirm(
        lecturer
          ? 'Assign this lecturer as HOD of ' + department + '?'
          : 'Remove the HOD of ' + department + '? New requests will wait for a replacement.',
      )
    )
      return;
    setBusy(true);
    try {
      await collegeRequest('/departments', { department, lecturer });
      setPerson('');
      setDept('');
      setMsg('Department updated.');
      await load();
    } catch {
      setMsg('Could not update the HOD. Check the lecturer and department.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="dept-panel">
      <h2>Department heads</h2>
      <p>
        Select a department. Choose an existing lecturer to review new profiles for that department.
      </p>
      <form
        className="dept-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void assign(dept.trim(), person);
        }}
      >
        <label>
          Department
          <select
            required
            value={dept}
            onChange={(e) => {
              setDept(e.target.value);
              setPerson('');
            }}
          >
            <option value="">Choose department</option>
            {data.departments.map((d) => (
              <option key={d.name} value={d.name}>
                {departmentLabels[d.name] ?? d.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Lecturer
          <select value={person} required onChange={(e) => setPerson(e.target.value)}>
            <option value="">Choose lecturer</option>
            {data.staff
              .filter((u) => !u.department || u.department === dept.trim())
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.email})
                </option>
              ))}
          </select>
        </label>
        <button className="button primary" disabled={busy || !dept.trim()}>
          Assign HOD
        </button>
        <button type="button" className="button secondary" onClick={load}>
          Refresh lecturers
        </button>
      </form>
      <p role="status">{msg}</p>
      {data.departments.map((d) => (
        <div key={d.name} className="dept-row">
          <b>{d.name}</b>
          <span>{data.staff.find((u) => u.id === d.hod)?.name || 'No HOD assigned'}</span>
          {d.hod && (
            <button
              disabled={busy}
              className="button secondary"
              onClick={() => assign(d.name, null)}
            >
              Remove HOD
            </button>
          )}
        </div>
      ))}
    </section>
  );
}
type Entry = { id: string; email: string; version: string; application: Record<string, string> };
export function Inbox({ department }: { department: string }) {
  const [rows, setRows] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  async function load() {
    try {
      setRows(await collegeRequest('/hod/requests'));
    } catch {
      setRows([]);
      setMsg('Unable to load requests. Check your HOD assignment.');
    }
  }
  useEffect(() => {
    void load();
  }, [department]);
  async function decide(r: Entry, approve: boolean) {
    if (!confirm((approve ? 'Approve ' : 'Return for correction: ') + r.email + '?')) return;
    setBusy(true);
    try {
      await collegeRequest('/hod/requests/' + r.id, { approve, version: r.version });
      setMsg(approve ? 'Access approved.' : 'Profile returned for correction.');
    } catch {
      setMsg('Could not save. Check for a changed request or duplicate ID.');
    } finally {
      await load();
      setBusy(false);
    }
  }
  return (
    <section className="dept-panel">
      <h2>{department} HOD · Profile requests</h2>
      <p>Check each person’s email, role and ID before approving access.</p>
      <button className="button secondary" onClick={load}>
        Refresh requests
      </button>
      <p role="status">{msg || (!rows.length ? 'No pending profiles.' : '')}</p>
      {rows.map((r) => {
        const a = r.application;
        return (
          <div className="dept-row" key={r.id}>
            <div>
              <b>
                {a.name} · {a.role}
              </b>
              <p>{r.email}</p>
              {a.code} · {a.designation || 'Semester ' + a.semester + ' / ' + a.section}
            </div>
            <button disabled={busy} className="button primary" onClick={() => decide(r, true)}>
              Approve
            </button>
            <button disabled={busy} className="button secondary" onClick={() => decide(r, false)}>
              Return for correction
            </button>
          </div>
        );
      })}
    </section>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { collegeRequest } from './auth';
import { duties, type Store } from './domain';
import { useCampus } from './context';

export function useAcademic(toast: (message: string) => void) {
  const [store, setStore] = useState<Store>();
  const [error, setError] = useState(false);
  const ticket = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++ticket.current;
    try {
      const data = await collegeRequest('/academic');
      if (id !== ticket.current) return;
      duties.splice(0, duties.length, ...data.duties);
      setStore(data);
      setError(false);
    } catch {
      if (id === ticket.current) setError(true);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 20000);
    return () => {
      clearInterval(timer);
      ticket.current++;
    };
  }, [refresh]);
  async function commit(path: string, body: unknown) {
    try {
      await collegeRequest('/academic' + path, body);
    } catch (e) {
      const status = e instanceof Error ? e.message : '';
      toast(
        status === '409'
          ? 'Conflict. Check existing records, enrollment and timetable.'
          : status === '403'
            ? 'Your account cannot perform this action.'
            : 'Unable to save. Check the details and connection.',
      );
      await refresh();
      return false;
    }
    await refresh();
    return true;
  }
  return { store, refresh, commit, error };
}

export function ClassEditor() {
  const { store, commit, toast } = useCampus();
  const [faculty, setFaculty] = useState('');
  const department = store.users.find((u) => u.id === faculty)?.department;
  const options = (role: string) =>
    store.users
      .filter(
        (u) =>
          u.active &&
          u.role === role &&
          u.department &&
          (role === 'lecturer' || u.department === department),
      )
      .map((u) => (
        <option key={u.id} value={u.id}>
          {u.department} / {u.name} {u.code || u.email}
        </option>
      ));
  return (
    <details className="panel" style={{ padding: 20, marginBottom: 20 }}>
      <summary>Manage classes and student enrollment</summary>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          if (
            await commit('/classes', {
              ...Object.fromEntries(data.entries()),
              days: data.getAll('days').map(Number),
              students: data.getAll('students'),
            })
          ) {
            form.reset();
            setFaculty('');
            toast('Class scheduled.');
          }
        }}
      >
        <label className="form-field">
          Subject
          <input name="title" required />
        </label>
        <label className="form-field">
          Subject code
          <input name="code" required />
        </label>
        <label className="form-field">
          Room
          <input name="room" required />
        </label>
        <label className="form-field">
          Type
          <select name="kind">
            <option>Lecture</option>
            <option>Laboratory</option>
          </select>
        </label>
        <label className="form-field">
          Lecturer
          <select
            name="facultyId"
            required
            value={faculty}
            onChange={(e) => setFaculty(e.target.value)}
          >
            <option value="">Select lecturer</option>
            {options('lecturer')}
          </select>
        </label>
        <label className="form-field">
          Students (Ctrl to select multiple)
          <select key={faculty} name="students" multiple required style={{ height: 130 }}>
            {options('student')}
          </select>
        </label>
        <label className="form-field">
          Start
          <input name="time" type="time" required />
        </label>
        <label className="form-field">
          End
          <input name="end" type="time" required />
        </label>
        <fieldset>
          <legend>Repeats on</legend>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
            <label key={i}>
              <input type="checkbox" name="days" value={i} />
              {d}{' '}
            </label>
          ))}
        </fieldset>
        <button className="button primary">Schedule class</button>
      </form>
      {duties.map((d) => (
        <p key={d.id}>
          {d.code} {d.title} {d.time} ({d.students?.length} students){' '}
          <button
            className="button secondary"
            onClick={() => {
              if (confirm('Archive this class and keep its attendance history?'))
                void commit('/classes/' + d.id + '/archive', {});
            }}
          >
            Archive
          </button>
        </p>
      ))}
    </details>
  );
}

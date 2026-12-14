import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { collegeRequest } from './auth';
import { Panel } from './components';
import { useCampus } from './context';

type Request = {
  id: string;
  email: string;
  name: string;
  action?: 'add' | 'remove';
  role?: 'student' | 'lecturer';
  submittedBy?: string;
};
export default function AccessRequests({ onChange }: { onChange: () => void }) {
  const { toast } = useCampus();
  const [rows, setRows] = useState<Request[]>([]);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    try {
      const data = await collegeRequest('/access-requests');
      if (seq.current === id) {
        setRows(data);
        setError('');
      }
    } catch {
      if (seq.current === id) {
        setRows([]);
        setError('Could not load requests. Refresh to try again.');
      }
    } finally {
      if (seq.current === id) setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    return () => {
      seq.current++;
      clearInterval(timer);
    };
  }, [load]);

  async function decide(row: Request, role: string) {
    const deny = role === 'deny';
    if (
      !window.confirm(
        row.action
          ? (deny ? 'Reject ' : 'Approve ') +
              (row.action === 'remove' ? 'removal of ' : 'addition of ') +
              row.email +
              '?'
          : (deny ? 'Deny access to ' + row.email : 'Approve ' + row.email + ' as ' + role) + '?',
      )
    )
      return;
    setWorking(true);
    try {
      if (row.action) await collegeRequest('/role-requests/' + row.id, { approve: !deny });
      else await collegeRequest('/access-requests/' + row.id, { email: row.email, role });
      onChange();
      toast(
        row.action
          ? deny
            ? 'Request rejected. Access unchanged.'
            : row.action === 'remove'
              ? 'Campus access removed.'
              : 'Member approved.'
          : deny
            ? 'Access denied.'
            : 'College access approved.',
      );
    } catch {
      toast('Could not confirm this change. Review the refreshed list.');
    } finally {
      await load();
      setWorking(false);
    }
  }
  return (
    <Panel
      className="approval-panel"
      title="College access requests"
      subtitle="Verify each email against college records. Approval carries over to future sign-ins."
      action={
        <button
          className="button secondary compact"
          aria-label="Refresh access requests"
          disabled={loading || working}
          onClick={() => void load()}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      }
    >
      {error ? (
        <p role="alert">{error}</p>
      ) : rows.length === 0 ? (
        <p className="muted" role="status">
          {loading ? 'Checking for requests…' : 'No accounts waiting for approval.'}
        </p>
      ) : (
        rows.map((row) => (
          <form
            className="approval-row"
            key={row.id + row.email}
            onSubmit={(e) => {
              e.preventDefault();
              void decide(row, String(new FormData(e.currentTarget).get('role')));
            }}
          >
            <div>
              {row.action && (
                <div>
                  <strong>
                    {row.action === 'remove' ? 'Remove' : 'Add'}{' '}
                    {row.role === 'student' ? 'Student' : 'Lecturer'}
                  </strong>
                  <p>Requested by {row.submittedBy}</p>
                </div>
              )}
              <b>{row.name}</b>
              <div className="muted">{row.email}</div>
            </div>
            {!row.action && (
              <select name="role" aria-label={'Role for ' + row.email} disabled={working}>
                <option value="student">Student</option>
                <option value="lecturer">Lecturer</option>
                <option value="handler">Database Handler</option>
              </select>
            )}
            <button className="button primary compact" disabled={working}>
              <ShieldCheck size={16} /> Approve
            </button>
            <button
              type="button"
              className="button secondary compact"
              disabled={working}
              onClick={() => void decide(row, 'deny')}
            >
              {row.action ? 'Reject' : 'Deny'}
            </button>
          </form>
        ))
      )}
    </Panel>
  );
}

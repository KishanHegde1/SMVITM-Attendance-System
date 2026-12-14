import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Plus,
  UserRound,
  X,
} from 'lucide-react';
import { Empty, Modal, Panel, Status } from './components';
import { useCampus } from './context';
import {
  alternateConflict,
  approvalError,
  dateLabel,
  datesBetween,
  duties,
  today,
  uid,
  validateRequest,
  type LeaveRequest,
  type Notice,
} from './domain';
import { Heading } from './Views';

export default function RequestsView() {
  const { store, user, setStore, toast } = useCampus();
  const isAdmin = user.role === 'admin';
  const [tab, setTab] = useState<'mine' | 'coverage'>('mine');
  const [filter, setFilter] = useState('All statuses');
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [decision, setDecision] = useState('');
  const blank = (): LeaveRequest => ({
    id: uid(),
    userId: user.id,
    type: 'Leave',
    start: today(),
    end: today(),
    reason: '',
    alternateId:
      store.users.find((u) => u.role === 'lecturer' && u.id !== user.id && u.active)?.id || '',
    alternateStatus: 'Pending',
    status: 'Pending',
  });
  const [draft, setDraft] = useState<LeaveRequest>(blank);
  const selected = store.requests.find((r) => r.id === selectedId);
  const visible = store.requests.filter(
    (r) =>
      (isAdmin || (tab === 'mine' ? r.userId === user.id : r.alternateId === user.id)) &&
      (filter === 'All statuses' || r.status === filter),
  );
  const coverageCount = store.requests.filter(
    (r) => r.alternateId === user.id && r.alternateStatus === 'Pending' && r.status === 'Pending',
  ).length;
  const name = (id: string) => store.users.find((u) => u.id === id)?.name || 'Former member';
  function noticesFor(request: LeaveRequest, title: string, text: string): Notice[] {
    const ids = new Set([
      request.userId,
      request.alternateId,
      ...store.users.filter((u) => u.role === 'admin' && u.active).map((u) => u.id),
    ]);
    return [...ids]
      .filter((id) => id !== user.id)
      .map((id) => ({
        id: uid(),
        userId: id,
        title,
        text,
        date: new Date().toISOString(),
        read: false,
        page: 'requests',
      }));
  }
  function create(e: FormEvent) {
    e.preventDefault();
    const issue = validateRequest(draft, store);
    if (issue) {
      setError(issue);
      return;
    }
    setStore((s) => ({
      ...s,
      requests: [{ ...draft, reason: draft.reason.trim() }, ...s.requests],
      notices: [
        ...noticesFor(
          draft,
          'A new request needs attention',
          `${user.name} requested ${draft.type.toLowerCase()} for ${dateLabel(draft.start)}. Alternate acceptance is needed first.`,
        ),
        ...s.notices,
      ],
      audit: [
        {
          id: uid(),
          actor: user.id,
          action: 'Request submitted',
          detail: `${draft.id}: ${draft.type}, ${draft.start} to ${draft.end}. Alternate: ${name(draft.alternateId)}.`,
          date: new Date().toISOString(),
        },
        ...s.audit,
      ],
    }));
    setCreating(false);
    toast('Request sent to your alternate for acceptance.');
  }
  function transition(action: 'accept' | 'decline' | 'approve' | 'reject' | 'return' | 'cancel') {
    if (!selected || selected.status !== 'Pending') return;
    if (
      ['accept', 'decline'].includes(action) &&
      (selected.alternateId !== user.id || selected.alternateStatus !== 'Pending')
    )
      return;
    if (['approve', 'reject', 'return'].includes(action) && !isAdmin) return;
    if (action === 'cancel' && selected.userId !== user.id) return;
    const issue =
      action === 'approve'
        ? approvalError(selected, store)
        : action === 'accept'
          ? alternateConflict(selected, store)
          : null;
    if (issue) {
      setError(issue);
      return;
    }
    if (['reject', 'return', 'decline'].includes(action) && decision.trim().length < 10) {
      setError('Add a reason of at least 10 characters so everyone has the context.');
      return;
    }
    const changed: LeaveRequest = { ...selected };
    if (action === 'accept') changed.alternateStatus = 'Accepted';
    if (action === 'decline') {
      changed.alternateStatus = 'Declined';
      changed.status = 'Returned';
    }
    if (action === 'approve') changed.status = 'Approved';
    if (action === 'reject') changed.status = 'Rejected';
    if (action === 'return') changed.status = 'Returned';
    if (action === 'cancel') changed.status = 'Cancelled';
    changed.decision =
      decision.trim() ||
      (action === 'approve'
        ? 'Approved after alternate availability and workload recheck.'
        : action === 'accept'
          ? 'Alternate accepted the assigned teaching coverage.'
          : 'Cancelled by the requester.');
    const detail = `${name(selected.userId)} · ${dateLabel(selected.start)} · ${action === 'accept' ? 'Alternate accepted; awaiting principal review.' : `${changed.status}.`} ${changed.decision}`;
    setStore((s) => ({
      ...s,
      requests: s.requests.map((r) => (r.id === selected.id ? changed : r)),
      notices: [...noticesFor(changed, 'Request status updated', detail), ...s.notices],
      audit: [
        {
          id: uid(),
          actor: user.id,
          action: `Request ${action === 'accept' ? 'coverage accepted' : action === 'decline' ? 'coverage declined' : changed.status.toLowerCase()}`,
          detail: `${changed.id}: ${selected.status} → ${changed.status}; alternate ${selected.alternateStatus} → ${changed.alternateStatus}. ${changed.decision}`,
          date: new Date().toISOString(),
        },
        ...s.audit,
      ],
    }));
    setSelectedId(null);
    toast(
      action === 'accept'
        ? 'Coverage accepted. The principal can now review the request.'
        : `Request ${changed.status.toLowerCase()}. Everyone involved has been notified.`,
    );
  }
  const affected = datesBetween(draft.start, draft.end).flatMap((date) =>
    duties
      .filter(
        (d) =>
          d.facultyId === user.id &&
          d.days.includes(new Date(`${date}T12:00:00`).getDay()) &&
          ['Lecture', 'Laboratory'].includes(d.kind),
      )
      .map((d) => ({ ...d, date })),
  );
  const conflict =
    draft.start && draft.end && draft.end >= draft.start ? alternateConflict(draft, store) : null;
  return (
    <>
      <Heading
        eyebrow="ROOM FOR WHAT MATTERS"
        title={isAdmin ? 'Leave & approvals' : 'Leave & academic duties'}
        text={
          isAdmin
            ? 'Review coverage, resolve requests, and keep your department moving.'
            : 'Plan time away with confidence. Keep your classes covered.'
        }
      >
        {!isAdmin && (
          <button
            className="button primary"
            onClick={() => {
              setDraft(blank());
              setError('');
              setCreating(true);
            }}
          >
            <Plus size={17} />
            New request
          </button>
        )}
      </Heading>
      <div className="workflow-strip">
        <div>
          <span>1</span>
          <b>Submit request</b>
          <small>Dates, reason & alternate</small>
        </div>
        <ArrowRight size={18} />
        <div>
          <span>2</span>
          <b>Alternate accepts</b>
          <small>Timetable & workload checked</small>
        </div>
        <ArrowRight size={18} />
        <div>
          <span>3</span>
          <b>Admin reviews</b>
          <small>Final approval & notification</small>
        </div>
      </div>
      <Panel
        title={isAdmin ? 'Department requests' : 'Your requests & assignments'}
        subtitle="Transparent decisions. Fewer loose ends."
      >
        <div className="table-toolbar">
          {!isAdmin ? (
            <div className="tabs">
              <button className={tab === 'mine' ? 'selected' : ''} onClick={() => setTab('mine')}>
                My requests
              </button>
              <button
                className={tab === 'coverage' ? 'selected' : ''}
                onClick={() => setTab('coverage')}
              >
                Alternate assignments {coverageCount > 0 && <span>{coverageCount}</span>}
              </button>
            </div>
          ) : (
            <span className="muted">{visible.length} requests</span>
          )}
          <select
            aria-label="Filter request status"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {['All statuses', 'Pending', 'Approved', 'Rejected', 'Returned', 'Cancelled'].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </select>
        </div>
        {visible.length ? (
          <div className="request-list">
            {visible.map((r) => (
              <button
                className="request-card"
                key={r.id}
                onClick={() => {
                  setSelectedId(r.id);
                  setError('');
                  setDecision('');
                }}
              >
                <span className="stat-icon mint">
                  <CalendarDays size={22} />
                </span>
                <div className="request-main">
                  <div className="request-title">
                    <h3>{r.type}</h3>
                    <Status value={r.status} />
                  </div>
                  <p>
                    {dateLabel(r.start)}
                    {r.end !== r.start ? ` – ${dateLabel(r.end)}` : ''}
                    <span>·</span>
                    {name(r.userId)}
                  </p>
                  <small>
                    Alternate: {name(r.alternateId)} · {r.alternateStatus}
                  </small>
                </div>
                <ArrowRight size={19} />
              </button>
            ))}
          </div>
        ) : (
          <Empty
            title={tab === 'coverage' ? 'No assignments waiting' : 'A clear slate'}
            text={
              isAdmin
                ? 'New lecturer requests will appear here for review.'
                : tab === 'coverage'
                  ? 'When a colleague nominates you, you can accept or decline here.'
                  : 'Create a leave, on-duty, permission, or official-visit request to get started.'
            }
          />
        )}
      </Panel>
      <div className="info-note">
        <CheckCircle2 size={20} />
        <p>
          Approval requires accepted alternate coverage and a fresh conflict check. Returned
          requests can be corrected by creating a new request. Every decision is saved in the audit
          trail.
        </p>
      </div>
      {creating && (
        <Modal title="Create a request" onClose={() => setCreating(false)}>
          <form onSubmit={create}>
            <div className="form-grid">
              <label className="form-field full-width">
                Request type
                <select
                  value={draft.type}
                  onChange={(e) => setDraft({ ...draft, type: e.target.value })}
                >
                  {['Leave', 'On duty', 'Permission', 'Official visit'].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                From
                <input
                  required
                  type="date"
                  min={today()}
                  value={draft.start}
                  onInput={(e) => {
                    setDraft({
                      ...draft,
                      start: e.currentTarget.value,
                      end: draft.end < e.currentTarget.value ? e.currentTarget.value : draft.end,
                    });
                    setError('');
                  }}
                />
              </label>
              <label className="form-field">
                To
                <input
                  required
                  type="date"
                  min={draft.start || today()}
                  value={draft.end}
                  onInput={(e) => {
                    setDraft({ ...draft, end: e.currentTarget.value });
                    setError('');
                  }}
                />
              </label>
              <label className="form-field full-width">
                Reason
                <textarea
                  required
                  minLength={10}
                  maxLength={500}
                  placeholder="Give your alternate and principal a little context…"
                  value={draft.reason}
                  onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
                />
              </label>
              <label className="form-field full-width">
                Proposed alternate
                <select
                  required
                  value={draft.alternateId}
                  onChange={(e) => {
                    setDraft({ ...draft, alternateId: e.target.value });
                    setError('');
                  }}
                >
                  <option value="" disabled>
                    Select a lecturer
                  </option>
                  {store.users
                    .filter((u) => u.role === 'lecturer' && u.id !== user.id && u.active)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <div className={`availability-note ${conflict ? 'has-conflict' : ''}`}>
              {conflict ? <X size={17} /> : <Check size={17} />}
              <span>{conflict || 'No timetable or approved-absence conflicts found.'}</span>
            </div>
            <div className="affected-duties">
              <h3>{affected.length} teaching sessions affected</h3>
              {affected.slice(0, 5).map((d) => (
                <p key={`${d.date}-${d.id}`}>
                  <span>
                    {dateLabel(d.date)} · {d.time}
                  </span>
                  {d.title}
                </p>
              ))}
              {affected.length > 5 && <small>+ {affected.length - 5} more sessions</small>}
              <small>
                Demo requests cover full days, up to 31 days. Alternate consent is required.
              </small>
            </div>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions">
              <button type="button" className="button secondary" onClick={() => setCreating(false)}>
                Cancel
              </button>
              <button className="button primary">
                Submit request
                <ArrowRight size={16} />
              </button>
            </div>
          </form>
        </Modal>
      )}
      {selected && (
        <Modal title="Request details" onClose={() => setSelectedId(null)}>
          <div className="request-detail-header">
            <div>
              <h3>
                {selected.type} · {name(selected.userId)}
              </h3>
              <p>
                {dateLabel(selected.start)} – {dateLabel(selected.end)}
              </p>
            </div>
            <Status value={selected.status} />
          </div>
          <div className="detail-block">
            <span className="small-label">REASON</span>
            <p>{selected.reason}</p>
          </div>
          <div className="alternate-detail">
            <span className="stat-icon blue">
              <UserRound size={22} />
            </span>
            <div>
              <small>PROPOSED ALTERNATE</small>
              <b>{name(selected.alternateId)}</b>
            </div>
            <Status value={selected.alternateStatus} />
          </div>
          {selected.decision && (
            <div className="detail-block">
              <span className="small-label">LATEST DECISION NOTE</span>
              <p>{selected.decision}</p>
            </div>
          )}
          {selected.status === 'Pending' && (
            <>
              <div className="info-note compact-note">
                <Clock3 size={17} />
                <p>
                  {selected.alternateStatus === 'Accepted'
                    ? 'Alternate accepted. Ready for principal review and a final availability check.'
                    : 'Awaiting alternate acceptance before principal approval.'}
                </p>
              </div>
              {(isAdmin || selected.alternateId === user.id) && (
                <label className="form-field">
                  Decision note
                  <textarea
                    value={decision}
                    onChange={(e) => {
                      setDecision(e.target.value);
                      setError('');
                    }}
                    maxLength={500}
                    placeholder="Required for a decline, rejection, or return (10+ characters)."
                  />
                </label>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="modal-actions wrap">
                {selected.userId === user.id && (
                  <button className="button danger" onClick={() => transition('cancel')}>
                    Cancel request
                  </button>
                )}
                {selected.alternateId === user.id && selected.alternateStatus === 'Pending' && (
                  <>
                    <button className="button secondary" onClick={() => transition('decline')}>
                      Decline
                    </button>
                    <button className="button primary" onClick={() => transition('accept')}>
                      <Check size={16} />
                      Accept coverage
                    </button>
                  </>
                )}
                {isAdmin && (
                  <>
                    <button className="button danger" onClick={() => transition('reject')}>
                      Reject
                    </button>
                    <button className="button secondary" onClick={() => transition('return')}>
                      Return for correction
                    </button>
                    <button
                      className="button primary"
                      disabled={selected.alternateStatus !== 'Accepted'}
                      onClick={() => transition('approve')}
                    >
                      <Check size={16} />
                      Approve
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}

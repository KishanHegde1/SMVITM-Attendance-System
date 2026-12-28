export type Role = 'student' | 'lecturer' | 'admin';
export type Page =
  | 'dashboard'
  | 'attendance'
  | 'register-face'
  | 'scanner'
  | 'schedule'
  | 'requests'
  | 'reports'
  | 'people'
  | 'notifications'
  | 'profile';
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  department: string;
  code: string;
  phone: string;
  designation: string;
  semester: string;
  section: string;
  active: boolean;
}
export interface Duty {
  students?: string[];
  substitute?: string | null;
  id: string;
  title: string;
  code: string;
  kind: 'Lecture' | 'Laboratory' | 'Meeting' | 'Happy Hour' | 'Administration';
  time: string;
  end: string;
  room: string;
  facultyId: string;
  days: number[];
}
export interface Attendance {
  classId?: string;
  method?: 'face' | 'manual';
  id: string;
  userId: string;
  date: string;
  time: string;
  checkout?: string;
  status: 'Present' | 'Late' | 'Absent' | 'On duty' | 'Review pending';
  activity: string;
}
export interface LeaveRequest {
  id: string;
  userId: string;
  type: string;
  start: string;
  end: string;
  reason: string;
  alternateId: string;
  alternateStatus: 'Pending' | 'Accepted' | 'Declined';
  status: 'Pending' | 'Approved' | 'Rejected' | 'Cancelled' | 'Returned';
  decision?: string;
}
export interface Notice {
  id: string;
  userId: string;
  title: string;
  text: string;
  date: string;
  read: boolean;
  page: Page;
}
export interface Audit {
  id: string;
  actor: string;
  action: string;
  detail: string;
  date: string;
}
export interface Store {
  version: 1;
  templates?: string[];
  generalCount?: number | null;
  demoRevision?: number;
  users: User[];
  attendance: Attendance[];
  requests: LeaveRequest[];
  notices: Notice[];
  audit: Audit[];
}

export const roleLabels: Record<Role, string> = {
  student: 'Student',
  lecturer: 'Lecturer',
  admin: 'Principal',
};
export const permissions: Record<Role, Page[]> = {
  student: ['dashboard', 'register-face', 'attendance', 'schedule', 'notifications', 'profile'],
  lecturer: [
    'dashboard',
    'attendance',
    'scanner',
    'schedule',
    'requests',
    'reports',
    'notifications',
    'profile',
  ],
  admin: [
    'dashboard',
    'attendance',
    'schedule',
    'requests',
    'reports',
    'people',
    'notifications',
    'profile',
  ],
};
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export const timeNow = () =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date());
export const dateLabel = (date: string, options?: Intl.DateTimeFormatOptions) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(
    'en-IN',
    options || { day: 'numeric', month: 'short', year: 'numeric' },
  );
export const uid = () => crypto.randomUUID();
export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
export const overlaps = (a: string, b: string, c: string, d: string) => a <= d && c <= b;

export const duties: Duty[] = [
  {
    id: 'd1',
    title: 'Machine Learning',
    code: 'BAD501',
    kind: 'Lecture',
    time: '09:00',
    end: '10:00',
    room: 'Room A-204',
    facultyId: 'lecturer',
    days: [1, 3, 5],
  },
  {
    id: 'd2',
    title: 'Data Structures & Algorithms',
    code: 'BCS503',
    kind: 'Lecture',
    time: '10:15',
    end: '11:15',
    room: 'Room A-204',
    facultyId: 'alternate',
    days: [1, 2, 3, 4, 5],
  },
  {
    id: 'd3',
    title: 'Artificial Intelligence Lab',
    code: 'BADL504',
    kind: 'Laboratory',
    time: '11:30',
    end: '13:00',
    room: 'AI Lab · Block B',
    facultyId: 'lecturer',
    days: [1, 4],
  },
  {
    id: 'd4',
    title: 'Database Management',
    code: 'BCS502',
    kind: 'Lecture',
    time: '14:00',
    end: '15:00',
    room: 'Room A-204',
    facultyId: 'alternate',
    days: [1, 3, 5],
  },
  {
    id: 'd5',
    title: 'Mentoring & Happy Hour',
    code: 'MENTOR',
    kind: 'Happy Hour',
    time: '15:15',
    end: '16:00',
    room: 'Seminar Hall',
    facultyId: 'lecturer',
    days: [1, 5],
  },
  {
    id: 'd6',
    title: 'Department review',
    code: 'DEPT',
    kind: 'Meeting',
    time: '09:00',
    end: '10:00',
    room: 'Faculty room',
    facultyId: 'alternate',
    days: [5],
  },
  {
    id: 'd7',
    title: 'Academic planning',
    code: 'ADMIN',
    kind: 'Administration',
    time: '10:00',
    end: '11:00',
    room: 'Department office',
    facultyId: 'admin',
    days: [1, 2, 3, 4, 5],
  },
];
export function scheduleFor(user: User, date: string) {
  const day = new Date(`${date}T12:00:00`).getDay();
  return duties
    .filter(
      (d) =>
        d.days.includes(day) &&
        (user.role === 'admin' ||
          (user.role === 'student'
            ? !['Meeting', 'Administration'].includes(d.kind)
            : d.facultyId === user.id)),
    )
    .sort((a, b) => a.time.localeCompare(b.time));
}
export function datesBetween(start: string, end: string) {
  const result: string[] = [];
  const date = new Date(`${start}T12:00:00`);
  const last = new Date(`${end}T12:00:00`);
  while (date <= last && result.length <= 31) {
    result.push(
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
    );
    date.setDate(date.getDate() + 1);
  }
  return result;
}
export function alternateConflict(request: LeaveRequest, store: Store): string | null {
  const alternate = store.users.find(
    (u) => u.id === request.alternateId && u.active && u.role === 'lecturer',
  );
  if (!alternate || alternate.id === request.userId)
    return 'Choose another active lecturer as your alternate.';
  const dates = datesBetween(request.start, request.end);
  if (dates.length > 31) return 'Requests can cover up to 31 days.';
  const absence = store.requests.find(
    (r) =>
      r.id !== request.id &&
      r.userId === alternate.id &&
      r.status === 'Approved' &&
      overlaps(r.start, r.end, request.start, request.end),
  );
  if (absence) return 'This alternate has approved leave during these dates.';
  for (const date of dates) {
    const day = new Date(`${date}T12:00:00`).getDay();
    const affected = duties.filter(
      (d) =>
        d.facultyId === request.userId &&
        d.days.includes(day) &&
        ['Lecture', 'Laboratory'].includes(d.kind),
    );
    const existing = duties.filter((d) => d.facultyId === alternate.id && d.days.includes(day));
    const substitutions = store.requests.filter(
      (r) =>
        r.id !== request.id &&
        r.alternateId === alternate.id &&
        r.alternateStatus === 'Accepted' &&
        ['Approved', 'Pending'].includes(r.status) &&
        overlaps(r.start, r.end, date, date),
    );
    for (const r of substitutions)
      existing.push(
        ...duties.filter(
          (d) =>
            d.facultyId === r.userId &&
            d.days.includes(day) &&
            ['Lecture', 'Laboratory'].includes(d.kind),
        ),
      );
    if (affected.some((a) => existing.some((b) => a.time < b.end && b.time < a.end)))
      return `Timetable conflict on ${dateLabel(date)}. Choose different dates or another alternate.`;
    if (
      affected.length + existing.filter((d) => ['Lecture', 'Laboratory'].includes(d.kind)).length >
      6
    )
      return `Alternate workload exceeds six sessions on ${dateLabel(date)}.`;
  }
  return null;
}
export function validateRequest(request: LeaveRequest, store: Store): string | null {
  if (!request.start || !request.end || request.end < request.start)
    return 'Choose a valid date range.';
  if (request.start < today()) return 'Requests must start today or later.';
  if (request.reason.trim().length < 10) return 'Please give a reason of at least 10 characters.';
  if (
    store.requests.some(
      (r) =>
        r.id !== request.id &&
        r.userId === request.userId &&
        ['Approved', 'Pending'].includes(r.status) &&
        overlaps(r.start, r.end, request.start, request.end),
    )
  )
    return 'You already have a pending or approved request for these dates.';
  return alternateConflict(request, store);
}
export function approvalError(request: LeaveRequest, store: Store): string | null {
  if (request.status !== 'Pending') return 'Only pending requests can be approved.';
  if (request.alternateStatus !== 'Accepted')
    return 'The alternate must accept the request before approval.';
  return alternateConflict(request, store);
}
export const csvCell = (value: unknown) => {
  let s = String(value ?? '');
  if (/^[=+@\-\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export function makeCsv(rows: unknown[][]) {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export function seedStore(): Store {
  const users: User[] = [
    {
      id: 'student',
      name: 'Kishan Hegde',
      email: 'student.campusflow@gmail.com',
      role: 'student',
      department: 'Artificial Intelligence & Data Science',
      code: '4MW24AD017',
      phone: '',
      designation: '',
      semester: '5',
      section: 'A',
      active: true,
    },
    {
      id: 'lecturer',
      name: 'Sarvesh S R',
      email: 'lecturer.campusflow@gmail.com',
      role: 'lecturer',
      department: 'Artificial Intelligence & Data Science',
      code: 'FAC-1024',
      phone: '',
      designation: 'Assistant Professor',
      semester: '',
      section: '',
      active: true,
    },
    {
      id: 'alternate',
      name: 'Rekha',
      email: 'rekha.campusflow@gmail.com',
      role: 'lecturer',
      department: 'Artificial Intelligence & Data Science',
      code: 'FAC-1028',
      phone: '',
      designation: 'Assistant Professor',
      semester: '',
      section: '',
      active: true,
    },
    {
      id: 'admin',
      name: 'Nagaraj Bhat',
      email: 'admin.campusflow@gmail.com',
      role: 'admin',
      department: 'Principal’s Office',
      code: 'PRN-001',
      phone: '',
      designation: 'Principal',
      semester: '',
      section: '',
      active: true,
    },
  ];
  const attendance: Attendance[] = [];
  for (const user of users.filter((u) => u.role !== 'admin')) {
    for (let n = 24; n >= 1; n--) {
      const d = new Date(`${today()}T12:00:00`);
      d.setDate(d.getDate() - n);
      if ([0, 6].includes(d.getDay())) continue;
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      attendance.push({
        id: `${user.id}-${date}`,
        userId: user.id,
        date,
        time: n === 8 ? '09:18' : '08:48',
        checkout: '16:05',
        status: n === 11 ? 'Absent' : n === 8 ? 'Late' : 'Present',
        activity: user.role === 'student' ? 'Academic sessions' : 'Teaching & academic duties',
      });
    }
  }
  return {
    version: 1,
    demoRevision: 2,
    users,
    attendance,
    requests: [],
    audit: [],
    notices: users.map((u) => ({
      id: `welcome-${u.id}`,
      userId: u.id,
      title: 'A fresh start to your academic day',
      text: 'Your timetable and attendance overview are ready. Explore your workspace to get started.',
      date: new Date().toISOString(),
      read: false,
      page: 'schedule',
    })),
  };
}

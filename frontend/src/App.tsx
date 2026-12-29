import { SetupProfile, Departments, Inbox } from './Departments';
import RegisterFace from './RegisterFace';
import { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardCheck,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings2,
  Sun,
  Users,
  X,
  GraduationCap,
  ScanFace,
} from 'lucide-react';
import { Brand, InstitutionLogo, Modal } from './components';
import { CampusContext } from './context';
import { initials, permissions, roleLabels, type Page } from './domain';
import { readPreference, writePreference } from './storage';
import { useAcademic } from './academic';
import { HandlerHome, PeopleView } from './People';
import Login from './Login';
import { useAccess } from './useAccess';
import type { Member } from './auth';
import Dashboard from './Dashboard';
import PrincipalDashboard from './PrincipalDashboard';
import LecturerDashboard from './LecturerDashboard';
import './principal.css';
import { AttendanceView, ScheduleView, ProfileView, NotificationsView, ReportsView } from './Views';
import RequestsView from './Requests';
import AttendanceScanner from './AttendanceScanner';

const nav = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
  { id: 'register-face', label: 'Register Face', icon: ScanFace },
  { id: 'scanner', label: 'Take attendance', icon: ScanFace },
  { id: 'schedule', label: 'Timetable', icon: CalendarDays },
  { id: 'requests', label: 'Leave & approvals', icon: FileCheck2 },
  { id: 'reports', label: 'Reports & insights', icon: BarChart3 },
  { id: 'people', label: 'People', icon: Users },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'profile', label: 'My profile', icon: Settings2 },
] as const;

export default function App() {
  const [theme, setTheme] = useState(() =>
    readPreference(
      'campusflow-theme',
      matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    ),
  );
  const session = useAccess();
  const { access, logout } = session;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    writePreference('campusflow-theme', theme);
  }, [theme]);
  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));
  if (access.kind === 'profile')
    return <SetupProfile info={access} refresh={session.refresh} logout={() => void logout()} />;
  if (access.kind !== 'approved')
    return (
      <Login
        key={access.kind === 'login' ? 'login-' + (access.message ?? '') : access.kind}
        session={session}
        theme={theme}
        toggleTheme={toggleTheme}
      />
    );
  if (access.member.role === 'handler')
    return (
      <HandlerHome
        key={access.member.id}
        name={access.member.name}
        logout={() => void logout()}
        theme={theme}
        toggleTheme={toggleTheme}
      />
    );
  return (
    <Workspace
      key={access.member.id + access.member.role}
      identity={access.member}
      logout={() => void logout()}
      theme={theme}
      toggleTheme={toggleTheme}
    />
  );
}

function Workspace({
  identity,
  logout,
  theme,
  toggleTheme,
}: {
  identity: Member;
  logout: () => void;
  theme: string;
  toggleTheme: () => void;
}) {
  const [page, setPage] = useState<Page>('dashboard');
  const [menu, setMenu] = useState(false);
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const { store, commit, refresh, error } = useAcademic(setNotice);
  const user = store?.users.find((u) => u.id === identity.id);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  function navigate(next: Page) {
    if (user && permissions[user.role].includes(next)) {
      setPage(next);
      setMenu(false);
      setSearch(null);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }
  if (!store || !user)
    return (
      <main role="status">
        {error ? (
          <>
            <p>Academic records unavailable. Check database setup and connection.</p>
            <button onClick={refresh}>Retry</button>
            <button onClick={logout}>Sign out</button>
          </>
        ) : (
          'Loading academic records...'
        )}
      </main>
    );
  const unread = store.notices.filter((n) => n.userId === user.id && !n.read).length;
  const allowedNav = nav.filter((n) => permissions[user.role].includes(n.id));
  const activePage = permissions[user.role].includes(page) ? page : 'dashboard';
  return (
    <CampusContext.Provider value={{ store, commit, refresh, user, navigate, toast: setNotice }}>
      <div
        className={`app-shell ${user.role === 'admin' ? 'principal-shell' : user.role === 'lecturer' ? 'lecturer-shell' : ''}`}
      >
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        {menu && (
          <button
            className="sidebar-backdrop"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          />
        )}
        <aside className={`sidebar ${menu ? 'open' : ''}`}>
          <div className="sidebar-brand">
            <Brand />
            <button
              className="icon-button mobile-close"
              onClick={() => setMenu(false)}
              aria-label="Close navigation"
            >
              <X size={20} />
            </button>
          </div>
          <div className="workspace-label">
            {roleLabels[user.role]} workspace<span>2026–27</span>
          </div>
          <p className="nav-label">WORKSPACE</p>
          <nav aria-label="Main navigation">
            {allowedNav
              .filter((n) => !['notifications', 'profile'].includes(n.id))
              .map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  className={`nav-item ${activePage === id ? 'active' : ''}`}
                  onClick={() => navigate(id)}
                  aria-current={activePage === id ? 'page' : undefined}
                >
                  <Icon size={19} />
                  {label}
                  {id === 'dashboard' && <span className="nav-dot" />}
                </button>
              ))}
            <div className="nav-separator" />
            <p className="nav-label">PERSONAL</p>
            {allowedNav
              .filter((n) => ['notifications', 'profile'].includes(n.id))
              .map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  className={`nav-item ${activePage === id ? 'active' : ''}`}
                  onClick={() => navigate(id)}
                  aria-current={activePage === id ? 'page' : undefined}
                >
                  <Icon size={19} />
                  {label}
                  {id === 'notifications' && unread > 0 && (
                    <span className="nav-count">{unread}</span>
                  )}
                </button>
              ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="help-card">
              <span className="help-icon">
                <GraduationCap size={23} />
              </span>
              <h3>A little help goes a long way.</h3>
              <p>Get to know your workspace.</p>
              <button onClick={() => setHelp(true)}>
                Explore the quick guide <span>↗</span>
              </button>
            </div>
            <button className="nav-item sign-out" onClick={logout}>
              <LogOut size={18} />
              Sign out
            </button>
            <div className="institution">
              <span className="institution-icon">
                <InstitutionLogo />
              </span>
              <div>
                <b>SMVITM, Bantakal</b>
                <small>Academic year 2026–27</small>
              </div>
            </div>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="topbar-left">
              <button
                className="icon-button menu-toggle"
                onClick={() => setMenu(!menu)}
                aria-label="Open navigation"
                aria-expanded={menu}
              >
                <Menu size={22} />
              </button>
              <span className="breadcrumb">
                Workspace <span>/</span>
                <b>{nav.find((n) => n.id === activePage)?.label}</b>
              </span>
            </div>
            <div className="topbar-actions">
              <button
                className="icon-button search-button"
                aria-label="Search workspace"
                onClick={() => setSearch('')}
              >
                <Search size={20} />
              </button>
              <button
                className="icon-button"
                aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
                onClick={toggleTheme}
              >
                {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
              </button>
              <button
                className="icon-button notification-button"
                aria-label={`Notifications, ${unread} unread`}
                onClick={() => navigate('notifications')}
              >
                <Bell size={20} />
                {unread > 0 && <i />}
              </button>
              <span className="topbar-divider" />
              <button
                className="profile-trigger"
                onClick={() => navigate('profile')}
                aria-label={`Open profile for ${user.name}`}
              >
                <span className="profile-welcome">
                  <small>Welcome, {user.name}</small>
                  <b>
                    {roleLabels[user.role]} <ChevronDown size={12} />
                  </b>
                </span>
                <span className="avatar">{initials(user.name)}</span>
              </button>
            </div>
          </header>
          <main
            id="main-content"
            className={`main-content ${activePage === 'scanner' ? 'scanner-main' : ''}`}
            key={`${user.id}-${activePage}`}
          >
            {error && (
              <div role="alert">
                Records may be out of date. <button onClick={refresh}>Retry</button>
              </div>
            )}
            {activePage === 'dashboard' ? (
              user.role === 'admin' ? (
                <PrincipalDashboard />
              ) : user.role === 'lecturer' ? (
                <>
                  {identity.isHod && <Inbox department={user.department} />}
                  <LecturerDashboard />
                </>
              ) : (
                <Dashboard />
              )
            ) : activePage === 'attendance' ? (
              <AttendanceView />
            ) : activePage === 'register-face' ? (
              <RegisterFace />
            ) : activePage === 'scanner' ? (
              <AttendanceScanner />
            ) : activePage === 'schedule' ? (
              <ScheduleView />
            ) : activePage === 'requests' ? (
              <RequestsView />
            ) : activePage === 'reports' ? (
              <ReportsView />
            ) : activePage === 'people' ? (
              <>
                <Departments />
                <PeopleView principal />
              </>
            ) : activePage === 'notifications' ? (
              <NotificationsView />
            ) : (
              <ProfileView />
            )}
            <footer className="workspace-footer">
              <span>
                <span className="inline-brand">
                  <InstitutionLogo /> SMVITM
                </span>{' '}
                <span className="footer-dot">·</span> A better academic everyday.
              </span>
              <span>
                <span className="live-dot" /> College records
              </span>
            </footer>
          </main>
        </div>
        {notice && (
          <div className="toast" role="status">
            <Check size={18} />
            {notice}
            <button aria-label="Dismiss notification" onClick={() => setNotice('')}>
              <X size={16} />
            </button>
          </div>
        )}
        {search !== null && (
          <Modal title="Find your way" onClose={() => setSearch(null)}>
            <div className="input-icon">
              <Search size={18} />
              <input
                autoFocus
                aria-label="Search workspace pages"
                placeholder="Search attendance, timetable, profile…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="search-results">
              {allowedNav
                .filter((n) => n.label.toLowerCase().includes(search.toLowerCase()))
                .map((n) => (
                  <button key={n.id} onClick={() => navigate(n.id)}>
                    <n.icon size={18} />
                    {n.label}
                    <span>↗</span>
                  </button>
                ))}
              {!allowedNav.some((n) => n.label.toLowerCase().includes(search.toLowerCase())) && (
                <p className="muted">No matching pages. Try “attendance” or “profile”.</p>
              )}
            </div>
          </Modal>
        )}
        {help && (
          <Modal title="Make the most of SMVITM" onClose={() => setHelp(false)}>
            <div className="guide-content">
              <p>Academic records are shared through your college account.</p>
              <ol>
                <li>
                  <b>Explore your day.</b> View your timetable and attendance from Overview.
                </li>
                <li>
                  <b>Make it yours.</b> Open your profile in the top right to update your details.
                </li>
                <li>
                  <b>College access.</b> Your department head reviews new student and lecturer
                  profiles.
                </li>
              </ol>
              <p>
                Lecturer attendance is coming soon. Student face templates are encrypted on the
                server.
              </p>
            </div>
            <button className="button primary" onClick={() => setHelp(false)}>
              Got it
            </button>
          </Modal>
        )}
      </div>
    </CampusContext.Provider>
  );
}

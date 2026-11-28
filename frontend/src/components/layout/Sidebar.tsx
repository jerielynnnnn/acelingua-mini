import { useState } from 'react';
import {
  LayoutDashboard,
  Languages,
  ChartNoAxesCombined,
  BookOpen,
  Layers,
  NotebookText,
  ListChecks,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { Page, User } from '../../types';
const student: { page: Page; label: string; icon: LucideIcon }[] = [
  { page: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { page: 'languages', label: 'Languages', icon: Languages },
  { page: 'progress', label: 'My Progress', icon: ChartNoAxesCombined },
];
const admin: typeof student = [
  { page: 'admin', label: 'Admin Dashboard', icon: LayoutDashboard },
  { page: 'admin-languages', label: 'Manage Languages', icon: Languages },
  { page: 'admin-courses', label: 'Manage Courses', icon: BookOpen },
  { page: 'admin-lessons', label: 'Manage Units and Lessons', icon: Layers },
  { page: 'admin-vocabulary', label: 'Manage Vocabulary', icon: NotebookText },
  { page: 'admin-quizzes', label: 'Manage Quiz Questions', icon: ListChecks },
];
export default function Sidebar({
  user,
  page,
  navigate,
  logout,
}: {
  user: User;
  page: Page;
  navigate: (page: Page) => void;
  logout: () => void;
}) {
  const [open, setOpen] = useState(false);
  const home = user.role === 'admin' ? 'admin' : 'dashboard';
  return (
    <>
      <div className="mobile-navigation">
        <button className="brand" onClick={() => navigate(home)}>
          <img src="/icon-head.png" alt="Ace cat-head logo" />
          <strong>ACELINGUA</strong>
        </button>
        <button
          className="secondary icon-button"
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          aria-expanded={open}
          aria-controls="app-sidebar"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside id="app-sidebar" className={`sidebar ${open ? 'is-open' : ''}`}>
        <button
          className="brand"
          onClick={() => {
            navigate(home);
            setOpen(false);
          }}
        >
          <img src="/icon-head.png" alt="Ace cat-head logo" />
          <strong>ACELINGUA</strong>
        </button>
        <p className="nav-caption">
          {user.role === 'admin' ? 'ADMINISTRATION' : 'YOUR LEARNING SPACE'}
        </p>
        <nav aria-label="Main navigation">
          {(user.role === 'admin' ? admin : student).map(
            ({ page: destination, label, icon: Icon }) => (
              <button
                key={destination}
                aria-current={page === destination ? 'page' : undefined}
                className={page === destination ? 'active' : ''}
                onClick={() => {
                  navigate(destination);
                  setOpen(false);
                }}
              >
                <Icon size={21} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ),
          )}
        </nav>
        <div className="sidebar-note">
          <img
            src="/ace-express/ace-normal.png"
            alt="Ace encourages your learning"
          />
          <h3>A little practice, every day.</h3>
          <p>Learn at your own pace.</p>
        </div>
        <div className="sidebar-profile">
          <span className="avatar">{user.username[0].toUpperCase()}</span>
          <div>
            <strong>{user.username}</strong>
            <small>
              {user.role === 'admin' ? 'Administrator' : 'Language learner'}
            </small>
          </div>
        </div>
        <button className="secondary logout" onClick={logout}>
          <LogOut size={18} aria-hidden="true" /> Sign Out
        </button>
      </aside>
    </>
  );
}

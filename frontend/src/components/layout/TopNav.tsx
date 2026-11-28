import { useState } from 'react';
import { Menu, X, LogOut, ChevronDown } from 'lucide-react';
import type { Page, User } from '../../types';
export default function TopNav({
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
  const admin = user.role === 'admin';
  const links: { page: Page; label: string }[] = admin
    ? [
        { page: 'admin', label: 'Dashboard' },
        { page: 'admin-courses', label: 'Courses' },
        { page: 'admin-lessons', label: 'Units & Lessons' },
        { page: 'admin-vocabulary', label: 'Vocabulary' },
        { page: 'admin-quizzes', label: 'Quizzes' },
      ]
    : [
        { page: 'dashboard', label: 'Dashboard' },
        { page: 'languages', label: 'Languages' },
        { page: 'library', label: 'My Library' },
        { page: 'progress', label: 'My Progress' },
      ];
  return (
    <header className="app-topnav">
      <div className="topnav-inner">
        <button
          className="brand"
          onClick={() => {
            navigate(admin ? 'admin' : 'dashboard');
            setOpen(false);
          }}
        >
          <img src="/icon-head.png" alt="Ace head logo" />
          <strong>ACELINGUA</strong>
        </button>
        <button
          className="secondary mobile-menu-toggle"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="top-navigation"
          onClick={() => setOpen(!open)}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
        <nav
          id="top-navigation"
          aria-label="Main navigation"
          className={open ? 'is-open' : ''}
        >
          {links.map((link) => (
            <button
              key={link.page}
              aria-current={page === link.page ? 'page' : undefined}
              className={page === link.page ? 'active' : ''}
              onClick={() => {
                navigate(link.page);
                setOpen(false);
              }}
            >
              {link.label}
            </button>
          ))}
          {admin && <button onClick={logout}>Logout</button>}
        </nav>
        <details className="profile-menu">
          <summary>
            <span className="avatar">{user.username[0].toUpperCase()}</span>
            <span>{user.username}</span>
            <ChevronDown size={15} />
          </summary>
          <div>
            <strong>{user.username}</strong>
            <small>{user.email}</small>
            <small>{admin ? 'Administrator' : 'Language learner'}</small>
            <button className="secondary" onClick={logout}>
              <LogOut size={16} /> Logout
            </button>
          </div>
        </details>
      </div>
    </header>
  );
}

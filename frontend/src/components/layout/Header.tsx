import type { User } from '../../types';
export default function Header({ user }: { user: User }) {
  return (
    <header className="topbar">
      <span>Learn. Practice. Improve.</span>
      <div className="user-chip">
        <span className="avatar">
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <strong>{user.username}</strong>
          <small>
            {user.role === 'admin' ? 'Administrator' : 'Language learner'}
          </small>
        </div>
      </div>
    </header>
  );
}

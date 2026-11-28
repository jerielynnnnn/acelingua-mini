import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { FormEvent } from 'react';
import { request } from '../api/client';
import type { User } from '../types';
export default function Auth({
  onLogin,
  notice,
}: {
  onLogin: (token: string, user: User) => void;
  notice: string;
}) {
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(notice);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    const credentials = {
      email: String(form.get('email')).trim(),
      password: String(form.get('password')),
    };
    try {
      if (register) {
        await request('/auth/register', 'POST', undefined, {
          ...credentials,
          username: String(form.get('username')).trim(),
        });
        setRegister(false);
        setShowPassword(false);
        setMessage('Account created! Sign in to begin.');
      } else {
        const result = await request<{ access_token: string; user: User }>(
          '/auth/login',
          'POST',
          undefined,
          credentials,
        );
        onLogin(result.access_token, result.user);
      }
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <header className="auth-brand">
        <img src="/icon-head.png" alt="Ace cat-head logo" />
        <strong>ACELINGUA</strong>
      </header>
      <div className="auth-layout">
        <section className="auth-intro">
          <span className="eyebrow">LEARN WITH ACE</span>
          <img
            className="auth-mascot"
            src="/icon-head.png"
            alt="Ace head logo"
          />
          <h1>Learn. Practice. Improve.</h1>
          <p>Learn languages at your own pace.</p>
          <div className="flag-strip">
            {['jp', 'kr', 'cn', 'th', 'fr', 'de', 'it', 'es'].map((flag) => (
              <img key={flag} src={`/flags/${flag}.png`} alt="" />
            ))}
          </div>
        </section>
        <section className="auth-card">
          <span className="eyebrow">LANGUAGE LEARNING</span>
          <h2>{register ? 'Start learning!' : 'Welcome back!'}</h2>
          <p>
            {register
              ? 'Create an account to start learning.'
              : 'A little learning goes a long way.'}
          </p>
          <form key={String(register)} onSubmit={submit}>
            {register && (
              <label>
                Username
                <input
                  name="username"
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={100}
                />
              </label>
            )}
            <label>
              Email address
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label htmlFor="auth-password">
              Password
              <span className="password-field">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  required
                  minLength={register ? 8 : 1}
                />
                <button
                  type="button"
                  className="password-toggle"
                  title={showPassword ? 'Hide password' : 'Show password'}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  aria-controls="auth-password"
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? (
                    <EyeOff size={20} aria-hidden="true" />
                  ) : (
                    <Eye size={20} aria-hidden="true" />
                  )}
                </button>
              </span>
            </label>
            {register && <small>Use at least 8 characters.</small>}
            {message && (
              <p role="status" className="notice">
                {message}
              </p>
            )}
            <button disabled={busy}>
              {busy
                ? 'Please wait…'
                : register
                  ? 'Create account →'
                  : 'Sign in →'}
            </button>
          </form>
          <p>
            {register ? 'Already have an account?' : 'New to ACELINGUA?'}{' '}
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                setRegister(!register);
                setShowPassword(false);
                setMessage('');
              }}
            >
              {register ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </section>
      </div>
      <footer>ACELINGUA · Learn. Practice. Improve.</footer>
    </main>
  );
}

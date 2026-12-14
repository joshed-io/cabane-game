import { useState } from 'react';
import { signIn, explain, type User } from './api';
import type { PixelMode } from '../game/Game';
export const PICTURES: Array<[PixelMode, string]> = [
  ['chunky', 'Chunky: big pixels (270 lines)'],
  ['retro', 'Retro: pixels (400 lines)'],
  ['sharp', 'Sharp: blocky pictures, full resolution'],
  ['smooth', 'Smooth: fine pictures, shadows and lamp glow, full resolution'],
];
/** `mode` is the address's: the start screen signs in, `?signup` makes an account. */
export function SignIn({
  mode,
  onMode,
  onSignedIn,
}: {
  mode: 'signin' | 'signup';
  onMode: (mode: 'signin' | 'signup') => void;
  onSignedIn: (user: User) => void;
}) {
  const setMode = onMode;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const signup = mode === 'signup';
  const short = signup && password.length > 0 && password.length < 10;
  const mismatch = signup && again.length > 0 && again !== password;
  const ready = email.includes('@') && password.length > 0 && (!signup || (password.length >= 10 && again === password));

  const go = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setProblem(undefined);
    try {
      onSignedIn(await signIn(mode, email, password));
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <label>
        Email
        <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        Password{signup ? ', 10 characters or more' : ''}
        <input
          type="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {signup && (
        <label>
          The same password again
          <input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
      )}
      {short && <p className="muted">At least 10 characters.</p>}
      {mismatch && <p className="error">The two passwords differ.</p>}
      {signup && <p className="muted">No email is sent, and there is no password reset yet: keep the password somewhere safe.</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={!ready || busy}>
          {busy ? (signup ? 'Creating…' : 'Signing in…') : signup ? 'Create the account' : 'Sign in'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setMode(signup ? 'signin' : 'signup');
            setProblem(undefined);
          }}
        >
          {signup ? 'I have an account' : 'Create an account'}
        </button>
      </div>
      {problem && <p className="error">{problem}</p>}
    </form>
  );
}

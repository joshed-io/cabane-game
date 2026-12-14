import { Field } from '../ui/controls';
import { useState } from 'react';
import { signIn, explain, type User } from './api';
import { loadSettings, saveSettings, type Settings } from '../settings';

const pictures = {
  smooth: 'Full resolution with shadows and lamp glow.',
  sharp: 'Full resolution with crisp, blocky edges.',
  retro: 'A lighter picture at 400 lines.',
  chunky: 'Big pixels at 270 lines.',
};

export function Picture({ initial }: { initial?: Settings['pixels'] }) {
  const [pixels, set] = useState(initial || loadSettings().pixels);
  return (
    <label>
      {initial ? 'Picture' : 'Default picture'}
      <select
        name="pixels"
        value={pixels}
        onChange={(e) => {
          const value = e.target.value as Settings['pixels'];
          set(value);
          if (!initial) saveSettings({ pixels: value, pixelsChosen: true });
        }}
      >
        {Object.keys(pictures).map((value) => (
          <option key={value} value={value}>
            {value[0].toUpperCase() + value.slice(1)}
          </option>
        ))}
      </select>
      <small className="muted">{pictures[pixels]}</small>
    </label>
  );
}

export function SignIn({ signup, onSignedIn }: { signup: boolean; onSignedIn: (user: User) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [submitted, submit] = useState(false);
  const address = /^[^\s@]+@[^\s@]+$/.test(email.trim()) ? '' : 'Enter a valid email address.';
  const short = !password ? 'Enter your password.' : signup && password.length < 10 ? 'Use at least 10 characters.' : '';
  const mismatch = signup && (!again || again !== password) ? 'Repeat the same password.' : '';

  return (
    <form
      className="stack"
      noValidate
      onChange={() => setProblem('')}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        submit(true);
        if (address || short || mismatch) {
          e.currentTarget.querySelectorAll('input')[address ? 0 : short ? 1 : 2].focus();
          return;
        }
        setBusy(true);
        setProblem('');
        try {
          onSignedIn(await signIn(signup ? 'signup' : 'signin', email, password));
        } catch (e) {
          setProblem(explain(e));
          setBusy(false);
        }
      }}
    >
      <Field
        label="Email"
        type="email"
        autoComplete="username"
        required
        maxLength={200}
        value={email}
        error={submitted ? address : ''}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        label="Password"
        type="password"
        required
        autoComplete={signup ? 'new-password' : 'current-password'}
        hint={signup ? 'Use at least 10 characters.' : undefined}
        error={submitted ? short : ''}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {signup && (
        <Field
          label="Repeat password"
          type="password"
          required
          autoComplete="new-password"
          value={again}
          error={submitted ? mismatch : ''}
          onChange={(e) => setAgain(e.target.value)}
        />
      )}
      {signup && <small className="muted">Keep your password safe. There’s no reset email.</small>}
      {problem && <p role="alert">{problem}</p>}
      <div className="row">
        <button className="primary" type="submit" disabled={busy}>
          {busy ? (signup ? 'Creating…' : 'Signing in…') : signup ? 'Create the account' : 'Sign in'}
        </button>
        {!signup && <a href="?signup">Create an account</a>}
      </div>
    </form>
  );
}

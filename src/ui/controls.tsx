import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string };

export function Field({ label, hint, error, ...props }: FieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input {...props} id={id} aria-invalid={!!error} aria-describedby={error || hint ? id + '-help' : undefined} />
      <small id={id + '-help'} aria-live="polite" className={error ? 'error' : 'muted'}>
        {error || hint}
      </small>
    </div>
  );
}

export function Copy({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  const [msg, set] = useState('');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    set('');
    return () => clearTimeout(timer.current);
  }, [value]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      set('Copied');
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => set(''), 2500);
    } catch {
      set('Select and copy the text above');
    }
  }
  return (
    <div className="copy">
      <p>{label}</p>
      <pre>{value}</pre>
      <div className="row">
        <button type="button" onClick={copy}>
          Copy {label}
        </button>
        {children}
        <span role="status">{msg}</span>
      </div>
    </div>
  );
}

type ConfirmProps = {
  action: string;
  children: ReactNode;
  cancel?: string;
  disabled?: boolean;
  onConfirm: () => Promise<void>;
};

export function Confirm({ action, children, cancel = 'Cancel', disabled, onConfirm }: ConfirmProps) {
  const [asking, ask] = useState(false);
  const [busy, wait] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  async function submit() {
    wait(true);
    try {
      await onConfirm();
    } finally {
      wait(false);
      ask(false);
      requestAnimationFrame(() => trigger.current?.focus());
    }
  }
  return (
    <>
      <button type="button" ref={trigger} hidden={asking} disabled={disabled} className="danger" onClick={() => ask(true)}>
        {action}…
      </button>
      {asking && (
        <div role="group" aria-labelledby={id}>
          <p id={id}>{children}</p>
          <div className="row">
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={() => {
                ask(false);
                requestAnimationFrame(() => trigger.current?.focus());
              }}
            >
              {cancel}
            </button>
            <button type="button" className="danger" disabled={busy || disabled} onClick={submit}>
              Confirm {action.toLowerCase()}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

import { useLayoutEffect, useRef, type ReactNode } from 'react';

type Props = {
  label: string;
  title: string;
  context: string;
  shortcut: 'E' | 'M' | 'B' | 'V';
  onClose: () => void;
  children: ReactNode;
  type?: string;
  className?: string;
};

type KeyboardLock = { lock(keys: string[]): Promise<void>; unlock(): void };

export function Dialog({ label, title, context, shortcut, onClose, children, type, className = '' }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useRef(false);

  useLayoutEffect(() => {
    const box = ref.current!;
    box.showModal();
    // The editor waits for Tab: a caret in it would swallow the letter that closes the dialog.
    // A link is never where a dialog opens: leaving the game is rare, and a ring on it draws the eye. Tab reaches it.
    const action = box.querySelector<HTMLElement>(
      '.panel-body :is(button,input,textarea,select,summary):not(:disabled,[aria-disabled=true],.editor *,.edit-start,.arrange-toggle,.arrange-menu *)',
    );
    (action ?? box).focus({ preventScroll: true });
    const keyboard = (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
    const lock = document.fullscreenElement && keyboard?.lock ? keyboard : null;
    // Permission and support vary. The close button and shortcut always work.
    void lock?.lock(['Escape']).catch(() => {});
    return () => {
      lock?.unlock();
      box.close();
    };
  }, []);

  function escape() {
    const editor = ref.current?.querySelector<HTMLButtonElement>('.cancel-edit')?.form;
    if (editor) editor.reset();
    else onClose();
  }

  useLayoutEffect(() => {
    // Listen above the dialog too: disabling the focused control during a save
    // can temporarily move focus to the document.
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const box = ref.current!;
      if (e.key === 'Tab') {
        // Native inertness excludes the HUD, but Tab can still reach browser chrome.
        const items = Array.from(
          box.querySelectorAll<HTMLElement>('button,input,textarea,select,a[href],summary,[tabindex],[contenteditable=true]'),
        ).filter(
          (el) => el.tabIndex >= 0 && !el.matches(':disabled, details:not([open]) > :not(summary) *') && el.getClientRects().length,
        );
        const first = items[0]!;
        const last = items[items.length - 1]!;
        if (!items.includes(document.activeElement as HTMLElement) || document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
        return;
      }
      const target = e.target as HTMLElement;
      if (
        e.key !== 'Escape' &&
        (e.code !== 'Key' + shortcut || target.isContentEditable || target.matches?.('input:not([type=checkbox]):not([type=range]),textarea,select'))
      )
        return;
      e.stopPropagation();
      e.preventDefault();
      if (!e.repeat) e.key === 'Escape' ? escape() : onClose();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [shortcut, onClose]);

  return (
    <dialog
      ref={ref}
      className={'panel ' + className}
      data-type={type}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        escape();
      }}
      onPointerDown={(e) => {
        backdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdrop.current && e.target === e.currentTarget) onClose();
      }}
    >
      <header className="panel-head">
        <div>
          <span className="panel-room">{context}</span>
          <h2>{title}</h2>
        </div>
        <button type="button" className="close" onClick={onClose} aria-label="Close">
          Close <kbd>{shortcut}</kbd> <kbd>Esc</kbd>
        </button>
      </header>
      <div className="panel-body">{children}</div>
    </dialog>
  );
}

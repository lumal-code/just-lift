import { useEffect, useRef, useState, type ReactNode } from 'react';
export function Icon({
  name,
}: {
  name: 'compose' | 'more' | 'back' | 'plus' | 'note' | 'close' | 'arrow';
}) {
  const paths = {
    compose: (
      <>
        <path d="M14 5H5v14h14v-9" />
        <path d="m12 12 8-8-2-2-8 8-1 4z" />
      </>
    ),
    more: (
      <>
        <circle cx="5" cy="12" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="19" cy="12" r="1" />
      </>
    ),
    back: <path d="m15 5-7 7 7 7" />,
    plus: <path d="M12 5v14M5 12h14" />,
    note: (
      <>
        <rect x="5" y="3" width="14" height="18" rx="2" />
        <path d="M8 8h8M8 12h8M8 16h5" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    arrow: <path d="m9 6 6 6-6 6" />,
  };
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
export function Header({
  back,
  title,
  children,
}: {
  back: () => void;
  title: string;
  children?: ReactNode;
}) {
  return (
    <header className="toolbar">
      <button onClick={back} className="back">
        <Icon name="back" />
        <span>Back</span>
      </button>
      <span className="toolbar-title">{title}</span>
      <div>{children}</div>
    </header>
  );
}
export interface DialogConfig {
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  typed?: boolean;
  onConfirm: () => Promise<void> | void;
}
export function Dialog({
  config,
  close,
  report,
}: {
  config: DialogConfig;
  close: () => void;
  report: (error: unknown) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      aria-labelledby="dialog-title"
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (config.typed && input.current?.value !== 'DELETE') {
            input.current?.setCustomValidity('Type DELETE to confirm.');
            input.current?.reportValidity();
            return;
          }
          const button = event.currentTarget.querySelector<HTMLButtonElement>('[type=submit]')!;
          button.disabled = true;
          try {
            await config.onConfirm();
            close();
          } catch (error) {
            setFailure(
              error instanceof Error ? error.message : 'Could not save. Please try again.',
            );
            report(error);
            button.disabled = false;
          }
        }}
      >
        <h2 id="dialog-title">{config.title}</h2>
        <div className="dialog-body">{config.body}</div>
        {config.typed && (
          <label className="confirm-input">
            Type DELETE to confirm
            <input
              ref={input}
              aria-label="Type DELETE to confirm"
              autoComplete="off"
              onInput={(e) => e.currentTarget.setCustomValidity('')}
            />
          </label>
        )}
        {failure && (
          <p className="inline-error" role="alert">
            {failure}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" onClick={close}>
            {config.cancelLabel ?? 'Cancel'}
          </button>
          <button type="submit" className={config.destructive ? 'danger' : ''}>
            {config.confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
export function Overflow({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: Event) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target))
        ref.current?.removeAttribute('open');
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.open) {
        ref.current.removeAttribute('open');
        ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return (
    <details ref={ref} className="overflow">
      <summary aria-label={label}>
        <Icon name="more" />
      </summary>
      <div
        className="menu"
        onClick={(e) => e.currentTarget.closest('details')?.removeAttribute('open')}
      >
        {children}
      </div>
    </details>
  );
}

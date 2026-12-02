import { useEffect, useRef, useState, type ReactNode } from 'react';

function Modal({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-3 sm:items-center" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onMouseDown={(e) => e.stopPropagation()}
        className="pai-fade w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-800"
      >
        {children}
      </div>
    </div>
  );
}

const btnBase = 'rounded-xl px-4 py-2.5 text-[15px] font-medium transition-colors';

export function ConfirmDialog(props: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!props.open) return null;
  return (
    <Modal onClose={props.onCancel} label={props.title}>
      <h2 className="text-[18px] font-semibold text-slate-900 dark:text-slate-50">{props.title}</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">{props.body}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={props.onCancel} className={`${btnBase} text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700`}>
          Cancel
        </button>
        <button
          type="button"
          disabled={props.busy}
          onClick={props.onConfirm}
          className={`${btnBase} text-white disabled:opacity-60 ${props.danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-amber-500 hover:bg-amber-600'}`}
        >
          {props.busy ? 'Please wait…' : props.confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function RenameDialog(props: { open: boolean; initial: string; onSave: (title: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(props.initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (props.open) {
      setValue(props.initial);
      setTimeout(() => ref.current?.select(), 30);
    }
  }, [props.open, props.initial]);
  if (!props.open) return null;
  const save = () => value.trim() && props.onSave(value.trim().slice(0, 80));
  return (
    <Modal onClose={props.onCancel} label="Rename chat">
      <h2 className="text-[18px] font-semibold text-slate-900 dark:text-slate-50">Rename chat</h2>
      <input
        ref={ref}
        value={value}
        maxLength={80}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && save()}
        className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[16px] text-slate-900 outline-none focus:border-amber-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-50"
      />
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={props.onCancel} className={`${btnBase} text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700`}>
          Cancel
        </button>
        <button type="button" onClick={save} disabled={!value.trim()} className={`${btnBase} bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50`}>
          Save
        </button>
      </div>
    </Modal>
  );
}

export function Toast({ message, onClose }: { message: string | null; onClose: () => void }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [message, onClose]);
  if (!message) return null;
  return (
    <div className="pai-fade fixed bottom-24 left-1/2 z-[80] max-w-[90vw] -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-[14px] text-white shadow-xl dark:bg-slate-100 dark:text-slate-900">
      {message}
    </div>
  );
}

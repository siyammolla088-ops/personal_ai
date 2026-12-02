import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

/** Shared building blocks so every page (Settings, Projects, Agents, Code, Artifacts) looks like one product. */

export function PageShell({
  title,
  subtitle,
  actions,
  children,
  width = 'max-w-3xl',
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  width?: string;
}) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className={`mx-auto w-full ${width} px-4 pb-24 pt-4 sm:px-8 sm:pt-8`}>
        <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-claude-serif text-[30px] leading-tight text-slate-900 dark:text-slate-50 sm:text-[34px]">{title}</h1>
            {subtitle && <p className="mt-1.5 max-w-xl text-[15px] leading-relaxed text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          {actions}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-slate-200 bg-white dark:border-slate-700/70 dark:bg-slate-800/70 ${className}`}>{children}</div>;
}

export function Section({ title, description, children, action }: { title: string; description?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-end justify-between gap-3 px-1">
        <div>
          <h2 className="text-[17px] font-semibold text-slate-900 dark:text-slate-50">{title}</h2>
          {description && <p className="mt-0.5 text-[14px] leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Row({ label, description, children, stacked = false }: { label: string; description?: string; children?: ReactNode; stacked?: boolean }) {
  return (
    <div className={`border-b border-slate-200/80 px-4 py-4 last:border-b-0 dark:border-slate-700/60 sm:px-5 ${stacked ? '' : 'flex items-center justify-between gap-4'}`}>
      <div className={`min-w-0 ${stacked ? 'mb-2.5' : 'flex-1'}`}>
        <div className="text-[15px] font-medium text-slate-900 dark:text-slate-50">{label}</div>
        {description && <div className="mt-0.5 text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">{description}</div>}
      </div>
      {children !== undefined && <div className={stacked ? '' : 'shrink-0'}>{children}</div>}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${checked ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'}`}
    >
      <span className={`absolute h-[22px] w-[22px] rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-[24px]' : 'translate-x-[3px]'}`} />
    </button>
  );
}

const field =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-[15px] text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-amber-500 dark:border-slate-600 dark:bg-slate-900/60 dark:text-slate-50';

export const TextInput = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${field} ${p.className ?? ''}`} />;
export const TextArea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`${field} resize-y leading-relaxed ${p.className ?? ''}`} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${field} ${p.className ?? ''}`} />;

export function Button({
  variant = 'secondary',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  const styles = {
    primary: 'bg-amber-500 text-white hover:bg-amber-600',
    secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700',
    ghost: 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-200 dark:hover:bg-slate-700',
    danger: 'text-rose-600 hover:bg-rose-500/10 dark:text-rose-400',
  }[variant];
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[14.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${styles} ${className}`}
    />
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'bad'; children: ReactNode }) {
  const t = {
    neutral: 'bg-slate-200/70 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
    good: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
    warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    bad: 'bg-rose-500/15 text-rose-700 dark:text-rose-400',
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[12.5px] font-medium ${t}`}>{children}</span>;
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 px-6 py-14 text-center dark:border-slate-600">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">{icon}</div>
      <h3 className="text-[16px] font-semibold text-slate-900 dark:text-slate-50">{title}</h3>
      <p className="mt-1 max-w-sm text-[14.5px] leading-relaxed text-slate-500 dark:text-slate-400">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/** Last line of defence: if any screen crashes, show a message and a reload button instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Personal AI crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center dark:bg-slate-900">
        <h1 className="font-claude-serif text-[28px] text-slate-900 dark:text-slate-50">Something went wrong</h1>
        <p className="max-w-sm text-[15px] text-slate-600 dark:text-slate-300">
          The page hit an unexpected problem. Your chats are safe. Reload to continue.
        </p>
        <code className="max-w-sm break-words rounded-lg bg-slate-100 px-3 py-2 text-[12px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
          {this.state.error.message}
        </code>
        <button type="button" onClick={() => window.location.reload()} className="rounded-xl bg-amber-500 px-5 py-2.5 text-[15px] font-medium text-white hover:bg-amber-600">
          Reload
        </button>
      </div>
    );
  }
}

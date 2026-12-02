import { useState } from 'react';
import { Keyboard, MessageSquare, Search, X } from 'lucide-react';
import type { ActiveNav, ChatSession } from '../types';
import { KEYBOARD_SHORTCUTS } from '../constants/catalog';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  chats: ChatSession[];
  onSelectChat: (chatId: string) => void;
  onSelectNav: (nav: ActiveNav) => void;
  onNewChat: () => void;
}

export function CommandPalette({
  open,
  onClose,
  chats,
  onSelectChat,
  onSelectNav,
  onNewChat,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');

  if (!open) return null;

  const filtered = chats.filter((c) =>
    c.title.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16 backdrop-blur-[1px]"
      role="dialog"
      aria-label="Quick search and keyboard shortcuts"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#2B2B29]">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats or jump to section..."
            aria-label="Search conversations"
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search palette"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-3 space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['New Chat', () => onNewChat()],
                ['Code Studio', () => onSelectNav('code')],
                ['Workflows', () => onSelectNav('workflows')],
                ['Settings Dashboard', () => onSelectNav('settings')],
              ] as Array<[string, () => void]>
            ).map(([label, action]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  action();
                  onClose();
                }}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {label}
              </button>
            ))}
          </div>

          <div>
            <p className="pb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              Conversations
            </p>
            <div className="space-y-1">
              {filtered.slice(0, 6).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectChat(c.id);
                    onClose();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{c.title}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="flex items-center gap-1.5 pb-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Keyboard className="h-3.5 w-3.5" />
              <span>Keyboard Shortcuts</span>
            </div>
            <div className="space-y-1.5">
              {KEYBOARD_SHORTCUTS.map((sc) => (
                <div key={sc.keys} className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-400">{sc.action}</span>
                  <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {sc.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { ChevronDown, Menu, Moon, Pencil, PanelRight, Pin, PinOff, SquarePen, Sun, Trash2 } from 'lucide-react';
import type { ActiveNav, ChatSession } from '../types';

interface HeaderBarProps {
  onOpenSidebar: () => void;
  activeNav: ActiveNav;
  chat: ChatSession | null;
  onRename: (chat: ChatSession) => void;
  onTogglePin: (chat: ChatSession) => void;
  onDelete: (chat: ChatSession) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  artifactOpen: boolean;
  onToggleArtifactPanel: () => void;
  artifactCount: number;
  onNewChat: () => void;
}

const LABELS: Record<ActiveNav, string> = {
  chats: 'New chat',
  projects: 'Projects',
  code: 'Code',
  artifacts: 'Artifacts',
  workflows: 'Agents',
  settings: 'Settings',
};

const iconBtn =
  'rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800';

export function HeaderBar(p: HeaderBarProps) {
  const [menu, setMenu] = useState(false);
  const title = p.activeNav === 'chats' ? p.chat?.title || LABELS.chats : '';
  const hasMenu = p.activeNav === 'chats' && p.chat;

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-1 px-2 sm:px-4">
      <button type="button" onClick={p.onOpenSidebar} aria-label="Open menu" className={`${iconBtn} lg:hidden`}>
        <Menu className="h-5 w-5" />
      </button>

      <div className="relative min-w-0 flex-1">
        <button
          type="button"
          disabled={!hasMenu}
          onClick={() => setMenu((m) => !m)}
          className={`flex max-w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[15px] font-medium text-slate-900 dark:text-slate-50 ${
            hasMenu ? 'hover:bg-slate-200/60 dark:hover:bg-slate-800' : 'cursor-default'
          }`}
        >
          <span className="truncate">{title}</span>
          {hasMenu && <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />}
        </button>
        {menu && p.chat && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenu(false)} />
            <div className="pai-fade absolute left-0 top-full z-50 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-800">
              {[
                { l: 'Rename', i: Pencil, r: () => p.onRename(p.chat!), d: false },
                { l: p.chat.pinned ? 'Unpin' : 'Pin', i: p.chat.pinned ? PinOff : Pin, r: () => p.onTogglePin(p.chat!), d: false },
                { l: 'Delete', i: Trash2, r: () => p.onDelete(p.chat!), d: true },
              ].map((it) => (
                <button
                  key={it.l}
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    it.r();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-[14px] ${
                    it.d ? 'text-rose-600 hover:bg-rose-500/10 dark:text-rose-400' : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <it.i className="h-4 w-4" />
                  {it.l}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <button type="button" onClick={p.onToggleTheme} aria-label={p.isDark ? 'Switch to light mode' : 'Switch to dark mode'} className={iconBtn}>
        {p.isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </button>
      {p.artifactCount > 0 && (
        <button
          type="button"
          onClick={p.onToggleArtifactPanel}
          aria-label="Toggle artifacts panel"
          className={`${iconBtn} relative ${p.artifactOpen ? 'bg-slate-200/70 text-amber-600 dark:bg-slate-800 dark:text-amber-400' : ''}`}
        >
          <PanelRight className="h-5 w-5" />
          <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500" />
        </button>
      )}
      <button type="button" onClick={p.onNewChat} aria-label="New chat" className={`${iconBtn} lg:hidden`}>
        <SquarePen className="h-5 w-5" />
      </button>
    </header>
  );
}

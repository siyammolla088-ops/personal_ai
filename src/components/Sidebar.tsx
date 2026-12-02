import { useState } from 'react';
import {
  Code2,
  FolderKanban,
  Layers,
  LogOut,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Search,
  Settings,
  SquarePen,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import type { ActiveNav, ChatSession } from '../types';

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  activeNav: ActiveNav;
  onSelectNav: (nav: ActiveNav) => void;
  chats: ChatSession[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onTogglePin: (chat: ChatSession) => void;
  onRenameChat: (chat: ChatSession) => void;
  onDeleteChat: (chat: ChatSession) => void;
  onOpenCommandPalette: () => void;
  onSignOut?: () => void;
  userName?: string;
  userEmail?: string;
}

const NAV: Array<{ id: ActiveNav; label: string; icon: typeof MessageSquare }> = [
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'workflows', label: 'Agents', icon: Workflow },
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'artifacts', label: 'Artifacts', icon: Layers },
];

export function Sidebar(p: SidebarProps) {
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const pinned = p.chats.filter((c) => c.pinned);
  const recent = p.chats.filter((c) => !c.pinned);
  const initial = (p.userName || p.userEmail || 'P').charAt(0).toUpperCase();

  const row = (chat: ChatSession) => {
    const active = p.activeNav === 'chats' && p.activeChatId === chat.id;
    return (
      <li key={chat.id} className="group relative">
        <button
          type="button"
          onClick={() => {
            p.onSelectChat(chat.id);
            p.onClose();
          }}
          className={`flex w-full items-center rounded-lg py-2 pl-3 pr-10 text-left text-[15px] transition-colors ${
            active
              ? 'bg-slate-200/70 font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-50'
              : 'text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/60'
          }`}
        >
          <span className="truncate">{chat.title || 'New chat'}</span>
        </button>
        <button
          type="button"
          aria-label={`Options for ${chat.title}`}
          onClick={() => setMenuFor(menuFor === chat.id ? null : chat.id)}
          className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-500 hover:bg-slate-300/50 dark:text-slate-400 dark:hover:bg-slate-700 ${
            menuFor === chat.id ? 'opacity-100' : 'lg:opacity-0 lg:group-hover:opacity-100 lg:focus:opacity-100'
          }`}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
        {menuFor === chat.id && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setMenuFor(null)} />
            <div className="pai-fade absolute right-1 top-full z-50 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-800">
              {[
                { label: 'Rename', icon: Pencil, run: () => p.onRenameChat(chat), danger: false },
                { label: chat.pinned ? 'Unpin' : 'Pin', icon: chat.pinned ? PinOff : Pin, run: () => p.onTogglePin(chat), danger: false },
                { label: 'Delete', icon: Trash2, run: () => p.onDeleteChat(chat), danger: true },
              ].map((it) => (
                <button
                  key={it.label}
                  type="button"
                  onClick={() => {
                    setMenuFor(null);
                    it.run();
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-[14px] ${
                    it.danger
                      ? 'text-rose-600 hover:bg-rose-500/10 dark:text-rose-400'
                      : 'text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <it.icon className="h-4 w-4" />
                  {it.label}
                </button>
              ))}
            </div>
          </>
        )}
      </li>
    );
  };

  return (
    <>
      {p.open && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={p.onClose} aria-hidden="true" />}
      <aside
        aria-label="Navigation"
        className={`fixed inset-y-0 left-0 z-50 flex w-[86%] max-w-[320px] flex-col border-r border-slate-200 bg-[#F5F4ED] transition-transform duration-200 dark:border-slate-800 dark:bg-[#1F1E1D] lg:static lg:z-auto lg:w-[290px] lg:max-w-none lg:translate-x-0 ${
          p.open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <span className="font-claude-serif text-[26px] leading-none text-slate-900 dark:text-slate-50">Personal AI</span>
          <button type="button" onClick={p.onClose} aria-label="Close menu" className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800 lg:hidden">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-0.5 px-2 pt-2">
          <button
            type="button"
            onClick={() => {
              p.onNewChat();
              p.onClose();
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] font-medium text-slate-900 hover:bg-slate-200/60 dark:text-slate-50 dark:hover:bg-slate-800/70"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-white">
              <SquarePen className="h-3.5 w-3.5" />
            </span>
            New chat
          </button>
          <button
            type="button"
            onClick={() => {
              p.onOpenCommandPalette();
              p.onClose();
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70"
          >
            <Search className="h-5 w-5 text-slate-500 dark:text-slate-400" />
            Search
            <kbd className="ml-auto hidden rounded border border-slate-300 px-1.5 text-[11px] text-slate-500 dark:border-slate-600 lg:inline">⌘K</kbd>
          </button>
          {NAV.map((n) => {
            const active = p.activeNav === n.id && (n.id !== 'chats' || p.activeChatId === null);
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  p.onSelectNav(n.id);
                  if (n.id === 'chats') p.onNewChat();
                  p.onClose();
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] transition-colors ${
                  p.activeNav === n.id && n.id !== 'chats'
                    ? 'bg-slate-200/70 font-medium text-slate-900 dark:bg-slate-800 dark:text-slate-50'
                    : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <n.icon className="h-5 w-5 text-slate-500 dark:text-slate-400" />
                {n.label}
              </button>
            );
          })}
        </div>

        <nav className="mt-4 min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="Your chats">
          {pinned.length > 0 && (
            <section className="mb-4">
              <h2 className="px-3 pb-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Pinned</h2>
              <ul>{pinned.map(row)}</ul>
            </section>
          )}
          <section>
            <h2 className="px-3 pb-1 text-[13px] font-medium text-slate-500 dark:text-slate-400">Recents</h2>
            {recent.length === 0 ? (
              <p className="px-3 py-2 text-[14px] text-slate-500 dark:text-slate-400">Your conversations will show up here.</p>
            ) : (
              <ul>{recent.map(row)}</ul>
            )}
          </section>
        </nav>

        <div className="flex items-center gap-2 border-t border-slate-200 px-3 py-3 dark:border-slate-800">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[15px] font-semibold text-white">{initial}</span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[14px] font-medium text-slate-900 dark:text-slate-50">{p.userName || 'You'}</div>
            {p.userEmail && <div className="truncate text-[12px] text-slate-500 dark:text-slate-400">{p.userEmail}</div>}
          </div>
          <button
            type="button"
            aria-label="Settings"
            onClick={() => {
              p.onSelectNav('settings');
              p.onClose();
            }}
            className={`rounded-lg p-2 hover:bg-slate-200/60 dark:hover:bg-slate-800 ${p.activeNav === 'settings' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}
          >
            <Settings className="h-5 w-5" />
          </button>
          {p.onSignOut && (
            <button type="button" aria-label="Sign out" onClick={p.onSignOut} className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800">
              <LogOut className="h-5 w-5" />
            </button>
          )}
        </div>
      </aside>
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  Bot,
  Brain,
  Check,
  ChevronRight,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  Layers,
  PenLine,
  Play,
  RotateCw,
  Search,
  Terminal,
} from 'lucide-react';
import type { ArtifactItem, ChatAttachment, ChatMessage } from '../types';
import { CloseAiLogo } from './CloseAiLogo';

export interface PendingTurn {
  text: string;
  attachments?: ChatAttachment[];
  error: string;
}

interface MessageListProps {
  messages: ChatMessage[];
  sending: boolean;
  artifacts: ArtifactItem[];
  onOpenArtifact: (artifact: ArtifactItem) => void;
  onVerifyInSandbox: (code: string, language: string) => void;
  onPickStarterPrompt: (prompt: string) => void;
  greetingName?: string;
  /** A turn that FAILED. It is shown here only; it was never saved anywhere. */
  pending?: PendingTurn | null;
  onRetry?: () => void;
  onEditPending?: () => void;
}

const STARTERS = [
  { label: 'Code', icon: Code2, prompt: 'Write a TypeScript rate-limiter using the token-bucket algorithm and verify it in the code sandbox with a burst of sample requests.' },
  { label: 'Research', icon: Search, prompt: 'Search the web for the latest news on open-weight LLMs this month and summarize the three most important developments with sources.' },
  { label: 'Plan', icon: Bot, prompt: 'Act as an agent: design a scalable Supabase + Node.js architecture for an AI SaaS product, list the steps, then verify the SQL schema.' },
  { label: 'Write', icon: PenLine, prompt: 'আমার একটা প্রজেক্ট ডকুমেন্টেশন লিখে দাও — সংক্ষিপ্ত ভূমিকা, সেটআপ ধাপ, এবং ব্যবহারবিধি সহ।' },
  { label: 'Learn', icon: Globe, prompt: 'Explain how row level security works in Postgres with a small example, step by step.' },
];

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? 'Hello' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function MessageList({
  messages,
  sending,
  artifacts,
  onOpenArtifact,
  onVerifyInSandbox,
  onPickStarterPrompt,
  greetingName,
  pending,
  onRetry,
  onEditPending,
}: MessageListProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending, pending]);

  const copy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  if (messages.length === 0 && !sending && !pending) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-5 pb-6">
        <div className="pai-fade flex w-full max-w-2xl flex-col items-center text-center">
          <CloseAiLogo className="h-12 w-12" />
          <h1 className="font-claude-serif mt-5 text-[32px] leading-[1.15] text-slate-900 dark:text-slate-50 sm:text-[42px]">
            {greeting()}
            {greetingName ? `, ${greetingName}` : ''}
          </h1>
          <p className="mt-2 text-[16px] text-slate-500 dark:text-slate-400">What shall we work on?</p>
          <div className="mt-7 flex flex-wrap justify-center gap-2">
            {STARTERS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => onPickStarterPrompt(s.prompt)}
                className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 text-[15px] text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <s.icon className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const userBubble = (key: string, text: string, atts?: ChatAttachment[]) => (
    <div key={key} className="flex justify-end">
      <div className="max-w-[88%] rounded-2xl bg-slate-100 px-4 py-3 text-[16px] leading-[1.65] text-slate-900 dark:bg-slate-800 dark:text-slate-50">
        {atts && atts.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {atts.map((a) => (
              <span key={a.id} className="rounded-md bg-slate-200/80 px-2 py-0.5 text-[12.5px] text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                {a.name}
              </span>
            ))}
          </div>
        )}
        <p className="whitespace-pre-wrap break-words">{text}</p>
      </div>
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-8 px-4 py-6 sm:px-6">
        {messages.map((msg) => {
          if (msg.role === 'user') return userBubble(msg.id, msg.content, msg.attachments);

          const linked = (msg.artifactIds || []).map((id) => artifacts.find((a) => a.id === id)).filter(Boolean) as ArtifactItem[];
          const thoughtOpen = Boolean(open[msg.id]);

          return (
            <article key={msg.id} className="pai-fade space-y-3">
              {msg.thinkingSummary && (
                <div>
                  <button
                    type="button"
                    onClick={() => setOpen((p) => ({ ...p, [msg.id]: !p[msg.id] }))}
                    className="flex items-center gap-1.5 text-[14px] text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    <Brain className="h-4 w-4" />
                    Thought process
                    <ChevronRight className={`h-4 w-4 transition-transform ${thoughtOpen ? 'rotate-90' : ''}`} />
                  </button>
                  {thoughtOpen && (
                    <div className="mt-2 whitespace-pre-wrap border-l-2 border-slate-200 pl-3.5 text-[14px] leading-relaxed text-slate-600 dark:border-slate-700 dark:text-slate-400">
                      {msg.thinkingSummary}
                    </div>
                  )}
                </div>
              )}

              {msg.toolSteps && msg.toolSteps.length > 0 && (
                <div className="space-y-1.5">
                  {msg.toolSteps.map((s) => (
                    <div key={s.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2 text-[13.5px] dark:border-slate-700">
                      <Terminal className={`h-4 w-4 shrink-0 ${s.status === 'completed' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`} />
                      <span className="shrink-0 font-mono text-[13px] text-slate-800 dark:text-slate-100">{s.toolName}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">{s.outputSummary}</span>
                      <span className="shrink-0 tabular-nums text-[12px] text-slate-500 dark:text-slate-400">{s.durationMs}ms</span>
                    </div>
                  ))}
                </div>
              )}

              {msg.mediaOutputs && msg.mediaOutputs.length > 0 && (
                <div className="grid gap-3">
                  {msg.mediaOutputs.filter((m) => m.dataUrl).map((m, i) => (
                    <div key={i} className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                      {m.type === 'image' && <img src={m.dataUrl} alt={m.caption || 'Generated image'} className="max-h-[480px] w-full object-contain" />}
                      {m.type === 'video' && <video src={m.dataUrl} controls className="max-h-[480px] w-full bg-black" />}
                    </div>
                  ))}
                </div>
              )}

              {msg.content && (
                <div className="prose-answer text-slate-900 dark:text-slate-100">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ children }) => <h1 className="mt-6 text-[22px] font-semibold leading-snug">{children}</h1>,
                      h2: ({ children }) => <h2 className="mt-5 text-[19px] font-semibold leading-snug">{children}</h2>,
                      h3: ({ children }) => <h3 className="mt-4 text-[17px] font-semibold leading-snug">{children}</h3>,
                      ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-6 marker:text-slate-400">{children}</ul>,
                      ol: ({ children }) => <ol className="list-decimal space-y-1.5 pl-6 marker:text-slate-400">{children}</ol>,
                      blockquote: ({ children }) => <blockquote className="border-l-2 border-slate-300 pl-4 text-slate-600 dark:border-slate-600 dark:text-slate-300">{children}</blockquote>,
                      a: ({ href, children }) => (
                        <a href={href} target="_blank" rel="noopener noreferrer" className="text-amber-700 underline decoration-amber-700/40 underline-offset-2 hover:decoration-amber-700 dark:text-amber-400">
                          {children}
                        </a>
                      ),
                      table: ({ children }) => (
                        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                          <table className="w-full text-left text-[14px]">{children}</table>
                        </div>
                      ),
                      th: ({ children }) => <th className="border-b border-slate-200 bg-slate-100 px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-800">{children}</th>,
                      td: ({ children }) => <td className="border-b border-slate-200/70 px-3 py-2 dark:border-slate-700/70">{children}</td>,
                      hr: () => <hr className="border-slate-200 dark:border-slate-700" />,
                      code({ className, children, ...props }) {
                        const match = /language-(\w+)/.exec(className || '');
                        const codeStr = String(children).replace(/\n$/, '');
                        const block = Boolean(match) || codeStr.includes('\n');
                        if (!block) {
                          return (
                            <code className="rounded-md bg-slate-200/70 px-1.5 py-0.5 font-mono text-[14px] text-slate-900 dark:bg-slate-700 dark:text-slate-100" {...props}>
                              {children}
                            </code>
                          );
                        }
                        const lang = match?.[1] || 'text';
                        const id = `${msg.id}_${codeStr.slice(0, 16)}`;
                        const runnable = ['javascript', 'js', 'typescript', 'ts', 'json', 'python', 'sql'].includes(lang.toLowerCase());
                        return (
                          <div className="my-1 overflow-hidden rounded-xl bg-[#1F1E1D] ring-1 ring-black/10 dark:ring-white/10">
                            <div className="flex items-center justify-between px-4 py-2 text-[12.5px] text-slate-400">
                              <span className="font-mono">{lang}</span>
                              <div className="flex items-center gap-1">
                                {runnable && (
                                  <button type="button" onClick={() => onVerifyInSandbox(codeStr, lang)} className="flex items-center gap-1 rounded-md px-2 py-1 text-emerald-400 hover:bg-white/10">
                                    <Play className="h-3.5 w-3.5" />
                                    Verify
                                  </button>
                                )}
                                <button type="button" onClick={() => copy(id, codeStr)} className="flex items-center gap-1 rounded-md px-2 py-1 hover:bg-white/10">
                                  {copied === id ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                                  {copied === id ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            </div>
                            <pre className="overflow-x-auto px-4 pb-4 text-[13.5px] leading-relaxed text-slate-100">
                              <code>{codeStr}</code>
                            </pre>
                          </div>
                        );
                      },
                    }}
                  >
                    {msg.content}
                  </ReactMarkdown>
                </div>
              )}

              {linked.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {linked.map((a) => (
                    <button key={a.id} type="button" onClick={() => onOpenArtifact(a)} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-[14px] text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700">
                      <Layers className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      {a.title}
                      <span className="text-[12px] text-slate-500">{a.verified ? 'Verified' : 'Open'}</span>
                    </button>
                  ))}
                </div>
              )}

              {msg.groundingSources && msg.groundingSources.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {msg.groundingSources.map((src) => (
                    <a key={src.uri} href={src.uri} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1 text-[13px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">
                      <span className="max-w-[200px] truncate">{src.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}

              {msg.content && (
                <div className="flex items-center gap-1 pt-0.5 text-slate-500 dark:text-slate-400">
                  <button type="button" onClick={() => copy(msg.id, msg.content)} aria-label="Copy answer" className="rounded-lg p-1.5 hover:bg-slate-200/60 dark:hover:bg-slate-800">
                    {copied === msg.id ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                  </button>
                  {msg.modelId && <span className="ml-1 truncate text-[12px]">{msg.modelId}{msg.thinkingTier ? ` · think ${msg.thinkingTier}` : ''}</span>}
                </div>
              )}
            </article>
          );
        })}

        {pending && (
          <>
            {!(messages.length && messages[messages.length - 1].role === 'user' && messages[messages.length - 1].content === pending.text) &&
              userBubble('pending-user', pending.text, pending.attachments)}
            <div role="alert" className="pai-fade rounded-2xl border border-rose-500/30 bg-rose-500/[0.07] p-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-medium text-slate-900 dark:text-slate-50">Couldn’t get an answer</div>
                  <p className="mt-1 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">{pending.error}</p>
                  <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">Nothing was saved. Retrying sends the same message again.</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={onRetry} disabled={sending} className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-[14.5px] font-medium text-white hover:bg-amber-600 disabled:opacity-60">
                      <RotateCw className={`h-4 w-4 ${sending ? 'animate-spin' : ''}`} />
                      Retry
                    </button>
                    <button type="button" onClick={onEditPending} className="rounded-xl px-4 py-2.5 text-[14.5px] text-slate-700 hover:bg-slate-200/60 dark:text-slate-200 dark:hover:bg-slate-800">
                      Edit message
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        {sending && (
          <div className="flex items-center gap-3 text-[14.5px] text-slate-500 dark:text-slate-400" aria-live="polite">
            <CloseAiLogo className="h-6 w-6 animate-spin [animation-duration:3s]" />
            <span className="flex items-center gap-1">
              Thinking
              <span className="pai-dot">.</span>
              <span className="pai-dot [animation-delay:0.2s]">.</span>
              <span className="pai-dot [animation-delay:0.4s]">.</span>
            </span>
          </div>
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}

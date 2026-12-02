import { useState } from 'react';
import { Check, Code2, Copy, Download, Eye, Play, X } from 'lucide-react';
import type { ArtifactItem } from '../types';

interface ArtifactPanelProps {
  artifact: ArtifactItem | null;
  artifacts: ArtifactItem[];
  onSelectArtifact: (art: ArtifactItem) => void;
  onClose: () => void;
  onVerifyInSandbox: (code: string, language: string) => void;
}

export function ArtifactPanel({
  artifact,
  artifacts,
  onSelectArtifact,
  onClose,
  onVerifyInSandbox,
}: ArtifactPanelProps) {
  const [viewMode, setViewMode] = useState<'code' | 'preview'>('code');
  const [copied, setCopied] = useState(false);

  const active = artifact ?? artifacts[0] ?? null;

  const canPreviewHtml =
    active && (active.kind === 'html' || active.kind === 'svg');

  const handleCopy = async () => {
    if (!active) return;
    await navigator.clipboard.writeText(active.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDownload = () => {
    if (!active) return;
    const blob = new Blob([active.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = active.title;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      className="flex h-full w-full flex-col border-l border-slate-200 bg-slate-50 dark:border-slate-800/80 dark:bg-[#2B2B29] lg:w-[440px] xl:w-[500px] shrink-0"
      aria-label="Artifact and Canvas inspector"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            {active ? active.title : 'Artifacts & Canvas'}
          </h2>
          {active && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {active.language || active.kind}
              {active.verified ? ' · Sandbox Verified' : ''}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close artifact panel"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {artifacts.length > 1 && (
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 px-3 py-2 dark:border-slate-800">
          {artifacts.slice(0, 8).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectArtifact(item)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                active?.id === item.id
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              {item.title}
            </button>
          ))}
        </div>
      )}

      {!active ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <Code2 className="h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
            No artifacts generated yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Ask Personal AI to write code, HTML/CSS, SVG diagrams, or documentation to inspect and download them here.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2 dark:border-slate-800">
            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  viewMode === 'code'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>Source</span>
              </button>
              {canPreviewHtml && (
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    viewMode === 'preview'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Preview</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {['javascript', 'js', 'typescript', 'ts', 'json', 'python', 'sql'].includes(
                (active.language || '').toLowerCase()
              ) && (
                <button
                  type="button"
                  onClick={() => onVerifyInSandbox(active.content, active.language || 'javascript')}
                  className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-500/10 dark:border-slate-800 dark:text-emerald-400"
                >
                  <Play className="h-3 w-3" />
                  <span>Verify</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Copy artifact source"
                className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                aria-label="Download artifact file"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-auto p-4">
            {viewMode === 'preview' && canPreviewHtml ? (
              <iframe
                title={active.title}
                sandbox=""
                srcDoc={active.content}
                className="h-full min-h-[420px] w-full rounded-xl border border-slate-200 bg-white dark:border-slate-800"
              />
            ) : (
              <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 dark:border-slate-800">
                <code>{active.content}</code>
              </pre>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

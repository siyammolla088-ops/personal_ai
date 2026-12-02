import { useState } from 'react';
import { Code2, FileText, Globe, Image as ImageIcon, Layers, Trash2 } from 'lucide-react';
import type { ArtifactItem } from '../types';
import { ConfirmDialog } from './Dialogs';
import { Badge, Button, Card, EmptyState, PageShell } from './ui';

interface ArtifactsGalleryViewProps {
  artifacts: ArtifactItem[];
  onInspectArtifact: (art: ArtifactItem) => void;
  onDeleteArtifact: (id: string) => void;
}

const ICON: Record<ArtifactItem['kind'], typeof Code2> = { code: Code2, html: Globe, markdown: FileText, svg: ImageIcon, json: Code2, doc: FileText };

export function ArtifactsGalleryView({ artifacts, onInspectArtifact, onDeleteArtifact }: ArtifactsGalleryViewProps) {
  const [toDelete, setToDelete] = useState<ArtifactItem | null>(null);
  return (
    <PageShell title="Artifacts" subtitle="Code, pages and documents the AI created for you. Open one to view, copy or verify it." width="max-w-4xl">
      {artifacts.length === 0 ? (
        <EmptyState icon={<Layers className="h-6 w-6" />} title="Nothing here yet" body="When the AI writes code, a page or a document, it appears here so you can find it later." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {artifacts.map((a) => {
            const Icon = ICON[a.kind] ?? FileText;
            return (
              <Card key={a.id} className="group flex flex-col overflow-hidden">
                <button type="button" onClick={() => onInspectArtifact(a)} className="flex-1 p-5 text-left">
                  <div className="mb-3 flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400"><Icon className="h-[18px] w-[18px]" /></span>
                    <h3 className="min-w-0 flex-1 truncate text-[15.5px] font-semibold text-slate-900 dark:text-slate-50">{a.title}</h3>
                  </div>
                  <pre className="line-clamp-4 overflow-hidden whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">{a.content.slice(0, 260)}</pre>
                </button>
                <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-2.5 dark:border-slate-700">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge>{a.language || a.kind}</Badge>
                    {a.verified && <Badge tone="good">Verified</Badge>}
                    <span className="text-[12px] text-slate-500">{new Date(a.updatedAt).toLocaleDateString()}</span>
                  </div>
                  <Button variant="danger" aria-label={`Delete ${a.title}`} onClick={() => setToDelete(a)} className="!px-2.5 !py-1.5"><Trash2 className="h-4 w-4" /></Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <ConfirmDialog open={Boolean(toDelete)} title="Delete artifact?" body={`“${toDelete?.title ?? ''}” will be permanently deleted.`} confirmLabel="Delete" danger onConfirm={() => { if (toDelete) onDeleteArtifact(toDelete.id); setToDelete(null); }} onCancel={() => setToDelete(null)} />
    </PageShell>
  );
}

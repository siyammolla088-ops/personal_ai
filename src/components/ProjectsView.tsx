import { useState } from 'react';
import { FolderKanban, MessageSquarePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import type { ProjectWorkspace } from '../types';
import { ConfirmDialog } from './Dialogs';
import { Button, Card, EmptyState, PageShell, Row, TextArea, TextInput } from './ui';

interface ProjectsViewProps {
  projects: ProjectWorkspace[];
  onSaveProject: (proj: Partial<ProjectWorkspace>) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
  onStartChatInProject: (project: ProjectWorkspace) => void;
}

const blank: Partial<ProjectWorkspace> = { name: '', description: '', systemInstructions: '', knowledgeNotes: '', defaultModelId: 'gemini-4-hydrogen' };

export function ProjectsView({ projects, onSaveProject, onDeleteProject, onStartChatInProject }: ProjectsViewProps) {
  const [editing, setEditing] = useState<Partial<ProjectWorkspace> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<ProjectWorkspace | null>(null);

  const save = async () => {
    if (!editing?.name?.trim()) return setError('Give the project a name.');
    setSaving(true);
    setError(null);
    try {
      await onSaveProject(editing);
      setEditing(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the project');
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    const up = (k: keyof ProjectWorkspace, v: string) => setEditing((p) => ({ ...p, [k]: v }));
    return (
      <PageShell title={editing.id ? 'Edit project' : 'New project'} subtitle="Every chat started in a project follows its instructions and knowledge.">
        <Card>
          <Row stacked label="Name"><TextInput value={editing.name ?? ''} onChange={(e) => up('name', e.target.value)} placeholder="e.g. My Flutter app" /></Row>
          <Row stacked label="Short description"><TextInput value={editing.description ?? ''} onChange={(e) => up('description', e.target.value)} placeholder="What is this project about?" /></Row>
          <Row stacked label="Instructions for the AI" description="How the AI should behave in this project."><TextArea rows={5} value={editing.systemInstructions ?? ''} onChange={(e) => up('systemInstructions', e.target.value)} placeholder="Always answer in Bengali. Use TypeScript. Explain every step." /></Row>
          <Row stacked label="Knowledge notes" description="Facts, rules or context the AI should always remember here."><TextArea rows={6} value={editing.knowledgeNotes ?? ''} onChange={(e) => up('knowledgeNotes', e.target.value)} placeholder="Tech stack, naming rules, API details…" /></Row>
          <Row stacked label="Default model id"><TextInput value={editing.defaultModelId ?? ''} onChange={(e) => up('defaultModelId', e.target.value)} /></Row>
        </Card>
        {error && <p className="mt-3 text-[14px] text-rose-600 dark:text-rose-400">{error}</p>}
        <div className="mt-5 flex gap-2">
          <Button variant="primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save project'}</Button>
          <Button variant="ghost" onClick={() => { setEditing(null); setError(null); }}>Cancel</Button>
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell
      title="Projects"
      subtitle="Keep related chats together with shared instructions and notes."
      actions={<Button variant="primary" onClick={() => setEditing(blank)}><Plus className="h-4 w-4" /> New project</Button>}
    >
      {projects.length === 0 ? (
        <EmptyState icon={<FolderKanban className="h-6 w-6" />} title="No projects yet" body="Create a project for each thing you work on, so the AI always knows the context." action={<Button variant="primary" onClick={() => setEditing(blank)}><Plus className="h-4 w-4" /> Create your first project</Button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {projects.map((p) => (
            <Card key={p.id} className="flex flex-col p-5">
              <h3 className="text-[17px] font-semibold text-slate-900 dark:text-slate-50">{p.name}</h3>
              <p className="mt-1 line-clamp-2 min-h-[2.75rem] text-[14px] leading-relaxed text-slate-500 dark:text-slate-400">{p.description || 'No description'}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button variant="primary" onClick={() => onStartChatInProject(p)}><MessageSquarePlus className="h-4 w-4" /> New chat</Button>
                <Button variant="ghost" aria-label="Edit project" onClick={() => setEditing(p)}><Pencil className="h-4 w-4" /></Button>
                <Button variant="danger" aria-label="Delete project" onClick={() => setToDelete(p)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <ConfirmDialog open={Boolean(toDelete)} title="Delete project?" body={`“${toDelete?.name ?? ''}” will be removed. Its chats are kept.`} confirmLabel="Delete" danger onConfirm={async () => { if (toDelete) await onDeleteProject(toDelete.id); setToDelete(null); }} onCancel={() => setToDelete(null)} />
    </PageShell>
  );
}

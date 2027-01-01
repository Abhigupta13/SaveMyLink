'use client';

import { useState, useEffect, useCallback } from 'react';
import { hintFor } from '@/lib/nav';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Users, CheckSquare, Mic, FolderOpen, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { listProjects, createProject, getProjectStats, deleteProject, renameProject } from '@/actions/project';
import { useUser } from '@/components/UserContext';
import FeatureOff from '@/components/FeatureOff';
import { useFeedback } from '@/components/ui/Feedback';
import Loading from '@/components/ui/Loading';
import LoadError from '@/components/ui/LoadError';
import QuickAdd from '@/components/QuickAdd';

export default function ProjectsPage() {
  const { toast } = useFeedback();
  const { data: session, status } = useSession();
  const { confirm } = useFeedback();
  const { isFeatureOff } = useUser();
  const projectsOff = isFeatureOff('projects');
  const router = useRouter();
  const [projects, setProjects] = useState<any[]>([]);
  const [stats, setStats] = useState<Record<string, { open: number; done: number; moms: number }>>({});
  const [loading, setLoading] = useState(true);
  // Distinct from "no projects": empty means empty, this means we could not find out.
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const myId = (session?.user as { id?: string } | undefined)?.id;

  const load = useCallback(async () => {
    // listProjects, not getProjects: this grid draws a name and three counts, and the full
    // version also resolves a display name for every member of every group to render none of them.
    setFailed(false);
    try {
      const [p, s] = await Promise.all([listProjects(), getProjectStats()]);
      // The project list is the page. Stats are decoration on each card, so a stats failure
      // leaves the cards standing with zeroes rather than replacing the whole grid with an error.
      if (p.success) setProjects(p.projects || []);
      else setFailed(true);
      if (s.success) setStats(s.stats || {});
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (status === 'authenticated' && !projectsOff) load(); }, [status, load, projectsOff]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || creating) return;
    setCreating(true);
    const res = await createProject(name);
    setCreating(false);
    if (res.success) { setName(''); router.push(`/projects/${res.project._id}`); }
    else toast(res.error || 'Something went wrong', 'error');
  };

  if (projectsOff) return <FeatureOff feature="projects" />;

  if (status === 'unauthenticated') {
    return (
      <div className="container" style={{ padding: '80px 16px', textAlign: 'center' }}>
        <h2 className="page-title">Project groups</h2>
        <p className="page-subtitle" style={{ marginBottom: '24px' }}>Sign in to see your groups.</p>
        <Link href="/auth/signin" className="btn-primary" style={{ display: 'inline-block', padding: '12px 32px', borderRadius: '14px', fontWeight: 800 }}>Sign in</Link>
      </div>
    );
  }

  return (
    <div className="container" style={{ padding: '24px 16px 120px' }}>
      <header style={{ marginBottom: '18px' }}>
        {/* "Project groups" says what it is — people plus their work, not a list of projects.
            The nav stays the short "Projects": a rail label has no room to explain itself. */}
        <h1 className="page-title">Project groups</h1>
        {projects.length > 0 && (
          <p className="page-subtitle">{projects.length} group{projects.length > 1 ? 's' : ''}</p>
        )}
      </header>

      <QuickAdd
        kind="project"
        data-tour="project-add"
        titleLabel="Project name"
        placeholder="New project…"
        title={name}
        onTitleChange={setName}
        onSubmit={handleCreate}
        submitLabel="Create"
        submitBusy={creating}
        submitDisabled={creating}
      />

      {loading ? (
        <Loading label="Loading your projects" />
      ) : failed ? (
        <LoadError what="your projects" onRetry={load} />
      ) : projects.length === 0 ? (
        <div className="empty-state">
          <p style={{ fontWeight: 800, marginBottom: '4px' }}>No projects yet</p>
          <p className="empty-hint">{hintFor('/projects')}</p>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Create one above to group tasks, meetings, notes and people together.</p>
        </div>
      ) : (
        <div className="project-grid">
          {projects.map(p => {
            const s = stats[p._id] || { open: 0, done: 0, moms: 0 };
            const people = new Set([p.ownerId?.email, ...(p.memberEmails || []), ...(p.viewerEmails || [])].filter(Boolean)).size;
            const ownerId = p.ownerId?._id || p.ownerId;
            const canManage = myId && ownerId && String(ownerId) === String(myId);
            return (
              <div key={p._id} className="project-card" style={{ position: 'relative' }}>
                <Link href={`/projects/${p._id}`} style={{ display: 'flex', flex: 1, minWidth: 0, gap: 12, alignItems: 'flex-start', textDecoration: 'none', color: 'inherit' }}>
                  <div className="project-card-icon"><FolderOpen size={18} /></div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="project-card-name">{p.name}</div>
                    <div className="project-card-meta">
                      <span><CheckSquare size={12} /> {s.open} open</span>
                      <span><Mic size={12} /> {s.moms}</span>
                      <span><Users size={12} /> {people}</span>
                    </div>
                  </div>
                </Link>
                {canManage && (
                  <>
                    <button type="button" className="icon-btn" aria-label="Project options" onClick={() => setMenuId(menuId === p._id ? null : p._id)}>
                      <MoreVertical size={16} />
                    </button>
                    {menuId === p._id && (
                      <div className="row-menu" style={{ position: 'absolute', right: 8, top: 40, zIndex: 5 }}>
                        <button type="button" role="menuitem" onClick={async () => {
                          const next = window.prompt('Rename project', p.name);
                          if (!next?.trim() || next.trim() === p.name) { setMenuId(null); return; }
                          const res = await renameProject(p._id, next.trim());
                          setMenuId(null);
                          if (res.success) load();
                          else toast(res.error || 'Could not rename', 'error');
                        }}><Pencil size={16} /> Rename</button>
                        <button type="button" role="menuitem" className="danger" onClick={async () => {
                          if (!(await confirm({ title: 'Delete this project?', danger: true, confirmLabel: 'Delete' }))) return;
                          const res = await deleteProject(p._id);
                          setMenuId(null);
                          if (res.success) load();
                          else toast(res.error || 'Could not delete', 'error');
                        }}><Trash2 size={16} /> Delete</button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

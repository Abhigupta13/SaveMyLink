'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSession } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import { getProjects, createProject, deleteProject, renameProject } from '@/actions/project';
import { AppCacheNs } from '@/lib/appDataCache';
import { runStaleQuery } from '@/lib/runStaleQuery';
import ProjectPicker from '@/components/ProjectPicker';
import MomSection from '@/components/MomSection';
import { useFeedback } from '@/components/ui/Feedback';
import PageHeader from '@/components/ui/PageHeader';
import LoadError from '@/components/ui/LoadError';

function MomPageInner() {
  const { toast } = useFeedback();
  const { data: session, status } = useSession();
  const params = useSearchParams();
  const [projects, setProjects] = useState<any[]>([]);
  const [active, setActive] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [, setRefreshing] = useState(false);
  const [projectsFailed, setProjectsFailed] = useState(false);
  const myEmail = (session?.user?.email || '').toLowerCase();

  useEffect(() => {
    if (status !== 'authenticated') return;
    runStaleQuery({
      namespace: AppCacheNs.projects,
      cacheKey: 'list',
      ui: { setLoading, setRefreshing, setFailed: setProjectsFailed },
      fetch: async () => {
        const res = await getProjects();
        if (!res.success) throw new Error(res.error || 'Failed');
        return res.projects || [];
      },
      apply: (list) => {
        setProjects(list);
        const wanted = params.get('project');
        setActive(list.find((p: any) => p._id === wanted) || null);
      },
    }).catch(() => {});
  }, [status, params]);

  // Personal meetings still need me in the assignee list
  const memberOptions = [...new Set([myEmail, active?.ownerId?.email, ...(active?.memberEmails || [])])].filter(Boolean);

  return (
    <div className="container" style={{ padding: '24px 16px 120px' }}>
      <PageHeader title="Meetings" />

      {projectsFailed && !loading && (
        <LoadError what="your projects" onRetry={() => window.location.reload()} />
      )}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '60px' }}><div className="loading-spinner"></div></div>
      ) : (
        <>
          <div style={{ marginBottom: '20px' }}>
            <ProjectPicker
              projects={projects}
              activeId={active?._id || null}
              onSelect={p => setActive(p)}
              onCreate={async (name) => {
                const res = await createProject(name);
                if (res.success) { const list = [...projects, res.project]; setProjects(list); setActive(res.project); }
                else toast(res.error || 'Something went wrong', 'error');
                return res;
              }}
              onRename={async (proj, name) => {
                const res = await renameProject(proj._id, name);
                if (res.success) {
                  setProjects(ps => ps.map(x => x._id === proj._id ? { ...x, name } : x));
                  if (active?._id === proj._id) setActive({ ...active, name });
                } else toast(res.error || 'Something went wrong', 'error');
                return res;
              }}
              onDelete={async (proj) => {
                const res = await deleteProject(proj._id);
                if (res.success) {
                  const rest = projects.filter(x => x._id !== proj._id);
                  setProjects(rest);
                  if (active?._id === proj._id) setActive(rest[0] || null);
                } else toast(res.error || 'Something went wrong', 'error');
                return res;
              }}
            />
          </div>

          <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', fontWeight: 600, margin: '-10px 0 16px' }}>
            {active
              ? `Items default to ${active.name} — change any of them below before creating.`
              : 'Personal: every item is routed from what was said, and stays personal if no project fits.'}
          </p>

          <MomSection
            key={active?._id || 'personal'}
            project={active}
            projects={projects}
            myEmail={myEmail}
            memberOptions={memberOptions}
            onTasksCreated={() => {}}
            highlightMomId={params.get('id')}
          />
        </>
      )}
    </div>
  );
}

export default function MomClient() {
  return <Suspense fallback={null}><MomPageInner /></Suspense>;
}

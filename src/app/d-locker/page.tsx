'use client'

import { useState, useEffect, useCallback, useRef } from 'react';
import { hintFor } from '@/lib/nav';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { getDocuments, addDocument, deleteDocument, moveDocument, fileDocumentUnderProject, renameDocument } from '@/actions/document';
import PageHeader from '@/components/ui/PageHeader';
import FeatureTabs from '@/components/ui/FeatureTabs';
import { useOpenById } from '@/hooks/useOpenById';
import { goConnectDrive } from '@/lib/driveConnect';
import { useDriveGate } from '@/components/useDriveGate';
import { getProjects } from '@/actions/project';
import DocPreviewModal from '@/components/DocPreviewModal';
import { kindOfDoc, extOfDoc } from '@/components/DocFilePreview';
import { listCachedFiles, type CachedFileMeta } from '@/lib/offlineFileCache';
import { useFeedback } from '@/components/ui/Feedback';
import Loading from '@/components/ui/Loading';
import LoadError from '@/components/ui/LoadError';
import { useShareNotice } from '@/components/ShareNotice';
import { useUser } from '@/components/UserContext';
import { SafeBanner, SafeEmpty, PrivateToggle, droppedPrivacy } from '@/components/PrivateSafe';
import OfflineSavedBanner from '@/components/OfflineSavedBanner';
import { useOfflineListPersist } from '@/hooks/useOfflineListPersist';
import { useAppOnline } from '@/hooks/useAppOnline';

interface DocType {
  _id: string;
  name: string;
  folder?: string;
  projectId?: { _id: string; name: string } | null;   // populated when shared with a project
  type: 'file' | 'link';
  url: string;
  mimeType?: string;
  size?: number;
  createdAt: string;
}

const ALL = 'All';
const DEFAULT_FOLDER = 'Personal';

export default function DLockerPage() {
  const { toast, confirm } = useFeedback();
  const { confirmShare, shareDialog } = useShareNotice();
  const { privateSafe } = useUser();
  const online = useAppOnline();
  const { persist, durableRead } = useOfflineListPersist('locker');
  // Asks before the picker rather than after the upload: documents go to the user own Drive, so
  // with none connected the file dialog can only ever end in a failure.
  const ensureDrive = useDriveGate();
  const { status } = useSession();
  const router = useRouter();
  
  const [docs, setDocs] = useState<DocType[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [activeFolder, setActiveFolder] = useState<string>(ALL);
  const [isLoading, setIsLoading] = useState(true);
  // Distinct from "no documents": empty means empty, this means we could not find out.
  const [failed, setFailed] = useState(false);
  const [isAddingDoc, setIsAddingDoc] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [preview, setPreview] = useState<any | null>(null);
  const [cachedOffline, setCachedOffline] = useState<CachedFileMeta[]>([]);

  // Form state
  const [docType, setDocType] = useState<'file' | 'link'>('file');
  const [docName, setDocName] = useState('');
  const [docFolder, setDocFolder] = useState(DEFAULT_FOLDER);
  const [docProject, setDocProject] = useState('');   // '' = my locker only
  // Uploading with the safe open files into the safe. Anything else drops the document into the
  // half of the locker the user cannot currently see.
  const [docPrivate, setDocPrivate] = useState(false);
  useEffect(() => {
    queueMicrotask(() => { setDocPrivate(privateSafe); });
  }, [privateSafe]);
  const [externalLink, setExternalLink] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  /* The name the picker last filled in. Choosing a file names the document for you — nobody wants
     to retype "Electricity bill March.pdf" — but only while the box still holds what we put there.
     The moment somebody types their own name it is theirs, and re-picking a file will not eat it. */
  const autoNamed = useRef('');
  const docFileRef = useRef<HTMLInputElement>(null);

  const pickFile = (file: File | null) => {
    setSelectedFile(file);
    if (!file) return;
    const untouched = !docName.trim() || docName === autoNamed.current;
    if (untouched) { autoNamed.current = file.name; setDocName(file.name); }
  };

  /* A throw used to leave the spinner running forever, and a response with no `docs` rendered
     "Your Digi Locker is empty" — the worst wording in the app to show someone whose documents
     merely failed to load. `failed` keeps empty and broken apart. */
  const fetchDocs = useCallback(async () => {
    setIsLoading(true);
    setFailed(false);
    try {
      const res = await getDocuments();
      if (res.docs) {
        setDocs(res.docs);
        setFailed(false);
        setCachedOffline([]);
        await persist(res.docs);
      } else {
        setFailed(true);
        const raw = await durableRead().catch(() => null);
        const fromSnap = raw
          ? (Array.isArray(raw) ? raw : (raw as { docs?: DocType[] }).docs)
          : null;
        if (fromSnap?.length) setDocs(fromSnap as DocType[]);
        listCachedFiles().then(setCachedOffline).catch(() => setCachedOffline([]));
      }
    } catch {
      setFailed(true);
      const raw = await durableRead().catch(() => null);
      const fromSnap = raw
        ? (Array.isArray(raw) ? raw : (raw as { docs?: DocType[] }).docs)
        : null;
      if (fromSnap?.length) setDocs(fromSnap as DocType[]);
      listCachedFiles().then(setCachedOffline).catch(() => setCachedOffline([]));
    } finally {
      setIsLoading(false);
    }
  }, [persist, durableRead]);

  useEffect(() => {
    queueMicrotask(() => {
      if (status === 'unauthenticated') {
        router.push('/auth/signin');
      } else if (status === 'authenticated') {
        void fetchDocs();
        getProjects().then(r => { if (r.success) setProjects(r.projects || []); }).catch(() => {});
      }
    });
  }, [status, router, fetchDocs]);

  // Folders in use, straight off the documents — anything saved before folders existed has no
  // folder field at all, so it reads as Personal here and in the filter below, consistently.
  const folders = [...new Set(docs.map(d => d.folder || DEFAULT_FOLDER))].sort((a, b) => a.localeCompare(b));
  // Folders are personal filing. Sharing with a project is a separate, real thing now —
  // it used to be faked by naming a folder after a project, which shared nothing.
  const folderOptions = [...new Set([DEFAULT_FOLDER, ...folders])];
  const visibleDocs = activeFolder === ALL ? docs : docs.filter(d => (d.folder || DEFAULT_FOLDER) === activeFolder);

  const handleMove = async (id: string, folder: string) => {
    const target = folder.trim();
    if (!target) return;
    const res = await moveDocument(id, target);
    if (res.success) { setPreview((p: any) => p && { ...p, folder: target }); fetchDocs(); }
    else toast(res.error || 'Could not move it', 'error');
  };

  const handleShareWithProject = async (id: string, projectId: string) => {
    if (!(await confirmShare(projects.find(p => p._id === projectId)))) return;
    const res = await fileDocumentUnderProject(id, projectId);
    if (res.success) {
      // Sharing a document out of the safe is exactly the move that would leave a padlock on
      // something the whole group can open.
      if (res.privacyDropped) toast(droppedPrivacy(projects.find(p => p._id === projectId)?.name), 'info');
      const project = projects.find(p => p._id === projectId) || null;
      // It leaves the locker at this point — the list behind the dialog is personal filing only —
      // so close the preview and name where it has gone instead of blinking a row out of existence.
      setPreview(null);
      toast(`Moved to ${project?.name || 'the group'} — it is in that group's Files now.`, 'success');
      fetchDocs();
    } else toast(res.error || 'Could not share it', 'error');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docName) { toast('Please enter a name', 'error'); return; }
    if (!(await confirmShare(projects.find(p => p._id === docProject)))) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append('name', docName);
    formData.append('type', docType);
    formData.append('folder', docFolder);
    formData.append('projectId', docProject);
    // Sent as asked for, not as decided: privacyOnWrite has the final word server-side, and
    // privacyDropped comes back when a group overruled it.
    formData.set('isPrivate', String(docPrivate));

    if (docType === 'file' && selectedFile) {
      formData.append('file', selectedFile);
    } else if (docType === 'link') {
      formData.append('externalLink', externalLink);
    } else {
      setIsUploading(false);
      toast('Please select a file or enter a link', 'error');
      return;
    }

    const res = await addDocument(formData);
    setIsUploading(false);
    
    if (res.success) {
      if (res.privacyDropped) toast(droppedPrivacy(projects.find(p => p._id === docProject)?.name), 'info');
      setIsAddingDoc(false);
      setDocName('');
      setExternalLink('');
      setSelectedFile(null);
      autoNamed.current = '';
      setActiveFolder(docFolder);   // land on the folder you just filed into
      if (docProject) {
        toast(`Saved to ${projects.find(p => p._id === docProject)?.name || 'the group'} — find it in that group's Files.`, 'success');
      }
      fetchDocs();
    } else if (res.needsDrive) {
      // Not an error, a missing step — so perform it rather than naming it. They land back here.
      toast('Taking you to Google to connect your Drive…', 'info');
      goConnectDrive();
    } else {
      toast(res.error || 'Failed to add document', 'error');
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!(await confirm({ title: 'Delete this document?', message: 'This removes the file permanently.', danger: true, confirmLabel: 'Delete' }))) return;
    const res = await deleteDocument(id);
    if (res.success) { toast('Deleted', 'success'); fetchDocs(); }
    else toast(res.error || 'Could not delete', 'error');
  };

  useOpenById(!isLoading, (id) => {
    const doc = docs.find((d) => d._id === id);
    if (doc) setPreview(doc);
  });

  const kindOf = kindOfDoc;
  const extOf = extOfDoc;
  const favicon = (url: string) => { try { return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=128`; } catch { return ''; } };

  const formatSize = (bytes?: number) => {
    if (!bytes) return '';
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
  };

  if (status === 'loading' || isLoading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '80px 16px' }}>
        <Loading label="Opening your Digi Locker" />
        <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Opening your Digi Locker…</p>
      </div>
    );
  }

  // Before the empty state, never instead of it: "Your Digi Locker is empty" is the last thing
  // someone whose documents just failed to load should be told.
  const offlineDocs: DocType[] = cachedOffline.map((c) => ({
    _id: `offline:${c.key}`,
    name: c.name,
    type: 'file' as const,
    url: `/api/files/${c.key}`,
    mimeType: c.mimeType,
    size: c.size,
    createdAt: new Date(c.cachedAt).toISOString(),
  }));

  if (failed && !offlineDocs.length) {
    return <LoadError what="your documents" onRetry={fetchDocs} />;
  }

  const showingOfflineCopy = failed && offlineDocs.length > 0;
  const gridDocs = showingOfflineCopy ? offlineDocs : visibleDocs;

  return (
    <main className="container d-locker-container">
      {shareDialog}
      {/* Shared by the add form and the move-to-folder box in the preview, so it lives out here */}
      <datalist id="folder-options">
        {folderOptions.map(f => <option key={f} value={f} />)}
      </datalist>

      <PageHeader
        title="Digi Locker"
        count={docs.length ? `${docs.length} files` : undefined}
        trailing={online ? (
          <button type="button" className="add-doc-btn" onClick={() => setIsAddingDoc(true)}>
            <span className="plus-icon">+</span>
            Add
          </button>
        ) : undefined}
      />

      <OfflineSavedBanner />
      {/* The locker has no scope switch — personal and group documents share one grid — so the
          banner has to admit that only half of it swapped. */}
      <SafeBanner noun="files" />

      {failed && docs.length > 0 && !showingOfflineCopy && (
        <div className="offline-locker-banner" role="status">
          Could not reach the server — showing document names and links saved on this device. File contents open when you reconnect (or from files you opened before in this session).
        </div>
      )}

      {showingOfflineCopy && (
        <div className="offline-locker-banner" role="status">
          Could not reach the server — showing {offlineDocs.length} file{offlineDocs.length === 1 ? '' : 's'} you opened before on this device.
          Reconnect to see your full locker and sync again.
        </div>
      )}

      {folders.length > 1 && !showingOfflineCopy && (
        <div style={{ marginBottom: 16 }}>
          <FeatureTabs
            active={activeFolder}
            onChange={setActiveFolder}
            tabs={[ALL, ...folders].map((f) => ({
              id: f,
              label: f === ALL ? `All (${docs.length})` : `${f} (${docs.filter((d) => (d.folder || DEFAULT_FOLDER) === f).length})`,
            }))}
          />
        </div>
      )}

      <div className="doc-grid">
        {gridDocs.length > 0 ? (
          gridDocs.map((doc) => (
            <div key={doc._id} className="doc-card" onClick={() => setPreview(doc)}>
              {!doc._id.startsWith('offline:') && (
                <button className="doc-delete-btn" onClick={(e) => handleDelete(e, doc._id)} title="Delete">&times;</button>
              )}

              <div className="doc-thumb">
                {(() => {
                  const kind = kindOf(doc);
                  if (kind === 'image') return <img src={doc.url} alt="" loading="lazy" />;
                  if (kind === 'video') return <video src={doc.url} preload="metadata" muted playsInline />;
                  if (kind === 'link') return <img className="doc-favicon" src={favicon(doc.url)} alt="" loading="lazy" />;
                  return <div className={`doc-glyph ${kind}`}><span>{kind === 'pdf' ? 'PDF' : kind === 'audio' ? '\u266a' : extOf(doc)}</span></div>;
                })()}
              </div>

              <div className="doc-card-info">
                <h3>{doc.name}</h3>
                <div className="doc-card-meta">
                  <span className={`doc-tag ${doc.type}`}>{doc.type === 'link' ? 'link' : extOf(doc)}</span>
                  {activeFolder === ALL && <span className="doc-size-text">{doc.folder || DEFAULT_FOLDER}</span>}
                  {doc.type === 'file' && <span className="doc-size-text">{formatSize(doc.size)}</span>}
                </div>
              </div>
            </div>
          ))
        ) : privateSafe && !docs.length && !showingOfflineCopy ? (
          /* "Your Digi Locker is empty" about a locker that is not empty, only swapped. Keyed on
             docs rather than the folder: with the safe open the folder bar has nothing to draw, so
             "Nothing in Taxes yet" would be a dead end with no way back to All. */
          <SafeEmpty noun="files" />
        ) : (
          <div className="empty-locker-state">
            {/* was "empty- locker-icon" — a stray space split it into two classes that match no
                rule, so .empty-locker-icon (globals.css) had never once applied to this icon. */}
            <div className="empty-locker-icon">🗄️</div>
            <h2>{docs.length ? `Nothing in ${activeFolder} yet` : 'Your Digi Locker is empty'}</h2>
            {!docs.length && <p className="empty-hint">{hintFor('/d-locker')}</p>}
            <p>{docs.length
              ? 'Add a document here, or pick another folder above.'
              : 'Store PDFs, images, or important links and access them from any device.'}</p>
            {online && (
              <button className="btn-explore" onClick={() => { setDocFolder(activeFolder === ALL ? DEFAULT_FOLDER : activeFolder); setIsAddingDoc(true); }}>
                {docs.length ? 'Add a document' : 'Upload your first document'}
              </button>
            )}
          </div>
        )}
      </div>

      {preview && (
        <DocPreviewModal
          doc={preview}
          defaultFolder={DEFAULT_FOLDER}
          projects={projects}
          onClose={() => setPreview(null)}
          onMove={handleMove}
          onShareWithProject={handleShareWithProject}
          onRename={async (id, name) => {
            const res = await renameDocument(id, name);
            if (res.success) {
              toast('Saved', 'success');
              setPreview((p: DocType | null) => (p && p._id === id ? { ...p, name } : p));
              fetchDocs();
            } else toast(res.error || 'Could not rename', 'error');
          }}
        />
      )}

      {isAddingDoc && (
        <div className="modal-overlay" onClick={() => setIsAddingDoc(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Add to Digi Locker</h2>
              <button className="modal-close" onClick={() => setIsAddingDoc(false)} aria-label="Close">&times;</button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '14px' }}>
              <div className="modal-pair">
                <div>
                  {/* htmlFor + id on every field in this form. They were siblings in a plain div with
                      no association, so each input announced as unlabelled and tapping the caption
                      did not focus it. feedback-inbox/page.tsx uses this same class correctly. */}
                  <label className="field-label" htmlFor="doc-name">Document name</label>
                  <input className="field" id="doc-name" type="text" placeholder="e.g. My Resume, Passport Copy"
                    value={docName} onChange={(e) => setDocName(e.target.value)} required autoFocus />
                  {docName && docName === autoNamed.current && (
                    <span className="field-hint">Taken from the file — edit it if you like.</span>
                  )}
                </div>

                <div>
                  <label className="field-label" htmlFor="doc-folder">Folder</label>
                  {/* Native datalist: pick an existing folder or type a new one — that is how a folder gets created */}
                  <input className="field" id="doc-folder" type="text" list="folder-options" placeholder="Personal, Taxes, Passport…"
                    value={docFolder} onChange={(e) => setDocFolder(e.target.value)} />
                </div>
              </div>

              <div className="modal-pair">
                {projects.length > 0 && (
                  <div>
                    <label className="field-label" htmlFor="doc-project">Share with a project</label>
                    <select className="field" id="doc-project" value={docProject} onChange={(e) => setDocProject(e.target.value)}>
                      <option value="">Just me</option>
                      {projects.map(p => <option key={p._id} value={p._id}>{p.name}</option>)}
                    </select>
                  </div>
                )}

                {/* Beside the project select, which is the control that takes it away. */}
                <PrivateToggle value={docPrivate} onChange={setDocPrivate}
                  groupName={projects.find(p => p._id === docProject)?.name} />
              </div>

              <div className="seg-group">
                {(['file', 'link'] as const).map(t => (
                  <button key={t} type="button" className={`seg-btn ${docType === t ? 'active' : ''}`} onClick={() => setDocType(t)}>
                    {t === 'file' ? 'File upload' : 'External link'}
                  </button>
                ))}
              </div>

              {docType === 'file' ? (
                <div>
                  <label className="field-label">Select file</label>
                  <input ref={docFileRef} type="file" id="doc-file" style={{ display: 'none' }}
                    onChange={(e) => pickFile(e.target.files?.[0] || null)} />
                  {/* A button rather than a <label htmlFor>: a label opens the system file dialog
                      natively, and there is no holding that back while the Drive check runs. */}
                  <button type="button" className={`file-drop ${selectedFile ? 'has-file' : ''}`}
                    onClick={async () => { if (await ensureDrive('/d-locker')) docFileRef.current?.click(); }}>
                    {selectedFile ? selectedFile.name : 'Click to choose a file…'}
                  </button>
                </div>
              ) : (
                <div>
                  <label className="field-label" htmlFor="doc-url">URL</label>
                  <input className="field" id="doc-url" type="url" placeholder="https://example.com/file.pdf"
                    value={externalLink} onChange={(e) => setExternalLink(e.target.value)} required />
                </div>
              )}

              <div className="modal-actions">
                <button type="submit" className="btn-primary" disabled={isUploading}
                  style={{ height: '46px', borderRadius: '14px', fontWeight: 800, width: '100%' }}>
                  {isUploading ? 'Uploading…' : 'Save to locker'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

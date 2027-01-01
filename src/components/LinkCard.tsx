'use client';

import { useState, useEffect, useRef } from 'react';
import { usePreview } from '@/components/PreviewContext';
import { updateLink, deleteLink, toggleFavorite, refreshMetadata } from '@/actions/link';
import { useFeedback } from '@/components/ui/Feedback';
import Sheet from '@/components/ui/Sheet';
import { invalidateLinksCache } from '@/lib/appDataCache';

export default function LinkCard({
  link,
  categories,
  highlight,
  autoOpen,
  onMutated,
}: {
  link: any;
  categories: any[];
  privateSafe?: boolean;
  highlight?: boolean;
  autoOpen?: boolean;
  onMutated?: () => void;
}) {
  const { toast, confirm } = useFeedback();
  const { showPreview } = usePreview();
  const categoryName = link.category?.name || 'Uncategorized';
  const categoryColor = link.category?.color || '#3b82f6';

  const [isEditing, setIsEditing] = useState(false);
  const openedRef = useRef(false);
  useEffect(() => {
    if (autoOpen && !openedRef.current) {
      openedRef.current = true;
      setIsEditing(true);
    }
  }, [autoOpen]);
  const [selectedCategory, setSelectedCategory] = useState(link.category?._id || '');
  const [tagsInput, setTagsInput] = useState(link.tags ? link.tags.join(', ') : '');
  const [title, setTitle] = useState(link.title || '');
   const [url, setUrl] = useState(link.url || '');
  const [isFavorite, setIsFavorite] = useState(link.isFavorite || false);
  const [isPrivateMode, setIsPrivateMode] = useState(link.isPrivate || false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error', message: string } | null>(null);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    const res = await updateLink(link._id, {
      categoryId: selectedCategory,
      tagsInput,
      title,
      url,
      isFavorite,
      isPrivate: isPrivateMode
    });
    if (res.success) {
      toast('Saved', 'success');
      setIsEditing(false);
      invalidateLinksCache();
      onMutated?.();
    } else {
      toast(res.error || 'Failed to update link', 'error');
    }
    setIsSaving(false);
  };

  const handleDelete = async () => {
    if (!(await confirm({ title: 'Delete this link?', danger: true, confirmLabel: 'Delete' }))) return;
    setIsDeleting(true);
    const res = await deleteLink(link._id);
    if (!res.success) {
      toast(res.error || 'Failed to delete link', 'error');
      setIsDeleting(false);
      return;
    }
    toast('Deleted', 'success');
    setIsEditing(false);
    invalidateLinksCache();
    onMutated?.();
  };

  const handleToggleFavorite = async () => {
    const nextFavorite = !isFavorite;
    setIsFavorite(nextFavorite); // Optimistic update
    const res = await toggleFavorite(link._id, nextFavorite);
    if (!res.success) {
      setIsFavorite(!nextFavorite); // Revert on failure
      toast(res.error || 'Failed to update favorite status', 'error');
    }
  };

  const handleRefreshMetadata = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setIsRefreshing(true);
    setStatus(null);
    const res = await refreshMetadata(link._id);
    if (!res.success) {
      setStatus({ type: 'error', message: res.error || 'Failed to refresh preview' });
    } else {
      setStatus({ type: 'success', message: 'Preview updated successfully!' });
      // Clear success message after 3 seconds
      setTimeout(() => setStatus(null), 3000);
    }
    setIsRefreshing(false);
  };

  const handleShare = async (e: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    if (isMobile && typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: link.title || 'Check out this link',
          ...(link.url ? { url: link.url } : { text: link.title }),
        });
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          console.error('Error sharing:', err);
          // Fallback to clipboard if share fails for non-abort reasons
          copyToClipboard();
        }
      }
    } else {
      // Prioritize clipboard on desktop due to unreliability of Web Share API on some OSs
      copyToClipboard();
    }
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(link.url || link.title);
      setStatus({ type: 'success', message: 'Link copied!' });
      setTimeout(() => setStatus(null), 2000);
    } catch (err) {
      console.error('Failed to copy link:', err);
      setStatus({ type: 'error', message: 'Failed to copy link' });
      setTimeout(() => setStatus(null), 2000);
    }
  };

  return (
    <div className={`link-card-container${highlight ? ' link-card-highlight' : ''}`}>
      <a href={link.url || undefined} target={link.url ? '_blank' : undefined} rel="noopener noreferrer" className="link-card">
        {/* No image, no band. A 180px slab reading "No Preview Available" with a Refresh button in
            it was the loudest thing on a card whose actual content is the title — and on a wall of
            cards it read as the app being broken rather than as a site declining to publish a
            thumbnail. lib/metadata now tries considerably harder to find one (JSON-LD, image_src,
            a real browser UA), so reaching here means there genuinely is not one to show.
            The manual retry is not lost: the edit modal carries a Refresh button, shown on exactly
            this condition, and it is a better home for a rarely-wanted action than every card. */}
        {showPreview && link.previewImageUrl && (
          <div className="card-image-wrap">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={link.previewImageUrl} alt={link.title || 'Preview'} className="card-image" />
            {link.quality && <span className="card-badge card-quality">{link.quality}</span>}
            {link.duration && <span className="card-badge card-duration">{link.duration}</span>}
          </div>
        )}
        <div className="card-content">
          <div className="card-actions-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              {isFavorite && <span className="card-favorite" title="Favorite">★</span>}
              <span className="card-category" style={{ backgroundColor: categoryColor, marginBottom: 0 }}>
                {categoryName}
              </span>
              {link.isDead && (
                <span className="card-category" title="This link no longer loads" style={{ backgroundColor: 'var(--danger-color)', marginBottom: 0 }}>
                  dead
                </span>
              )}
            </div>
            <div className="card-tags">
              {link.tags && link.tags.map((tag: string, i: number) => (
                <span key={i} className="card-tag">#{tag}</span>
              ))}
            </div>
          </div>
          <div className="card-url" title={link.url}>{link.url}</div>
          <h3 className="card-title">{link.title || link.url}</h3>
          
          {status && !isEditing && (
            <div className={`card-status ${status.type}`}>
              {status.message}
            </div>
          )}

          <button 
            className="card-menu-btn" 
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setIsEditing(true); }}
            title="Edit Link"
          >
            &#8942;
          </button>
        </div>
      </a>

      {/* Edit Modal */}
      <Sheet open={isEditing} onClose={() => { setIsEditing(false); setStatus(null); }} title="Edit link">
            <form onSubmit={handleUpdate} className="modal-form" style={{ marginTop: 0 }}>
              <input
                type="text"
                className="field"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title"
                aria-label="Title"
                style={{ marginBottom: 12 }}
              />
              {status && (
                <p style={{ fontSize: '0.75rem', color: status.type === 'error' ? 'var(--danger-color)' : 'var(--success-color)', marginBottom: 8 }}>
                  {status.message}
                </p>
              )}
              <div className="modal-split">
              {link.previewImageUrl && (
                <div className="modal-preview-container">
                  <img src={link.previewImageUrl} alt="Preview" className="modal-preview-image" />
                </div>
              )}

              <div className="modal-split-fields">
              <div className="modal-url-row">
                <span className="modal-url-label">link</span>
                <input 
                  type="text" 
                  className="modal-url-input" 
                  value={url} 
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>

              <div className="input-group">
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Category</label>
                <select 
                  className="category-select"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  <option value="">Uncategorized</option>
                  {categories.map((c: any) => (
                    <option key={c._id} value={c._id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="input-group">
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>Tags</label>
                <input 
                  type="text" 
                  placeholder="Tags (comma separated)" 
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                />
              </div>

              <div className="input-group" style={{ flexDirection: 'row', alignItems: 'center', gap: '10px', marginTop: '0', marginBottom: '0' }}>
                <label className="switch-container">
                  <div className="switch">
                    <input 
                      type="checkbox" 
                      checked={isPrivateMode} 
                      onChange={(e) => setIsPrivateMode(e.target.checked)}
                    />
                    <span className="slider"></span>
                  </div>
                  <span className="switch-label">Mark as Private Link 🔒</span>
                </label>
              </div>
              </div>
              </div>
              <div className="modal-footer">
                <button 
                  type="button" 
                  className="btn-danger" 
                  onClick={handleDelete}
                  disabled={isDeleting}
                >
                  {isDeleting ? 'Deleting...' : 'Delete'}
                </button>
                <div className="modal-footer-actions">
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {!link.previewImageUrl && (
                      <button 
                        type="button"
                        className="modal-refresh-btn"
                        onClick={handleRefreshMetadata}
                        disabled={isRefreshing}
                        title="Refresh Metadata"
                        style={{ background: 'var(--bg-tertiary)', width: '36px', height: '36px', borderRadius: '8px', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        {isRefreshing ? '⌛' : '↻'}
                      </button>
                    )}
                    <button 
                      type="button"
                      className={`favorite-btn ${isFavorite ? 'active' : ''}`}
                      onClick={handleToggleFavorite}
                      title={isFavorite ? 'Unfavorite' : 'Favorite'}
                      style={{ background: 'var(--bg-tertiary)', width: '36px', height: '36px', borderRadius: '8px', border: '1px solid var(--border-color)' }}
                    >
                      {isFavorite ? '★' : '☆'}
                    </button>
                    <button
                      type="button"
                      className="modal-share-btn"
                      onClick={handleShare}
                      title="Share Link"
                      style={{ background: 'var(--bg-tertiary)', width: '36px', height: '36px', borderRadius: '8px', border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.1rem' }}
                    >
                      🔗
                    </button>
                  </div>
                  <button type="submit" className="btn-primary" disabled={isSaving}>
                    {isSaving ? <div className="loading-spinner"></div> : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
      </Sheet>
    </div>
  );
}

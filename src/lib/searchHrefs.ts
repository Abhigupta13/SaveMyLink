/** Deep links from search / digest / SMS convert — keep in one place. */
export function hrefForSearchHit(kind: string, row: { _id: string; projectId?: string | null; url?: string }) {
  const id = row._id;
  switch (kind) {
    case 'link':
      return `/links?id=${id}`;
    case 'note':
      return row.projectId ? `/notes?project=${row.projectId}&id=${id}` : `/notes?id=${id}`;
    case 'task':
      return `/tasks?id=${id}`;
    case 'mom':
      return `/mom?id=${id}`;
    case 'card':
      return `/cards?id=${id}`;
    case 'expense':
      return `/expenses?id=${id}`;
    case 'contact':
      return `/contacts?id=${id}`;
    case 'document':
      return `/d-locker?id=${id}`;
    case 'project':
      return `/projects/${id}`;
    default:
      return '/';
  }
}
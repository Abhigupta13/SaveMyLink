# CRUD and nested-tab UX — working checklist

Status: **done** (Jan 2027 sequential upgrade). Parks are intentional, not backlog.

## Copy budget

Title + optional count; one empty-state line + Add; short toasts. No stacked marketing ledes on list pages.

## Matrix

| Surface | Round | CRUD / flow | UX | Status |
| --- | --- | --- | --- | --- |
| Links | 2 | Delete cache; hasMore; uncategorized save | Sheet, header, search, ?id= | done |
| Categories | 3 | Rename / delete | Chip overflow | done |
| Tasks | 4 | Row delete confirm | Overflow, Sheet, ?id= | done |
| Search | 5 | Expenses, contacts, locker names | Deep links, minimal rows | done |
| Notes | 6 | View-only; paging past 500 | Attachment confirm, ?id= | done |
| Digi Locker + group Files | 7 | Rename; group delete | FeatureTabs, ?id= | done |
| Meetings | 8 | LoadError | PageHeader, ?id= | done |
| Contacts | 9 | — | Sheet, toast, search, ?id= | done |
| Expenses | 10 | Cap on `all` | FeatureTabs, ?id= | done |
| Projects + workspace | 11 | List rename/delete | ?section=, notifications href, chat back | done |
| SMS / Import / Jarvis | 12 | update_link | FeatureTabs, convert deep links | done |
| Cards / Journey / Digest | 13 | — | PageHeader, digest ?id= | done |
| Shared chrome | 1 | — | PageHeader, FeatureTabs, Sheet, ListSearch | done |

## Parks (by design)

- Task sign-off only on group workspace
- Jarvis: no cards or Digi Locker file bytes; no meeting create
- SMS device inbox APK-only; Journey local only
- Notifications auto mark-read on open
- Profile Features, Home tiles, Capture, Admin/feedback
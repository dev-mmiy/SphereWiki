# Sidebar redesign — Projects as a collapsible directory tree (desktop + web)

> Dated execution plan. Sibling docs: [`../PRODUCT.md`](../PRODUCT.md) (requirements/decisions),
> [`../ROADMAP.md`](../ROADMAP.md) (milestones), [`../DESIGN.md`](../DESIGN.md) (UI/visual),
> [`../Todo.md`](../Todo.md) (progress). Status: **proposed → Phase 1 in progress.**

## 1. Goal

Redesign the **left sidebar's project surface** from a **selection-style** control (the current
`ProjectSwitcher`: an *active-project header* + a `<select>` dropdown + "New") into a **parallel,
vertical list of projects, each expandable into its own directory-style folder/note tree** — so the
sidebar reads like a file tree:

```
▾ Default                 [PROJECT]  12 notes
    ▸ Work
        Project Foo
        Roadmap
    Ideas
▸ Client Acme             [SHARED]   4 notes
▸ Client Beta             [PROJECT]   7 notes
＋ New project…
```

- Each **project** is a collapsible node; each **folder** (and a note that holds children) is a
  collapsible node; **collapse state is remembered**.
- The **same experience on desktop (Tauri) and web** — no per-client divergence (the editor is shared
  through `@spherewiki/editor`; that invariant must hold).
- Selecting a note opens it; per-project actions (rename / delete / mark-shared / RAG scope) live on
  the project node as a menu, not in a separate popover.

## 2. Current state (what we start from)

- **`ProjectSwitcher`** (`packages/editor/.../project-switcher.tsx`) is **desktop-only**: `App` passes
  the `projects`/`activeProjectId`/`onSwitchProject`/`onCreateProject` props to `NoteWorkspace` **only
  when `isTauri() && activeId !== null`** (`apps/desktop/src/App.tsx`). On the web client there is
  **no project surface at all** (the web `App` renders `<NoteWorkspace/>` with no project props).
- The **folder/note tree already exists**: `NoteList` renders a collapsible `<details>/<summary>`
  outliner (notes nest under notes; explicit folders are containers) — but its collapse state is
  **uncontrolled** (native `<details>`, not remembered across reloads).
- **Project registry is desktop-only**: the project *list* lives on disk
  (`<app-data>/projects.json`, atomic Rust `projects_load`/`projects_save`) and is injected from
  `App`. The **note list per workspace** is a Yjs CRDT (`YjsBackedRegistry`) persisted to IndexedDB
  and synced to the super-peer.
- **Folders are desktop-only**: `vault.canMove` (folder ops) is true only for the **file-backed**
  vault; the web's **localStorage vault has no folders**. So today the directory-tree view can't show
  folders on the web at all.
- **One active backend at a time**: `App` builds the on-disk backend (own `.md` vault + DuckDB index +
  `.spherewiki/` store) for the **active** project and rebuilds it on switch. Non-active projects'
  note lists are **not** loaded.

## 3. Decisions (locked for this effort)

| # | Decision | Choice | Why |
|---|---|---|---|
| D1 | How the web gets the **project list** | **Server-backed registry** — the super-peer owns the project registry; each project is a sync room; web fetches the list and connects per project; folders/notes come from the synced vault. | Most faithful "same experience"; the registry already syncs (CRDT) and the web already joins the super-peer. A client-local mirror (option B) would make the per-device list diverge and is not team-shared. |
| D2 | Tree behavior | **All projects visible in one multi-level tree; expanding a project lazily loads that project's folder/note list** (does **not** switch the active editor). | Matches the user's "all projects shown, folders/notes under each, collapsible" intent. |
| D3 | Scope this turn | **Plan + start Phase 1 (desktop)**; web (Phase 3) is in the plan only. | Bounds risk; the desktop registry + tree are the foundation the web reuses. |

### 3.1 Open / to-confirm later
- **Selecting a note under a *non-active* project**: on desktop this currently implies switching the
  active backend (heavy) — or we make `NoteList` note-rows navigate by project+note via a lighter
  "open note in project X" path. **Decision deferred to Phase 1 review.**
- **Folder parity on web** (folders live in the vault; the web localStorage vault has none): the
  web directory view is gated on the **synced vault carrying folder paths** (D1). Until then, web
  shows a flat per-project note list. **Deferred to Phase 3.**

## 4. Target architecture

### 4.1 Shared UI (both clients) — `@spherewiki/editor`
- **`NoteTree`** (new, extracted from `NoteList`'s tree logic): a reusable collapsible
  folder/note tree with **persisted collapse state** (a small `CollapseStore`, see 4.3). `NoteList`
  keeps its flat-list + trash behavior; `NoteTree` is the *collapsible tree* variant.
- **`ProjectTree`** (new, replaces `ProjectSwitcher`'s dropdown surface): a vertical, collapsible list
  of projects; each project node shows name + type chip + note count + a per-node actions menu
  (rename / delete / mark-shared / RAG-scope), and when expanded renders that project's `NoteTree`
  (lazy-loaded). A "＋ New project" row at the bottom. Collapse state persisted per project/folder.
  Props are environment-agnostic (no Tauri), so desktop and web both consume it.
- **Collapse persistence** (`CollapseStore`): a tiny persisted store (IndexedDB/localStorage) keyed by
  a stable node id (`projectId` / `projectId#folderPath` / `noteId`). Survives reloads; one store
  shared by both clients.

### 4.2 Data layer
- **Project registry (the list)** becomes a **shared, server-synced registry** (D1):
  - A `YjsBackedProjectRegistry` (or reuse the existing `YjsBackedRegistry` shape) holding
    `Project[]` + `activeId`, persisted locally (IndexedDB on web, `.spherewiki/projects.json` on
    desktop) and synced to the super-peer. Desktop's current on-disk `projects.json` migrates into it.
  - The web client obtains the project list from this registry (via the server / local cache),
    mirroring how it already gets the note list.
- **Per-project note list (lazy)**:
  - **Desktop**: a lightweight **list-only** seam — `listProjectNotes(id)` calls the existing
    `vault_list_files(id)` Rust command (returns root-relative paths; folders implied) and synthesizes
    `NoteMeta[]` **without building a vault or index**. Used only when a project node is *expanded*.
    The **active** project's tree uses the already-loaded `ws.notes`.
  - **Web**: the per-project note list is that project's synced `YjsBackedRegistry` (already the
    pattern the web uses for the active workspace). Folder paths come from the synced vault (gated,
    see 3.1).

### 4.3 Collapse persistence
- `CollapseStore`: `{ get(openIds): Set, setOpen(id, open), persist() }`. One persisted set of open
  node ids. Default: a newly-seen node is **collapsed** for projects, **expanded** for the active
  project's top level (so the user always sees their current workspace). Persist on change (debounced).

## 5. Phased plan

### Phase 0 — Shared collapsible tree foundation (editor) ✅ next
1. Extract `NoteList`'s `buildTree` + tree rendering into **`NoteTree`** with **controlled,
   persisted collapse** via a new `CollapseStore`.
2. Keep `NoteList` working (flat list + trash) by reusing `NoteTree` for its tree portion, or keep
   `NoteList` untouched and add `NoteTree` alongside. **Tests**: collapse toggle, persistence
   (reload restores open ids), folder containers, note nesting — mirror `note-list.test.tsx`.
   **Gates green.**

### Phase 1 — Desktop `ProjectTree` (start this turn) ◀
1. Build **`ProjectTree`** (environment-agnostic): vertical collapsible project list + per-node
   actions menu + per-project `NoteTree` (lazy) + "＋ New project". **Unit tests** (collapse,
   switch-on-select, create, rename, delete, mark-shared, RAG scope) using fakes.
2. **Wire into `NoteWorkspace`** for desktop: replace the `ProjectSwitcher` render block
   (`NoteWorkspace.tsx` ~398–410) with `ProjectTree`, supplying the same handlers
   (`onSwitchProject`/`onCreateProject`/`onUpdateProject`) + `onRename`/`onDelete` (desktop
   `project-registry` already persists these).
3. **Desktop lazy seam**: add `listProjectNotes(id)` (via `vault_list_files`) in `App`, thread it to
   `ProjectTree`; active project uses `ws.notes`, others load on expand.
4. **Fold `ProjectSwitcher`'s settings** (mark-shared / RAG scope) into `ProjectTree`'s per-node menu;
   remove the now-redundant `ProjectSwitcher` (or keep as a thin fallback until verified).
5. **Verify**: `pnpm --filter @spherewiki/editor test` (vitest) + `pnpm build` + `pnpm typecheck`
   green; boot the native `tauri dev` and confirm the tree renders, collapses, and persists; confirm
   the web client (no `projects` prop) is **unchanged** (still no project surface).

### Phase 2 — Per-project note navigation (desktop)
1. Decide + implement "open a note that lives in a *non-active* project" (deferred decision in 3.1):
   lightweight open-in-project, or switch-on-select. Tests for the chosen behavior.

### Phase 3 — Web parity (D1: server-backed registry)
1. Introduce the **shared, server-synced project registry**; migrate desktop's `projects.json` into it.
2. `apps/web` reads the project list from the registry (server / local cache) and renders
   `ProjectTree`; each project's notes come from that project's synced `YjsBackedRegistry` (+ folder
   paths once the synced vault carries them).
3. Folder parity on web (gated on the synced vault carrying folder paths).

### Phase 4 — Polish / hardening
- Keyboard nav (j/k, expand/collapse, enter-to-open), a11y roles (`tree`/`treeitem`), virtualize
  long trees, collapse-state migration, adversarial multi-agent review (the project's standing
  practice), and a live web-sync smoke (headless Chrome + the super-peer) like the prior sync smoke.

## 6. Risks
- **Active-backend-at-a-time** vs **all-projects-visible**: expanding a non-active project loads its
  note list but the *editor* still shows the active project; selecting a foreign note needs the Phase 2
  decision (3.1). Mitigated by lazy list-only loads + a clear open-in-project behavior.
- **Collapse persistence** touching a new store key; must not collide with existing
  `spherewiki:*` keys (per-project scoping, like the existing key threading).
- **Web folders** are gated on the synced vault; ship the flat per-project list first (Phase 3 step 1),
  folders later (Phase 3 step 3).
- **Regression**: `NoteList` is used for the active workspace's tree; extracting `NoteTree` must keep
  its flat + trash behavior identical (covered by `note-list.test.tsx`).

## 7. Out of scope
- Billing/org/account surfaces, RAG backend changes, the editor/rail, sync transports (already in).
- Real AI backends / cloud control plane (credential-gated, unchanged).

## 8. Addendum — keep several projects open at once (collapse survives a switch)

**Refinement to Phase 1.** Originally a project's *expanded* state was a **default** (the active
project opens, the others collapse) that was **not** persisted — so switching projects (which remounts
the tree, because `App` keys `NoteWorkspace` by the active id) snapped every *non-active* node back to
its collapsed default, and a project the user had left open **closed** on the way out.

**Fix (collapse persistence):** a node that is *active* now **records its open/closed decision** into
`CollapseStore` (an effect in `ProjectNode`), so a switch remounts from the *stored* decision rather
than the default — a project the user left open **stays open**, and **several projects stay expanded
at once**. A never-touched non-active node still defaults to collapsed (so the list is not one giant
blob); only the active project's state is auto-recorded, a deliberate toggle on any node is always
recorded, and a stored "closed" still wins over the default even for the active project.

**Read-only peek (implemented, Phase 1).** When a *non-active* project is expanded and the host
supplies a `loadProjectNotes` + `onOpenNote`, its body is a **read-only peek** of that project's own
note tree — not the "Open this project to browse its notes" affordance. The peek:

- loads the project's notes via a **lightweight, read-only vault** (`createTauriVault(id, [], invoke, { readOnly: true })`),
  with **no index or embedder** — so opening several projects' trees at once costs only a directory
  walk each, never a full DuckDB + embedding pipeline;
- renders a handler-less `NoteList` (no `onCreate`/`onRename`/`onMove`/`onDelete`/`onCreateFolder`
  …) with `activeId={null}` — a **browse-only** tree where the "New note" button is hidden and no
  mutation affordances appear;
- responds to a note click by calling `onOpenNote(projectId, noteId)`, which the host implements as
  `switchProject(projectId)` (the workspace then opens the project's current note; the user can
  navigate from there);
- **reads thick, not thin:** the peek is wrapped in the same `.project-node-body` container as the
  active notes view (so it nests with the same left indent + gap) and is framed by a **read-only
  header bar** (`👁 Read-only · N notes`) — a top bar echoing the active view's buttons row. An
  empty-state line ("No notes yet") keeps a note-less project from reading as a dangling sliver. The
  list itself stays handler-less: the header is purely visual, not a mutation path;
- falls back to the "Open this project to browse its notes" affordance when `loadProjectNotes` is not
  supplied (e.g. the web single-vault path, where there is only one project).

`NoteList` was made peek-safe: `activeId` is `NoteId | null` (null = no active highlight), and
`onCreate` is optional (omitted → "New note" button hidden). The peek loads on mount and stays
mounted while the node is open, so several projects' trees can show simultaneously.

This is the user's "expand a project's children and keep it open when I switch" intent at full
fidelity: the **chevron stays open** (collapse persistence) and the **note list stays visible**
(read-only peek), so a non-active project is a live browse surface, not a collapsed stub.

**Diagnosis — "clicking a project collapses the other open peek" (resolved, no logic defect).** A
report that, with two projects open, clicking *Default* closed the *Knowledge* peek was traced to a
**stale HMR build**, not the collapse logic. A `ProjectTree`/`CollapseStore` trace plus a faithful
`key={activeId}` remounting harness confirm the sibling-survival property holds: a node's open
decision is written to `CollapseStore` *synchronously* (`select()` and the active-node effect),
which runs *before* the `NoteWorkspace` (keyed by the active id) remounts and re-seeds every node
from storage — so a peek that was open stays open after the switch. The live dev log showed a
`synchronous` `createTauriVault(id, [], invoke, { readOnly: true }).vault.list` `TypeError`: a
`Promise<FileBackedVault>` accessed as `.vault` in a pre-reload build (the *current*
`loadProjectNotes` is correctly `await`ed). Three regression guards were added to
`project-tree.test.tsx` (`keeps BOTH projects open across a switch`; `does not collapse a peek when
you click the already-active project's name`; `keeps a sibling peek open across a real
key-remounting switch`) so any future regression is caught.

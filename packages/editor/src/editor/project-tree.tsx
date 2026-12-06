import type { NoteId, NoteMeta } from "@spherewiki/shared"
import type { ReactNode } from "react"
import { useEffect, useState } from "react"
import type { Project, ProjectUpdatePatch } from "../projects/types"
import { createCollapseStore } from "./collapse-store"
import { NoteList } from "./note-list"
import { ProjectSettings } from "./project-switcher"

/**
 * The left sidebar's project surface — the redesign of the old `ProjectSwitcher` (a selection-style
 * active-project header + a `<select>`) into a **parallel, vertical, collapsible directory tree**:
 * every project is a top-level node, each expandable into its own notes, so the sidebar reads like a
 * file tree.
 *
 * - **Collapse is persisted**: a node's open/closed choice is remembered across reloads AND project
 *   switches via `CollapseStore` (a small localStorage store, scoped by `collapseKey`), so a reload or
 *   navigating to another project resumes the user's layout. A node the user never touched has no
 *   stored decision, so its DEFAULT applies — the active project starts expanded, the others
 *   collapsed — so the user always sees their current workspace but the list is not one giant blob.
 *   Crucially, the ACTIVE project's open state is *recorded*, not just defaulted, so navigating away
 *   (which remounts the tree) does NOT collapse a project the user left open: several projects stay
 *   expanded at once.
 * - **Environment-agnostic** (no Tauri), so the desktop and web clients both consume it; the platform
 *   owns the registry + the data, injected via props.
 * - The ACTIVE project's body is a full `NoteList` (folders + notes + all affordances), slotted in as
 *   `activeNotesView` so the heavy note-tree logic stays in `NoteWorkspace` and is not duplicated. A
 *   NON-active project that is expanded shows a **read-only peek** of its own notes instead: on expand
 *   it asks the host for that project's notes (`loadProjectNotes`) and renders a handler-less `NoteList`
 *   — a browse-only tree with no create/rename/move/delete affordances (those are gated on the
 *   handlers, which a peek passes none). Clicking a note in a peek switches to that project and opens
 *   it (`onOpenNote`). So several projects stay open at once, each with its own tree. When the host
 *   supplies no `loadProjectNotes` (e.g. the single-vault web client, which renders no tree at all), a
 *   non-active node falls back to a one-line "Open" affordance.
 * - A node's ⋯ menu reuses `ProjectSettings` (mark `shared` / pick the RAG scope) plus optional
 *   rename / delete when the host persists them.
 */
export interface ProjectTreeProps {
  readonly projects: readonly Project[]
  /** The project whose backend the app is currently operating on. */
  readonly activeId: string
  /** Switch the active project (the host rebuilds its backend for the chosen workspace). */
  readonly onSwitch: (id: string) => void
  /** Create a new project from a name. */
  readonly onCreate: (name: string) => void
  /** Mark a project `shared`, or change its RAG scope (the mark-shared / includes affordance). */
  readonly onUpdate?: (id: string, patch: ProjectUpdatePatch) => void
  /** Rename a project (host-persisted; optional — the menu hides the action when absent). */
  readonly onRename?: (id: string, name: string) => void
  /** Delete a project (host-persisted; optional). */
  readonly onDelete?: (id: string) => void
  /** Load a NON-active project's notes for its read-only peek. Omitted → the "Open" affordance. */
  readonly loadProjectNotes?: (projectId: string) => Promise<readonly NoteMeta[]>
  /** Clicking a note in a non-active peek switches to that project and opens it. */
  readonly onOpenNote?: (projectId: string, noteId: NoteId) => void
  /** The active project's notes view (a full `NoteList`), slotted into the active node's body. */
  readonly activeNotesView?: ReactNode
  /** Persisted collapse-state key (one store, shared by both clients). */
  readonly collapseKey?: string
}

export function ProjectTree({
  projects,
  activeId,
  onSwitch,
  onCreate,
  onUpdate,
  onRename,
  onDelete,
  loadProjectNotes,
  onOpenNote,
  activeNotesView,
  collapseKey = "spherewiki:collapse",
}: ProjectTreeProps): ReactNode {
  // One persisted store, created once; a fresh instance is only needed if the key changes.
  const store = useState(() => createCollapseStore({ key: collapseKey }))[0]

  return (
    <section className="project-tree" aria-label="Projects">
      <div className="project-tree-head">
        <span className="project-tree-title">Projects</span>
      </div>
      <ol className="project-tree-list">
        {projects.map((p) => (
          <ProjectNode
            key={p.id}
            project={p}
            projects={projects}
            isActive={p.id === activeId}
            store={store}
            body={p.id === activeId ? activeNotesView : undefined}
            onSwitch={onSwitch}
            onUpdate={onUpdate}
            onRename={onRename}
            onDelete={onDelete}
            loadProjectNotes={loadProjectNotes}
            onOpenNote={onOpenNote}
          />
        ))}
      </ol>
      <NewProjectButton onCreate={onCreate} />
    </section>
  )
}

/** A single project: a collapsible row (chevron + icon + name + type chip + ⋯) whose expanded body is
 * that project's notes view (the active one) or an "Open" affordance (a non-active one). */
function ProjectNode({
  project,
  projects,
  isActive,
  store,
  body,
  onSwitch,
  onUpdate,
  onRename,
  onDelete,
  loadProjectNotes,
  onOpenNote,
}: {
  readonly project: Project
  readonly projects: readonly Project[]
  readonly isActive: boolean
  readonly store: ReturnType<typeof createCollapseStore>
  readonly body?: ReactNode
  readonly onSwitch: (id: string) => void
  readonly onUpdate?: (id: string, patch: ProjectUpdatePatch) => void
  readonly onRename?: (id: string, name: string) => void
  readonly onDelete?: (id: string) => void
  /** Load a non-active project's notes for its read-only peek. Omitted → the "Open" affordance. */
  readonly loadProjectNotes?: (projectId: string) => Promise<readonly NoteMeta[]>
  /** Click a note in a peek → switch to that project and open it. */
  readonly onOpenNote?: (projectId: string, noteId: NoteId) => void
}): ReactNode {
  // A never-toggled node falls back to its default: the active project opens, the others collapse.
  // The decision lives in LOCAL state (so a toggle re-renders) and is mirrored into the persisted
  // store (so a reload resumes it); on mount it re-seeds from the store, so a stored "closed" wins
  // over the default even for the active project.
  const [open, setOpen] = useState(() => {
    const stored = store.get(project.id)
    return stored === undefined ? isActive : stored
  })
  const [menuOpen, setMenuOpen] = useState(false)

  // The ACTIVE project's open/closed is a real decision, not just the "active opens" default — so a
  // switch (which remounts the tree) re-seeds it from the store instead of snapping back to the
  // collapsed default. Without this, navigating away from a project the user left open would close it;
  // now several projects stay expanded at once. A non-active node stays untouched (default collapsed)
  // unless the user deliberately toggled it. `setOpen` is a no-op when the value is unchanged.
  useEffect(() => {
    if (isActive) store.setOpen(project.id, open)
  }, [isActive, open, store, project.id])

  // Toggling records a DELIBERATE decision (persisted) and flips the local view in one gesture.
  const toggle = (): void => {
    setOpen((cur) => {
      const next = !cur
      store.setOpen(project.id, next)
      return next
    })
  }

  // Switching to a project also opens it (you just looked at it), so its subtree is visible.
  const select = (): void => {
    store.setOpen(project.id, true)
    setOpen(true)
    onSwitch(project.id)
  }

  const hasMenu = onUpdate !== undefined || onRename !== undefined || onDelete !== undefined

  // A NON-active project that is expanded renders a read-only peek of its own notes instead of the
  // "Open to browse" affordance — but only when the host supplies BOTH a note loader and a note-open
  // handler. The peek loads on expand and stays mounted while the node is open, so several projects'
  // trees show at once. Without them (e.g. the web fallback) the node shows the "Open" affordance.
  const showPeek = !isActive && loadProjectNotes !== undefined && onOpenNote !== undefined

  return (
    <li className="project-node" data-active={isActive}>
      <div className="project-node-row">
        <button
          type="button"
          className="project-node-toggle"
          aria-label={open ? `Collapse ${project.name}` : `Expand ${project.name}`}
          aria-expanded={open}
          onClick={toggle}
        >
          {open ? "▾" : "▸"}
        </button>
        <button
          type="button"
          className="project-node-name"
          aria-current={isActive ? "page" : undefined}
          onClick={select}
        >
          <span aria-hidden="true">{isActive ? "📦" : "📁"}</span>
          {project.name}
        </button>
        <span
          className={
            project.type === "shared" ? "project-chip project-chip--shared" : "project-chip"
          }
        >
          {project.type}
        </span>
        {hasMenu && (
          <button
            type="button"
            className="project-node-menu"
            aria-label={`Actions for ${project.name}`}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            ⋯
          </button>
        )}
      </div>

      {open &&
        (body !== undefined ? (
          <div className="project-node-body">{body}</div>
        ) : showPeek ? (
          // Wrap the peek in the same `.project-node-body` container as the active notes view, so a
          // non-active project's notes NEST under its row (left-padded, one level in) exactly like the
          // active one — otherwise they render flush-left at the row level and read as a flat, "thin"
          // list that the eye doesn't bind to the project above it.
          <div className="project-node-body">
            <ProjectPeek
              key={project.id}
              projectId={project.id}
              loadNotes={loadProjectNotes as (p: string) => Promise<readonly NoteMeta[]>}
              onOpenNote={onOpenNote as (p: string, n: NoteId) => void}
            />
          </div>
        ) : (
          <button type="button" className="project-node-open" onClick={select}>
            Open this project to browse its notes
          </button>
        ))}

      {hasMenu && menuOpen && (
        <section className="project-node-menu-body" aria-label={`Actions for ${project.name}`}>
          {onUpdate !== undefined && (
            <ProjectSettings project={project} projects={projects} onUpdate={onUpdate} />
          )}
          <NodeActions
            project={project}
            onRename={onRename}
            onDelete={onDelete}
            onDone={() => setMenuOpen(false)}
          />
        </section>
      )}
    </li>
  )
}

/**
 * A NON-active project's read-only peek: on mount it asks the host for that project's notes and
 * renders them in a handler-less `NoteList` (folders + notes, browse-only — no create / rename /
 * move / delete, because none of those handlers is supplied). Clicking a note switches to that
 * project and opens it (`onOpenNote`). It unmounts when the node collapses (the parent only renders
 * it while open), so a closed project never keeps a loaded view. `key={projectId}` (set by the
 * parent) remounts on a switch, which re-fetches the now-active project's own tree.
 */
function ProjectPeek(props: {
  readonly projectId: string
  readonly loadNotes: (projectId: string) => Promise<readonly NoteMeta[]>
  readonly onOpenNote: (projectId: string, noteId: NoteId) => void
}): ReactNode {
  const { projectId, loadNotes, onOpenNote } = props
  const [notes, setNotes] = useState<readonly NoteMeta[] | null>(null)

  // Load this project's notes once on mount (it just expanded). A fresh fetch on remount keeps it
  // current after a switch without a poll; an empty vault is a real, shown result (not "loading").
  useEffect(() => {
    let alive = true
    void loadNotes(projectId).then((result) => {
      if (alive) setNotes(result)
    })
    return () => {
      alive = false
    }
  }, [projectId, loadNotes])

  if (notes === null) {
    return <p className="project-peek-loading">Loading notes…</p>
  }
  // A read-only header anchors the peek visually (a top bar like the active view's buttons row) and
  // says plainly what it is — a BROWSE of another project, not the one being edited. The count keeps
  // an empty vault from reading as a thin, dangling sliver. The list itself stays handler-less:
  // browse-only, no create / rename / move / delete.
  const count = notes.length
  return (
    <div className="project-peek">
      <div className="project-peek-head">
        <span aria-hidden="true">👁</span>
        <span className="project-peek-head-label">Read-only</span>
        <span className="project-peek-head-count">
          {count} {count === 1 ? "note" : "notes"}
        </span>
      </div>
      {count === 0 ? (
        <p className="project-peek-empty">No notes yet</p>
      ) : (
        <NoteList
          notes={notes}
          activeId={null}
          onSelect={(noteId) => onOpenNote(projectId, noteId)}
        />
      )}
    </div>
  )
}

/** The per-node rename / delete actions (shown only when the host persists them). */
function NodeActions({
  project,
  onRename,
  onDelete,
  onDone,
}: {
  readonly project: Project
  readonly onRename?: (id: string, name: string) => void
  readonly onDelete?: (id: string) => void
  readonly onDone: () => void
}): ReactNode {
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState(project.name)

  const commit = (): void => {
    const v = name.trim()
    if (v !== "" && v !== project.name) onRename?.(project.id, v)
    setRenaming(false)
  }

  return (
    <>
      {onRename !== undefined &&
        (renaming ? (
          <input
            // biome-ignore lint/a11y/noAutofocus: opened by an explicit click, so it should focus at once.
            autoFocus
            aria-label={`Rename ${project.name}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit()
              else if (e.key === "Escape") {
                setName(project.name)
                setRenaming(false)
              }
            }}
            onBlur={commit}
          />
        ) : (
          <button type="button" className="project-action" onClick={() => setRenaming(true)}>
            Rename…
          </button>
        ))}
      {onDelete !== undefined && (
        <button
          type="button"
          className="project-action project-action--danger"
          onClick={() => {
            onDelete(project.id)
            onDone()
          }}
        >
          Delete
        </button>
      )}
      <button type="button" className="project-action" onClick={onDone}>
        Done
      </button>
    </>
  )
}

/** The "＋ New project" affordance — an inline input (Tauri's WKWebView has no `window.prompt`). */
function NewProjectButton({ onCreate }: { readonly onCreate: (name: string) => void }): ReactNode {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState("")

  const finish = (commit: boolean): void => {
    if (commit && name.trim() !== "") onCreate(name.trim())
    setCreating(false)
    setName("")
  }

  if (creating) {
    return (
      <input
        // biome-ignore lint/a11y/noAutofocus: an explicit "New project" click should focus the input.
        autoFocus
        aria-label="New project name"
        placeholder="New project name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") finish(true)
          else if (e.key === "Escape") finish(false)
        }}
        onBlur={() => finish(false)}
      />
    )
  }
  return (
    <button type="button" className="project-tree-new" onClick={() => setCreating(true)}>
      ＋ New project
    </button>
  )
}

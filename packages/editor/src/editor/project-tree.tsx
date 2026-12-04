import type { ReactNode } from "react"
import { useEffect, useState } from "react"
import type { Project, ProjectUpdatePatch } from "../projects/types"
import { createCollapseStore } from "./collapse-store"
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
 *   NON-active project shows a one-line "Open" affordance instead (its backend is rebuilt on switch, so
 *   it has no loaded notes until it is active — a documented Phase-1 limitation; a per-project read-only
 *   peek is a follow-up).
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
        (body === undefined ? (
          <button type="button" className="project-node-open" onClick={select}>
            Open this project to browse its notes
          </button>
        ) : (
          <div className="project-node-body">{body}</div>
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

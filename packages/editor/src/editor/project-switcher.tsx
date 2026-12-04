import type { Project, ProjectUpdatePatch as UpdatePatch } from "../projects/types"

/**
 * The project surface's RAG-scope settings — mark a workspace `shared`, or (as a plain `project`) opt
 * it into the shared workspaces it reads (read-only). It lives in this file so the new `ProjectTree`
 * can reuse the SAME mark-shared / include affordance as a per-node ⋯ menu, instead of one settings
 * popover for the active project. (The old active-project `<select>` header this once hosted was
 * replaced by `ProjectTree`.)
 */
export function ProjectSettings({
  project,
  projects,
  onUpdate,
}: {
  project: Project
  projects: readonly Project[]
  onUpdate: (id: string, patch: UpdatePatch) => void
}) {
  const isShared = project.type === "shared"
  const sharedWorkspaces = projects.filter((p) => p.type === "shared" && p.id !== project.id)
  return (
    <section className="project-settings" aria-label="Project settings">
      <label className="project-settings-row">
        <input
          type="checkbox"
          checked={isShared}
          onChange={(e) => onUpdate(project.id, { type: e.target.checked ? "shared" : "project" })}
        />
        Shared knowledge workspace
      </label>
      {isShared ? (
        <p className="hint">
          Other projects can include this workspace's notes in their RAG scope (read-only).
        </p>
      ) : sharedWorkspaces.length === 0 ? (
        <p className="hint">Mark another project as “shared” to include its knowledge here.</p>
      ) : (
        <fieldset className="project-settings-includes">
          <legend>Include shared knowledge</legend>
          {sharedWorkspaces.map((s) => {
            const included = project.ragIncludes.includes(s.id)
            return (
              <label key={s.id} className="project-settings-row">
                <input
                  type="checkbox"
                  checked={included}
                  onChange={() =>
                    onUpdate(project.id, {
                      ragIncludes: included
                        ? project.ragIncludes.filter((x) => x !== s.id)
                        : [...project.ragIncludes, s.id],
                    })
                  }
                />
                {s.name}
              </label>
            )
          })}
        </fieldset>
      )}
    </section>
  )
}

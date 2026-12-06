import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import type { Project } from "../projects/types"
import { ProjectTree } from "./project-tree"

const proj = (
  id: string,
  name: string,
  type: "project" | "shared" = "project",
  ragIncludes: readonly string[] = [],
): Project => ({ id, name, type, ragIncludes })

const noop = () => {}
const activeNotes = <div data-testid="active-notes">Active notes view</div>

describe("ProjectTree — a parallel, collapsible project list (not a dropdown)", () => {
  it("renders every project as its own row, with no <select> (a directory tree, not a picker)", () => {
    render(
      <ProjectTree
        projects={[proj("ws-dev", "Default"), proj("acme", "Acme"), proj("beta", "Beta")]}
        activeId="ws-dev"
        onSwitch={noop}
        onCreate={noop}
      />,
    )
    expect(screen.getByRole("button", { name: "Default" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Acme" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Beta" })).toBeTruthy()
    expect(screen.queryByRole("combobox")).toBeNull() // no <select>
  })

  it("opens the active project by default (its notes view is slotted in) and collapses the others", () => {
    render(
      <ProjectTree
        projects={[proj("ws-dev", "Default"), proj("acme", "Acme")]}
        activeId="ws-dev"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
      />,
    )
    // The active project's body is the slotted notes view.
    expect(screen.getByTestId("active-notes")).toBeTruthy()
    // A non-active project starts collapsed, so its "Open" affordance is not yet shown
    // (it appears once the node is expanded — covered in the next block).
    expect(
      screen.queryByRole("button", { name: "Open this project to browse its notes" }),
    ).toBeNull()
  })
})

describe("ProjectTree — collapse + persistence", () => {
  it("collapses a node on toggle and the decision persists across a remount", () => {
    const key = "spherewiki:collapse:test-persist"
    const props = {
      projects: [proj("ws-dev", "Default")],
      activeId: "ws-dev",
      onSwitch: noop,
      onCreate: noop,
      activeNotesView: activeNotes,
      collapseKey: key,
    }
    const { unmount } = render(<ProjectTree {...props} />)
    expect(screen.getByTestId("active-notes")).toBeTruthy()

    // Collapse the (active) project; its body disappears.
    fireEvent.click(screen.getByRole("button", { name: "Collapse Default" }))
    expect(screen.queryByTestId("active-notes")).toBeNull()

    // Remount with the same key: the stored "closed" decision wins over the "active opens" default.
    unmount()
    render(<ProjectTree {...props} />)
    expect(screen.queryByTestId("active-notes")).toBeNull()
  })

  it("opens a collapsed (non-active) project on toggle, still showing the Open affordance", () => {
    render(
      <ProjectTree
        projects={[proj("ws-dev", "Default"), proj("acme", "Acme")]}
        activeId="ws-dev"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
      />,
    )
    // "Acme" starts collapsed: its Open affordance is not in the DOM.
    expect(
      screen.queryByRole("button", { name: "Open this project to browse its notes" }),
    ).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Expand Acme" }))
    expect(
      screen.getByRole("button", { name: "Open this project to browse its notes" }),
    ).toBeTruthy()
  })

  it("keeps a project open when you switch away from it (a remount re-seeds its open state)", () => {
    // Switching projects remounts the tree (App keys the workspace by the active id), so the active
    // project's open state must be REMEMBERED, not just defaulted — otherwise navigating away would
    // collapse a project the user left open. This is the "expand several projects at once" behavior.
    const key = "spherewiki:collapse:test-switch-keep-open"
    const notesA = <div data-testid="notes-a">Alpha notes</div>
    const notesB = <div data-testid="notes-b">Beta notes</div>
    const projects = [proj("a", "Alpha"), proj("b", "Beta")]

    // Start with "Alpha" active: its notes view is slotted into its body.
    const { unmount } = render(
      <ProjectTree
        projects={projects}
        activeId="a"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={notesA}
        collapseKey={key}
      />,
    )
    expect(screen.getByTestId("notes-a")).toBeTruthy()
    // The active project shows its notes, not the "Open" affordance.
    expect(
      screen.queryByRole("button", { name: "Open this project to browse its notes" }),
    ).toBeNull()

    // Switch to "Beta" (a remount). Alpha's open state was recorded on the first render, so it
    // re-opens here even though it is now non-active — its body is the "Open" affordance.
    unmount()
    render(
      <ProjectTree
        projects={projects}
        activeId="b"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={notesB}
        collapseKey={key}
      />,
    )
    expect(screen.getByTestId("notes-b")).toBeTruthy()
    // Alpha stayed open across the switch: its "Open" affordance is now visible.
    expect(
      screen.getByRole("button", { name: "Open this project to browse its notes" }),
    ).toBeTruthy()
  })
})

describe("ProjectTree — switching", () => {
  it("switches to a project when its name is clicked (and opens it)", () => {
    const onSwitch = vi.fn()
    render(
      <ProjectTree
        projects={[proj("ws-dev", "Default"), proj("acme", "Acme")]}
        activeId="ws-dev"
        onSwitch={onSwitch}
        onCreate={noop}
        activeNotesView={activeNotes}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Acme" }))
    expect(onSwitch).toHaveBeenCalledWith("acme")
  })
})

describe("ProjectTree — create", () => {
  it("names a new project via an inline input (Enter commits, Escape cancels)", () => {
    const onCreate = vi.fn()
    render(
      <ProjectTree
        projects={[proj("ws-dev", "Default")]}
        activeId="ws-dev"
        onSwitch={noop}
        onCreate={onCreate}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "＋ New project" }))
    const input = screen.getByRole("textbox", { name: "New project name" })
    fireEvent.change(input, { target: { value: "  Fresh  " } })
    fireEvent.keyDown(input, { key: "Enter" })
    expect(onCreate).toHaveBeenCalledWith("Fresh")
  })

  it("cancels a new project on Escape (no create)", () => {
    const onCreate = vi.fn()
    render(
      <ProjectTree
        projects={[proj("ws-dev", "Default")]}
        activeId="ws-dev"
        onSwitch={noop}
        onCreate={onCreate}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "＋ New project" }))
    const input = screen.getByRole("textbox", { name: "New project name" })
    fireEvent.keyDown(input, { key: "Escape" })
    expect(onCreate).not.toHaveBeenCalled()
  })
})

describe("ProjectTree — per-node ⋯ menu (mark shared / RAG scope)", () => {
  it("marks a project as a shared knowledge workspace", () => {
    const onUpdate = vi.fn()
    render(
      <ProjectTree
        projects={[proj("ws-dev", "Default")]}
        activeId="ws-dev"
        onSwitch={noop}
        onCreate={noop}
        onUpdate={onUpdate}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Actions for Default" }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Shared knowledge workspace" }))
    expect(onUpdate).toHaveBeenCalledWith("ws-dev", { type: "shared" })
  })

  it("opts a project into a shared workspace (RAG scope)", () => {
    const onUpdate = vi.fn()
    render(
      <ProjectTree
        projects={[proj("p-1", "Client A"), proj("s-1", "Common", "shared")]}
        activeId="p-1"
        onSwitch={noop}
        onCreate={noop}
        onUpdate={onUpdate}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Actions for Client A" }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Common" }))
    expect(onUpdate).toHaveBeenCalledWith("p-1", { ragIncludes: ["s-1"] })
  })

  it("shows no ⋯ menu without any host-persisted action (read-only)", () => {
    render(
      <ProjectTree
        projects={[proj("ws-dev", "Default")]}
        activeId="ws-dev"
        onSwitch={noop}
        onCreate={noop}
      />,
    )
    expect(screen.queryByRole("button", { name: "Actions for Default" })).toBeNull()
  })
})

describe("ProjectTree — per-node rename / delete", () => {
  it("renames a project via the menu (Enter commits a trimmed, changed name)", () => {
    const onRename = vi.fn()
    render(
      <ProjectTree
        projects={[proj("acme", "Acme")]}
        activeId="acme"
        onSwitch={noop}
        onCreate={noop}
        onRename={onRename}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Actions for Acme" }))
    fireEvent.click(screen.getByRole("button", { name: "Rename…" }))
    const input = screen.getByRole("textbox", { name: "Rename Acme" })
    fireEvent.change(input, { target: { value: "  Acme Corp  " } })
    fireEvent.keyDown(input, { key: "Enter" })
    expect(onRename).toHaveBeenCalledWith("acme", "Acme Corp")
  })

  it("does not rename when the name is unchanged or blank", () => {
    const onRename = vi.fn()
    render(
      <ProjectTree
        projects={[proj("acme", "Acme")]}
        activeId="acme"
        onSwitch={noop}
        onCreate={noop}
        onRename={onRename}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Actions for Acme" }))
    fireEvent.click(screen.getByRole("button", { name: "Rename…" }))
    const input = screen.getByRole("textbox", { name: "Rename Acme" })
    fireEvent.change(input, { target: { value: "Acme" } }) // unchanged
    fireEvent.keyDown(input, { key: "Enter" })
    expect(onRename).not.toHaveBeenCalled()
  })

  it("deletes a project via the menu", () => {
    const onDelete = vi.fn()
    render(
      <ProjectTree
        projects={[proj("acme", "Acme")]}
        activeId="acme"
        onSwitch={noop}
        onCreate={noop}
        onDelete={onDelete}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Actions for Acme" }))
    fireEvent.click(screen.getByRole("button", { name: "Delete" }))
    expect(onDelete).toHaveBeenCalledWith("acme")
  })
})

describe("ProjectTree — read-only peek for non-active projects", () => {
  it("shows a read-only peek (not the Open affordance) when loadProjectNotes is supplied", async () => {
    const loadProjectNotes = vi
      .fn()
      .mockResolvedValue([{ id: "n1", title: "Note 1", name: "n1.md", path: "" }])
    const onOpenNote = vi.fn()
    render(
      <ProjectTree
        projects={[proj("a", "Alpha"), proj("b", "Beta")]}
        activeId="a"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
        loadProjectNotes={loadProjectNotes}
        onOpenNote={onOpenNote}
      />,
    )
    // Expand Beta: its peek loads, not the "Open" affordance.
    fireEvent.click(screen.getByRole("button", { name: "Expand Beta" }))
    // The peek shows a note row (not the "Open" button).
    expect(
      screen.queryByRole("button", { name: "Open this project to browse its notes" }),
    ).toBeNull()
    await screen.findByText("Note 1")
    expect(loadProjectNotes).toHaveBeenCalledWith("b")
  })

  it("clicking a note in a non-active project's peek calls onOpenNote with the project and note id", async () => {
    const loadProjectNotes = vi
      .fn()
      .mockResolvedValue([{ id: "n2", title: "Note 2", name: "n2.md", path: "" }])
    const onOpenNote = vi.fn()
    render(
      <ProjectTree
        projects={[proj("a", "Alpha"), proj("b", "Beta")]}
        activeId="a"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
        loadProjectNotes={loadProjectNotes}
        onOpenNote={onOpenNote}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Expand Beta" }))
    await vi.waitFor(() => expect(screen.getByText("Note 2")).toBeTruthy())
    fireEvent.click(screen.getByText("Note 2"))
    expect(onOpenNote).toHaveBeenCalledWith("b", "n2")
  })

  it("the peek is browse-only: no create / rename / move / delete affordances", async () => {
    const loadProjectNotes = vi
      .fn()
      .mockResolvedValue([{ id: "n3", title: "Note 3", name: "n3.md", path: "" }])
    render(
      <ProjectTree
        projects={[proj("a", "Alpha"), proj("b", "Beta")]}
        activeId="a"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
        loadProjectNotes={loadProjectNotes}
        onOpenNote={noop}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Expand Beta" }))
    await vi.waitFor(() => expect(screen.getByText("Note 3")).toBeTruthy())
    // No "New note" button inside the peek (onCreate is not passed to the peek's NoteList).
    expect(screen.queryByRole("button", { name: /new note/i })).toBeNull()
    // No rename / move / delete buttons (no mutation handlers).
    expect(screen.queryByRole("button", { name: /rename/i })).toBeNull()
    expect(screen.queryByRole("button", { name: /move/i })).toBeNull()
    expect(screen.queryByRole("button", { name: /delete/i })).toBeNull()
  })

  it("nests the peek under the project's body and shows EVERY note (not a thin flat list)", async () => {
    // A parent note with a child (folder-note convention): the child's `path` ends in the parent's
    // `name`, so the child nests under the parent. The peek must render BOTH, nested under the
    // project's body container — not flush-left at the row level (the "thin" / "missing notes" feel).
    const loadProjectNotes = vi.fn().mockResolvedValue([
      { id: "p1", title: "Parent", name: "parent.md", path: "" },
      { id: "c1", title: "Child", name: "child.md", path: "parent" },
    ])
    render(
      <ProjectTree
        projects={[proj("a", "Alpha"), proj("b", "Beta")]}
        activeId="a"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
        loadProjectNotes={loadProjectNotes}
        onOpenNote={noop}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Expand Beta" }))
    // Both the parent AND its nested child render in the peek.
    await screen.findByText("Parent")
    expect(screen.getByText("Child")).toBeTruthy()
    // The peek is nested inside the project's body container (left-padded under the row).
    const parentText = screen.getByText("Parent")
    expect(parentText.closest(".project-node-body")).toBeTruthy()
  })

  it("frames the peek with a read-only header showing the note count", async () => {
    const loadProjectNotes = vi.fn().mockResolvedValue([
      { id: "n1", title: "Note 1", name: "n1.md", path: "" },
      { id: "n2", title: "Note 2", name: "n2.md", path: "" },
    ])
    render(
      <ProjectTree
        projects={[proj("a", "Alpha"), proj("b", "Beta")]}
        activeId="a"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
        loadProjectNotes={loadProjectNotes}
        onOpenNote={noop}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Expand Beta" }))
    // The peek carries a "Read-only" header (a visual anchor) and the live note count.
    await screen.findByText("Note 1")
    expect(screen.getByText("Read-only")).toBeTruthy()
    expect(screen.getByText("2 notes")).toBeTruthy()
  })

  it("shows an empty-state line for a note-less project (not a thin gap)", async () => {
    const loadProjectNotes = vi.fn().mockResolvedValue([])
    render(
      <ProjectTree
        projects={[proj("a", "Alpha"), proj("b", "Beta")]}
        activeId="a"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
        loadProjectNotes={loadProjectNotes}
        onOpenNote={noop}
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: "Expand Beta" }))
    // An empty vault still reads as a section: the header + a "No notes yet" line.
    await screen.findByText("No notes yet")
    expect(screen.getByText("0 notes")).toBeTruthy()
  })

  it("falls back to the Open affordance when loadProjectNotes is not supplied (web single-vault)", () => {
    render(
      <ProjectTree
        projects={[proj("a", "Alpha"), proj("b", "Beta")]}
        activeId="a"
        onSwitch={noop}
        onCreate={noop}
        activeNotesView={activeNotes}
      />,
    )
    // Expand Beta: no loadProjectNotes → the "Open" affordance, not a peek.
    fireEvent.click(screen.getByRole("button", { name: "Expand Beta" }))
    expect(
      screen.getByRole("button", { name: "Open this project to browse its notes" }),
    ).toBeTruthy()
  })
})

# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 1.4.0 - 2026-12-19

### Added

- Support for `dsh-plugin-skills-control` inside the prompt window's `/`
  chooser. The window reads the plugin's organization state from its Host route
  (`api/skills-control/state`, cached for a few seconds) and mirrors its skill
  menu: pinned packs first, pinned skills, remaining packs, loose skills, and the
  Hidden pack last. Pack rows show their skill count and drill into `/pack-id/`
  (backspace to go back); typing a query searches every non-hidden skill
  including pack members; `/~hidden/` lists hidden skills, which stay selectable
  and usable as a typed `/name`. The skills-control section headings are shown
  even while typing, matching its grouped menu.
- While skills-control is present, its client-side `/skills` command appears in
  the Commands group; picking it and sending opens the manager dialog through
  the composer. Without the plugin (or when its route fails) the chooser falls
  back to the plain flat skill list and no `/skills` row is added.

## 1.3.2 - 2026-12-19

### Fixed

- The `/` chooser no longer drops most skills: the combined list was capped at
  20 rows, so a normal command catalog left room for only a couple of skills.
  Commands and skills are now each listed up to 200 rows (the popup scrolls),
  so the menu shows the same commands and skills the composer's slash menu
  shows. Reference rows are capped per source (files, sessions) instead of one
  shared budget.

### Added

- Section headings ("Commands", "Skills", "Files", "Sessions") in the chooser
  while the trigger query is empty, matching the composer's grouped menu; a
  typed query narrows the rows and drops the headings.

## 1.3.1 - 2026-12-19

### Fixed

- Skills now actually appear in the `/` chooser: `skills/list` answers
  `{ skills: SkillEntry[] }` (the session skill catalog's own shape, see
  `SessionSkillCatalog.list`), and the candidate reader now unwraps that object
  (a bare array is still accepted).

## 1.3.0 - 2026-12-19

### Added

- The `/` suggestion list in the prompt editor now includes the chat's skills
  next to the host slash commands, matching the composer's slash menu: skills
  come from the `remote.skills` catalog (`skills/list`, cached per chat), are
  ranked by the same subsequence rule as commands (prefix hits first), show
  their description, mark user-only skills, and a skill shadowed by a host
  command is hidden. Picking inserts `/name `; the Host resolves the leading
  `/name` as a skill when the prompt is sent.

### Changed

- Slash candidates use the composer's fuzzy ranking (name subsequence, prefix
  hits first) instead of plain prefix/substring filtering. The list is raised to
  20 rows and is scrollable.

## 1.2.0 - 2026-12-19

### Added

- Each chat keeps its own deferred-prompts window: its own open state, position,
  size, and maximized flag. The overlay shows only the current chat's window, so
  switching chats hides the previous chat's window and returning shows it where
  you left it; the header bookmark reflects and toggles the window of the chat
  whose header it is. The prompt list itself is still shared between chats.

### Changed

- The prompt list is a chronological queue: the oldest prompt is at the top and
  newly added prompts go to the bottom. Undo restores a deleted prompt to its
  original place; existing saved lists are re-sorted by creation time on load.
- Stored state now keeps a window frame per chat (a `windows` map). A 1.1 store's
  single `window` is dropped on upgrade while its prompts are kept.

### Fixed

- `/` and `@` suggestions no longer come back empty: the generated Remote
  namespaces are looked up as the gateway mounts them (`remote.commands`,
  `remote.fileReferences`, `remote.sessionReferenceResolver` services, with
  fallbacks to `remote.<namespace>` properties and `ctx.remote.<namespace>`), so
  typing `/` at the start or `@` in the prompt field opens the chooser list with
  the chat's commands, files, folders, and sessions.

## 1.1.0 - 2026-12-19

### Added

- `/` and `@` suggestions in the prompt editor, drawn from the same Host sources
  the composer uses: slash commands at the start of the text; files, folders, and
  sessions after `@`. Up/Down move, Enter/Tab insert, Escape closes, clicking a
  row inserts; the textarea exposes listbox/active-descendant accessibility state.
- Picking a command inserts `/name `; picking a file or session inserts the plain
  mention text (quoted paths when needed); picking a folder inserts `@dir/` and
  keeps the list open to descend.
- Sending a line that starts with `/` on a regular chat now routes through the
  composer's own submit, so slash commands execute like typed ones (plain
  prompts still go through the Session prompt path).
- A spinner and "Sending…" label on the send button while a prompt is in flight.

### Changed

- Long prompt text clamps to six lines with a "Show more" disclosure; the card's
  edit and delete buttons are icon buttons with labels and tooltips.
- The textarea grows with its content and no longer carries its own resize
  handle, so the window corner is the only resize target.
- Primary buttons use the host primary fill/inverted-label tokens for contrast in
  both themes; the title count is a pill; the notice row is tinted and wraps;
  focus rings and reduced-motion handling were added.
- The prompt list window now persists its open state together with geometry.

## 1.0.0 - 2026-12-19

### Added

- A bookmark control in the chat header that opens one floating deferred-prompts
  window; saved prompts are counted in its badge.
- A prompt list: add, edit, delete, and send in one click. The list and the
  window geometry persist in local storage; the window remembers its open state
  and stays open while you move between chats.
- Sending goes through the Session prompt path (`beginSubmission` + `prompt`,
  queue mode) and targets the chat in the main view; a successful send removes
  the entry and offers a short undo.
- The window frame matches the other plugin windows: drag, resize, maximize,
  close.
- English, Russian, and Chinese copy.
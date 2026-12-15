# Roadmap

This is the central list of candidate and planned features for Side-by-Side Diff. Entries under **Under
consideration** are ideas to evaluate, not commitments or release promises. No delivery dates are assigned.

## Where work is tracked

- [FEATURES.md](FEATURES.md) describes implemented behavior and acceptance criteria.
- This roadmap records the user benefit, initial scope, and planning status of future features.
- [docs/concepts/](docs/concepts/) holds detailed designs and open product decisions. Link them from the relevant entry.
- GitHub issues track actionable implementation work. Add an issue link to the entry when one is created.

Move an entry to **Later** when its direction is accepted but it is deferred, or to **Next** when it is selected
for implementation. Once shipped, update the feature reference and changelog and remove the entry from this roadmap.

## Next

### Read-Mode for Markdown comparisons

- **Status:** Implemented, pending release.
- **Benefit:** Preview two formatted vault Markdown notes while reviewing their differences.
- **Scope:** Compare aligned Markdown blocks with target-side insertion, removal, and replacement markers.
  Accept and ignore mapped blocks with the same review decisions and undo history as in Source-Mode.
- **Reference:** [Read-Mode requirements](FEATURES.md#source-mode-and-read-mode) and
  [issue #6](https://github.com/nblum/obsidian-side-by-side-diff/issues/6).

### Review status and progress

- **Status:** Implemented; pending release.
- **Benefit:** Show open, accepted, and ignored changed-line counts and accessible row markers in both merge
  directions, with consistent undo and guarded saving.
- **Scope:** Session-local review state. Successful saving resets accepted counts and retains ignored decisions;
  review completion remains distinct from file equality and saved content.
- **Reference:** [Implemented behavior](FEATURES.md#review-status-and-progress) and
  [review status design](docs/concepts/review-statusanzeige.md).

### Keep both variants of a changed block

- **Status:** Implemented; pending release.
- **Benefit:** Preserve both versions of open block fragments without manual copying.
- **Scope:** Existing block headers offer Keep both when both versions contain text. Retain target text first,
  one blank separator, then source text in either merge direction. Previously resolved rows and unchanged bridges
  split fragments and remain untouched. Staging, one-step undo, write permissions and guarded saving are reused.
- **Reference:** [Grouped change blocks](FEATURES.md#grouped-change-blocks).

### Agent support

- **Status:** Implemented; pending release.
- **Benefit:** Agents can hand off an edited draft directly to the user's diff view.
- **Scope:** Official Obsidian CLI commands for comparisons and proposal reviews within a vault, including
  pane order, review tab reuse, and open diff status. Optional agent instructions are available from settings
  and the introduction.
- **Reference:** [Agent support requirements](FEATURES.md#agent-support).

## Later

### Android and iOS device validation

- **Status:** Mobile installation enabled. Android and iOS device validation is pending.
- **Scope:** Verify vault comparisons, touch review, native selection and editing, guarded saving, and lifecycle
  behavior on Android and iOS.
- **Reference:** [Device acceptance checks](docs/concepts/single-column-and-mobile.md#device-acceptance-checks).

## Under consideration

The comparison and merge ideas below came from a local source review of **Obsidian File Diff 1.1.2**, with
additional topics from linked GitHub issues and existing concepts. The order below suggests an evaluation order,
not a delivery sequence.

### Guided Syncthing conflict review

- **Benefit:** Find and resolve conflict copies without manually locating each original.
- **Initial scope:** Discover Markdown conflict copies, pair them with originals in the same folder, and open a
  review queue with progress, Skip, Next, and Stop controls. Reuse staged changes and explicit saving.
- **Decisions:** Handle missing originals and multiple conflict copies; revalidate files before actions; decide
  when to offer moving a conflict copy to the trash. Finishing a review, especially after ignoring changes, does
  not establish that the files are identical. This remains a manual two-way merge without a shared ancestor.

### Explicit read-only comparison

- **Benefit:** Review references or archived versions with a view dedicated to inspection.
- **Initial scope:** Provide a comparison mode with navigation and highlighting, without merge, edit, or trash
  actions.
- **Decisions:** Choose the entry point and define how switching modes handles pending changes.

### Finer inline highlighting

- **Benefit:** Make punctuation edits and changes in text without spaces easier to identify.
- **Initial scope:** Evaluate punctuation-aware tokenization or character-level refinement within changed tokens.
- **Decisions:** Compare readability across supported languages and retain deterministic, bounded calculations.
  Preserve literal content, including trailing spaces that can represent Markdown hard breaks.

## Design constraints

New workflows must preserve explicit saving, conflict checks, recoverable cleanup through Obsidian's trash
mechanism, and literal Markdown content. Review completion and file equality must remain distinct. New visible
strings must be translated into every supported locale, and behavior changes need focused validation.

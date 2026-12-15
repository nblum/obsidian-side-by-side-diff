# Illustrated comparison walkthrough

These screenshots use two sample notes, `Release notes.md` and `Revised release notes.md`, in an isolated vault.
They show the English interface with Obsidian's default light theme. Your notes keep their literal Markdown;
review actions stage changes until you explicitly save.

## Choose a layout

Choose the A, column, or row icon in the toolbar for Automatic, Side by side, or Single column. The highlighted
segment shows your current layout preference. Automatic stacks variants when
this comparison is narrower than 720 pixels. Layout switches preserve unsaved changes, review decisions and Undo.

In single column, equal text appears once. Each changed row shows the target first and the incoming source below
it, with file labels and compact Accept / Ignore controls aligned left and right. Block actions appear below the
content once at least two changed rows remain open. Copying includes both selected variants in reading order,
with shared text once and without labels or controls. Editing opens a full-width target below a collapsible
source reference, and resizing keeps the same editor.

Below 720 pixels, compact file rows show Source/Target and filenames, with folders only for identical names.
One vertical arrow reverses the direction; Swap and the edit entry are hidden. An existing editor remains usable.
Single-column comparisons also hide the edit entry in wide views. Button heights follow the device rather than
the layout: switching between columns and stacked rows does not resize Save, navigation or review controls.

![Single-column comparison](../assets/single-column.webp)

## Start from the file explorer

Select two text files, right-click, and choose **Compare files**. Use `Alt`-click on Windows/Linux or `Option`-click
on macOS to select individual files, as described in [Obsidian's file explorer guide](https://obsidian.md/help/plugins/file-explorer).

![Native two-file selection menu with Compare files](../assets/compare-two-files-menu.png)

To start with one note, choose **Compare with another file** from its context menu. You can also use the ribbon
icon or the command palette. With a different text note active, **Compare with active file** opens both files directly.

![Context menu for starting a comparison from a note](../assets/file-menu.webp)

## Select the comparison file

The original remains visible on the left before you choose the comparison. **Open file search** opens the vault
file picker. The **Drop files** card accepts a vault file or an external Markdown file.

![Original preview beside the right-file selector and drop card](../assets/file-selection.png)

## Read the comparison

The headers identify the **Original** and **Comparison**, along with the current **Source** and **Target**.
In Source-Mode, green marks incoming source content, orange marks target content to replace, and red marks target
content to delete. Inline highlights identify the changed words within a line. Arrow buttons between the panes
accept individual changes, and `×` ignores them. The summary beside the navigation arrows counts open, accepted,
and ignored changed lines.
In side-by-side Source-Mode, gray dots between the panes mark inactive open lines. Click a dot or its row to
show the action buttons. Check and minus markers identify accepted and ignored rows.

![Comparison showing inline differences and open review actions](../assets/compare-mode.webp)

Use the switch beside the change navigation arrows to open **Read-Mode** for two vault Markdown notes. The
highlighted book or code icon shows the active mode.
Choose **Read-Mode** in the plugin's **View on open** setting to start new vault Markdown comparisons in it.
Related Markdown blocks line up.
The target marks insertions with a green plus, removals with a red minus, and replacements with an orange
tilde. The comparison toolbar and file headers remain available, including the pencil for direct editing.

![Read-Mode with aligned Markdown headings, a highlighted replacement, and block review actions](../assets/read-mode.webp)

A block you can review in Read-Mode has a checkmark button for **Accept** and a cross button for **Ignore**. Hover
over or focus a button to highlight every block it affects. Use **Save changes** to write accepted changes or **Undo**
to reverse the whole decision. If a changed link depends on a definition elsewhere in the note, the block prompts
you to review that definition in Source-Mode. Use the code icon `<>` to switch to the line-by-line comparison with
staged text intact. Renaming a compared note also preserves the selected mode and the staged review.

## Locate the current change

The first open change is highlighted when the comparison opens. Click another change or use the previous/next
arrows or `Alt+ArrowUp` / `Alt+ArrowDown` to select it. A badge on the active
frame's top border shows its position among the open changed rows: `2/5` means the second of five open changes.
Only the active frame has a badge. Both modes count open changed lines. A badge such as `5–8/20` means that
the active block in Read-Mode covers changes 5 through 8. Switching back to Source-Mode restores the selected
line within that block. The total includes changes that are only visible in Source-Mode. Accepting or ignoring
a change updates the numbering, and Undo restores it.

![Active change frame with a 2/5 position badge above its border](../assets/active-change.webp)

## Reverse the apply direction

The arrow between the file headers reverses the direction while keeping the files in place. In this example,
the left file becomes the target and the right file supplies incoming content. The target's pencil icon moves
with its role. Save or undo pending changes before reversing direction.

**Swap**, above the direction arrow, exchanges the file positions instead.

![Right-to-left comparison with the target on the left and source on the right](../assets/reverse-direction.webp)

## Resolve a whole block

Select a line in a block to show its actions. In side-by-side mode, a block with more than three open changed lines offers **Accept all** and **Ignore all**
in its header. Single-column mode shows these actions below the content from two open changed rows onward. They
resolve the block in one step; a single **Undo** reverses that step. Accept all skips changes you already ignored individually.

![Grouped changes with Accept all and Ignore all controls](../assets/grouped-changes.png)

## Keep both versions

Choose **Keep both** in the block actions when you need text from both versions. For each open fragment, the target
keeps its current text, followed by one blank line and the source text. Ignored or already accepted rows stay as
chosen; unchanged blank lines separate fragments and are not copied twice. The action follows the current merge
direction and remains staged until you save. One **Undo** restores the whole block.

![Target retaining its original paragraph and the incoming source paragraph before saving](../assets/kept-variants.webp)

In Read-Mode, retained text stays visible and navigation skips it as a resolved change. After saving, both files may
still differ. A completed review does not offer identical-file cleanup in that case.

## Review staged changes before saving

Accepting a change updates the target preview. New target text is green; the previous target line remains visible
in red with strikethrough. Deleted previews are excluded from copied and saved target content. Feedback beside
the review controls confirms that the change is staged; its row gains a check marker and the Accepted count increases.
The files on disk remain unchanged.

Use **Undo** or `Ctrl/Cmd+Z` to reverse an accept or ignore action before saving.

![One accepted line with green incoming text and a red deletion preview](../assets/pending-changes.webp)

## Ignore a change

Ignoring removes the row's review highlights and actions while preserving both files' displayed text and line
numbers. A minus marker identifies the ignored row, and the summary counts the decision. Ignoring every difference
completes the review, but does not make the files identical. Undo restores the review action.

![Ignored first difference with both versions of the text still visible](../assets/ignored-changes.webp)

## Edit the target directly

In a wide side-by-side view, the pencil opens **Edit mode** for the target on either side; the source stays
read-only. Narrow and single-column views hide the entry while keeping an existing editor usable. Typing remains
unsaved until **Save changes** or `Ctrl/Cmd+S`. **Leave edit mode** returns to reviewing differences.

![Target editor beside the read-only source](../assets/inline-edit.png)

## Handle unsaved changes

**Leave edit mode** is a text button. If the editor contains unsaved changes, choose **Save**, **Discard changes**,
or **Cancel**. Escape keeps editing as well. Save errors or external-change conflicts leave the editor open.

Actions that would replace pending work prompt you to save or discard it. This example appears before swapping
the files. **Save** writes the staged changes before continuing; **Don't save** discards the pending changes.

![Save-or-discard prompt before swapping files](../assets/unsaved-changes.webp)

## Confirm the saved result

**Save changes** writes the staged target content after checking for external changes. If another edit changed
the file since you opened the comparison, saving is canceled and your staged changes remain available for review.

After a successful save, accepted counts reset while ignored differences remain resolved. After accepting and
saving all differences in these sample notes, both files are identical and Save is disabled.
The identical-file message offers a separate, confirmed trash action; review completion alone does not offer that
proof of equality.

![Identical-file comparison after explicitly saving every accepted change](../assets/identical-files.webp)

## Watch the complete workflow

The animation shows native file selection, opening the comparison, accepting changes, and explicitly saving them.

![Animated two-file comparison and save walkthrough](../assets/comparsion-record1.webp)

For keyboard shortcuts, external-file permissions, and other entry points, see the [README](../README.md).
To refresh these images after UI changes, use the [documentation capture workflow](../CONTRIBUTING.md#refreshing-documentation-screenshots).

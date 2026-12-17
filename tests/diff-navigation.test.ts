import { test } from "node:test";
import assert from "node:assert/strict";
import { clearChangeTargetMetadata, formatChangePositions, getAutoAdvanceTargetPosition, getChangeKeyboardAction, getChangeRowIndexes, getNextChangeIndex, isUndoShortcut } from "../src/diff-navigation.ts";

for (const direction of ["left-to-right", "right-to-left"] as const) {
	test(`maps Alt-arrow shortcuts in the ${direction} direction`, () => {
		const acceptKey = direction === "left-to-right" ? "ArrowRight" : "ArrowLeft";
		const ignoreKey = direction === "left-to-right" ? "ArrowLeft" : "ArrowRight";
		assert.equal(getChangeKeyboardAction("ArrowUp", true, false, false, false, direction), "previous");
		assert.equal(getChangeKeyboardAction("ArrowDown", true, false, false, false, direction), "next");
		assert.equal(getChangeKeyboardAction(acceptKey, true, false, false, false, direction), "accept");
		assert.equal(getChangeKeyboardAction(ignoreKey, true, false, false, false, direction), "reject");
	});
}

test("does not map modified or unmodified arrow shortcuts", () => {
	assert.equal(getChangeKeyboardAction("ArrowLeft", false, false, false, false, "right-to-left"), null);
	assert.equal(getChangeKeyboardAction("ArrowRight", true, true, false, false, "right-to-left"), null);
	assert.equal(getChangeKeyboardAction("ArrowRight", true, false, true, false, "left-to-right"), null);
	assert.equal(getChangeKeyboardAction("ArrowRight", true, false, false, true, "left-to-right"), null);
});

test("clears navigation metadata from a newly split editable line", () => {
	const attributes: string[] = [];
	const classes = new Set(["file-diff-sbs-active-change", "file-diff-sbs-edit-line"]);
	const target = {
		dataset: { diffRowIndex: "4", diffChange: "true" },
		classList: { remove: (...names: string[]) => names.forEach((name) => classes.delete(name)) },
		removeAttribute: (name: string) => { attributes.push(name); },
	} as unknown as Pick<HTMLElement, "dataset" | "classList" | "removeAttribute">;

	clearChangeTargetMetadata(target);

	assert.equal(target.dataset.diffRowIndex, undefined);
	assert.equal(target.dataset.diffChange, undefined);
	assert.deepEqual(attributes, ["aria-current"]);
	assert.equal(classes.has("file-diff-sbs-active-change"), false);
	assert.equal(classes.has("file-diff-sbs-edit-line"), true);
});

test("collects only non-equal rows as navigation targets", () => {
	assert.deepEqual(getChangeRowIndexes([
		{ equal: true },
		{ equal: false },
		{ equal: true },
		{ equal: false },
	]), [1, 3]);
});

test("formats a block's consecutive change positions while preserving gaps", () => {
	assert.equal(formatChangePositions([5]), "5");
	assert.equal(formatChangePositions([5, 6, 7, 8]), "5–8");
	assert.equal(formatChangePositions([1, 3, 4, 7, 8, 9, 12]), "1, 3–4, 7–9, 12");
});

test("navigates forward and backward with wraparound", () => {
	const changes = [1, 3, 7];

	assert.equal(getNextChangeIndex(changes, null, "next"), 1);
	assert.equal(getNextChangeIndex(changes, 1, "next"), 3);
	assert.equal(getNextChangeIndex(changes, 7, "next"), 1);
	assert.equal(getNextChangeIndex(changes, null, "previous"), 7);
	assert.equal(getNextChangeIndex(changes, 7, "previous"), 3);
	assert.equal(getNextChangeIndex(changes, 1, "previous"), 7);
});

test("continues after a previously selected change was resolved", () => {
	assert.equal(getNextChangeIndex([2, 5], 3, "next"), 5);
	assert.equal(getNextChangeIndex([2, 5], 3, "previous"), 2);
	assert.equal(getNextChangeIndex([], null, "next"), null);
});

test("recognizes Ctrl+Z and Cmd+Z as the undo shortcut", () => {
	assert.equal(isUndoShortcut("z", true, false, false), true);
	assert.equal(isUndoShortcut("Z", false, true, false), true);
	assert.equal(isUndoShortcut("z", true, false, true), false);
	assert.equal(isUndoShortcut("z", false, false, false), false);
	assert.equal(isUndoShortcut("y", true, false, false), false);
});

test("auto-advance follows target order after LCS row realignment", () => {
	assert.equal(getAutoAdvanceTargetPosition(1, 0, true), 0);
	assert.equal(getAutoAdvanceTargetPosition(2, 1, true), 1);
	assert.equal(getAutoAdvanceTargetPosition(0, 0, true), null);
	assert.equal(getAutoAdvanceTargetPosition(2, null, true), null);
	assert.equal(getAutoAdvanceTargetPosition(2, 0, false), null);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { indexDiffRows, type DiffRow } from "../src/diff-core.ts";
import { alignReadingBlocks, getReadingReviewGroups, getReadingTargetOperation } from "../src/reading-diff.ts";

/** Models rendered blocks independently of their source line wrapping. */
function blocks(...values: string[]) {
	return values.map(key => ({ key, kind: key.split(":")[0] ?? "" }));
}

test("aligns unchanged blocks and leaves gaps for inserted and deleted Markdown structures", () => {
	assert.deepEqual(alignReadingBlocks(
		blocks("heading:Title", "heading:New section", "p:New wording", "p:Shared", "p:Final"),
		blocks("heading:Title", "p:Old wording", "p:Shared", "list:Old list", "p:Final")
	), [
		{ left: 0, right: 0, equal: true },
		{ left: 1, right: null, equal: false },
		{ left: 2, right: 1, equal: false },
		{ left: 3, right: 2, equal: true },
		{ left: null, right: 3, equal: false },
		{ left: 4, right: 4, equal: true },
	]);
});

test("supports empty previews, repeated blocks and formatting-only edits", () => {
	assert.deepEqual(alignReadingBlocks([], blocks("heading:Title")), [{ left: null, right: 0, equal: false }]);
	assert.deepEqual(alignReadingBlocks([], []), []);
	assert.deepEqual(alignReadingBlocks(
		blocks("p:Common", "p:Strong **word**", "p:Common"),
		blocks("p:Common", "p:Strong word", "p:Common")
	), [
		{ left: 0, right: 0, equal: true },
		{ left: 1, right: 1, equal: false },
		{ left: 2, right: 2, equal: true },
	]);
});

test("classifies insertions, deletions and replacements from either target side", () => {
	const rows = alignReadingBlocks(
		blocks("heading:Title", "p:New wording", "p:Shared"),
		blocks("heading:Title", "list:Extra list", "p:Old wording", "p:Shared", "code:Example")
	);
	assert.deepEqual(rows.map(row => getReadingTargetOperation(row, "right")), [null, "delete", "replace", null, "delete"]);
	assert.deepEqual(rows.map(row => getReadingTargetOperation(row, "left")), [null, "insert", "replace", null, "insert"]);
	assert.equal(getReadingTargetOperation({ left: 0, right: null, equal: false }, "right"), "insert");
});

/** Models the exact line indexes on which Source-Mode actions operate. */
function lines(...pairs: [DiffRow["left"], DiffRow["right"]][]) {
	return indexDiffRows(pairs.map(([left, right]) => ({ left, right, equal: left === right })));
}

test("includes a paragraph separator without attaching another visible change across an equal anchor", () => {
	const aligned = alignReadingBlocks(blocks("p:Start", "p:New", "p:Middle", "p:End"), blocks("p:Start", "p:Middle", "p:Old"));
	assert.deepEqual(getReadingReviewGroups(aligned, {
		left: [{ start: 0, end: 0 }, { start: 2, end: 2 }, { start: 4, end: 4 }, { start: 6, end: 6 }],
		right: [{ start: 0, end: 0 }, { start: 2, end: 2 }, { start: 4, end: 4 }],
	}, lines(["Start", "Start"], ["", ""], ["New", null], ["", null], ["Middle", "Middle"], ["", ""], ["End", "Old"])), [
		{ blocks: [1], lines: [2, 3] }, { blocks: [3], lines: [6] },
	]);
});

test("keeps a mixed-type replacement together when its raw lines are paired", () => {
	const aligned = alignReadingBlocks(blocks("p:Anchor", "heading:New"), blocks("p:Anchor", "list:Old"));
	assert.deepEqual(getReadingReviewGroups(aligned, {
		left: [{ start: 0, end: 0 }, { start: 2, end: 2 }],
		right: [{ start: 0, end: 0 }, { start: 2, end: 3 }],
	}, lines(["Anchor", "Anchor"], ["", ""], ["# New", "- Old"], [null, "- Other"])), [
		{ blocks: [1, 2], lines: [2, 3] },
	]);
});

test("does not offer actions on source lines that could overwrite an unmapped block", () => {
	const aligned = alignReadingBlocks(blocks("p:New", "p:Anchor", "p:Final"), blocks("p:Old", "p:Anchor", "p:End"));
	assert.deepEqual(getReadingReviewGroups(aligned, {
		left: [{ start: 0, end: 0 }, { start: 2, end: 2 }, { start: 4, end: 4 }],
		right: [undefined, { start: 2, end: 2 }, { start: 4, end: 4 }],
	}, lines(["New", "Old"], ["", ""], ["Anchor", "Anchor"], ["", ""], ["Final", "End"])), [
		{ blocks: [2], lines: [4] },
	]);
});

test("protects blank lines inside an unchanged rendered block", () => {
	const aligned = alignReadingBlocks(blocks("p:New", "code:Shared"), blocks("p:Old", "code:Shared"));
	assert.deepEqual(getReadingReviewGroups(aligned, {
		left: [{ start: 0, end: 1 }, { start: 2, end: 3 }],
		right: [{ start: 0, end: 0 }, { start: 1, end: 3 }],
	}, lines(["New", "Old"], ["More text", ""], ["Shared line", "Shared line"], ["End", "End"])), []);
});

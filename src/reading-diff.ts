import { alignSequences, indexDiffRows, type IndexedDiffRow } from "./diff-core.ts";

/** Identifies a rendered Markdown block by its visible content and structure. */
export interface ReadingBlock {
	readonly key: string;
	readonly kind: string;
}

export interface ReadingDiffRow {
	left: number | null;
	right: number | null;
	equal: boolean;
}

export type ReadingTargetOperation = "insert" | "delete" | "replace";

export interface ReadingLineRange {
	readonly start: number;
	readonly end: number;
}

export interface ReadingReviewGroup {
	readonly blocks: readonly number[];
	readonly lines: readonly number[];
}

/** Links rendered block changes to the shared review ledger, including dependent line edits. */
export function getReadingReviewGroups(
	blocks: readonly ReadingDiffRow[],
	ranges: Readonly<Record<"left" | "right", readonly (ReadingLineRange | undefined)[]>>,
	lines: readonly IndexedDiffRow[],
): ReadingReviewGroup[] {
	const sides = ["left", "right"] as const;
	const owners = { left: new Map<number, number>(), right: new Map<number, number>() };
	const groups = blocks.map((_block, index) => index);
	const blocked = new Set<number>();
	blocks.forEach((block, index) => {
		for (const side of sides) {
			const position = block[side];
			if (position === null) continue;
			const range = ranges[side][position];
			if (!range) {
				blocked.add(index);
				continue;
			}
			for (let line = range.start; line <= range.end; line += 1) owners[side].set(line, index);
		}
	});
	const findGroup = (index: number): number => {
		let parent = groups[index] ?? index;
		while (parent !== index) {
			groups[index] = groups[parent] ?? parent;
			index = parent;
			parent = groups[index] ?? index;
		}
		return index;
	};
	const connect = (indexes: readonly number[]): void => {
		const first = indexes[0];
		if (first === undefined) return;
		for (const index of indexes) groups[findGroup(index)] = findGroup(first);
	};

	const lineOwners = lines.map(line => {
		let unknown = false;
		const indexes: number[] = [];
		for (const side of sides) {
			const value = line[side];
			if (value === null) continue;
			const owner = owners[side].get(side === "left" ? line.leftIndex : line.rightIndex);
			if (owner !== undefined && blocks[owner]?.equal === false) indexes.push(owner);
			else if (owner !== undefined || value.trim() !== "") unknown = true;
		}
		// A line can connect two rendered changes, including shared lines in regrouped lists.
		connect(indexes);
		if (unknown) for (const index of indexes) blocked.add(index);
		return { indexes, separator: !line.equal && !unknown && indexes.length === 0 };
	});
	// Unpaired blank lines in a changed run travel with adjacent blocks so inserted
	// paragraphs and lists keep their Markdown separators.
	let previous: number | undefined;
	for (const entry of lineOwners) {
		if (entry.separator && previous !== undefined) entry.indexes.push(previous);
		previous = entry.indexes[0];
	}
	let next: number | undefined;
	for (let index = lineOwners.length - 1; index >= 0; index -= 1) {
		const entry = lineOwners[index];
		if (!entry) continue;
		if (entry.separator && next !== undefined) {
			entry.indexes.push(next);
			connect(entry.indexes);
		}
		next = entry.indexes[0];
	}

	const blockedGroups = new Set([...blocked].map(findGroup));
	const results = new Map<number, { blocks: number[]; lines: number[] }>();
	blocks.forEach((block, index) => {
		const group = findGroup(index);
		if (block.equal || blockedGroups.has(group)) return;
		const result = results.get(group) ?? { blocks: [], lines: [] };
		result.blocks.push(index);
		results.set(group, result);
	});
	lineOwners.forEach(({ indexes }, index) => {
		const owner = indexes[0];
		if (owner !== undefined && lines[index]?.equal === false) results.get(findGroup(owner))?.lines.push(index);
	});
	return [...results.values()].filter(group => group.lines.length > 0);
}

/** Describes the proposed change from the target's perspective. */
export function getReadingTargetOperation(row: ReadingDiffRow, targetSide: "left" | "right"): ReadingTargetOperation | null {
	if (row.equal) return null;
	if (row[targetSide] === null) return "insert";
	return row[targetSide === "left" ? "right" : "left"] === null ? "delete" : "replace";
}

/** Anchors equal blocks and pairs compatible replacements between those anchors. */
export function alignReadingBlocks(left: ReadingBlock[], right: ReadingBlock[]): ReadingDiffRow[] {
	const exact = indexDiffRows(alignSequences(left.map(block => block.key), right.map(block => block.key), (a, b) => a === b));
	const aligned: ReadingDiffRow[] = [];
	let leftChanges: number[] = [];
	let rightChanges: number[] = [];

	for (const row of exact) {
		if (row.equal) {
			aligned.push(...alignReadingChanges(left, right, leftChanges, rightChanges));
			leftChanges = [];
			rightChanges = [];
			aligned.push({ left: row.leftIndex, right: row.rightIndex, equal: true });
		} else {
			if (row.left !== null) leftChanges.push(row.leftIndex);
			if (row.right !== null) rightChanges.push(row.rightIndex);
		}
	}
	aligned.push(...alignReadingChanges(left, right, leftChanges, rightChanges));
	return aligned;
}

/** Aligns block types inside a changed region so inserted structures leave gaps. */
function alignReadingChanges(left: ReadingBlock[], right: ReadingBlock[], leftChanges: number[], rightChanges: number[]): ReadingDiffRow[] {
	const leftKinds = leftChanges.map(index => left[index]?.kind ?? "");
	const rightKinds = rightChanges.map(index => right[index]?.kind ?? "");
	return indexDiffRows(alignSequences(leftKinds, rightKinds, (a, b) => a === b)).flatMap(row => {
		const leftIndex = row.left === null ? null : leftChanges[row.leftIndex] ?? null;
		const rightIndex = row.right === null ? null : rightChanges[row.rightIndex] ?? null;
		if (!row.equal && leftIndex !== null && rightIndex !== null) {
			return [{ left: leftIndex, right: null, equal: false }, { left: null, right: rightIndex, equal: false }];
		}
		return [{ left: leftIndex, right: rightIndex, equal: false }];
	});
}

const MARKDOWN_ATTRIBUTES = [
	"align", "alt", "class", "color", "colspan", "data-href", "data-task", "height", "href", "rowspan", "src", "start", "style", "title", "type", "width"
];

type RenderedContent = string | [string, (string | null)[], RenderedContent[]] | null;
type ResolveReadingLink = (link: string) => string | null;

/** Captures rendered semantics without transient IDs, positions, or loaded embed contents. */
function describeRenderedContent(node: Node, resolveLink: ResolveReadingLink): RenderedContent {
	if (node.nodeType === 3) return node.textContent;
	if (node.nodeType !== 1) return null;
	const element = node as Element;
	if (element.classList.contains("internal-embed")) {
		const src = element.getAttribute("src");
		return ["embed", [src, src === null ? null : resolveLink(src), element.getAttribute("alt"),
			element.getAttribute("width"), element.getAttribute("height")], []];
	}
	const attributes = MARKDOWN_ATTRIBUTES.map(name => element.getAttribute(name));
	const href = element.classList.contains("internal-link") ? element.getAttribute("data-href") : null;
	if (href !== null) attributes.push(resolveLink(href));
	if (element.localName === "input") attributes.push(String((element as HTMLInputElement).checked));
	return [element.localName, attributes, Array.from(element.childNodes, child => describeRenderedContent(child, resolveLink))];
}

/** Keeps each rendered top-level element intact, including its native links and formatting. */
export function getReadingBlocks(preview: HTMLElement, resolveLink: ResolveReadingLink): (ReadingBlock & { node: Node })[] {
	return getReadingNodes(preview)
		.map(node => {
			const tag = node.nodeType === 1 ? (node as Element).localName : "p";
			const kind = /^h[1-6]$/.test(tag) ? "heading" : tag === "ol" || tag === "ul" ? "list" : tag;
			return { key: JSON.stringify(describeRenderedContent(node, resolveLink)), kind, node };
		});
}

/** Keeps visible document blocks, excluding Obsidian's hidden frontmatter and spacing nodes. */
export function getReadingNodes(container: ParentNode): Node[] {
	return Array.from(container.childNodes)
		.filter(node => node.nodeType === 1 ? !(node as Element).classList.contains("frontmatter")
			: node.nodeType === 3 && (node.textContent ?? "").trim() !== "");
}

/** Compares native section markup before preview post-processors transform it. */
export function getReadingNodeSignature(node: Node): string {
	return JSON.stringify(describeRenderedContent(node, () => null));
}

import { MarkdownPreviewRenderer, MarkdownRenderer, sanitizeHTMLToDom, type App, type Component } from "obsidian";
import { splitLines } from "./diff-core";
import { getReadingNodes, getReadingNodeSignature, type ReadingLineRange } from "./reading-diff";

interface NativeSection {
	readonly html: string;
	readonly start?: { readonly line: number };
	readonly end?: { readonly line: number };
	readonly lineStart?: number;
	readonly lineEnd?: number;
}

interface NativeSectionParser {
	text: string;
	readonly parseSync?: () => void;
	readonly sections?: readonly NativeSection[];
}

export interface ReadingSourceMap {
	readonly blocks: Map<Node, { range: ReadingLineRange; links: string }>;
	readonly definitions: ReadingLineRange[];
}

type NativeSectionParserConstructor = new (
	owner: object, context: object, container: HTMLElement, workerPath: string, observe: boolean,
) => NativeSectionParser;

/** Captures positions during the public renderer's synchronous Markdown parsing pass. */
export function renderReadingSource(app: App, content: string, preview: HTMLElement, path: string, component: Component, source: ReadingSourceMap): Promise<void> {
	const renderer = MarkdownPreviewRenderer as typeof MarkdownPreviewRenderer | undefined;
	if (typeof renderer?.registerPostProcessor !== "function" || typeof renderer.unregisterPostProcessor !== "function") {
		return MarkdownRenderer.render(app, content, preview, path, component);
	}
	const capture = (element: HTMLElement): void => {
		if (element !== preview) return;
		try {
			captureReadingRanges(preview, content, source);
		} catch {
			// Source positions are optional. An incompatible renderer leaves the preview available.
		}
	};
	renderer.registerPostProcessor(capture, Number.NEGATIVE_INFINITY);
	try {
		return MarkdownRenderer.render(app, content, preview, path, component);
	} finally {
		renderer.unregisterPostProcessor(capture);
	}
}

/** Parses detached sections without rendering them or loading note components. */
function parseReadingSections(content: string): readonly NativeSection[] | null {
	// The public renderer does not supply getSectionInfo for arbitrary Markdown strings.
	const Parser = MarkdownPreviewRenderer as unknown as NativeSectionParserConstructor;
	const parser = new Parser({}, {}, createDiv(), "", false);
	if (typeof parser.parseSync !== "function") return null;
	parser.text = content;
	parser.parseSync();
	return Array.isArray(parser.sections) ? parser.sections : null;
}

/** Reads the native source range across the supported section formats. */
function getSectionRange(section: NativeSection, lineCount: number): ReadingLineRange | undefined {
	const start = section.start?.line ?? section.lineStart;
	const end = section.end?.line ?? section.lineEnd;
	if (start !== undefined && end !== undefined && Number.isInteger(start) && Number.isInteger(end)
		&& start >= 0 && end >= start && end < lineCount) return { start, end };
	return undefined;
}

/** Confirms that parsing the exact staged text yields the same blocks as the public renderer. */
function captureReadingRanges(preview: HTMLElement, content: string, source: ReadingSourceMap): void {
	const sections = parseReadingSections(content);
	if (!sections) return;
	const lines = splitLines(content);
	const sourceNodes: { node: Node; range: ReadingLineRange | undefined }[] = [];
	const sectionRanges: ReadingLineRange[] = [];
	const definitions: ReadingLineRange[] = [];
	for (const section of sections) {
		if (typeof section.html !== "string") return;
		const range = getSectionRange(section, lines.length);
		if (section.html === "") {
			// A native hidden section starting with a reference definition can supply links in other blocks.
			if (range && /^ {0,3}\[(?!\^)(?:\\.|[^\\\]])+\]:/u.test(lines.slice(range.start, range.end + 1).join("\n"))) {
				definitions.push(range);
			}
			continue;
		}
		const nodes = getReadingNodes(sanitizeHTMLToDom(section.html));
		if (nodes.length === 0) continue;
		if (range) sectionRanges.push(range);
		for (const node of nodes) sourceNodes.push({ node, range: nodes.length === 1 ? range : undefined });
	}
	const rendered = getReadingNodes(preview);
	if (rendered.length !== sourceNodes.length || !sourceNodes.every(({ node }, index) => {
		const renderedNode = rendered[index];
		return renderedNode !== undefined && getReadingNodeSignature(node) === getReadingNodeSignature(renderedNode);
	})) return;
	// A source line shared by multiple native sections cannot safely be merged as one block.
	const ambiguous = new Set<ReadingLineRange>();
	let previous: ReadingLineRange | undefined;
	for (const range of sectionRanges.sort((left, right) => left.start - right.start)) {
		if (previous && range.start <= previous.end) {
			ambiguous.add(previous);
			ambiguous.add(range);
		}
		if (!previous || range.end > previous.end) previous = range;
	}
	for (const [index, node] of rendered.entries()) {
		const native = sourceNodes[index];
		if (native?.range && !ambiguous.has(native.range)) {
			source.blocks.set(node, { range: native.range, links: getLinkSignature(native.node) });
		}
	}
	source.definitions.push(...definitions);
}

/** Finds blocks whose links would change if copied without the source's detached definitions. */
export function getReadingReferenceDependencies(source: ReadingSourceMap, sourceContent: string, target: ReadingSourceMap, targetContent: string): Set<Node> {
	const affected = new Set<Node>();
	if (source.definitions.length === 0 && target.definitions.length === 0) return affected;
	const sourceLines = splitLines(sourceContent);
	const targetLines = splitLines(targetContent);
	const sourceDefinitions = source.definitions.flatMap(({ start, end }) => [...sourceLines.slice(start, end + 1), ""]);
	const targetDefinitions = target.definitions.flatMap(({ start, end }) => [...targetLines.slice(start, end + 1), ""]);
	if (sourceDefinitions.join("\n") === targetDefinitions.join("\n")) return affected;
	// Retain the source positions while testing how Obsidian resolves the same blocks in the target context.
	for (const { start, end } of source.definitions) sourceLines.fill("", start, end + 1);
	const alternate = [...sourceLines, "", ...targetDefinitions].join("\n");
	try {
		const alternateLinks = new Map<number, { end: number; links: string }>();
		for (const section of parseReadingSections(alternate) ?? []) {
			const range = getSectionRange(section, sourceLines.length);
			if (!range || section.html === "") continue;
			const [node, extra] = getReadingNodes(sanitizeHTMLToDom(section.html));
			if (node && !extra) alternateLinks.set(range.start, { end: range.end, links: getLinkSignature(node) });
		}
		for (const [node, { range, links }] of source.blocks) {
			const match = alternateLinks.get(range.start);
			if (match?.end !== range.end || match.links !== links) affected.add(node);
		}
		return affected;
	} catch {
		// An incomplete mapping cannot verify transfers that depend on changed definitions.
		return new Set(source.blocks.keys());
	}
}

/** Compares parsed links and images without layout attributes or link text. */
function getLinkSignature(node: Node): string {
	if (node.nodeType !== 1) return "[]";
	const element = node as Element;
	const selector = "a[href], img[src]";
	const links = Array.from(element.querySelectorAll(selector));
	if (element.matches(selector)) links.unshift(element);
	return JSON.stringify(links.map(link => [link.localName, link.getAttribute("href"), link.getAttribute("src"), link.getAttribute("title")]));
}

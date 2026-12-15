export const DIFF_LAYOUTS = ["auto", "side-by-side", "single-column"] as const;

/** Selects a fixed comparison layout or follows the available view width. */
export type DiffLayout = typeof DIFF_LAYOUTS[number];
export type ResolvedDiffLayout = Exclude<DiffLayout, "auto">;

export const SINGLE_COLUMN_BREAKPOINT = 720;

/** Validates persisted settings and workspace layout preferences. */
export function isDiffLayout(value: unknown): value is DiffLayout {
	return DIFF_LAYOUTS.some(layout => layout === value);
}

/** Uses the comparison's width, retaining the wide layout before a view is measurable. */
export function resolveDiffLayout(preference: DiffLayout, width: number): ResolvedDiffLayout {
	return preference === "auto"
		? width > 0 && width < SINGLE_COLUMN_BREAKPOINT ? "single-column" : "side-by-side"
		: preference;
}

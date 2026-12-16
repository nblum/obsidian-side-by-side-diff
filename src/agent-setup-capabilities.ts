import type { App } from "obsidian";

/** Provides an optional shortcut to General, whose internal tab ID is "about". */
export function getOpenGeneralSettings(app: App): (() => boolean) | null {
	const settings = (app as App & { setting?: { open?: () => void; openTabById?: (id: string) => unknown } }).setting;
	const open = settings?.open;
	const openTabById = settings?.openTabById;
	if (typeof open !== "function" || typeof openTabById !== "function") return null;

	return () => {
		try {
			open.call(settings);
			const result = openTabById.call(settings, "about");
			return result !== null && result !== false;
		} catch {
			return false;
		}
	};
}

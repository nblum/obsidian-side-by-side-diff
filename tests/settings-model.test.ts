import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, normalizePluginSettings } from "../src/settings-model.ts";

test("normalizes incomplete persisted settings using safe defaults", () => {
	assert.deepEqual(normalizePluginSettings(null), DEFAULT_SETTINGS);
	assert.deepEqual(normalizePluginSettings({
		showRibbonIcon: false,
		language: "zh",
		changeCopySuffix: "draft/",
		recentRightFilePaths: ["first.md", "first.md", 42, "second.md"]
	}), {
		showRibbonIcon: false,
		autoAdvanceAfterChange: true,
		alignMarkdownByHeadings: false,
		changeCopySuffix: "draft_",
		language: "auto",
		recentRightFilePaths: ["first.md", "second.md"],
		introductionSeen: false,
		defaultApplyDirection: "left-to-right",
		defaultLayout: "auto",
		defaultViewMode: "source"
	});
});

test("normalizes an empty change-copy suffix to the configured default", () => {
	assert.equal(normalizePluginSettings({ changeCopySuffix: "" }).changeCopySuffix, DEFAULT_SETTINGS.changeCopySuffix);
});

test("preserves valid settings while sanitizing every path separator", () => {
	assert.deepEqual(normalizePluginSettings({
		showRibbonIcon: false,
		autoAdvanceAfterChange: false,
		changeCopySuffix: "a\\b/c:d*e?f\"g<h>i|",
		language: "de",
		defaultViewMode: "read",
		recentRightFilePaths: ["one.md"]
	}), {
		showRibbonIcon: false,
		autoAdvanceAfterChange: false,
		changeCopySuffix: "a_b_c_d_e_f_g_h_i_",
		alignMarkdownByHeadings: false,
		language: "de",
		recentRightFilePaths: ["one.md"],
		introductionSeen: false,
		defaultApplyDirection: "left-to-right",
		defaultLayout: "auto",
		defaultViewMode: "read"
	});
});

test("accepts all added locales as saved language preferences", () => {
	assert.equal(normalizePluginSettings({ language: "fr" }).language, "fr");
	assert.equal(normalizePluginSettings({ language: "it" }).language, "it");
	assert.equal(normalizePluginSettings({ language: "es" }).language, "es");
	assert.equal(normalizePluginSettings({ language: "pt-BR" }).language, "pt-BR");
	assert.equal(normalizePluginSettings({ language: "pt-PT" }).language, "pt-PT");
	assert.equal(normalizePluginSettings({ language: "nl" }).language, "nl");
});

test("preserves a persisted introduction status", () => {
	assert.equal(normalizePluginSettings({ introductionSeen: true }).introductionSeen, true);
	assert.equal(normalizePluginSettings({ introductionSeen: "true" }).introductionSeen, false);
});

test("preserves Simplified Chinese preferences and rejects unsupported Chinese locales", () => {
	assert.equal(normalizePluginSettings({ language: "zh-CN" }).language, "zh-CN");
	assert.equal(normalizePluginSettings({ language: "zh-TW" }).language, "auto");
});

test("heading alignment is opt-in and preserves unrelated persisted settings", () => {
	assert.equal(DEFAULT_SETTINGS.alignMarkdownByHeadings, false);
	assert.equal(normalizePluginSettings({}).alignMarkdownByHeadings, false);
	assert.equal(normalizePluginSettings({ alignMarkdownByHeadings: "true" }).alignMarkdownByHeadings, false);
	assert.equal(normalizePluginSettings({ alignMarkdownByHeadings: false }).alignMarkdownByHeadings, false);
	const stored = { ...DEFAULT_SETTINGS, showRibbonIcon: false, language: "en", recentRightFilePaths: ["synthetic.md"], alignMarkdownByHeadings: true };
	assert.deepEqual(normalizePluginSettings(stored), stored);
});

test("apply direction defaults to left-to-right and accepts only supported persisted directions", () => {
	assert.equal(DEFAULT_SETTINGS.defaultApplyDirection, "left-to-right");
	for (const direction of ["left-to-right", "right-to-left"] as const) {
		assert.equal(normalizePluginSettings({ defaultApplyDirection: direction }).defaultApplyDirection, direction);
	}
	for (const invalid of ["left", "right", "", null, true, 42]) {
		assert.equal(normalizePluginSettings({ defaultApplyDirection: invalid }).defaultApplyDirection, "left-to-right");
	}
});

test("the opening view defaults to Source-Mode and accepts only supported persisted modes", () => {
	assert.equal(DEFAULT_SETTINGS.defaultViewMode, "source");
	for (const mode of ["source", "read"] as const) {
		assert.equal(normalizePluginSettings({ defaultViewMode: mode }).defaultViewMode, mode);
	}
	for (const invalid of [undefined, null, "Read-Mode", "auto", true]) {
		assert.equal(normalizePluginSettings({ defaultViewMode: invalid }).defaultViewMode, "source");
	}
});

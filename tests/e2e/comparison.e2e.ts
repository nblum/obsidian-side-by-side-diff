import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { browser, $, $$, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

const view = ".workspace-leaf.mod-active .file-diff-sbs-view";
const save = `${view} .file-diff-sbs-save-action`;
const accept = `${view} .file-diff-sbs-row[data-diff-change='true'] button.file-diff-sbs-merge-button[data-review-action='accept']`;
const ignore = `${view} .file-diff-sbs-row[data-diff-change='true'] button.file-diff-sbs-merge-button[data-review-action='ignore']`;
const undo = `${view} button[aria-keyshortcuts='Ctrl+Z']`;
const progress = `${view} .file-diff-sbs-review-navigation .file-diff-sbs-summary[role="status"]`;
const feedback = `${view} .file-diff-sbs-review-feedback`;
const readingToggle = `${view} .file-diff-sbs-reading-toggle`;
const layoutOption = (preference: string) => `${view} .file-diff-sbs-layout-button[data-layout-option='${preference}']`;
const currentChange = `${view} [aria-current="true"][data-diff-change="true"]`;
const original = await readFile(new URL("./vault/Original.md", import.meta.url), "utf8");
const comparison = await readFile(new URL("./vault/Comparison.md", import.meta.url), "utf8");

/** Selects a specific Source-Mode line before using its action. */
async function sourceAction(action: "accept" | "ignore", position = 0): Promise<void> {
  const button = (await $$(action === "accept" ? accept : ignore).getElements())[position];
  assert.ok(button);
  const row = button.parentElement().parentElement();
  const cell = row.$('.file-diff-sbs-cell[data-present="true"]');
  if (await row.getAttribute("aria-current") !== "true") {
    await cell.click();
    await expect(row).toHaveAttribute("aria-current", "true");
  }
  await button.click();
}

/** Reads the saved bytes independently of the plugin's staged buffers and Obsidian's cache. */
function readSaved(path: string): Promise<string> {
  return readFile(join(obsidianPage.getVaultPath(), path), "utf8");
}

/** Waits for transient Obsidian notices to stop covering the toolbar before clicking. */
async function saveFromToolbar(): Promise<void> {
  await $(save).waitForClickable();
  await $(save).click();
}

/** Selects a real suggestion, exercising Obsidian's close-before-choice lifecycle. */
async function chooseFile(name: string): Promise<void> {
  await $(".prompt-input").setValue(name);
  const suggestion = $(".suggestion-item");
  await expect(suggestion).toHaveText(expect.stringContaining(name));
  await suggestion.click();
  await expect($(".prompt-input")).not.toExist();
}

/** Opens a comparison through the registered command and both visible file selectors. */
async function openComparison(rightFile = "Comparison.md"): Promise<void> {
  await browser.executeObsidianCommand("side-by-side-diff:compare-two-files");
  await chooseFile("Original.md");
  await expect($(`${view} .file-diff-sbs-single-pane`)).toHaveText(expect.stringContaining("Original wording."));
  await $(`${view} .file-diff-sbs-picker-card button`).click();
  await chooseFile(rightFile);
  await expect($(`${view} .file-diff-sbs-left-file .file-diff-sbs-file-name`)).toHaveText("Original.md");
  await expect($(`${view} .file-diff-sbs-right-file .file-diff-sbs-file-name`)).toHaveText(rightFile);
}

describe("comparison in Obsidian", () => {
  beforeEach(async () => {
    // A fresh vault and app for every test, including after a failed test with pending edits.
    await browser.reloadObsidian({ vault: "tests/e2e/vault" });
    await writeFile(join(obsidianPage.getVaultPath(), ".obsidian/plugins/side-by-side-diff/data.json"), JSON.stringify({
      language: "en",
      introductionSeen: true,
      defaultApplyDirection: "left-to-right",
      defaultLayout: "side-by-side",
      autoAdvanceAfterChange: false,
    }));
    await obsidianPage.enablePlugin("side-by-side-diff");
    // Desktop workflows need a wide comparison area; narrow headers intentionally hide the edit entry.
    await browser.executeObsidian(({ require }) => {
      const remote = require("@electron/remote") as { getCurrentWindow(): { setSize(width: number, height: number): void } };
      remote.getCurrentWindow().setSize(1440, 1000);
    });
    await openComparison();
    await expect($$(accept)).toBeElementsArrayOfSize(1);
  });

  it("opens through both pickers and renders inline changes without saving", async () => {
    await expect($(save)).toBeDisabled();
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 0 · Ignored: 0");
    await expect($(`${view} .file-diff-sbs-comparison-toolbar .file-diff-sbs-summary`)).not.toExist();
    await expect($(progress)).toHaveAttribute("aria-label", "Review progress (changed lines)");
    await expect($(`${view} [data-review-status='open'] .file-diff-sbs-review-marker`)).not.toExist();
    await expect($(`${view} [data-review-status='open'] .file-diff-sbs-action-cell`)).toHaveAttribute("role", "group");
    await expect($(`${view} [data-review-status='open'] .file-diff-sbs-action-cell`)).toHaveAttribute("aria-label", "Open");
    await expect($(`${view} [data-diff-side='left'] .file-diff-sbs-inline-left`)).toHaveText("Original");
    await expect($(`${view} [data-diff-side='right'] .file-diff-sbs-inline-right`)).toHaveText("Comparison");
    for (const targetSide of ["right", "left"]) {
      if (targetSide === "left") await $(`${view} .file-diff-sbs-direction-button`).click();
      const target = `${currentChange} .file-diff-sbs-cell[data-side="${targetSide}"]`;
      await expect($(target)).toHaveAttribute("data-diff-operation", "replace");
      assert.deepEqual(await browser.execute((selector, side) => {
        const cell = document.querySelector(selector);
        const inline = cell?.querySelector(`.file-diff-sbs-inline-${side}`);
        if (!cell || !inline) throw new Error("Missing target cell or inline highlight");
        const sample = cell.appendChild(document.createElement("span"));
        sample.style.backgroundColor = "color-mix(in srgb, var(--color-orange), transparent 84%)";
        const cellIsOrange = getComputedStyle(cell).backgroundColor === getComputedStyle(sample).backgroundColor;
        sample.style.backgroundColor = "color-mix(in srgb, var(--color-orange), transparent 65%)";
        const inlineIsOrange = getComputedStyle(inline).backgroundColor === getComputedStyle(sample).backgroundColor;
        sample.remove();
        return { cellIsOrange, inlineIsOrange };
      }, target, targetSide), { cellIsOrange: true, inlineIsOrange: true });
    }
    assert.equal(await readSaved("Original.md"), original);
    assert.equal(await readSaved("Comparison.md"), comparison);
  });

  it("marks inactive open lines in the side-by-side gutter, including changed blank lines", async () => {
    const root = `${view} .file-diff-sbs-root`;
    const changedRow = `${view} .file-diff-sbs-row[data-diff-change="true"]`;
    const gutter = ".file-diff-sbs-action-cell";
    const markedRows = () => browser.execute((selector) => {
      const gutters = [...document.querySelectorAll<HTMLElement>(selector)];
      return gutters.filter(cell => cell.getClientRects().length > 0 && getComputedStyle(cell, "::before").content === '""')
        .map(cell => cell.parentElement?.dataset.diffRowIndex);
    }, `${view} .file-diff-sbs-row > ${gutter}`);

    await obsidianPage.write("Original.md", "Start\nInserted\n\nAnchor\nNew\nEnd\n");
    await obsidianPage.write("Comparison.md", "Start\nAnchor\nOld\nEnd\n");
    await expect($(progress)).toHaveText("Open: 3 · Accepted: 0 · Ignored: 0");
    const [inserted, blank, replacement] = await $$(changedRow).getElements();
    assert.ok(inserted && blank && replacement);
    const [insertedIndex, blankIndex, replacementIndex] = await Promise.all(
      [inserted, blank, replacement].map(row => row.getAttribute("data-diff-row-index")),
    );
    assert.ok(insertedIndex && blankIndex && replacementIndex);
    await expect(blank.$('.file-diff-sbs-cell[data-side="left"][data-present="true"] .file-diff-sbs-code')).toHaveText("");
    await inserted.$('.file-diff-sbs-cell[data-side="left"]').click();
    await expect(inserted.$('button[data-review-action="accept"]')).toBeDisplayed();
    await expect(blank.$('button[data-review-action="accept"]')).not.toBeDisplayed();
    assert.deepEqual(await markedRows(), [blankIndex, replacementIndex]);

    await blank.$(gutter).click();
    await expect(blank).toHaveAttribute("aria-current", "true");
    await expect(blank.$('button[data-review-action="accept"]')).toBeDisplayed();
    assert.deepEqual(await markedRows(), [insertedIndex, replacementIndex]);

    await blank.$('button[data-review-action="ignore"]').click();
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 1");
    await expect($(`${view} [data-review-status="ignored"] .file-diff-sbs-review-marker`)).toBeDisplayed();
    assert.ok(!(await markedRows()).includes(blankIndex));
    await $(undo).click();
    await expect($(progress)).toHaveText("Open: 3 · Accepted: 0 · Ignored: 0");
    await $(changedRow).$('.file-diff-sbs-cell[data-side="left"]').click();
    assert.deepEqual(await markedRows(), [blankIndex, replacementIndex]);

    await $(layoutOption("single-column")).click();
    await expect($(root)).toHaveAttribute("data-layout", "single-column");
    assert.deepEqual(await markedRows(), []);
    await expect($(`${currentChange} button[data-review-action="accept"]`)).toBeDisplayed();
  });

  it("uses the saved opening view for new vault Markdown comparisons", async () => {
    const readingGrid = `${view} .file-diff-sbs-reading-grid`;
    const sourceGrid = `${view} .file-diff-sbs-grid`;
    await expect($(sourceGrid)).toBeDisplayed();
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "false");

    const mainWindow = await browser.getWindowHandle();
    await browser.executeObsidianCommand("app:open-settings");
    const settingsWindow = (await browser.getWindowHandles()).find(handle => handle !== mainWindow);
    if (settingsWindow !== undefined) await browser.switchToWindow(settingsWindow);
    try {
      await $(".vertical-tab-nav-item=Side-by-Side Diff").click();
      const dropdown = $(".setting-item-name=View on open").parentElement().parentElement().$("select");
      await expect(dropdown).toHaveValue("source");
      await dropdown.selectByAttribute("value", "read");
      await browser.waitUntil(async () => {
        const settings = JSON.parse(await readSaved(".obsidian/plugins/side-by-side-diff/data.json")) as { defaultViewMode?: unknown };
        return settings.defaultViewMode === "read";
      }, { timeoutMsg: "The opening view was not persisted to plugin settings" });
    } finally {
      if (settingsWindow !== undefined) {
        await browser.closeWindow();
        await browser.switchToWindow(mainWindow);
      } else await $(".modal-close-button").click();
    }

    await $(`${view} .file-diff-sbs-direction-button`).click();
    await expect($(sourceGrid)).toBeDisplayed();
    await openComparison();
    await expect($(readingGrid)).toHaveAttribute("aria-busy", "false");
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "true");
    await $(readingToggle).click();
    await expect($(sourceGrid)).toBeDisplayed();
    await $(`${view} .file-diff-sbs-swap-button`).click();
    await expect($(`${view} .file-diff-sbs-left-file .file-diff-sbs-file-name`)).toHaveText("Comparison.md");
    await expect($(sourceGrid)).toBeDisplayed();

    await obsidianPage.write("Plain.txt", comparison);
    await openComparison("Plain.txt");
    await expect($(sourceGrid)).toBeDisplayed();
    await expect($(readingToggle)).not.toExist();
    assert.equal(await readSaved("Original.md"), original);
    assert.equal(await readSaved("Comparison.md"), comparison);
  });

  it("previews both Markdown notes and resumes the staged review at the same change", async () => {
    const badge = `${view} .file-diff-sbs-change-position`;
    const root = `${view} .file-diff-sbs-root`;
    const grid = `${view} .file-diff-sbs-reading-grid`;
    const scroll = `${view} .file-diff-sbs-scroll`;
    const preview = `${grid} .file-diff-sbs-reading-content`;
    const left = `${grid} [data-reading-side="left"] .file-diff-sbs-reading-content`;
    const target = `${grid} [data-reading-side="right"] .file-diff-sbs-reading-content`;
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    const prefix = [
      "# Reading preview", "", "- A **formatted** item", "- [ ] Read-only task", "",
      "[Linked note](./References/Linked.md)", "", "[[Missing note]]", "", "```text", "code sample", "```", "",
      ...Array.from({ length: 75 }, (_, index) => `Shared paragraph ${String(index)}.\n`),
    ].join("\n");
    const originalMd = `${prefix}\n**Incoming** wording.\n\nShared anchor.\n\nLater incoming change.\n`;
    const comparisonMd = `${prefix}\n**Current** wording.\n\nShared anchor.\n\nLater target change.\n`;
    await obsidianPage.write("References/Linked.md", "# Link destination\n");
    await obsidianPage.write("Original.md", originalMd);
    await obsidianPage.write("Comparison.md", comparisonMd);
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 0");

    await sourceAction("accept");
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 1 · Ignored: 0");
    await browser.executeObsidianCommand("side-by-side-diff:next-change");
    await expect($(badge)).toHaveText("1/1");
    const activeRow = await $(`${view} .file-diff-sbs-active-change`).getAttribute("data-diff-row-index");
    assert.ok(activeRow);
    await browser.waitUntil(async () => await browser.execute((selector) => document.querySelector(selector)?.scrollTop ?? 0, scroll) > 0);
    await expect($(readingToggle)).toHaveAttribute("aria-label", "Read-Mode");
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "false");
    await expect($(`${readingToggle} svg.lucide-code`)).toBeDisplayed();
    await expect($(`${readingToggle} svg.lucide-book-open`)).toBeDisplayed();
    await $(readingToggle).click();
    await expect($(readingToggle)).toHaveAttribute("aria-label", "Read-Mode");
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "true");
    await expect($(`${readingToggle} svg.lucide-code`)).toBeDisplayed();
    assert.equal(await browser.execute((selector) => document.activeElement?.matches(selector), readingToggle), true);
    await expect($$(`${preview} h1`)).toBeElementsArrayOfSize(2);
    await expect($(`${target} h1`)).toHaveText("Reading preview");
    await expect($(`${target} li strong`)).toHaveText("formatted");
    await expect($(`${target} pre code`)).toHaveText(expect.stringContaining("code sample"));
    await expect($(`${target} input.task-list-item-checkbox`)).toBeDisabled();
    await expect($(`${target} p strong`)).toHaveText("Incoming");
    await expect($(`${left} p strong`)).toHaveText("Incoming");
    await browser.execute(selector => document.querySelector(selector)?.scrollTo({ top: 0, behavior: "instant" }), scroll);
    const heading = await browser.execute((selector) => {
      const title = document.querySelector(selector)?.firstChild;
      if (!title) return null;
      const range = document.createRange();
      range.selectNodeContents(title);
      const box = range.getBoundingClientRect();
      const y = Math.round(box.y + box.height / 2);
      return { start: { x: Math.round(box.left), y }, end: { x: Math.round(box.right), y } };
    }, `${target} h1`);
    assert.ok(heading);
    await browser.action("pointer").move(heading.start).down().move({ ...heading.end, duration: 300 }).up().perform();
    assert.equal(await browser.execute(() => document.getSelection()?.toString()), "Reading preview");
    await browser.keys([modifier, "c"]);
    const readClipboard = () => browser.executeObsidian(({ require }) => {
      const { clipboard } = require("electron") as { clipboard: { readText(): string } };
      return clipboard.readText();
    });
    assert.equal(await readClipboard(), "Reading preview");
    const listEnd = await browser.execute(selector => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const box = element.getBoundingClientRect();
      return { x: Math.round(box.right), y: Math.round(box.y + box.height / 2) };
    }, `${target} li strong`);
    assert.ok(listEnd);
    // Start a fresh selection instead of dragging the previously selected heading text.
    await browser.action("pointer").move(listEnd).down().up().perform();
    await browser.action("pointer").move(heading.start).down().move({ ...listEnd, duration: 300 }).up().perform();
    await browser.keys([modifier, "c"]);
    const copiedBlocks = await readClipboard();
    assert.equal(copiedBlocks.match(/Reading preview/g)?.length, 1);
    assert.match(copiedBlocks, /A formatted/u);
    await expect($(accept)).not.toExist();
    await expect($(save)).toBeEnabled();
    await expect($(undo)).toBeEnabled();
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 1 · Ignored: 0");
    assert.equal(await readSaved("Comparison.md"), comparisonMd);

    const changedBlockBounds = () => browser.execute((selector) => Array.from(document.querySelectorAll(
      `${selector} .file-diff-sbs-reading-row[data-equal="false"] .file-diff-sbs-reading-cell`
    ))
      .map(pane => ({ x: pane.getBoundingClientRect().x, y: pane.getBoundingClientRect().y })), grid);
    const [wideLeft, wideRight] = await changedBlockBounds();
    assert.ok(wideLeft && wideRight && wideLeft.x < wideRight.x && wideLeft.y === wideRight.y);
    await $(layoutOption("single-column")).click();
    await expect($(root)).toHaveAttribute("data-layout", "single-column");
    const [stackedLeft, stackedRight] = await changedBlockBounds();
    assert.ok(stackedLeft && stackedRight && stackedLeft.x === stackedRight.x && stackedLeft.y < stackedRight.y);
    await expect($(`${left} p strong`)).toHaveText("Incoming");
    await expect($(`${target} p strong`)).not.toBeDisplayed();
    await $(layoutOption("side-by-side")).click();
    await expect($(root)).toHaveAttribute("data-layout", "side-by-side");

    await $(`${left} a[data-href="Missing note"]`).click();
    assert.equal(await browser.executeObsidian(({ app }) => app.vault.getAbstractFileByPath("Missing note.md") !== null), false);
    await $(`//div[@data-reading-side="right"]//a[.="Linked note"]`).click();
    await browser.waitUntil(() => browser.executeObsidian(({ app }) => app.workspace.getActiveFile()?.path === "References/Linked.md"));
    await browser.executeObsidian(({ app }) => {
      const comparisonLeaf = app.workspace.getLeavesOfType("side-by-side-diff-view")[0];
      if (comparisonLeaf) app.workspace.setActiveLeaf(comparisonLeaf, { focus: true });
    });
    await $(readingToggle).click();
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "false");
    await expect($(`${readingToggle} svg.lucide-book-open`)).toBeDisplayed();
    await expect($(`${view} .file-diff-sbs-active-change`)).toHaveAttribute("data-diff-row-index", activeRow);
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 1 · Ignored: 0");

    await $(readingToggle).click();
    await $(undo).click();
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 0");
    await expect($(`${target} p strong`)).toHaveText("Current");
    await $(readingToggle).click();
    await sourceAction("accept");
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 1 · Ignored: 0");
    // A vault update while Read-Mode is active still conflicts with the original staged baseline.
    await $(readingToggle).click();
    const external = comparisonMd.replace("**Current** wording.", "Changed externally.");
    await obsidianPage.write("Comparison.md", external);
    await expect($(`${target} p strong`)).toHaveText("Incoming");
    await saveFromToolbar();
    await expect($(".notice-container")).toHaveText(expect.stringContaining("Saving was canceled to prevent overwriting it."));
    await expect($(save)).toBeEnabled();
    assert.equal(await readSaved("Comparison.md"), external);
    await saveFromToolbar();
    await browser.waitUntil(async () => await readSaved("Comparison.md") === comparisonMd.replace("**Current**", "**Incoming**"));
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "true");
    await expect($(save)).toBeDisabled();
    assert.equal(await readSaved("Original.md"), originalMd);
  });

  it("aligns formatted blocks and previews insertions, deletions and replacements only in the target", async () => {
    const grid = `${view} .file-diff-sbs-reading-grid`;
    const row = `${grid} .file-diff-sbs-reading-row`;
    const direction = `${view} .file-diff-sbs-direction-button`;
    const originalMd = "# Shared title\n\n## New heading\n\nA **replacement** paragraph.\n\nShared paragraph.\n\n## Final section\n";
    const comparisonMd = "# Shared title\n\nAn old paragraph.\n\nShared paragraph.\n\n- Old list item\n- Another item\n\n## Final section\n";
    await obsidianPage.write("Original.md", originalMd);
    await obsidianPage.write("Comparison.md", comparisonMd);
    await $(readingToggle).click();
    await expect($$(row)).toBeElementsArrayOfSize(6);

    const rowByContent = (element: string, value: string) =>
      $(`//div[contains(@class, "file-diff-sbs-reading-row")][.//${element}="${value}"]`);
    const inserted = rowByContent("h2", "New heading");
    const revised = rowByContent("strong", "replacement");
    const removed = rowByContent("li", "Old list item");
    await expect(inserted.$('[data-reading-side="right"] [aria-label="Incoming content"]')).toHaveText("+");
    await expect(inserted.$('[data-reading-side="right"] h2')).toHaveText("New heading");
    await expect(revised.$('[data-reading-side="left"] strong')).toHaveText("replacement");
    await expect(revised.$('[data-reading-side="right"] p')).toHaveText("An old paragraph.");
    await expect(revised.$('[data-reading-side="right"] [aria-label="Content to replace"]')).toHaveText("~");
    await expect(removed.$('[data-reading-side="left"]')).toHaveAttribute("data-gap", "true");
    await expect(removed.$('[data-reading-side="right"] [aria-label="Outgoing content"]')).toHaveText("−");
    await expect($$(`${row} [data-reading-side="left"][data-diff-operation]`)).toBeElementsArrayOfSize(0);
    assert.deepEqual(await browser.execute(selector => Array.from(document.querySelectorAll(
      `${selector} [data-reading-side="right"][data-diff-operation]`
    )).map(cell => {
      const style = getComputedStyle(cell);
      return {
        operation: cell.getAttribute("data-diff-operation"),
        isGreen: style.getPropertyValue("--file-diff-sbs-reading-mark") === style.getPropertyValue("--color-green"),
        isRed: style.getPropertyValue("--file-diff-sbs-reading-mark") === style.getPropertyValue("--color-red"),
        isOrange: style.getPropertyValue("--file-diff-sbs-reading-mark") === style.getPropertyValue("--color-orange"),
        highlighted: style.backgroundColor !== "rgba(0, 0, 0, 0)",
      };
    }), row), [
      { operation: "insert", isGreen: true, isRed: false, isOrange: false, highlighted: true },
      { operation: "replace", isGreen: false, isRed: false, isOrange: true, highlighted: true },
      { operation: "delete", isGreen: false, isRed: true, isOrange: false, highlighted: true },
    ]);
    const [leftY, rightY] = await browser.execute((selector) => Array.from(document.querySelectorAll(`${selector} h2`))
      .filter(heading => heading.textContent === "Final section").map(heading => heading.getBoundingClientRect().top), row);
    assert.equal(typeof leftY, "number");
    assert.equal(leftY, rightY);

    await $(layoutOption("single-column")).click();
    await expect(inserted.$('[data-reading-side="left"] h2')).not.toBeDisplayed();
    await expect(inserted.$('[data-reading-side="right"] h2')).toBeDisplayed();
    await $(layoutOption("side-by-side")).click();
    await $(direction).click();
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "true");
    await expect(rowByContent("h2", "New heading").$('[data-reading-side="left"] [aria-label="Outgoing content"]')).toHaveText("−");
    await expect(rowByContent("li", "Old list item").$('[data-reading-side="left"] [aria-label="Incoming content"]')).toHaveText("+");
    await expect(rowByContent("li", "Old list item").$('[data-reading-side="left"] li')).toHaveText("Old list item");
    await expect(rowByContent("strong", "replacement").$('[data-reading-side="left"] [aria-label="Content to replace"]')).toHaveText("~");
    await expect($$(`${row} [data-reading-side="right"][data-diff-operation]`)).toBeElementsArrayOfSize(0);
    assert.equal(await readSaved("Original.md"), originalMd);
    assert.equal(await readSaved("Comparison.md"), comparisonMd);
  });

  it("keeps Read-Mode and the staged review when the target note is renamed", async () => {
    const grid = `${view} .file-diff-sbs-reading-grid`;
    await $(readingToggle).click();
    await expect($(grid)).toHaveAttribute("aria-busy", "false");
    await $(`${grid} [data-review-action='accept']`).click();
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 1 · Ignored: 0");
    await browser.executeObsidian(async ({ app }) => {
      const file = app.vault.getFileByPath("Comparison.md");
      if (!file) throw new Error("Missing comparison fixture");
      await app.vault.rename(file, "Renamed.md");
    });
    await expect($(`${view} .file-diff-sbs-right-file .file-diff-sbs-file-name`)).toHaveText("Renamed.md");
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "true");
    await expect($(grid)).toHaveAttribute("aria-busy", "false");
    await expect($(grid).$('[data-reading-side="right"] p')).toHaveText(expect.stringContaining("Original wording."));
    await expect($(save)).toBeEnabled();
    await expect($(undo)).toBeEnabled();
    assert.equal(await readSaved("Renamed.md"), comparison);
    await saveFromToolbar();
    await browser.waitUntil(async () => await readSaved("Renamed.md") === original);
  });

  it("keeps variants neutral and out of Read-Mode navigation after Keep both", async () => {
    const grid = `${view} .file-diff-sbs-reading-grid`;
    const next = `${view} button[aria-keyshortcuts='Alt+ArrowDown']`;
    await obsidianPage.write("Original.md", "# Title\n\nNew one\nNew two\nNew three\n");
    await obsidianPage.write("Comparison.md", "# Title\n\nOld one\nOld two\nOld three\n");
    await $(layoutOption("single-column")).click();
    await $(`${view} .file-diff-sbs-keep-both`).click();
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 3 · Ignored: 0");
    await $(readingToggle).click();
    const checkRetainedVariant = async (): Promise<void> => {
      await expect($(grid)).toHaveAttribute("aria-busy", "false");
      await expect($(grid)).toHaveText(expect.stringContaining("Old one"));
      await expect($(`${grid} [data-diff-operation]`)).not.toExist();
      await expect($(`${grid} [aria-current='true']`)).not.toExist();
      await expect($(next)).toBeDisabled();
    };
    await checkRetainedVariant();
    await saveFromToolbar();
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 0 · Ignored: 0");
    await checkRetainedVariant();
  });

  it("leaves a block with a changed reference destination for Source-Mode review", async () => {
    const grid = `${view} .file-diff-sbs-reading-grid`;
    const source = "# Title\n\n[New label][example]\n\n[example]: https://example.com/new\n";
    const target = "# Title\n\n[Old label][example]\n\n[example]: https://example.com/old\n";
    await obsidianPage.write("Original.md", source);
    await obsidianPage.write("Comparison.md", target);
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 0");
    await $(readingToggle).click();
    await expect($(grid)).toHaveAttribute("aria-busy", "false");
    await expect($(`${grid} [data-reading-side='right'] a`)).toHaveAttribute("href", "https://example.com/old");
    await expect($(`${grid} .file-diff-sbs-reading-source-only`)).toHaveText("Review the link definition in Source-Mode.");
    await expect($(`${grid} [data-review-action='accept']`)).not.toExist();
    await browser.keys(["Alt", "ArrowRight"]);
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 0");
    await expect($(save)).toBeDisabled();
    await $(readingToggle).click();
    await sourceAction("accept");
    await sourceAction("accept");
    await saveFromToolbar();
    await browser.waitUntil(async () => await readSaved("Comparison.md") === source);
    await $(readingToggle).click();
    await expect($(`${grid} [data-reading-side='right'] a`)).toHaveAttribute("href", "https://example.com/new");
  });

  it("keeps independent inline links reviewable alongside changed reference definitions", async () => {
    const grid = `${view} .file-diff-sbs-reading-grid`;
    await obsidianPage.write("Original.md", "# Title\n\n[Reference][example]\n\n[New inline link](https://example.com/new-inline)\n\n[example]: https://example.com/new\n");
    await obsidianPage.write("Comparison.md", "# Title\n\n[Reference][example]\n\n[Old inline link](https://example.com/old-inline)\n\n[example]: https://example.com/old\n");
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 0");
    await $(`${view} .file-diff-sbs-direction-button`).click();
    await $(readingToggle).click();
    await expect($(grid)).toHaveAttribute("aria-busy", "false");
    await expect($(`${grid} .file-diff-sbs-reading-source-only`)).toBeDisplayed();
    await expect($(`${grid} [aria-current='true']`).$("a=Old inline link")).toBeDisplayed();
    await browser.keys(["Alt", "ArrowLeft"]);
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 1 · Ignored: 0");
    const target = `${grid} [data-reading-side='left']`;
    await expect($(`${target} a[href='https://example.com/old-inline']`)).toHaveText("Old inline link");
    await expect($(`${target} a[href='https://example.com/new']`)).toHaveText("Reference");
    await expect($(`${grid} [aria-current='true']`)).not.toExist();
  });

  it("shows only the Source-Mode group actions for the selected block", async () => {
    await obsidianPage.write("Original.md", "A\nnew 1\nnew 2\nnew 3\nnew 4\nB\nnew 5\nnew 6\nnew 7\nnew 8\nZ\n");
    await obsidianPage.write("Comparison.md", "A\nold 1\nold 2\nold 3\nold 4\nB\nold 5\nold 6\nold 7\nold 8\nZ\n");
    await expect($(progress)).toHaveText("Open: 8 · Accepted: 0 · Ignored: 0");
    const group = `${view} .file-diff-sbs-group`;
    const headers = `${group} .file-diff-sbs-group-header`;
    const groups = await $$(group).getElements();
    const [first, second] = groups;
    assert.ok(first && second);
    await first.$('.file-diff-sbs-cell[data-present="true"]').click();
    await expect($$(headers)[0]).toBeDisplayed();
    await expect($$(headers)[1]).not.toBeDisplayed();
    await second.$('.file-diff-sbs-cell[data-present="true"]').click();
    await expect($$(headers)[0]).not.toBeDisplayed();
    await expect($$(headers)[1]).toBeDisplayed();
    await second.$('button[data-review-action="accept"]').click();
    await expect($(progress)).toHaveText("Open: 4 · Accepted: 4 · Ignored: 0");
    await expect($(headers)).toBeDisplayed();
  });

  it("separates adjacent Read-Mode blocks and keeps each footer attached to its scope", async () => {
    const grid = `${view} .file-diff-sbs-reading-grid`;
    const block = `${grid} [data-reading-block]`;
    const footer = `${block} .file-diff-sbs-reading-actions`;
    await obsidianPage.write("Original.md", "# Shared title\n\n## New heading\n\nFirst proposal.\n\nSecond proposal.\n");
    await obsidianPage.write("Comparison.md", "# Shared title\n\n> Old quote\n\nFirst original.\n\nSecond original.\n");
    await expect($(progress)).toHaveText("Open: 3 · Accepted: 0 · Ignored: 0");
    const badge = `${view} .file-diff-sbs-change-position`;
    const direction = `${view} .file-diff-sbs-direction-button`;
    await $(direction).click();
    await $(direction).click();
    await expect($(badge)).toHaveText("1/3");
    await expect($$(accept)[0]).toBeDisplayed();
    await expect($$(accept)[1]).not.toBeDisplayed();
    await browser.keys(["Alt", "ArrowDown"]);
    await expect($(badge)).toHaveText("2/3");
    await expect($$(accept)[0]).not.toBeDisplayed();
    await expect($$(accept)[1]).toBeDisplayed();
    const thirdSourceChange = $$(`${view} [data-diff-change='true'] .file-diff-sbs-cell[data-side='left']`)[2];
    assert.ok(thirdSourceChange);
    await thirdSourceChange.click();
    await expect($(badge)).toHaveText("3/3");
    await expect($$(accept)[2]).toBeDisplayed();
    await expect($$(accept)[1]).not.toBeDisplayed();
    await $(readingToggle).click();
    await expect($$(footer)).toBeElementsArrayOfSize(3);
    await expect($(badge)).toHaveText("3/3");
    await browser.keys(["Alt", "ArrowDown"]);
    await expect($(badge)).toHaveText("1/3");
    await expect($$(footer)[0]).toBeDisplayed();
    await expect($$(footer)[1]).not.toBeDisplayed();

    const bounds = () => browser.execute(selector => Array.from(document.querySelectorAll<HTMLElement>(selector)).map(row => {
      const { top, bottom } = row.getBoundingClientRect();
      const cells = Array.from(row.querySelectorAll(".file-diff-sbs-reading-cell"));
      const action = row.querySelector(".file-diff-sbs-reading-actions");
      const [accept, ignore] = Array.from(action?.querySelectorAll("button") ?? [], button => button.getBoundingClientRect());
      const style = getComputedStyle(row);
      return {
        top, bottom, start: parseFloat(style.borderTopWidth), end: parseFloat(style.borderBottomWidth),
        contentBottom: Math.max(...cells.filter(cell => cell.getClientRects().length > 0).map(cell => cell.getBoundingClientRect().bottom)),
        footerTop: action?.getClientRects().length ? action.getBoundingClientRect().top : null,
        buttonGap: accept && ignore ? ignore.left - accept.right : null,
      };
    }), block);
    const checkFrames = async (): Promise<void> => {
      const rows = await bounds();
      assert.deepEqual(rows.map(row => [row.start, row.end]), [[1, 0], [0, 1], [1, 1], [1, 1]]);
      const [heading, quote, first, second] = rows;
      assert.ok(heading && quote && first && second);
      assert.equal(heading.bottom, quote.top);
      assert.ok(quote.bottom < first.top && first.bottom < second.top);
      assert.equal(heading.footerTop, null);
      const visible = [quote, first, second].filter(row => row.footerTop !== null);
      assert.equal(visible.length, 1);
      for (const row of visible) {
        assert.ok(row.footerTop !== null && row.footerTop >= row.contentBottom && row.footerTop < row.bottom);
        assert.ok(row.buttonGap !== null && row.buttonGap >= 0 && row.buttonGap < 12);
      }
    };
    await checkFrames();

    const linkedAccept = $(footer).$('button[data-review-action="accept"]');
    const highlighted = `${block}.file-diff-sbs-reading-action-scope`;
    await linkedAccept.moveTo();
    await expect($$(highlighted)).toBeElementsArrayOfSize(2);
    await $(`${grid} h1`).moveTo();
    await expect($$(highlighted)).toBeElementsArrayOfSize(0);
    await browser.execute(selector => document.querySelector<HTMLButtonElement>(selector)?.focus(), `${footer} button`);
    await expect($$(highlighted)).toBeElementsArrayOfSize(2);

    await browser.keys(["Alt", "ArrowDown"]);
    await expect($(badge)).toHaveText("2/3");
    await expect($$(footer)[0]).not.toBeDisplayed();
    await expect($$(footer)[1]).toBeDisplayed();
    await checkFrames();

    await $(direction).click();
    await $(layoutOption("single-column")).click();
    await expect($(`${view} .file-diff-sbs-root`)).toHaveAttribute("data-layout", "single-column");
    await expect($$(footer)).toBeElementsArrayOfSize(3);
    await checkFrames();
    const firstProposal = $(`//div[contains(@class, "file-diff-sbs-reading-row")][.//p="First proposal."]`);
    await firstProposal.$("p=First proposal.").click();
    await expect($$(footer)[1]).toBeDisplayed();
    await firstProposal.$('button[data-review-action="accept"]').click();
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 1 · Ignored: 0");
    await expect($$(footer)).toBeElementsArrayOfSize(2);
    await expect($(grid).$("p=Second proposal.")).toBeDisplayed();
    await expect($(grid).$("p=Second original.")).toBeDisplayed();
    await $(grid).$("h2=New heading").click();
    await browser.keys(["Alt", "ArrowRight"]);
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 1 · Ignored: 1");
    await expect($$(`${grid} [data-diff-operation]`)).toBeElementsArrayOfSize(1);
    await $(readingToggle).click();
    await expect($(currentChange)).toBeDisplayed();
  });

  for (const reverse of [false, true]) {
    it(`reviews complete formatted blocks and shares decisions with Source-Mode (${reverse ? "reverse" : "forward"})`, async () => {
      const grid = `${view} .file-diff-sbs-reading-grid`;
      const direction = `${view} .file-diff-sbs-direction-button`;
      const source = reverse ? "Comparison.md" : "Original.md";
      const target = reverse ? "Original.md" : "Comparison.md";
      const targetSide = reverse ? "left" : "right";
      const acceptKey = reverse ? "ArrowLeft" : "ArrowRight";
      const ignoreKey = reverse ? "ArrowRight" : "ArrowLeft";
      const sourceList = "- **New item**\n  - New nested item\n- Shared list item";
      const targetList = "- **Old item**\n  - Old nested item\n- Shared list item";
      const sourceTable = "| Key | Value |\n| --- | --- |\n| Port | 8080 |";
      const targetTable = "| Key | Value |\n| --- | --- |\n| Port | 80 |";
      const sourceText = ["---\nname: source\n---", "# Shared title", sourceList, "Shared between blocks.", "New paragraph.", "Shared ending.", sourceTable, "Final anchor."].join("\n\n") + "\n";
      const targetText = ["---\r\nname: target\r\n---", "# Shared title", targetList, "Shared between blocks.", "Shared ending.", targetTable, "Final anchor.", "Obsolete paragraph."].join("\r\n\r\n") + "\r\n";
      await obsidianPage.write(source, sourceText);
      await obsidianPage.write(target, targetText);
      if (reverse) await $(direction).click();
      await expect($(progress)).toHaveText("Open: 8 · Accepted: 0 · Ignored: 0");
      await $(readingToggle).click();
      if (reverse) {
        await $(layoutOption("single-column")).click();
        await expect($(`${view} .file-diff-sbs-root`)).toHaveAttribute("data-layout", "single-column");
      }

      const row = (tag: string, text: string) => $(`//div[contains(@class, "file-diff-sbs-reading-row")][.//${tag}[text()="${text}"]]`);
      const acceptBlock = (tag: string, text: string) => row(tag, text).$('[data-review-action="accept"]');
      const ignoreBlock = (tag: string, text: string) => row(tag, text).$('[data-review-action="ignore"]');
      const selectBlock = async (tag: string, text: string): Promise<void> => {
        const change = row(tag, text);
        const visible = await change.$$(tag).getElements();
        for (const element of visible) {
          if (await element.isDisplayed()) { await element.click(); return; }
        }
      };
      await expect($$(`${grid} .file-diff-sbs-reading-actions`)).toBeElementsArrayOfSize(4);
      const acceptList = acceptBlock("strong", "New item");
      const ignoreList = ignoreBlock("strong", "New item");
      await expect(acceptList).toHaveText("Accept");
      await expect(acceptList.$('[aria-hidden="true"] svg.lucide-check')).toBeDisplayed();
      await expect(acceptList).toHaveAttribute("aria-keyshortcuts", `Alt+${acceptKey}`);
      await expect(ignoreList).toHaveText("Ignore");
      await expect(ignoreList.$('[aria-hidden="true"] svg.lucide-x')).toBeDisplayed();
      await expect(ignoreList).toHaveAttribute("aria-keyshortcuts", `Alt+${ignoreKey}`);
      await expect(row("strong", "New item")).toHaveAttribute("aria-current", "true");
      await browser.keys(["Alt", acceptKey]);
      await expect(row("strong", "New item").$(`[data-reading-side="${targetSide}"] ul ul`)).toHaveText("New nested item");
      await expect($(progress)).toHaveText("Open: 6 · Accepted: 2 · Ignored: 0");
      assert.equal(await readSaved(target), targetText);
      await $(undo).click();
      await expect(row("strong", "Old item").$(`[data-reading-side="${targetSide}"] ul ul`)).toHaveText("Old nested item");

      await selectBlock("td", "8080");
      await expect(row("td", "8080")).toHaveAttribute("aria-current", "true");
      await browser.keys(["Alt", ignoreKey]);
      await expect(row("td", "8080").$('[data-diff-operation]')).not.toExist();
      await expect(row("td", "8080").$('[data-reading-side] .file-diff-sbs-reading-status')).toHaveText("Ignored");
      await expect($(save)).toBeDisabled();
      await $(undo).click();
      await expect(row("td", "8080").$('[data-diff-operation]')).toBeDisplayed();
      await selectBlock("td", "8080");
      await ignoreBlock("td", "8080").click();
      await expect(row("td", "8080").$(".file-diff-sbs-reading-status")).toHaveText("Ignored");
      await $(readingToggle).click();
      await expect($(`${view} [data-review-status="ignored"]`)).toHaveText(expect.stringContaining("8080"));
      await $(readingToggle).click();
      await expect(ignoreBlock("td", "8080")).not.toExist();

      await selectBlock("strong", "New item");
      await acceptBlock("strong", "New item").click();
      await expect(row("strong", "Old item")).not.toExist();
      await selectBlock("p", "New paragraph.");
      await acceptBlock("p", "New paragraph.").click();
      await expect(row("p", "New paragraph.").$(`[data-reading-side="${targetSide}"] p`)).toHaveText("New paragraph.");
      await selectBlock("p", "Obsolete paragraph.");
      await acceptBlock("p", "Obsolete paragraph.").click();
      await expect(row("p", "Obsolete paragraph.")).not.toExist();
      await expect($(progress)).toHaveText("Open: 1 · Accepted: 6 · Ignored: 1");
      assert.equal(await readSaved(target), targetText);
      await saveFromToolbar();
      await expect($(save)).toBeDisabled();
      const expected = sourceText.replace("name: source", "name: target").replace(sourceTable, targetTable);
      assert.equal(await readSaved(target), expected.replaceAll("\n", "\r\n"));
      assert.equal(await readSaved(source), sourceText);
    });
  }

  it("scrolls to and focuses the next Read-Mode block despite disabled Source-Mode auto-advance", async () => {
    const scroll = `${view} .file-diff-sbs-scroll`;
    const spacer = (section: number) => Array.from({ length: 44 }, (_, index) => `Shared paragraph ${String(section)}.${String(index)}.`);
    const note = (prefix: string) => [
      `${prefix} first.`, ...spacer(1), `${prefix} second.`, ...spacer(2),
      `${prefix} third.`, ...spacer(3), `${prefix} fourth.`,
    ].join("\n\n") + "\n";
    await obsidianPage.write("Original.md", note("Proposal"));
    await obsidianPage.write("Comparison.md", note("Original"));
    await expect($(progress)).toHaveText("Open: 4 · Accepted: 0 · Ignored: 0");
    await $(readingToggle).click();
    await $(`${view} .file-diff-sbs-reading-grid`).$("p=Proposal first.").click();
    await expect($(currentChange)).toHaveText(expect.stringContaining("Proposal first."));
    await browser.keys(["Alt", "ArrowDown"]);
    await expect($(currentChange)).toHaveText(expect.stringContaining("Proposal second."));

    const blockPosition = () => browser.execute((scroller, active) => {
      const container = document.querySelector(scroller);
      const block = document.querySelector(active);
      if (!container || !block) return null;
      const viewport = container.getBoundingClientRect();
      const bounds = block.getBoundingClientRect();
      return {
        text: block.textContent,
        focused: document.activeElement === block,
        visible: bounds.top >= viewport.top && bounds.bottom <= viewport.bottom,
        offset: container.scrollTop,
      };
    }, scroll, currentChange);
    await browser.waitUntil(async () => (await blockPosition())?.visible === true);
    const second = await blockPosition();
    assert.ok(second);
    await $(currentChange).$('button[data-review-action="accept"]').click();
    await expect($(progress)).toHaveText("Open: 3 · Accepted: 1 · Ignored: 0");
    await browser.waitUntil(async () => {
      const block = await blockPosition();
      return block !== null && block.text.includes("Proposal third.") && block.focused && block.visible && block.offset > second.offset;
    }, { timeoutMsg: "The third block should be focused and scrolled into view after Accept" });

    await browser.keys(["Alt", "ArrowLeft"]);
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 1 · Ignored: 1");
    await browser.waitUntil(async () => {
      const block = await blockPosition();
      return block !== null && block.text.includes("Proposal fourth.") && block.focused && block.visible;
    }, { timeoutMsg: "The fourth block should be focused and scrolled into view after Ignore" });

    await browser.keys(["Alt", "ArrowLeft"]);
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 1 · Ignored: 2");
    await browser.waitUntil(async () => {
      const block = await blockPosition();
      return block !== null && block.text.includes("Proposal first.") && block.focused && block.visible;
    }, { timeoutMsg: "Navigation should return to the first open block after the last block" });
    assert.equal(await readSaved("Comparison.md"), note("Original"));
  });

  it("shows open line ranges on rendered blocks and restores the selected source line", async () => {
    const badge = `${view} .file-diff-sbs-change-position`;
    const grid = `${view} .file-diff-sbs-reading-grid`;
    const sourceLine = (text: string) => $(view).$(`.//span[contains(@class, 'file-diff-sbs-code') and .='${text}']`);
    const toggleMode = async (): Promise<void> => {
      const enteringReadMode = !await $(grid).isExisting();
      await $(readingToggle).click();
      if (enteringReadMode) await expect($(grid)).toHaveAttribute("aria-busy", "false");
      else await expect($(grid)).not.toExist();
    };
    const note = (version: string) => [
      "---", `status: ${version}`, "---", "", "# Shared", "",
      `First ${version} line.`, `Second ${version} line.`, "", "## Shared anchor", "",
      `Last ${version} paragraph.`, "",
    ].join("\n");
    await obsidianPage.write("Original.md", note("proposed"));
    await obsidianPage.write("Comparison.md", note("current"));
    await expect($(progress)).toHaveText("Open: 4 · Accepted: 0 · Ignored: 0");
    await sourceLine("Second proposed line.").click();
    await expect($(badge)).toHaveText("3/4");

    await toggleMode();
    await expect($(currentChange)).toHaveText(expect.stringContaining("First proposed line."));
    await expect($(badge)).toHaveText("2–3/4");
    await expect($(badge)).toHaveAttribute("aria-label", "Open changes 2–3 of 4");
    await expect($(badge)).toHaveAttribute("title", "Open changes 2–3 of 4");
    await browser.saveScreenshot(join(process.cwd(), "e2e-results/read-mode-change-range.png"));
    await toggleMode();
    await expect($(currentChange)).toHaveText(expect.stringContaining("Second proposed line."));
    await expect($(badge)).toHaveText("3/4");

    await toggleMode();
    await browser.keys(["Alt", "ArrowDown"]);
    await expect($(badge)).toHaveText("4/4");
    await browser.keys(["Alt", "ArrowDown"]);
    await expect($(badge)).toHaveText("2–3/4");
    await toggleMode();
    await expect($(currentChange)).toHaveText(expect.stringContaining("First proposed line."));
    await expect($(badge)).toHaveText("2/4");

    await sourceLine("status: proposed").click();
    await expect($(badge)).toHaveText("1/4");
    await toggleMode();
    await expect($(currentChange)).toHaveText(expect.stringContaining("First proposed line."));
    await expect($(badge)).toHaveText("2–3/4");
    await browser.keys(["Alt", "ArrowLeft"]);
    await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 2");
    await expect($(badge)).toHaveText("2/2");
    await toggleMode();
    await expect($(badge)).toHaveText("2/2");
    await $(undo).click();
    await expect($(badge)).toHaveText("4/4");

    await sourceAction("ignore", 1);
    await sourceLine("Second proposed line.").click();
    await expect($(badge)).toHaveText("2/3");
    await toggleMode();
    await expect($(badge)).toHaveText("2/3");
    await expect($(badge)).toHaveAttribute("aria-label", "Open change 2 of 3");
  });

  it("keeps the visible passage and selected change when switching modes", async () => {
    const scroll = `${view} .file-diff-sbs-scroll`;
    const grid = `${view} .file-diff-sbs-reading-grid`;
    const rows = { source: ".file-diff-sbs-row", reading: ".file-diff-sbs-reading-row" };
    const sections = Array.from({ length: 135 }, (_, index) => `Shared paragraph ${String(index)}.`);
    const code = Array.from({ length: 100 }, (_, index) => `Code line ${String(index)}.`);
    const note = (prefix: string) => [
      `${prefix} first.`, ...sections.slice(0, 40), `${prefix} second.`,
      ...sections.slice(40, 90), `${prefix} third.`, ...sections.slice(90),
      ["```", ...code, "```"].join("\n"),
    ].join("\n\n") + "\n";
    await obsidianPage.write("Original.md", note("Proposal"));
    await obsidianPage.write("Comparison.md", note("Original"));
    await expect($(progress)).toHaveText("Open: 3 · Accepted: 0 · Ignored: 0");

    const passageOffset = (rowSelector: string, passage: string, switchMode = false) => browser.execute((selector, row, text, toggle) => {
      const scroller = document.querySelector(selector);
      const anchor = Array.from(scroller?.querySelectorAll(row) ?? []).find(candidate => candidate.textContent.includes(text));
      if (!scroller || !anchor) throw new Error(`Missing passage ${text}`);
      const offset = () => anchor.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      if (toggle) scroller.scrollTo({ top: scroller.scrollTop + offset() + 6, behavior: "instant" });
      const position = offset();
      // Capture and switch in the same frame as the scroll, even during animated change navigation.
      if (toggle) document.querySelector<HTMLButtonElement>(toggle)?.click();
      return position;
    }, scroll, rowSelector, passage, switchMode ? readingToggle : null);

    await browser.execute((selector) => {
      const cell = Array.from(document.querySelectorAll<HTMLElement>(`${selector} .file-diff-sbs-cell`))
        .find(candidate => candidate.textContent.includes("Proposal second."));
      if (!cell) throw new Error("Second Source-Mode change is missing");
      cell.click();
    }, view);
    await expect($(currentChange)).toHaveText(expect.stringContaining("Proposal second."));
    const firstPassage = "Shared paragraph 39.";
    const firstOffset = await passageOffset(rows.source, firstPassage, true);
    await expect($(grid)).toHaveAttribute("aria-busy", "false");
    const firstReadingOffset = await passageOffset(rows.reading, firstPassage);
    assert.ok(Math.abs(firstReadingOffset - firstOffset) <= 2, `Read-Mode moved the passage from ${String(firstOffset)}px to ${String(firstReadingOffset)}px`);
    await expect($(currentChange)).toHaveText(expect.stringContaining("Proposal second."));

    await browser.keys(["Alt", "ArrowDown"]);
    await expect($(currentChange)).toHaveText(expect.stringContaining("Proposal third."));
    const nextPassage = "Shared paragraph 88.";
    const nextOffset = await passageOffset(rows.reading, nextPassage, true);
    await expect($(grid)).not.toExist();
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "false");
    const nextSourceOffset = await passageOffset(rows.source, nextPassage);
    assert.ok(Math.abs(nextSourceOffset - nextOffset) <= 2, `Source-Mode moved the passage from ${String(nextOffset)}px to ${String(nextSourceOffset)}px`);
    await expect($(currentChange)).toHaveText(expect.stringContaining("Proposal third."));

    const codePassage = "Code line 52.";
    const codeOffset = await passageOffset(rows.source, codePassage, true);
    await expect($(grid)).toHaveAttribute("aria-busy", "false");
    const readingCodeOffset = await browser.execute((selector, text) => {
      const scroller = document.querySelector(selector);
      const node = scroller?.querySelector("pre code")?.firstChild;
      if (!scroller || !(node instanceof Text)) throw new Error("Missing rendered code");
      const index = node.data.indexOf(text);
      if (index < 0) throw new Error(`Missing code line ${text}`);
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + text.length);
      return range.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    }, scroll, codePassage);
    assert.ok(Math.abs(readingCodeOffset - codeOffset) < 70, `Read-Mode opens inside the code block at ${String(readingCodeOffset)}px`);
    await $(readingToggle).click();
    await expect($(grid)).not.toExist();
    assert.ok(Math.abs(await passageOffset(rows.source, codePassage) - codeOffset) < 70, "Source-Mode returns inside the code block");
  });

  it("keeps the comparison controls while navigating, swapping and editing from Read-Mode", async () => {
    const grid = `${view} .file-diff-sbs-reading-grid`;
    const edit = `${view} .file-diff-sbs-file-edit-button`;
    const header = `${view} .file-diff-sbs-comparison-header`;
    const navigation = `${view} .file-diff-sbs-review-toolbar .file-diff-sbs-navigation`;
    const modeAndPrevious = `${navigation} .file-diff-sbs-reading-toggle + button[aria-keyshortcuts="Alt+ArrowUp"]`;
    const next = `${view} button[aria-keyshortcuts="Alt+ArrowDown"]`;
    const controls = [
      `${view} .file-diff-sbs-layout-switch`, readingToggle, save, `${view} button[aria-label="File actions"]`,
      `${view} .file-diff-sbs-swap-button`, `${view} .file-diff-sbs-direction-button`, edit, undo, next,
    ];
    const chromeBounds = () => browser.execute(selectors => selectors.map(selector => {
      const bounds = document.querySelector(selector)?.getBoundingClientRect();
      return bounds ? { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height } : null;
    }), controls);
    const comparisonChrome = await chromeBounds();
    const highlightedSegments = () => browser.execute(selector => Array.from(document.querySelectorAll(
      `${selector} .file-diff-sbs-reading-toggle-icon`
    ), segment => getComputedStyle(segment).backgroundColor !== "rgba(0, 0, 0, 0)"), readingToggle);
    assert.ok(comparisonChrome.every(box => box !== null));
    await expect($(modeAndPrevious)).toBeDisplayed();
    await expect($(`${view} .file-diff-sbs-comparison-toolbar .file-diff-sbs-reading-toggle`)).not.toExist();
    assert.deepEqual(await highlightedSegments(), [true, false]);
    await browser.execute(selector => document.querySelector<HTMLElement>(selector)?.focus(), readingToggle);
    await browser.keys(" ");
    await expect($(grid)).toHaveAttribute("aria-busy", "false");
    await expect($(modeAndPrevious)).toBeDisplayed();
    assert.deepEqual(await highlightedSegments(), [false, true]);
    assert.deepEqual(await chromeBounds(), comparisonChrome);
    await $(next).click();
    await expect($(`${grid} [aria-current="true"] .file-diff-sbs-change-position`)).toHaveText("1/1");
    await expect($(save)).toBeDisabled();
    await $(`${header} .file-diff-sbs-swap-button`).click();
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "true");
    await expect($(`${header} .file-diff-sbs-left-file .file-diff-sbs-file-name`)).toHaveText("Comparison.md");
    await $(edit).click();
    const editor = $(`${view} .file-diff-sbs-document-editor`);
    await expect(editor).toHaveAttribute("contenteditable", "true");
    await expect(editor).toHaveText(expect.stringContaining("Original wording."));
    await expect($(grid)).not.toExist();
    await expect($(readingToggle)).not.toExist();
    await $(edit).click();
    await expect($(grid)).toHaveAttribute("aria-busy", "false");
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "true");
    assert.equal(await readSaved("Original.md"), original);
    assert.equal(await readSaved("Comparison.md"), comparison);
  });

  for (const reverse of [false, true]) {
    it(`shows one numbered badge on the active frame and updates it through review (${reverse ? "right to left" : "left to right"})`, async () => {
      const badge = `${view} .file-diff-sbs-change-position`;
      await obsidianPage.write("Original.md", "new1\nnew2\nanchor A\nnew3\nanchor B\nnew4\nanchor C\nnew5\n");
      await obsidianPage.write("Comparison.md", "old1\nold2\nanchor A\nold3\nanchor B\nold4\nanchor C\nold5\n");
      await expect($(progress)).toHaveText("Open: 5 · Accepted: 0 · Ignored: 0");
      const direction = `${view} .file-diff-sbs-direction-button`;
      await $(direction).click();
      if (!reverse) await $(direction).click();
      await expect($(badge)).toHaveText("1/5");
      await expect($(badge)).toHaveAttribute("aria-label", "Open change 1 of 5");
      assert.equal(await browser.execute((selector) => {
        const badge = document.querySelector(selector);
        const row = badge?.closest(".file-diff-sbs-row");
        const group = row?.closest(".file-diff-sbs-group");
        if (!badge || !row || !group) return false;
        const bounds = badge.getBoundingClientRect();
        return bounds.top >= group.getBoundingClientRect().top && bounds.top < row.getBoundingClientRect().top;
      }, badge), true, "the badge stays visible above the first row inside a clipped group");
      await browser.executeObsidianCommand("side-by-side-diff:previous-change");
      await expect($(badge)).toHaveText("5/5");
      await expect($$(badge)).toBeElementsArrayOfSize(1);
      await expect($(`${view} .file-diff-sbs-active-change .file-diff-sbs-change-position`)).toHaveText("5/5");
      await browser.saveScreenshot(join(process.cwd(), `e2e-results/change-position-${reverse ? "reverse" : "forward"}.png`));
      await browser.keys(["Alt", reverse ? "ArrowRight" : "ArrowLeft"]);
      await expect($(progress)).toHaveText("Open: 4 · Accepted: 0 · Ignored: 1");
      await expect($(badge)).toHaveText("1/4");
      await $(undo).click();
      await expect($(badge)).toHaveText("1/5");
      await $(`${view} .file-diff-sbs-file-edit-button`).click();
      await expect($(badge)).not.toExist();
      await $(`${view} .file-diff-sbs-file-edit-button`).click();
      await browser.executeObsidianCommand("side-by-side-diff:next-change");
      await expect($$(badge)).toBeElementsArrayOfSize(1);
      const ignores = await $$(ignore).getElements();
      for (let index = 0; index < ignores.length; index += 1) await sourceAction("ignore");
      await expect($(badge)).not.toExist();
      await expect($(save)).toBeDisabled();
    });
  }

  it("shows manifest information and opens About from settings and the command palette", async () => {
    const about = ".file-diff-sbs-about-modal";
    const mainWindow = await browser.getWindowHandle();
    await browser.executeObsidianCommand("app:open-settings");
    // Recent Obsidian versions open Settings in a separate window.
    const settingsWindow = (await browser.getWindowHandles()).find(handle => handle !== mainWindow);
    if (settingsWindow !== undefined) await browser.switchToWindow(settingsWindow);
    try {
      await $(".vertical-tab-nav-item=Side-by-Side Diff").click();
      const settings = $(".vertical-tab-content");
      await expect(settings).toHaveText(expect.stringContaining("Compare notes and text files side by side."));
      await expect(settings).toHaveText(expect.stringMatching(/Version \d+\.\d+\.\d+ · Author Nico Blum/u));
      await expect(settings.$("a=Documentation")).toHaveAttribute("href", expect.stringContaining("/blob/main/README.md"));
      const link = settings.$("a[href='https://ko-fi.com/blumnico']");
      await expect(link).toBeDisplayed();
      await expect(link).toHaveText("Buy me a coffee");
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener");
      const legacy = settings.$("button=Open About");
      if (await legacy.isExisting()) await legacy.click();
      else await settings.$(".setting-item-name=About the plugin").click();
      if (!(await $(about).isExisting()) && settingsWindow !== undefined) await browser.switchToWindow(mainWindow);
      await expect($(about)).toHaveText(expect.stringContaining("About Side-by-Side Diff"));
      await expect($(about).$("a=Repository")).toBeDisplayed();
      await browser.keys("Escape");
      await expect($(about)).not.toExist();
    } finally {
      if (settingsWindow !== undefined) {
        await browser.switchToWindow(settingsWindow);
        await browser.closeWindow();
        await browser.switchToWindow(mainWindow);
      } else if (await $(".vertical-tab-content").isDisplayed()) {
        await browser.keys("Escape");
      }
    }
    await browser.executeObsidianCommand("side-by-side-diff:show-about");
    await expect($(about).$("a=Documentation")).toBeDisplayed();
  });

  it("finds and saves settings, rejects an invalid suffix and refreshes the open tab after a language change", async () => {
    const settingsPath = ".obsidian/plugins/side-by-side-diff/data.json";
    const readSettings = async (): Promise<{ changeCopySuffix?: string; language?: string }> =>
      JSON.parse(await readSaved(settingsPath)) as { changeCopySuffix?: string; language?: string };
    const declarative = await browser.executeObsidian(({ obsidian }) => obsidian.requireApiVersion("1.13.0"));
    const mainWindow = await browser.getWindowHandle();
    await browser.executeObsidianCommand("app:open-settings");
    const settingsWindow = (await browser.getWindowHandles()).find(handle => handle !== mainWindow);
    if (settingsWindow !== undefined) await browser.switchToWindow(settingsWindow);
    try {
      if (declarative) {
        await $("input[type=search]").setValue("Change-copy suffix");
        await $('//div[contains(@class, "vertical-tab-nav-item-title") and normalize-space(.)="Change-copy suffix"]').click();
      } else {
        await $(".vertical-tab-nav-item=Side-by-Side Diff").click();
      }
      const settings = $(".vertical-tab-content");
      const suffixRow = settings.$(".setting-item-name=Change-copy suffix").parentElement().parentElement();
      const suffix = suffixRow.$("input");
      await suffix.setValue("_review_check_");
      await browser.keys("Tab");
      await browser.waitUntil(async () => (await readSettings()).changeCopySuffix === "_review_check_");
      await suffix.setValue("/bad");
      await browser.keys("Tab");
      if (declarative) {
        await expect(suffixRow).toHaveText(expect.stringContaining("Use a non-empty suffix with valid file-name characters."));
      } else {
        assert.equal(await suffix.getProperty("validationMessage"), "Use a non-empty suffix with valid file-name characters.");
        await expect(suffix).toHaveAttribute("aria-invalid", "true");
      }
      assert.equal((await readSettings()).changeCopySuffix, "_review_check_");

      const language = settings.$(".setting-item-name=Language").parentElement().parentElement().$("select");
      await language.selectByAttribute("value", "de");
      await browser.waitUntil(async () => (await readSettings()).language === "de");
      await expect(settings.$(".setting-item-name=Sprache")).toBeDisplayed();
      await expect(settings.$(".setting-item-name=Suffix für Änderungskopien").parentElement().parentElement().$("input"))
        .toHaveValue("_review_check_");
      assert.equal((await readSettings()).language, "de");
    } finally {
      if (settingsWindow !== undefined) {
        await browser.closeWindow();
        await browser.switchToWindow(mainWindow);
      } else {
        await browser.keys("Escape");
      }
    }

    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "false");
    await $(readingToggle).click();
    await expect($(readingToggle)).toHaveAttribute("aria-pressed", "true");
    await $(readingToggle).click();

    await $(`${view} button[aria-label='Dateiaktionen']`).click();
    await $(".menu-item-title=Hilfe").click();
    const help = $(".file-diff-sbs-help-modal");
    await expect(help.$("summary")).toHaveText("Vollständige Anleitung (Englisch)");
    await expect(help.$("h3")).toHaveText(expect.stringContaining("vergleichen"));
    await expect(help.$("h1=Side-by-Side Diff")).not.toBeDisplayed();
    await help.$("summary").click();
    await expect(help.$("h1=Side-by-Side Diff")).toBeDisplayed();
  });

  it("walks through the illustrated introduction and offers support and agent setup on the last step", async () => {
    await browser.executeObsidianCommand("side-by-side-diff:show-introduction");
    const modal = ".file-diff-sbs-introduction-modal";
    const continueButton = $(`${modal} .file-diff-sbs-introduction-actions .mod-cta`);
    const agentSetup = $(modal).$("button=Set up");
    const link = $(`${modal} a[href='https://ko-fi.com/blumnico']`);
    await expect(link).not.toExist();
    await expect(agentSetup).not.toExist();
    const teaser = $(`${modal} .file-diff-sbs-introduction-teaser`);
    await expect(teaser).toBeDisplayed();
    await expect(teaser).toHaveAttribute("src", expect.stringContaining("data:image/png;base64,"));
    await browser.waitUntil(async () => Number(await teaser.getProperty("naturalWidth")) === 480);
    assert.equal(Number(await teaser.getProperty("naturalHeight")), 360);
    const cards = $(`${modal} .file-diff-sbs-introduction-cards`);
    await expect(cards.$$("section")).toBeElementsArrayOfSize(3);
    await expect(cards.$("h4=Feedback")).toBeDisplayed();
    await expect(cards.$("h4=Bug report")).toBeDisplayed();
    await expect(cards.$("h4=Documentation")).toBeDisplayed();

    await continueButton.click();
    await expect($(`${modal} h3`)).toHaveText("How to start");
    await expect(agentSetup).not.toExist();
    const workflowImages = $$(`${modal} .file-diff-sbs-introduction-workflow img`);
    await expect(workflowImages).toBeElementsArrayOfSize(2);
    const placement = () => browser.execute(() => Array.from(document.querySelectorAll(".file-diff-sbs-introduction-workflow"), workflow => {
      const text = workflow.firstElementChild?.getBoundingClientRect();
      const image = workflow.querySelector("img");
      if (!text || !image || image.naturalWidth === 0) return null;
      const bounds = image.getBoundingClientRect();
      if (bounds.top >= text.bottom) return "below";
      return bounds.left < text.x ? "left" : "right";
    }));
    await browser.waitUntil(async () => (await placement()).join(",") === "left,right");
    await browser.executeObsidian(({ require }) => {
      const remote = require("@electron/remote") as { getCurrentWindow(): {
        setMinimumSize(width: number, height: number): void; setSize(width: number, height: number): void;
      } };
      const window = remote.getCurrentWindow();
      window.setMinimumSize(480, 600);
      window.setSize(540, 900);
    });
    await browser.waitUntil(async () => (await placement()).join(",") === "below,below");
    await browser.executeObsidian(({ require }) => {
      const remote = require("@electron/remote") as { getCurrentWindow(): { setSize(width: number, height: number): void } };
      remote.getCurrentWindow().setSize(1440, 1000);
    });

    await continueButton.click();
    await expect($(`${modal} h3`)).toHaveText("Select the second file");
    const hints = $(`${modal} .file-diff-sbs-introduction-hints`);
    await expect(hints.$("h4=Drag and drop")).toBeDisplayed();
    await expect(hints.$("h4=Compare with active file")).toBeDisplayed();
    await expect(hints).toHaveText(expect.stringContaining("Drop files"));
    await expect(hints).toHaveText(expect.stringContaining("right-click the other file’s tab"));
    await expect(agentSetup).not.toExist();

    await continueButton.click();
    await expect($(`${modal} h3`)).toHaveText("Tips and tricks");
    await expect(agentSetup).not.toExist();
    await continueButton.click();
    await expect($(`${modal} h3`)).toHaveText("Thank you");
    await expect(agentSetup).toBeDisplayed();
    await expect(link).toBeDisplayed();
    await expect(link).toHaveText("Buy me a coffee");
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener");
    await browser.saveScreenshot(join(process.cwd(), "e2e-results/introduction-thanks.png"));
    await continueButton.click();
    await expect($(modal)).not.toExist();
  });

  it("opens README help from the diff menu and preserves staged changes", async () => {
    await sourceAction("accept");
    await $(`${view} button[aria-label='File actions']`).click();
    await $(".menu-item-title=Help").click();
    const modal = ".file-diff-sbs-help-modal";
    await expect($(`${modal} h1`)).toHaveText("Side-by-Side Diff");
    const content = $(`${modal} .file-diff-sbs-help-content`);
    await expect(content).toHaveText(expect.stringContaining("Changes are never written automatically"));
    await browser.waitUntil(async () => browser.execute((selector) => {
      const images = Array.from(document.querySelectorAll<HTMLImageElement>(`${selector} img`));
      return images.length > 0 && images.every(image => image.complete && image.naturalWidth > 0 && image.src.startsWith("data:image/"));
    }, modal));
    await expect($(`${modal} a[href='https://github.com/nblum/obsidian-side-by-side-diff/blob/main/docs/visual-guide.md']`)).toExist();
    await expect($(`${modal} a[href='https://ko-fi.com/blumnico']`)).toHaveText("Buy me a coffee");
    await browser.saveScreenshot(join(process.cwd(), "e2e-results/help-readme.png"));
    await $(`${modal} a[href='#keyboard-shortcuts']`).click();
    assert.equal(await browser.execute((selector) => {
      const heading = Array.from(document.querySelectorAll(`${selector} h2`)).find(element => element.textContent === "Keyboard shortcuts");
      const container = document.querySelector(`${selector} .modal-content`);
      if (!heading || !container) return false;
      const target = heading.getBoundingClientRect();
      const bounds = container.getBoundingClientRect();
      return target.top >= bounds.top - 2 && target.bottom <= bounds.bottom;
    }, modal), true, "section links scroll within the help dialog");
    await browser.keys("Escape");
    await expect($(modal)).not.toExist();
    await expect($(save)).toBeEnabled();
    await expect($(`${view} [data-diff-pending='insert']`)).toHaveText(expect.stringContaining("Original wording."));
    assert.equal(await readSaved("Comparison.md"), comparison);
    await $(undo).click();
    await expect($(save)).toBeDisabled();
  });

  it("stages, undoes and explicitly saves a row without writing to the source", async () => {
    await sourceAction("accept");
    await expect($(save)).toBeEnabled();
    await expect($(feedback)).toHaveText("Change staged. Save to write it.");
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 1 · Ignored: 0");
    await expect($(`${view} [data-review-status='accepted'] .file-diff-sbs-review-marker`)).toHaveAttribute("aria-label", "Accepted");
    await expect($(feedback)).toHaveAttribute("role", "status");
    await expect($(feedback)).toHaveAttribute("aria-live", "polite");
    await expect($$(".notice")).toBeElementsArrayOfSize(0);
    await expect($(save)).toBeClickable();
    await browser.saveScreenshot(join(process.cwd(), "e2e-results/review-feedback.png"));
    await expect($(`${view} [data-diff-pending='insert']`)).toHaveText(expect.stringContaining("Original wording."));
    await expect($(`${view} [data-diff-pending='delete']`)).toHaveText(expect.stringContaining("Comparison wording."));
    assert.equal(await readSaved("Comparison.md"), comparison);

    await $(undo).click();
    await expect($(feedback)).toHaveText("Undone.");
    await expect($(progress)).toHaveText("Open: 1 · Accepted: 0 · Ignored: 0");
    await expect($$(".notice")).toBeElementsArrayOfSize(0);
    await expect($(save)).toBeDisabled();
    await expect($$(accept)).toBeElementsArrayOfSize(1);
    await expect($(`${view} [data-diff-pending]`)).not.toExist();
    assert.equal(await readSaved("Comparison.md"), comparison);

    await sourceAction("accept");
    await expect($(save)).toBeEnabled();
    await expect($(feedback)).toHaveText("Change staged. Save to write it.");
    await expect($$(".notice")).toBeElementsArrayOfSize(0);
    await saveFromToolbar();
    await browser.waitUntil(async () => await readSaved("Comparison.md") === original);
    await expect($(save)).toBeDisabled();
    await expect($(feedback)).toHaveText("");
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 0 · Ignored: 0");
    await expect($(`${view} [data-review-status]`)).not.toExist();
    await expect($(".notice-container")).toHaveText(expect.stringContaining("Changes saved."));
    await expect($(".notice [data-file-diff-status=success]")).toHaveText("Changes saved.");
    await expect($(`${view} [data-diff-pending]`)).not.toExist();
    assert.equal(await readSaved("Original.md"), original);
  });

  it("ignores a row while preserving both displayed files and supports undo", async () => {
    await sourceAction("ignore");
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 0 · Ignored: 1");
    await expect($(`${view} [data-review-status='ignored'] .file-diff-sbs-review-marker`)).toHaveAttribute("aria-label", "Ignored");
    await expect($$(accept)).toBeElementsArrayOfSize(0);
    await expect($(save)).toBeDisabled();
    await expect($(`${view} .file-diff-sbs-grid`)).toHaveText(expect.stringContaining("Original wording."));
    await expect($(`${view} .file-diff-sbs-grid`)).toHaveText(expect.stringContaining("Comparison wording."));
    assert.equal(await readSaved("Original.md"), original);
    assert.equal(await readSaved("Comparison.md"), comparison);
    await $(undo).click();
    await expect($$(accept)).toBeElementsArrayOfSize(1);
  });

  it("reverses direction and saves into the left target without swapping the files", async () => {
    await expect($(accept)).toHaveAttribute("aria-keyshortcuts", "Alt+ArrowRight");
    await expect($(ignore)).toHaveAttribute("aria-keyshortcuts", "Alt+ArrowLeft");
    await browser.keys(["Alt", "ArrowRight"]);
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 1 · Ignored: 0");
    await $(undo).click();
    await $(`${view} .file-diff-sbs-direction-button`).click();
    await expect($(`${view} .file-diff-sbs-left-file .file-diff-sbs-role`)).toHaveText(expect.stringContaining("Target"));
    await expect($(`${view} .file-diff-sbs-right-file .file-diff-sbs-role`)).toHaveText("Source");
    await expect($(accept)).toHaveAttribute("aria-keyshortcuts", "Alt+ArrowLeft");
    await expect($(ignore)).toHaveAttribute("aria-keyshortcuts", "Alt+ArrowRight");
    await browser.keys(["Alt", "ArrowLeft"]);
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 1 · Ignored: 0");
    await expect($(save)).toBeEnabled();
    assert.equal(await readSaved("Original.md"), original);
    await saveFromToolbar();
    await browser.waitUntil(async () => await readSaved("Original.md") === comparison);
    await expect($(save)).toBeDisabled();
    assert.equal(await readSaved("Comparison.md"), comparison);
    await expect($(`${view} .file-diff-sbs-left-file .file-diff-sbs-file-name`)).toHaveText("Original.md");
  });

  it("keeps a staged change after a save conflict and preserves the external edit", async () => {
    await sourceAction("accept");
    await expect($(save)).toBeEnabled();
    const external = comparison.replace("Comparison wording.", "Changed elsewhere.");
    await obsidianPage.write("Comparison.md", external);
    await saveFromToolbar();
    await expect($(".notice-container")).toHaveText(expect.stringContaining("Saving was canceled to prevent overwriting it."));
    await expect($(save)).toBeEnabled();
    await expect($(`${view} [data-diff-pending='insert']`)).toExist();
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 1 · Ignored: 0");
    await expect($(`${view} [data-review-status='accepted']`)).toExist();
    assert.equal(await readSaved("Comparison.md"), external);
    assert.equal(await readSaved("Original.md"), original);
  });

  for (const reverse of [false, true]) {
    it(`keeps review identities after insertion, ignore, undo and save (${reverse ? "right to left" : "left to right"})`, async () => {
      const source = "A\ninsert\nB\nnew\nC\nnew\nZ\n";
      const target = "A\nB\nold\nC\nold\nZ\n";
      await obsidianPage.write("Original.md", reverse ? target : source);
      await obsidianPage.write("Comparison.md", reverse ? source : target);
      await expect($(progress)).toHaveText("Open: 3 · Accepted: 0 · Ignored: 0");
      if (reverse) await $(`${view} .file-diff-sbs-direction-button`).click();
      await sourceAction("ignore", 2);
      await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 1");
      await sourceAction("accept");
      await expect($(progress)).toHaveText("Open: 1 · Accepted: 1 · Ignored: 1");
      await expect($$(`${view} [data-review-status='ignored']`)).toBeElementsArrayOfSize(1);
      await expect($$(`${view} [data-diff-change='true']`)).toBeElementsArrayOfSize(1);
      await browser.executeObsidianCommand("side-by-side-diff:next-change");
      await expect($(`${view} .file-diff-sbs-active-change`)).toHaveAttribute("data-review-status", "open");
      assert.equal(await browser.execute((selector) => {
        const widths = Array.from(document.querySelectorAll(`${selector} .file-diff-sbs-action-cell`), element => element.getBoundingClientRect().width);
        return widths.length > 0 && Math.max(...widths) - Math.min(...widths) < 1;
      }, view), true, "open, accepted and ignored rows keep the same action-column width");
      await $(undo).click();
      await expect($(progress)).toHaveText("Open: 2 · Accepted: 0 · Ignored: 1");
      await sourceAction("accept");
      await sourceAction("accept");
      await expect($(progress)).toHaveText("Open: 0 · Accepted: 2 · Ignored: 1");
      const targetPath = reverse ? "Original.md" : "Comparison.md";
      assert.equal(await readSaved(targetPath), target, "review decisions remain staged");
      await saveFromToolbar();
      await browser.waitUntil(async () => await readSaved(targetPath) === "A\ninsert\nB\nnew\nC\nold\nZ\n");
      await expect($(progress)).toHaveText("Open: 0 · Accepted: 0 · Ignored: 1");
      await expect($(save)).toBeDisabled();
      await browser.saveScreenshot(join(process.cwd(), `e2e-results/review-progress-${reverse ? "reverse" : "forward"}.png`));
    });
  }

  for (const reverse of [false, true]) {
    it(`retains ignored duplicate lines after saving (${reverse ? "right to left" : "left to right"})`, async () => {
      await obsidianPage.write("Original.md", "2\n2\n2\n0\n");
      await obsidianPage.write("Comparison.md", "0\n0\n0\n");
      await expect($(progress)).toHaveText("Open: 5 · Accepted: 0 · Ignored: 0");
      if (reverse) await $(`${view} .file-diff-sbs-direction-button`).click();
      for (const index of [1, 2, 4]) {
        const row = $(`${view} [data-diff-row-index='${String(index)}']`);
        await row.$('.file-diff-sbs-cell[data-present="true"]').click();
        await row.$("button.file-diff-sbs-merge-button[data-review-action='ignore']").click();
      }
      for (const index of [0, 5]) {
        const row = $(`${view} [data-diff-row-index='${String(index)}']`);
        await row.$('.file-diff-sbs-cell[data-present="true"]').click();
        await row.$("button.file-diff-sbs-merge-button[data-review-action='accept']").click();
      }
      await expect($(progress)).toHaveText("Open: 0 · Accepted: 2 · Ignored: 3");
      await saveFromToolbar();
      await expect($(progress)).toHaveText("Open: 0 · Accepted: 0 · Ignored: 3");
      await expect($$(`${view} [data-review-status='ignored']`)).toBeElementsArrayOfSize(3);
      await expect($$(accept)).toBeElementsArrayOfSize(0);
      assert.equal(await readSaved(reverse ? "Original.md" : "Comparison.md"), reverse ? "2\n2\n0\n0\n" : "2\n0\n0\n");
      await expect($(save)).toBeDisabled();
    });
  }

  for (const reverse of [false, true]) {
    it(`keeps both versions of open block fragments and preserves ignored rows (${reverse ? "right to left" : "left to right"})`, async () => {
      const source = "A\ns1\ns2\ns3\ns4\ns5\nZ\n";
      const target = "A\r\nt1\r\nt2\r\nt3\r\nt4\r\nt5\r\nZ\r\n";
      const expected = "A\r\nt1\r\n\r\ns1\r\nt2\r\nt3\r\nt4\r\nt5\r\n\r\ns3\r\ns4\r\ns5\r\nZ\r\n";
      await obsidianPage.write("Original.md", reverse ? target : source);
      await obsidianPage.write("Comparison.md", reverse ? source : target);
      await expect($(progress)).toHaveText("Open: 5 · Accepted: 0 · Ignored: 0");
      if (reverse) await $(`${view} .file-diff-sbs-direction-button`).click();
      await sourceAction("ignore", 1);
      const keep = `${view} .file-diff-sbs-keep-both`;
      await expect($(keep)).toHaveText("Keep both");
      await expect($(keep)).toBeEnabled();
      await $(keep).click();
      await expect($(progress)).toHaveText("Open: 0 · Accepted: 4 · Ignored: 1");
      const targetPath = reverse ? "Original.md" : "Comparison.md";
      const sourcePath = reverse ? "Comparison.md" : "Original.md";
      assert.equal(await readSaved(targetPath), target);
      assert.equal(await readSaved(sourcePath), source);
      assert.equal(await browser.execute((selector, side) => Array.from(document.querySelectorAll<HTMLElement>(`${selector} .file-diff-sbs-code[data-diff-side='${side}'][data-diff-present='true']`), node => node.innerText).join("\n"), view, reverse ? "left" : "right"), expected.replace(/\r/g, "").replace(/\n$/, ""));
      await $(undo).click();
      await expect($(progress)).toHaveText("Open: 4 · Accepted: 0 · Ignored: 1");
      await expect($(save)).toBeDisabled();
      await $(keep).click();
      await saveFromToolbar();
      await browser.waitUntil(async () => await readSaved(targetPath) === expected);
      await expect($(progress)).toHaveText("Open: 0 · Accepted: 0 · Ignored: 1");
      assert.equal(await readSaved(sourcePath), source);
      await expect($(`${view} .file-diff-sbs-identical-actions`)).not.toExist();
      await browser.saveScreenshot(join(process.cwd(), `e2e-results/keep-both-${reverse ? "reverse" : "forward"}.png`));
    });
  }

  it("keeps differing saved variants resolved without identical-file cleanup and omits Keep both for one-sided blocks", async () => {
    await obsidianPage.write("Original.md", "A\ns1\ns2\ns3\ns4\nZ\n");
    await obsidianPage.write("Comparison.md", "A\nt1\nt2\nt3\nt4\nZ\n");
    await expect($(progress)).toHaveText("Open: 4 · Accepted: 0 · Ignored: 0");
    await $(`${view} .file-diff-sbs-keep-both`).click();
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 4 · Ignored: 0");
    await saveFromToolbar();
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 0 · Ignored: 0");
    assert.equal(await readSaved("Comparison.md"), "A\nt1\nt2\nt3\nt4\n\ns1\ns2\ns3\ns4\nZ\n");
    await expect($(`${view} .file-diff-sbs-identical-message strong`)).toHaveText("All change suggestions have been processed.");
    await expect($(`${view} .file-diff-sbs-identical-actions`)).not.toExist();
    await obsidianPage.write("Comparison.md", "A\nZ\n");
    await expect($(progress)).toHaveText("Open: 4 · Accepted: 0 · Ignored: 0");
    await expect($(`${view} .file-diff-sbs-keep-both`)).not.toExist();
    await expect($(save)).toBeDisabled();
  });

  it("counts a mixed block by changed rows and undoes the entire acceptance at once", async () => {
    await obsidianPage.write("Original.md", "A\nnew1\nnew2\nnew3\nnew4\nnew5\nZ\n");
    await obsidianPage.write("Comparison.md", "A\nold1\nold2\nold3\nold4\nold5\nZ\n");
    await expect($(progress)).toHaveText("Open: 5 · Accepted: 0 · Ignored: 0");
    await sourceAction("ignore", 1);
    await expect($(progress)).toHaveText("Open: 4 · Accepted: 0 · Ignored: 1");
    await $(`${view} .file-diff-sbs-group-actions button`).click();
    await expect($(progress)).toHaveText("Open: 0 · Accepted: 4 · Ignored: 1");
    await expect($$(`${view} [data-review-status='accepted']`)).toBeElementsArrayOfSize(4);
    await expect($(`${view} [data-review-status='ignored']`)).toHaveText(expect.stringContaining("old2"));
    await $(undo).click();
    await expect($(progress)).toHaveText("Open: 4 · Accepted: 0 · Ignored: 1");
    await $(undo).click();
    await expect($(progress)).toHaveText("Open: 5 · Accepted: 0 · Ignored: 0");
    await expect($(save)).toBeDisabled();
  });

  it("prompts before swapping with staged changes and discards only on request", async () => {
    await sourceAction("accept");
    await expect($(save)).toBeEnabled();
    await $(`${view} .file-diff-sbs-swap-button`).click();
    await expect($(".modal-title")).toHaveText("Unsaved changes");
    assert.equal(await readSaved("Comparison.md"), comparison);
    await $(".file-diff-sbs-unsaved-actions").$("button=Don't save").click();
    await expect($(`${view} .file-diff-sbs-left-file .file-diff-sbs-file-name`)).toHaveText("Comparison.md");
    await expect($(save)).toBeDisabled();
    assert.equal(await readSaved("Original.md"), original);
    assert.equal(await readSaved("Comparison.md"), comparison);
  });

  for (const reverse of [false, true]) {
    it(`edits the ${reverse ? "left" : "right"} target and saves with the keyboard shortcut`, async () => {
      if (reverse) {
        await $(`${view} .file-diff-sbs-direction-button`).click();
        await expect($(`${view} .file-diff-sbs-left-file .file-diff-sbs-role`)).toHaveText(expect.stringContaining("Target"));
      }
      await $(`${view} .file-diff-sbs-file-edit-button`).click();
      const editor = $(`${view} .file-diff-sbs-document-editor`);
      await expect(editor).toHaveAttribute("contenteditable", "true");
      await expect($$(`${view} [contenteditable='true']`)).toBeElementsArrayOfSize(1);
      const targetText = reverse ? "Original wording." : "Comparison wording.";
      await editor.$(`span=${targetText}`).click();
      await browser.keys("Home");
      await browser.keys(["Shift", "End"]);
      await browser.keys("Edited wording.");
      await expect(editor).toHaveText(expect.stringContaining("Edited wording."));
      await expect($(save)).toBeEnabled();
      assert.equal(await readSaved("Original.md"), original);
      assert.equal(await readSaved("Comparison.md"), comparison);

      await browser.keys([process.platform === "darwin" ? "Meta" : "Control", "s"]);
      const targetPath = reverse ? "Original.md" : "Comparison.md";
      const expected = (reverse ? original : comparison).replace(targetText, "Edited wording.");
      await browser.waitUntil(async () => await readSaved(targetPath) === expected);
      await expect($(save)).toBeDisabled();
      assert.equal(await readSaved(reverse ? "Comparison.md" : "Original.md"), reverse ? comparison : original);
    });
  }
});

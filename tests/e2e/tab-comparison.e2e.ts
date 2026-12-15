import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { browser, $, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

const comparison = ".workspace-leaf.mod-active .file-diff-sbs-view";

/** Opens a fixture note as an active Obsidian tab. */
async function openNote(path: string, newTab: boolean): Promise<void> {
  await browser.executeObsidian(async ({ app }, path, newTab) => {
    const file = app.vault.getFileByPath(path);
    if (!file) throw new Error(`Missing fixture ${path}`);
    await app.workspace.getLeaf(newTab).openFile(file, { active: true });
  }, path, newTab);
}

describe("comparison from the Obsidian tab menu", () => {
  beforeEach(async () => {
    await browser.reloadObsidian({ vault: "tests/e2e/vault" });
    await writeFile(join(obsidianPage.getVaultPath(), ".obsidian/plugins/side-by-side-diff/data.json"), JSON.stringify({
      language: "en",
      introductionSeen: true,
      defaultLayout: "side-by-side",
    }));
    await obsidianPage.enablePlugin("side-by-side-diff");
    await browser.executeObsidian(({ require }) => {
      const remote = require("@electron/remote") as { getCurrentWindow(): { setSize(width: number, height: number): void } };
      remote.getCurrentWindow().setSize(1440, 1000);
    });
  });

  for (const direction of ["left", "right"]) {
    it(`compares with the tab to the ${direction} without a picker`, async () => {
      const originalTab = $(".workspace-tab-header-inner-title=Original");
      const comparisonTab = $(".workspace-tab-header-inner-title=Comparison");
      const menu = $(".menu");
      await openNote("Original.md", false);
      await originalTab.waitForStable();
      await originalTab.click({ button: "right" });
      await menu.waitForDisplayed();
      await expect(menu.$(".menu-item-title=Compare to left")).not.toExist();
      await expect(menu.$(".menu-item-title=Compare to right")).not.toExist();
      await browser.keys("Escape");
      await menu.waitForDisplayed({ reverse: true });

      await openNote("Comparison.md", true);
      const tab = direction === "left" ? comparisonTab : originalTab;
      // Wait for the tab strip animation so the click hits the intended tab.
      await tab.waitForStable();
      await tab.click({ button: "right" });
      await menu.waitForDisplayed();
      const otherDirection = direction === "left" ? "right" : "left";
      await expect(menu.$(`.menu-item-title=Compare to ${otherDirection}`)).not.toExist();
      const action = menu.$(`.menu-item-title=Compare to ${direction}`);
      await action.waitForStable();
      await action.click();

      await expect($(".prompt-input")).not.toExist();
      await expect($(`${comparison} .file-diff-sbs-left-file .file-diff-sbs-file-name`)).toHaveText("Original.md");
      await expect($(`${comparison} .file-diff-sbs-right-file .file-diff-sbs-file-name`)).toHaveText("Comparison.md");
      assert.equal(await browser.executeObsidian(({ app }) => app.workspace.getLeavesOfType("markdown").length), 2);
    });
  }
});

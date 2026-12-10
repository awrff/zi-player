import { expect, test, type Page } from "@playwright/test";
import { gotoBoard, sampleItems } from "./helpers";

async function beginMigration(page: Page) {
  await page.getByRole("button", { name: "更改目录" }).click();
  const confirmation = page.getByRole("dialog", { name: "迁移缓存目录" });
  await expect(confirmation.getByText("D:\\我的音乐", { exact: true })).toBeVisible();
  await confirmation.getByRole("button", { name: "开始迁移" }).click();
}

test("settings opens from both entry points and preserves preferences and playback", async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 650 });
  await gotoBoard(page, sampleItems.slice(0, 1));
  const record = page.getByTestId("turntable").first();
  await record.click();
  await expect(record).toHaveAttribute("data-playing", "true");

  await page.getByRole("button", { name: "设置", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "设置", exact: true })).toBeFocused();
  await expect(page.getByTestId("library-sidebar")).toBeHidden();
  await expect(page.locator(".settings-panel").first()).toHaveCSS("background-color", "rgba(255, 255, 255, 0.07)");
  expect(await page.getByRole("main", { name: "设置" }).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  const floating = page.getByRole("switch", { name: "关闭主窗口时切换到悬浮播放器" });
  const clipboard = page.getByRole("switch", { name: "从剪贴板检测可导入链接" });
  await expect(floating).not.toBeChecked();
  await expect(clipboard).toBeChecked();
  await floating.click();
  await clipboard.click();

  await page.getByRole("button", { name: "返回资料库" }).click();
  await expect(record).toHaveAttribute("data-playing", "true");
  await expect(page.getByRole("button", { name: "设置", exact: true })).toBeFocused();

  await page.reload();
  await page.getByTestId("library-sidebar").waitFor();
  await page.evaluate(() => window.__nativeMock!.settingsHandler?.());
  await expect(floating).toBeChecked();
  await expect(clipboard).not.toBeChecked();
  await expect(page.getByRole("button", { name: "退出应用" })).toHaveCount(0);
  await page.getByRole("button", { name: "打开目录" }).press("Enter");
  await expect.poll(() => page.evaluate(() => window.__nativeMock!.openedCacheDirectory)).toBe("C:\\ZI Player");
});

test("waits for the active import, displays copy progress and resumes queued imports", async ({ page }) => {
  await gotoBoard(page);
  await page.evaluate(() => {
    const native = window.__nativeMock!;
    native.cacheDirectory = "D:\\我的音乐";
    const gates = document.createElement("div");
    gates.hidden = true;
    document.body.append(gates);
    native.downloadGate = new Promise((resolve) => gates.addEventListener("import-ready", () => resolve(), { once: true }));
    native.cacheGate = new Promise((resolve) => gates.addEventListener("cache-ready", () => resolve(), { once: true }));
    gates.id = "settings-test-gates";
  });

  const add = async (id: string) => {
    await page.getByRole("banner").getByRole("button", { name: /添\s*加/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("video-url-input").fill(`https://www.bilibili.com/video/${id}`);
    await dialog.getByRole("button", { name: /^添\s*加$/ }).click();
    await expect(dialog).toBeHidden();
  };

  await add("BV1xx411c7mD");
  await expect(page.getByTestId("turntable").first()).toHaveAttribute("data-import-status", "transcoding");
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await beginMigration(page);
  await expect(page.getByRole("status").filter({ hasText: "等待当前导入完成" })).toBeVisible();
  await expect(page.getByRole("button", { name: "更改目录" })).toBeDisabled();
  expect(await page.evaluate(() => window.__nativeMock!.cacheMoves)).toBe(0);
  await page.getByRole("button", { name: "返回资料库" }).click();
  await add("BV1xx411c7mE");
  await expect(page.locator('[data-import-status="queued"]')).toHaveCount(1);

  await page.locator("#settings-test-gates").evaluate((element) => element.dispatchEvent(new Event("import-ready")));
  await expect(page.locator('[data-import-status="ready"]')).toHaveCount(1);
  await page.locator('[data-import-status="ready"]').first().click();
  await expect(page.locator('[data-import-status="ready"]').first()).toHaveAttribute("data-playing", "true");
  await page.getByRole("button", { name: "设置", exact: true }).click();
  const progress = page.getByRole("progressbar", { name: "正在复制缓存" });
  await expect(progress).toHaveAttribute("value", "512");
  await expect(progress).toHaveAttribute("max", "1024");
  const openDirectory = page.getByRole("button", { name: "打开目录" });
  await expect(openDirectory).toBeDisabled();
  await page.locator("#settings-test-gates").evaluate((element) => element.dispatchEvent(new Event("cache-ready")));
  await expect(page.getByRole("main", { name: "设置" }).getByText("D:\\我的音乐", { exact: true })).toBeVisible();
  await openDirectory.click();
  await expect.poll(() => page.evaluate(() => window.__nativeMock!.openedCacheDirectory)).toBe("D:\\我的音乐");
  await page.getByRole("button", { name: "返回资料库" }).click();
  await expect(page.locator('[data-import-status="ready"]')).toHaveCount(2);

  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByRole("button", { name: "恢复默认" }).click();
  await page.getByRole("button", { name: "开始迁移" }).click();
  await expect(page.getByRole("main", { name: "设置" }).getByText("C:\\ZI Player", { exact: true })).toBeVisible();
});

test("failed migration keeps the existing directory and allows retry", async ({ page }) => {
  await gotoBoard(page);
  await page.evaluate(() => {
    window.__nativeMock!.cacheDirectory = "D:\\我的音乐";
    window.__nativeMock!.cacheError = "磁盘空间不足";
  });
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await beginMigration(page);
  await expect(page.getByText("无法迁移缓存", { exact: true })).toBeVisible();
  await expect(page.getByText("C:\\ZI Player", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "更改目录" })).toBeEnabled();
  await page.evaluate(() => { window.__nativeMock!.cacheError = null; });
  await beginMigration(page);
  await expect(page.getByRole("main", { name: "设置" }).getByText("D:\\我的音乐", { exact: true })).toBeVisible();
});

"use strict";
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { chromium, devices } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

async function check(browser, width) {
  const context = await browser.newContext({
    ...devices["Pixel 7"], viewport: { width, height: 844 }, deviceScaleFactor: 1,
    acceptDownloads: true, serviceWorkers: "block"
  });
  try {
    const page = await context.newPage(), errors = [], dialogs = [];
    let discard = false;
    page.on("pageerror", error => errors.push(error.message));
    page.on("dialog", async dialog => {
      dialogs.push(dialog.message());
      if (discard && dialog.type() === "confirm" && dialog.message().includes("機械登録")) await dialog.accept();
      else await dialog.dismiss();
    });
    await page.route("https://**/*", route => route.abort());
    await page.goto("http://127.0.0.1:4182/index.html", { waitUntil: "networkidle" });
    const tap = selector => page.locator(selector).tap();
    const nav = screen => tap(`.nav-item[data-screen="${screen}"]:visible`);
    const records = () => page.evaluate(() => [localStorage.getItem(RiceOS.schema.STORE_KEY),
      localStorage.getItem(RiceOS.schema.BACKUP_KEY), JSON.stringify(RiceOS.state.data())]);
    const shot = async (name, bottom = false) => {
      await page.locator("#toast").waitFor({ state: "hidden" });
      await page.evaluate(end => scrollTo({ top: end ? document.documentElement.scrollHeight : 0, behavior: "instant" }), bottom);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
      await page.screenshot({ path: path.join(os.tmpdir(), `fix-${name}${width}.png`), animations: "disabled" });
    };
    const open = async screen => {
      await nav("data");
      await tap(`#screen-data [data-jump-screen="${screen}"]`);
      await page.locator(`#screen-${screen}.active`).waitFor();
    };
    const initial = await records();
    await open("fields");
    await shot("fields");
    for (const key of ["open", "bulk"]) {
      const sizes = await page.locator(`#screen-fields [data-field-group-${key}]:visible`).evaluateAll(nodes =>
        nodes.map(node => { const { width, height } = node.getBoundingClientRect(); return [width, height]; }));
      assert.ok(sizes.length && sizes.every(([w, h]) => w >= 44 && h >= 44), key + JSON.stringify(sizes));
    }
    for (const name of ["recipes", "notices"]) {
      await open(name);
      assert.deepEqual(await page.locator(".nav-item.active:visible").evaluateAll(nodes => nodes.map(n => n.dataset.screen)), ["data"], name);
      await shot(name);
      await tap("#appBackButton");
      await page.locator("#screen-data.active").waitFor();
    }

    for (const [name, key] of [["tractor-settings", "ts"], ["transplanter-settings", "tps"]]) {
      await open(name);
      const add = () => tap(`[data-${key}-add-machine]`);
      const cancel = () => tap(`[data-${key}-machine-cancel]`);
      const form = page.locator(`#${key}MachineForm`);
      const values = () => form.locator("input").evaluateAll(inputs => inputs.map(input => input.value));
      const draft = ["確認用1号機", "確認用メーカー", "QA-01"];
      await add();
      for (const [i, field] of ["name", "maker", "model"].entries()) await form.locator(`input[name="${field}"]`).fill(draft[i]);
      await tap("#appBackButton");
      assert.match(dialogs.shift(), /機械登録/);
      assert.deepEqual(await values(), draft, "Declining discard keeps all input");
      discard = true;
      await tap("#appBackButton");
      discard = false;
      assert.match(dialogs.shift(), /機械登録/);
      await form.waitFor({ state: "hidden" });
      await add();
      assert.deepEqual(await values(), ["", "", ""], "Discarded values cannot reappear");
      await shot(name);
      await form.locator('input[name="name"]').fill("取消確認");
      await cancel();
      await add();
      assert.deepEqual(await values(), ["", "", ""], "Explicit cancel clears the draft");
      await cancel();
      assert.deepEqual(await records(), initial);
    }

    await nav("data");
    await tap('[data-action="open-system-settings"]');
    await tap("#dataImportOptions > summary");
    await shot("data", true);
    const close = await page.locator('[data-action="close-system-settings"]').boundingBox();
    const navBar = await page.locator(".side-nav").boundingBox();
    assert.ok(close.y >= 0 && close.y + close.height <= navBar.y + 1, "Close button clears fixed navigation");
    const [download] = await Promise.all([page.waitForEvent("download"), tap('[data-action="export-json"]')]);
    await page.locator("#importFile").setInputFiles(await download.path());
    await page.locator("#importMode").selectOption("replace");
    const baseline = await records();
    // Let the actual FileReader finish only after the user leaves the import screen.
    await page.evaluate(() => {
      const original = FileReader.prototype.readAsText;
      FileReader.prototype.readAsText = function (...args) {
        FileReader.prototype.readAsText = original;
        window.finishRead = () => new Promise((resolve, reject) => {
          this.addEventListener("loadend", () => this.error ? reject(this.error) : resolve(), { once: true });
          original.apply(this, args);
        });
      };
    });
    await tap('[data-action="import-json"]');
    await page.waitForFunction(() => typeof window.finishRead === "function");
    await nav("home");
    await page.locator("#screen-home.active").waitFor();
    await page.evaluate(() => window.finishRead());
    assert.deepEqual(dialogs, [], "No replacement confirmation may follow navigation");
    assert.ok(await page.locator("#screen-home.active").isVisible());
    assert.deepEqual(await records(), baseline);
    assert.deepEqual(errors, []);
    console.log(`PASS management fixes ${width}: group targets, selected tab, machine drafts and delayed import`);
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE });
  try {
    for (const width of [360, 390]) await check(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

// Run once by the Dockerfile: puts Alpine's Chromium where Playwright
// looks for its own -- the headless shell launch() starts by default, and
// the full browser -- so `chromium.launch()` works as it does on
// claude-agent, with no executablePath. Playwright's own builds are glibc
// and don't start on musl.
const fs = require("fs"), path = require("path");
const { chromium } = require("/root/node_modules/playwright");
(async () => {
  // Where the headless shell would be is only in launch()'s complaint.
  const shell = await chromium.launch().then(
    () => { throw new Error("Playwright already has a Chromium"); },
    e => (String(e).match(/Executable doesn't exist at (\S+)/) || [])[1]);
  for (const p of [shell, chromium.executablePath()]) {
    if (!p) throw new Error("couldn't tell where Playwright looks for Chromium");
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.symlinkSync("/usr/bin/chromium", p);
  }
  // The check claude-agent's build makes, and a video, which is ffmpeg's.
  // Not in an emulated build (the arm64 container image, built on amd64):
  // Alpine's Chromium doesn't start under QEMU, which has no ptrace.
  if (process.argv[2] === "no-launch") return console.log("emulated build: Chromium not launched");
  const browser = await chromium.launch();
  const context = await browser.newContext({ recordVideo: { dir: "/tmp/playwright-check" } });
  const page = await context.newPage();
  await page.setContent("<h1>claude-agent-alpine</h1>");
  await page.screenshot({ path: "/tmp/playwright-check/page.png" });
  await context.close();
  await browser.close();
  if (!fs.readdirSync("/tmp/playwright-check").some(f => f.endsWith(".webm"))) throw new Error("no video was recorded");
  fs.rmSync("/tmp/playwright-check", { recursive: true });
  console.log("Playwright launched Chromium " + browser.version());
})().catch(e => { console.error(e); process.exit(1); });

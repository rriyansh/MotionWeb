import { launchExportBrowser } from "../lib/export-browser.mjs";

try {
  const browser = await launchExportBrowser();
  try {
    console.log(`MotionWeb export browser ready: Chromium ${browser.version()}`);
  } finally {
    await browser.close();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

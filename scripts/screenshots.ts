/** Takes the README pictures from a running, freshly seeded app: node scripts/screenshots.ts [url] */
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://127.0.0.1:4310";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 560 }, deviceScaleFactor: 1.5 });
const shot = async (path: string, name: string) => {
  await page.goto(`${url}/#/${path}`);
  await page.locator("h1").waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `docs/${name}.png`, fullPage: true });
};
await shot("", "welcome");
await page.getByLabel("Email").fill("demo@herledger.test");
await page.getByLabel("Password").fill("demo savings book");
await page.getByRole("button", { name: "Log in" }).click();
await page.getByText("Laptop for my course").click();
const goal = new URL(page.url()).hash.slice(2);
await page.goto(`${url}/#/committees`);
await page.getByText("Mohalla committee").click();
await page.getByRole("table").waitFor();
const committee = new URL(page.url()).hash.slice(2);

await shot("goals", "goals");
await shot(goal, "goal");
await shot(committee, "committee");
await page.goto(`${url}/#/settings`);
await page.getByLabel("Language").selectOption("ur");
await page.locator("html[lang=ur]").waitFor();
await page.setViewportSize({ width: 390, height: 844 });
await shot("goals", "goals-urdu-phone");
await shot(committee, "committee-urdu-phone");
await page.goto(`${url}/#/settings`);
await page.locator("select").first().selectOption("en");
await page.locator("html[lang=en]").waitFor();
await browser.close();

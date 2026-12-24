import { expect, test, type Page } from "@playwright/test";

const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("401") && problems.push(m.text()));
});
test.afterEach(() => expect(problems).toEqual([]));

async function register(page: Page, email: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "I am new here" }).click();
  await page.getByLabel("Your name").fill("Maryam");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("a small quiet river");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Your savings" })).toBeVisible();
}
async function loginDemo(page: Page) {
  await page.goto("/");
  await page.getByLabel("Email").fill("demo@herledger.test");
  await page.getByLabel("Password").fill("demo savings book");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Laptop for my course")).toBeVisible();
}

test("a new user makes a goal, saves, slips and undoes it", async ({ page }) => {
  await register(page, "maryam@example.com");
  await page.getByRole("link", { name: "New goal" }).click();
  await page.getByLabel("What are you saving for?").fill("Course fees");
  await page.getByLabel("How much do you need?").fill("1.500"); // unclear, so it must ask
  await page.getByRole("button", { name: "Create goal" }).click();
  await expect(page.getByRole("alert")).toContainText("Write the amount as a number");
  await page.getByLabel("How much do you need?").fill("10,000");
  await page.getByRole("button", { name: "Create goal" }).click();

  await expect(page.getByRole("heading", { name: "Course fees" })).toBeVisible();
  await page.getByLabel("Amount", { exact: true }).fill("2,500");
  await page.getByRole("button", { name: "Add money" }).last().click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByText("Undo of an earlier line")).toBeVisible();

  await page.getByRole("button", { name: "Take out" }).first().click();
  await page.getByLabel("Amount", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Take out" }).last().click();
  await expect(page.getByRole("alert")).toContainText("more than was saved");
  problems.length = 0; // the refused request is logged by the browser, as intended
});

test("a committee runs a full round and the reminder names who is missing", async ({ page }) => {
  await register(page, "round@example.com");
  await page.getByRole("link", { name: "Committees" }).click();
  await page.getByRole("link", { name: "New committee" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Sisters");
  await page.getByLabel("Each person pays, every round").fill("1000");
  await page.getByRole("button", { name: "Remove" }).last().click();
  await page.getByLabel("Member 2").fill("Bushra");
  await page.getByLabel("Member 3").fill("Sadia");
  await page.getByRole("button", { name: "Start committee" }).click();

  await expect(page.getByText("You take the pot this round")).toBeVisible();
  await page.getByRole("checkbox", { name: "Maryam" }).click();
  await expect(page.getByRole("button", { name: "Waiting for 2 payments" })).toBeDisabled();
  await page.getByRole("button", { name: "Copy a reminder" }).click();
  await expect(page.getByText("Copied.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Still to pay: Bushra, Sadia");
  await page.getByRole("checkbox", { name: "Bushra" }).click();
  await expect(page.getByRole("button", { name: "Waiting for 1 payment" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Sadia" }).click();
  await page.getByRole("button", { name: "Pot handed over" }).click();
  await expect(page.getByRole("heading", { name: "Round 2 of 3" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Maryam/ })).toContainText(/-Rs\s2,000/);
});

test("hidden amounts are hidden everywhere, also after a reload", async ({ page }) => {
  await loginDemo(page);
  await page.getByRole("button", { name: "Hide amounts" }).click();
  for (const path of ["#/goals", "#/goals/1", "#/committees", "#/committees/1"]) {
    await page.goto(`/${path}`);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("••••").first()).toBeVisible();
    expect(await page.locator("main").innerText()).not.toMatch(/Rs|\d,\d{3}/);
  }
});

test("leaving quickly ends the session", async ({ page, context }) => {
  await context.route("https://www.bbc.com/**", (r) => r.fulfill({ body: "weather" }));
  await loginDemo(page);
  await page.getByRole("button", { name: "Leave quickly" }).click();
  await page.waitForURL("https://www.bbc.com/weather");
  await expect.poll(async () => (await context.request.get("/api/me")).status()).toBe(401);
});

test("Urdu is right to left and nothing sticks out on a small phone", async ({ page }) => {
  await loginDemo(page);
  await page.goto("/#/settings");
  await page.getByLabel("Language").selectOption("ur");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.setViewportSize({ width: 360, height: 740 });
  for (const lang of ["ur", "en"]) {
    await page.goto("/#/settings");
    await page.locator("select").first().selectOption(lang);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    for (const path of ["goals", "goals/1", "goals/new", "committees", "committees/1", "committees/new", "settings"]) {
      await page.goto(`/#/${path}`);
      await expect(page.locator("h1")).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${lang} ${path}`).toBeLessThanOrEqual(0);
    }
  }
});

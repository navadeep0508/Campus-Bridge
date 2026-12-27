// Shared helpers for Campus Bridge Playwright journeys.
const { expect } = require("@playwright/test");

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "CampusBridgeDemo2026!";
const ACCOUNTS = {
  admin: "admin@gmail.com",
  faculty: "faculty@gmail.com",
  student: "23102a040719@mbu.asia",
  student2: "raghs@gmail.com",
};

function watchConsole(page) {
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  return errors;
}

async function login(page, email, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/login")),
    page.click('button[type="submit"]'),
  ]);
  await page.waitForLoadState("networkidle");
}

async function logout(page) {
  await page.goto("/home");
  const logoutButton = page.locator('form[action="/logout"] button').first();
  if (await logoutButton.count()) {
    await Promise.all([page.waitForURL((url) => url.pathname === "/"), logoutButton.click()]);
  } else {
    await page.context().clearCookies();
    await page.goto("/");
  }
}

function unique(prefix) {
  return `${prefix}${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
}

async function addPerson(page, kind, person) {
  await page.goto(kind === "faculty" ? "/faculty/admin" : "/students/admin");
  await page.click("#addPersonButton");
  const form = page.locator("#personForm");
  for (const [name, value] of Object.entries(person)) {
    const field = form.locator(`[name="${name}"]`);
    const tag = await field.evaluate((el) => el.tagName.toLowerCase());
    if (tag === "select") {
      await field.selectOption(String(value));
    } else {
      await field.fill(String(value));
    }
  }
  await form.locator('button[type="submit"]').click();
}

module.exports = { ACCOUNTS, DEMO_PASSWORD, watchConsole, login, logout, unique, addPerson, expect };

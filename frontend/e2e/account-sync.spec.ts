import { expect, test, type Page } from "@playwright/test";

async function signInOnLoginPage(page: Page, email: string) {
  await page.getByLabel("邮箱").fill(email);
  await page.getByRole("button", { name: "发送验证码" }).click();
  const code = (await page.getByTestId("dev-code").textContent())?.match(/\d{6}/)?.[0];
  expect(code).toBeTruthy();
  await page.getByLabel("6 位验证码").fill(code!);
  await page.getByRole("button", { name: "登录并同步" }).click();
  await expect(page.getByText(/登录成功/)).toBeVisible({ timeout: 15_000 });
}

test("logs in on two devices and syncs the same account trips", async ({ page, browser }) => {
  const email = `sync-${Date.now()}@example.com`;

  await page.goto("/");
  // The workspace is account-only, so an anonymous visit lands on sign-in first.
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "登录随行" })).toBeVisible({ timeout: 30_000 });
  await signInOnLoginPage(page, email);
  await expect(page).toHaveURL(/\/$|\?login=success/);
  await expect(page.getByText("你好，我是你的旅行助手。")).toBeVisible({ timeout: 30_000 });

  // A blank draft auto-opens the preference sheet; close it before using the header.
  await page.getByRole("button", { name: "关闭旅行偏好" }).click();

  const secondContext = await browser.newContext();
  const secondPage = await secondContext.newPage();
  try {
    await secondPage.goto("/login");
    await expect(secondPage.getByRole("heading", { name: "登录随行" })).toBeVisible({ timeout: 30_000 });
    await signInOnLoginPage(secondPage, email);

    await secondPage.getByRole("button", { name: "关闭旅行偏好" }).click();

    await secondPage.getByRole("button", { name: "我的行程" }).click();
    const history = secondPage.getByRole("dialog", { name: "我的行程" });
    await expect(history.getByText("账号行程")).toBeVisible();
    await expect(history.getByRole("button", { name: "新建旅行计划" })).toBeVisible();
    await expect(history.getByText("在这里切换历史行程，或把常用路线保存为私有模板，下次一键复用。")).toBeVisible();
  } finally {
    await secondPage.request.delete("/api/me");
    await secondContext.close();
  }
});

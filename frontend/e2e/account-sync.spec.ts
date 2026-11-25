import { expect, test } from "@playwright/test";

test("logs in on two devices and syncs the same account trips", async ({ page, browser }) => {
  const email = `sync-${Date.now()}@example.com`;

  await page.goto("/");
  await expect(page.getByText("你好，我是你的旅行助手。")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /登录以同步/ }).click();
  const dialog = page.getByRole("dialog", { name: "账户登录" });
  await dialog.getByLabel("邮箱").fill(email);
  await dialog.getByRole("button", { name: "发送验证码" }).click();
  const code = (await dialog.getByTestId("dev-code").textContent())?.match(/\d{6}/)?.[0];
  expect(code).toBeTruthy();
  await dialog.getByLabel("6 位验证码").fill(code!);
  await dialog.getByRole("button", { name: "登录并同步" }).click();
  await expect(page.getByText(/登录成功/)).toBeVisible();

  const secondContext = await browser.newContext();
  const secondPage = await secondContext.newPage();
  try {
    await secondPage.goto("/");
    await expect(secondPage.getByText("你好，我是你的旅行助手。")).toBeVisible({ timeout: 30_000 });
    await secondPage.getByRole("button", { name: /登录以同步/ }).click();
    const secondDialog = secondPage.getByRole("dialog", { name: "账户登录" });
    await secondDialog.getByLabel("邮箱").fill(email);
    await secondDialog.getByRole("button", { name: "发送验证码" }).click();
    const secondCode = (await secondDialog.getByTestId("dev-code").textContent())?.match(/\d{6}/)?.[0];
    expect(secondCode).toBeTruthy();
    await secondDialog.getByLabel("6 位验证码").fill(secondCode!);
    await secondDialog.getByRole("button", { name: "登录并同步" }).click();
    await expect(secondPage.getByText(/登录成功/)).toBeVisible();

    await secondPage.getByRole("button", { name: "我的行程" }).click();
    const history = secondPage.getByRole("dialog", { name: "我的行程" });
    await expect(history.getByText("账号行程")).toBeVisible();
    await expect(history.getByText("新的旅行计划").first()).toBeVisible();
    await expect(history.getByText(/其他设备登录同一邮箱/)).toBeVisible();
  } finally {
    await secondPage.request.delete("/api/me");
    await secondContext.close();
  }
});

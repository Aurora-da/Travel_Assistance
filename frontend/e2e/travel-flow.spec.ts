import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, email: string) {
  await page.getByLabel("邮箱").fill(email);
  await page.getByRole("button", { name: "发送验证码" }).click();
  const code = (await page.getByTestId("dev-code").textContent())?.match(/\d{6}/)?.[0];
  expect(code).toBeTruthy();
  await page.getByLabel("6 位验证码").fill(code!);
  await page.getByRole("button", { name: "登录并同步" }).click();
  await expect(page.getByText(/登录成功/)).toBeVisible({ timeout: 15_000 });
}

test("creating, editing, undoing, sharing and exporting a trip", async ({ page, context }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "登录随行" })).toBeVisible({ timeout: 30_000 });
  await signIn(page, `flow-${Date.now()}@example.com`);

  await expect(page.getByText("你好，我是你的旅行助手。")).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("目的地").fill("成都");
  await page.getByLabel("天数").selectOption("4");
  await expect(page.getByText("信息完整")).toBeVisible();

  await page
    .getByRole("region", { name: "旅行信息" })
    .getByRole("button", { name: "生成行程" })
    .click();

  await expect(page.getByRole("heading", { name: /成都.*4\s*日/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("行程已通过时间、路线与预算校验")).toBeVisible();

  // 对话修改：第二天太赶了
  await page.getByLabel("对话输入").fill("第二天太赶了");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText(/已把第 2 天的/)).toBeVisible({ timeout: 40_000 });

  // 手动换一个景点
  await page.getByRole("button", { name: "换一个", exact: true }).first().click();
  const drawer = page.getByRole("dialog", { name: "替换地点" });
  await expect(drawer).toBeVisible();
  const candidate = drawer.locator("ul li button").first();
  await expect(candidate).toBeVisible({ timeout: 20_000 });
  await candidate.click();
  await expect(drawer).toBeHidden();
  await expect(page.getByText("行程已更新，可随时撤销")).toBeVisible({ timeout: 20_000 });

  // 撤销
  await page.getByRole("button", { name: /撤销/ }).click();
  await expect(page.getByText("已撤销到上一个版本")).toBeVisible({ timeout: 20_000 });

  // 分享
  await page.getByRole("button", { name: /分享/ }).click();
  const shareDialog = page.getByRole("dialog", { name: "分享行程" });
  await expect(shareDialog).toBeVisible();
  const shareUrl = await shareDialog.getByLabel("分享链接").inputValue();
  expect(shareUrl).toContain("/s/");
  await shareDialog.getByRole("button", { name: "完成" }).click();

  // 只读分享页
  const sharePage = await context.newPage();
  await sharePage.goto(shareUrl);
  await expect(sharePage.getByText("只读，无法编辑")).toBeVisible({ timeout: 30_000 });
  await expect(sharePage.getByRole("heading", { name: /成都.*4\s*日/ }).first()).toBeVisible();
  await expect(sharePage.getByRole("button", { name: "换一个", exact: true })).toHaveCount(0);
  await expect(sharePage.getByRole("button", { name: /撤销/ })).toHaveCount(0);

  // 分享页顶部导出入口在窄屏下不应产生横向滚动
  await sharePage.setViewportSize({ width: 380, height: 800 });
  const overflow = await sharePage.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(sharePage.getByRole("link", { name: "导出日历" })).toBeVisible();

  // PDF 导出（后端 Playwright 渲染，中文内容经浏览器打印）
  const pdfLink = sharePage.getByRole("link", { name: /下载 PDF/ });
  const pdfHref = await pdfLink.getAttribute("href");
  expect(pdfHref).toBeTruthy();
  const pdfResponse = await sharePage.request.get(pdfHref!, { timeout: 120_000 });
  expect(pdfResponse.ok()).toBeTruthy();
  expect(pdfResponse.headers()["content-type"]).toContain("application/pdf");
  const pdfBody = await pdfResponse.body();
  expect(pdfBody.subarray(0, 5).toString()).toBe("%PDF-");
  expect(pdfBody.length).toBeGreaterThan(100_000);

  // 日历导出（ICS）
  const icsLink = sharePage.getByRole("link", { name: "导出日历" });
  const icsHref = await icsLink.getAttribute("href");
  expect(icsHref).toBeTruthy();
  const icsResponse = await sharePage.request.get(icsHref!);
  expect(icsResponse.ok()).toBeTruthy();
  expect(icsResponse.headers()["content-type"]).toContain("text/calendar");
  const icsBody = await icsResponse.text();
  expect(icsBody).toContain("BEGIN:VCALENDAR");
  expect(icsBody).toContain("BEGIN:VEVENT");
  expect(icsBody).toContain("END:VCALENDAR");

  // 以分享行程为起点：复制成访问者自己的可编辑行程
  await sharePage.setViewportSize({ width: 1280, height: 900 });
  await sharePage.getByRole("button", { name: "以此为起点" }).click();
  await expect(sharePage).toHaveURL(/\/$/);
  await expect(sharePage.getByRole("button", { name: "换一个", exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });

  // 账号内的“我的行程”：列出账号行程，并可新建一份空白草稿
  await sharePage.getByRole("button", { name: "我的行程" }).click();
  const historyDialog = sharePage.getByRole("dialog", { name: "我的行程" });
  await expect(historyDialog).toBeVisible();
  await expect(historyDialog.getByRole("button", { name: /^切换到行程：/ }).first()).toBeVisible();
  await expect(historyDialog.getByText("这里显示当前账号的全部行程，在其他设备登录同一邮箱也能继续编辑。")).toBeVisible();

  await historyDialog.getByRole("button", { name: "新建旅行计划" }).click();
  await expect(historyDialog).toBeHidden();
  await expect(sharePage.getByLabel("目的地")).toBeVisible();
  await expect(sharePage.getByLabel("目的地")).toHaveValue("");
});

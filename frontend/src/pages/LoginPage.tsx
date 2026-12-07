import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, CheckCircle2 } from "lucide-react";
import type { AuthVerifyResponse } from "../types";
import { getConfig, getMe } from "../api/client";
import { BrandLockup } from "../components/ui/BrandMark";
import { LoginBackdrop } from "../components/auth/LoginBackdrop";
import { AuthPanel, type AuthTab } from "../components/auth/AuthPanel";
import { LoginShowcase } from "../components/auth/LoginShowcase";

/** 校验登录后的回跳地址，避免开放重定向。 */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  if (value.startsWith("/login")) return "/";
  return value;
}

/** 登录页，组合产品演示区与登录/注册表单。 */
export function LoginPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [success, setSuccess] = useState<AuthVerifyResponse | null>(null);
  const [authTab, setAuthTab] = useState<AuthTab>("login");
  const configQuery = useQuery({ queryKey: ["config"], queryFn: getConfig, retry: 0 });
  const meQuery = useQuery({ queryKey: ["me"], queryFn: getMe, retry: 0 });
  const next = safeNext(searchParams.get("next"));

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => {
      const destination =
        next === "/"
          ? `/?${new URLSearchParams({
              login: "success",
              claimed: String(success.claimed_trips),
            }).toString()}`
          : next;
      navigate(destination, { replace: true });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [success, navigate, next]);

  if (!success && meQuery.data?.user) {
    return <Navigate to={next} replace />;
  }

  const authDisabled = configQuery.data?.auth_enabled === false;

  return (
    <div className="login-shell relative isolate min-h-[100dvh] overflow-x-hidden">
      <a href="#login-form" className="skip-link">
        跳到登录表单
      </a>

      {/* 背景只铺满首屏，滚动到演示区后自然过渡到浅色纸张背景。 */}
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-30 h-[100dvh] overflow-hidden">
        <div className="login-atmosphere absolute inset-0" />
        <div className="login-grid absolute inset-0 opacity-70" />
        <LoginBackdrop ignoreSelector="[data-login-panel]" />
        <svg
          className="login-route absolute left-0 top-0 h-full w-full"
          viewBox="0 0 1440 960"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M-80 812C220 742 386 590 634 566S1118 414 1510 152"
            fill="none"
            stroke="#bed3ff"
            strokeWidth="1.4"
          />
          <circle cx="182" cy="786" r="4" fill="#2558e6" />
          <circle cx="634" cy="566" r="4" fill="#2558e6" />
          <circle cx="1262" cy="302" r="5" fill="#c2703b" />
        </svg>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1520px] px-5 pb-10 pt-6 sm:px-8 lg:px-12 lg:pb-14 lg:pt-10 xl:px-16">
        <header className="flex items-center">
          <div className="inline-flex rounded-lg">
            <BrandLockup />
          </div>
        </header>

        <main className="relative grid items-center gap-10 py-10 lg:min-h-[calc(100dvh-9.5rem)] lg:grid-cols-[minmax(0,1.15fr)_minmax(390px,0.85fr)] lg:gap-14 lg:py-8 xl:gap-24">
          <section className="max-w-[680px]">
            <p className="login-kicker flex items-center gap-3">
              <span className="h-px w-8 bg-line-strong" aria-hidden="true" />
              Travel, made walkable
            </p>

            <div className="relative mt-6 max-w-[680px]">
              <h1 className="login-title text-ink">
                <span className="block">把想去的地方</span>
                <span className="login-title-accent block">变成走得通的行程</span>
              </h1>
              <svg
                viewBox="0 0 420 16"
                className="mt-4 h-3.5 w-[min(78%,420px)]"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="login-underline" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#c2703b" />
                    <stop offset="45%" stopColor="#3f74f5" />
                    <stop offset="100%" stopColor="#bed3ff" />
                  </linearGradient>
                </defs>
                <path
                  d="M4 11C96 4 208 3 416 7"
                  fill="none"
                  stroke="url(#login-underline)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
              <span className="login-seal absolute -top-2 right-0 hidden xl:flex">随行</span>
            </div>

            <p className="mt-7 max-w-lg text-[15px] leading-8 text-ink-muted">
              说清楚从哪出发、玩几天。随行会查真实地点与路线，把每天的交通、用餐、预算和休整排成一份能照着走的行程。
            </p>

            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2.5 text-[12px] text-ink-soft">
              {["真实地点核验", "逐日路线与交通", "对话里改行程", "行程库与分享"].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <span className="h-1 w-1 rounded-full bg-brand-400" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </section>

          <section
            id="login-form"
            className="w-full scroll-mt-8 justify-self-end lg:max-w-[470px]"
            aria-labelledby="login-heading"
          >
            <div
              data-login-panel
              className="login-panel rounded-[28px] border border-line/80 p-6 sm:p-8"
            >
              {success ? (
                <div className="py-8 text-center" role="status">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                    <CheckCircle2 className="h-7 w-7" />
                  </span>
                  <h2 className="mt-5 font-display text-[26px] tracking-tight text-ink">登录成功</h2>
                  <p className="mt-2 text-[13px] leading-6 text-ink-muted">
                    {success.claimed_trips > 0
                      ? `已合并当前设备的 ${success.claimed_trips} 份旧行程，正在进入工作台…`
                      : "正在进入工作台…"}
                  </p>
                </div>
              ) : authDisabled ? (
                <>
                  <p className="eyebrow">账号服务</p>
                  <h2
                    id="login-heading"
                    className="mt-2 font-display text-[28px] leading-tight tracking-tight text-ink"
                  >
                    登录服务暂未开启
                  </h2>
                  <p className="mt-2 text-[13px] leading-6 text-ink-muted">
                    请联系管理员开启账户服务后再使用随行。你也可以先浏览下方的产品演示，了解随行如何生成行程。
                  </p>
                  <a href="#showcase" className="btn btn-secondary mt-6 h-11 w-full">
                    查看产品演示
                    <ArrowDown className="h-4 w-4" />
                  </a>
                </>
              ) : (
                <AuthPanel
                  tab={authTab}
                  onTabChange={setAuthTab}
                  onLoggedIn={(result) => {
                    queryClient.setQueryData(["me"], {
                      user: result.user,
                      auth_enabled: true,
                      trip_count: result.claimed_trips,
                    });
                    setSuccess(result);
                    void queryClient.invalidateQueries({ queryKey: ["me"] });
                  }}
                  autoFocus
                />
              )}
            </div>

            <p className="mt-5 text-center text-[12px] leading-5 text-ink-soft">
              邮箱仅用于登录验证，注销账户会删除该账号下的全部行程与分享链接。
            </p>
          </section>

          <a
            href="#showcase"
            className="login-scroll-cue absolute bottom-1 left-1/2 hidden -translate-x-1/2 items-center gap-2 text-[11px] text-ink-soft transition hover:text-ink lg:inline-flex"
          >
            下滑，看看随行怎么工作
            <ArrowDown className="h-3.5 w-3.5 animate-bounce" />
          </a>
        </main>

        <LoginShowcase
          onStartRegister={() => setAuthTab("register")}
          onStartLogin={() => setAuthTab("login")}
        />
      </div>
    </div>
  );
}

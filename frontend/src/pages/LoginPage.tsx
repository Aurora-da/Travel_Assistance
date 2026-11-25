import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";
import type { AuthVerifyResponse } from "../types";
import { getConfig } from "../api";
import { BrandLockup } from "../components/BrandMark";
import { LoginBackdrop } from "../components/LoginBackdrop";
import { LoginForm } from "../components/LoginForm";

export function LoginPage() {
  const navigate = useNavigate();
  const [success, setSuccess] = useState<AuthVerifyResponse | null>(null);
  const configQuery = useQuery({ queryKey: ["config"], queryFn: getConfig, retry: 0 });

  useEffect(() => {
    if (!success) return;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        login: "success",
        claimed: String(success.claimed_trips),
      });
      navigate(`/?${params.toString()}`, { replace: true });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [success, navigate]);

  const authDisabled = configQuery.data?.auth_enabled === false;

  return (
    <div className="login-shell relative flex min-h-[100dvh] flex-col lg:grid lg:grid-cols-[1.08fr_0.92fr]">
      <a href="#login-form" className="skip-link">
        跳到登录表单
      </a>

      {/* Left: brand, art-directed slogan, pointer-reactive waypoint field. */}
      <section className="relative isolate flex min-h-[440px] flex-col overflow-hidden px-6 pb-10 pt-7 sm:px-10 lg:min-h-[100dvh] lg:px-10 lg:pb-12 lg:pt-12 xl:px-14 xl:pb-14">
        <div className="login-atmosphere absolute inset-0 -z-20" />
        <div className="login-grid absolute inset-0 -z-10 opacity-60" />
        <LoginBackdrop className="-z-10" />

        <svg
          className="login-route pointer-events-none absolute inset-0 -z-10 h-full w-full"
          viewBox="0 0 800 920"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M-60 790C150 726 252 566 432 540S706 442 870 176"
            fill="none"
            stroke="#bed3ff"
            strokeWidth="1.4"
          />
          <circle cx="118" cy="772" r="4" fill="#2558e6" />
          <circle cx="432" cy="540" r="4" fill="#2558e6" />
          <circle cx="806" cy="224" r="5" fill="#c2703b" />
        </svg>

        <div className="relative z-10 flex items-start justify-between gap-4">
          <Link to="/" aria-label="随行首页" className="inline-flex rounded-lg">
            <BrandLockup />
          </Link>
          <span className="hidden rounded-full border border-line-strong/70 bg-white/70 px-3 py-1.5 text-[11px] text-ink-muted backdrop-blur sm:inline-flex">
            国内自由行 · 内测中
          </span>
        </div>

        <div className="relative z-10 mt-14 sm:mt-16 lg:mt-auto lg:pt-16">
          <p className="login-kicker flex items-center gap-3">
            <span className="h-px w-8 bg-line-strong" aria-hidden="true" />
            Travel, made walkable
          </p>

          <div className="relative mt-5 max-w-[640px]">
            <h1 className="login-title text-ink">
              <span className="block">把想去的地方</span>
              <span className="login-title-accent block">变成走得通的行程</span>
            </h1>
            <svg
              viewBox="0 0 420 16"
              className="mt-3 h-3.5 w-[min(78%,420px)]"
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

          <p className="mt-6 max-w-md text-[14px] leading-7 text-ink-muted">
            说清楚从哪出发、玩几天，随行把每天的路线、交通和预算排成一份能照着走的行程。
          </p>

          <div className="login-preview mt-10 hidden max-w-md rounded-2xl p-4 lg:block">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-soft">
                示例 · 杭州 3 天
              </p>
              <span className="chip border-brand-100 bg-brand-50 text-brand-700">
                <ShieldCheck className="h-3 w-3" /> 已校验
              </span>
            </div>
            <div className="mt-3.5 flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-[12px] font-semibold text-white">
                D1
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink">西湖 · 南山路</p>
                <p className="mt-0.5 text-[11px] text-ink-soft">4 个地点 · 步行 6.1 km · 约 3 小时</p>
              </div>
              <span className="text-[11px] tabular-nums text-ink-soft">09:00</span>
            </div>
            <div className="mt-3.5 flex items-center" aria-hidden="true">
              {[0, 1, 2, 3].map((index) => (
                <span key={index} className="flex flex-1 items-center last:flex-none">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      index === 3 ? "bg-clay-500" : "bg-brand-400"
                    }`}
                  />
                  {index < 3 && <span className="h-px flex-1 bg-line-strong" />}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Right: the actual sign-in surface. */}
      <section
        id="login-form"
        className="flex flex-1 flex-col bg-paper px-5 py-8 sm:px-8 lg:items-center lg:justify-center lg:px-6 lg:py-10 xl:px-12"
      >
        <div className="mx-auto w-full max-w-[420px]">
          <div className="mb-6 flex items-center justify-end">
            <Link
              to="/"
              className="ml-auto inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium text-ink-muted transition hover:bg-white hover:text-ink"
            >
              返回工作台 <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-6 shadow-login sm:p-8">
            {success ? (
              <div className="py-6 text-center" role="status">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
                  <CheckCircle2 className="h-6 w-6" />
                </span>
                <h2 className="mt-4 font-display text-[24px] tracking-tight text-ink">登录成功</h2>
                <p className="mt-2 text-[13px] leading-6 text-ink-muted">
                  {success.claimed_trips > 0
                    ? `已认领当前设备的 ${success.claimed_trips} 份行程，正在返回工作台…`
                    : "正在返回工作台…"}
                </p>
              </div>
            ) : (
              <>
                <p className="eyebrow flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3" /> 账户同步
                </p>
                <h2 className="mt-2 font-display text-[26px] leading-tight tracking-tight text-ink">
                  登录随行
                </h2>
                <p className="mt-2 text-[13px] leading-6 text-ink-muted">
                  用邮箱收取一次性验证码。登录后，当前设备上的行程会归入账号，换设备也能接着改。
                </p>

                <div className="mt-6">
                  {authDisabled ? (
                    <div className="rounded-xl border border-line bg-paper px-4 py-4 text-[13px] leading-6 text-ink-muted">
                      账户功能暂未开启。你可以先直接使用，行程会保存在当前浏览器。
                    </div>
                  ) : (
                    <LoginForm onLoggedIn={setSuccess} autoFocus />
                  )}
                </div>
              </>
            )}
          </div>

          <p className="mt-5 text-center text-[12px] leading-5 text-ink-soft">
            邮箱仅用于登录验证，注销账户会删除该账号下的全部行程与分享链接。
          </p>
          <Link
            to="/"
            className="mx-auto mt-1 flex h-11 w-fit items-center justify-center px-3 text-[13px] font-medium text-brand-700 transition hover:text-brand-800"
          >
            先不登录，直接使用
          </Link>
        </div>
      </section>
    </div>
  );
}

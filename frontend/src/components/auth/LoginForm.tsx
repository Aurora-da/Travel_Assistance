import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, KeyRound, Loader2, Mail, ShieldCheck } from "lucide-react";
import type { AuthVerifyResponse } from "../../types";
import { ApiError, requestLoginCode, verifyLoginCode } from "../../api/client";

interface LoginFormProps {
  onLoggedIn: (result: AuthVerifyResponse) => void;
  autoFocus?: boolean;
}

/** 把登录接口错误转换为用户能理解的中文提示。 */
function describe(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : "请求失败，请稍后重试";
}

/** 邮箱验证码登录表单，负责发送验证码并完成登录。 */
export function LoginForm({ onLoggedIn, autoFocus = false }: LoginFormProps) {
  const [stage, setStage] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  /** 请求发送邮箱登录验证码，并进入倒计时。 */
  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await requestLoginCode(email.trim());
      setStage("code");
      setCode("");
      setDevCode(response.dev_code ?? null);
      setCountdown(response.resend_after || 0);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  /** 校验验证码并提交登录。 */
  async function submitCode(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await verifyLoginCode(email.trim(), code.trim());
      onLoggedIn(result);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  if (stage === "email") {
    return (
      <form onSubmit={sendCode} className="space-y-5">
        <label className="block">
          <span className="mb-2 block text-[13px] font-medium text-ink">邮箱</span>
          <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100/70">
            <Mail className="h-4 w-4 shrink-0 text-ink-soft" />
            <input
              type="email"
              name="email"
              required
              autoFocus={autoFocus}
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              className="h-full w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-soft"
            />
          </span>
        </label>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-[12px] leading-5 text-rose-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            {error}
          </p>
        )}

        <button type="submit" disabled={busy || !email.trim()} className="btn btn-primary h-12 w-full text-[14px]">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
          发送验证码
        </button>

        <p className="text-center text-[12px] leading-5 text-ink-soft">
          首次登录会自动创建账户，无需单独注册。
        </p>
      </form>
    );
  }

  return (
    <form onSubmit={submitCode} className="space-y-5">
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-paper px-3.5 py-3">
        <div className="min-w-0">
          <p className="text-[11px] text-ink-soft">验证码已发送至</p>
          <p className="truncate text-[13px] font-medium text-ink">{email.trim()}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setStage("email");
            setError(null);
            setDevCode(null);
          }}
          disabled={busy}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-[12px] font-medium text-brand-700 transition hover:bg-brand-50 disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> 更换
        </button>
      </div>

      <label className="block">
        <span className="mb-2 block text-[13px] font-medium text-ink">6 位验证码</span>
        <span className="flex h-14 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100/70">
          <KeyRound className="h-4 w-4 shrink-0 text-ink-soft" />
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            autoFocus
            maxLength={6}
            pattern="\d{6}"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="000000"
            className="h-full w-full bg-transparent text-center text-[20px] tracking-[0.42em] text-ink outline-none placeholder:tracking-[0.42em] placeholder:text-ink-soft"
          />
        </span>
      </label>

      {devCode && (
        <p data-testid="dev-code" className="rounded-xl border border-clay-100 bg-clay-50 px-3.5 py-2.5 text-[12px] text-clay-700">
          开发环境验证码：<strong className="tracking-[0.2em]">{devCode}</strong>
        </p>
      )}

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-[12px] leading-5 text-rose-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}

      <button type="submit" disabled={busy || code.length !== 6} className="btn btn-primary h-12 w-full text-[14px]">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
        登录并同步
      </button>

      <button
        type="button"
        onClick={() => void sendCode()}
        disabled={busy || countdown > 0}
        className="w-full text-center text-[12px] text-ink-muted transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
      >
        {countdown > 0 ? `${countdown} 秒后可重新发送` : "重新发送验证码"}
      </button>
    </form>
  );
}

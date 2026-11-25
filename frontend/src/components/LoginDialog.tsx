import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound, Loader2, Mail, ShieldCheck, X } from "lucide-react";
import type { AuthVerifyResponse } from "../types";
import { ApiError, requestLoginCode, verifyLoginCode } from "../api";

interface LoginDialogProps {
  open: boolean;
  onClose: () => void;
  onLoggedIn: (result: AuthVerifyResponse) => void;
}

export function LoginDialog({ open, onClose, onLoggedIn }: LoginDialogProps) {
  const [stage, setStage] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStage("email");
    setCode("");
    setDevCode(null);
    setError(null);
    setBusy(false);
    setCountdown(0);
  }, [open]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  function describe(error: unknown): string {
    if (error instanceof ApiError) return error.message;
    return error instanceof Error ? error.message : "请求失败，请稍后重试";
  }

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="账户登录"
        className="animate-rise w-full max-w-md overflow-hidden rounded-t-2xl border border-line bg-surface shadow-pop sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="eyebrow flex items-center gap-1.5 text-clay-600">
              <ShieldCheck className="h-3 w-3" /> 账户同步
            </p>
            <h2 id="login-dialog-title" className="mt-1 font-display text-[22px] tracking-tight text-ink">
              {stage === "email" ? "登录随行" : "输入验证码"}
            </h2>
            <p className="mt-1 text-[12px] leading-5 text-ink-muted">
              {stage === "email"
                ? "用邮箱接收一次性验证码，登录后可在多台设备继续同一份行程。"
                : `验证码已发送到 ${email.trim()}，10 分钟内有效。`}
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭登录窗口"
            onClick={onClose}
            disabled={busy}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="px-5 py-5">
          {stage === "email" ? (
            <form onSubmit={sendCode} className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink">邮箱</span>
                <span className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100">
                  <Mail className="h-4 w-4 shrink-0 text-ink-soft" />
                  <input
                    type="email"
                    required
                    autoFocus
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                    className="h-11 w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-soft"
                  />
                </span>
              </label>
              {error && (
                <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] leading-5 text-rose-700">
                  {error}
                </p>
              )}
              <button type="submit" disabled={busy || !email.trim()} className="btn btn-primary min-h-[44px] w-full">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                发送验证码
              </button>
            </form>
          ) : (
            <form onSubmit={submitCode} className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setStage("email");
                  setError(null);
                }}
                disabled={busy}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-ink-muted transition hover:text-ink"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> 更换邮箱
              </button>
              <label className="block">
                <span className="mb-1.5 block text-[12px] font-medium text-ink">6 位验证码</span>
                <span className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100">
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
                    className="h-11 w-full bg-transparent text-[18px] tracking-[0.3em] text-ink outline-none placeholder:tracking-[0.3em] placeholder:text-ink-soft"
                  />
                </span>
              </label>
              {devCode && (
                <p data-testid="dev-code" className="rounded-lg border border-clay-100 bg-clay-50 px-3 py-2 text-[12px] text-clay-700">
                  开发环境验证码：<strong className="tracking-[0.2em]">{devCode}</strong>
                </p>
              )}
              {error && (
                <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-[12px] leading-5 text-rose-700">
                  {error}
                </p>
              )}
              <button type="submit" disabled={busy || code.length !== 6} className="btn btn-primary min-h-[44px] w-full">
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
          )}
          <p className="mt-5 border-t border-line pt-4 text-[11px] leading-5 text-ink-soft">
            邮箱仅用于登录验证。注销账户会删除该账号下的全部行程与分享链接。
          </p>
        </div>
      </section>
    </div>
  );
}

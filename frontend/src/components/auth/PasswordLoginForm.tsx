import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Eye, EyeOff, Loader2, Lock, LogIn, Mail } from "lucide-react";
import type { AuthVerifyResponse } from "../../types";
import { ApiError, loginWithPassword } from "../../api/client";

interface PasswordLoginFormProps {
  onLoggedIn: (result: AuthVerifyResponse) => void;
  onUseCode: () => void;
  autoFocus?: boolean;
  /** 注册成功后回填的邮箱。 */
  defaultEmail?: string;
}

/** 把密码登录接口错误转换为用户能理解的中文提示。 */
function describe(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : "请求失败，请稍后重试";
}

/**
 * 邮箱 + 密码登录。账号必须先通过注册流程设置密码；
 * 仅用验证码登录过的账号会得到一个统一提示，引导改用验证码。
 */
export function PasswordLoginForm({
  onLoggedIn,
  onUseCode,
  autoFocus = false,
  defaultEmail,
}: PasswordLoginFormProps) {
  const [email, setEmail] = useState(defaultEmail ?? "");
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 注册完成后外部会传入新邮箱，同步回填输入框。
  useEffect(() => {
    if (defaultEmail) setEmail(defaultEmail);
  }, [defaultEmail]);

  /** 提交邮箱和密码进行登录。 */
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await loginWithPassword(email.trim(), password);
      onLoggedIn(result);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="password-login-email" className="mb-2 block text-[13px] font-medium text-ink">
          邮箱
        </label>
        <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100/70">
          <Mail className="h-4 w-4 shrink-0 text-ink-soft" />
          <input
            id="password-login-email"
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
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="password-login-password" className="text-[13px] font-medium text-ink">
            密码
          </label>
          <button
            type="button"
            onClick={() => setReveal((value) => !value)}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] text-ink-soft transition hover:text-ink"
            aria-label={reveal ? "隐藏密码" : "显示密码"}
            aria-pressed={reveal}
          >
            {reveal ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {reveal ? "隐藏" : "显示"}
          </button>
        </div>
        <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100/70">
          <Lock className="h-4 w-4 shrink-0 text-ink-soft" />
          <input
            id="password-login-password"
            type={reveal ? "text" : "password"}
            name="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="请输入密码"
            className="h-full w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-soft"
          />
        </span>
      </div>

      {error && (
        <p role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-[12px] leading-5 text-rose-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy || !email.trim() || !password}
        className="btn btn-primary h-12 w-full text-[14px]"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
        登录
      </button>

      <p className="text-center text-[12px] leading-5 text-ink-soft">
        忘记密码或账号还没设置密码？
        <button
          type="button"
          onClick={onUseCode}
          className="ml-1 font-medium text-brand-700 transition hover:text-brand-800"
        >
          改用验证码登录
        </button>
      </p>
    </form>
  );
}

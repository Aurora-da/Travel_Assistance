import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  UserPlus,
} from "lucide-react";
import { ApiError, registerAccount, requestLoginCode } from "../../api/client";

interface RegisterFormProps {
  /** 注册成功后把邮箱交回登录面板，用于跳回登录并回填。 */
  onRegistered: (email: string) => void;
  autoFocus?: boolean;
}

/** 把注册接口错误转换为用户能理解的中文提示。 */
function describe(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : "请求失败，请稍后重试";
}

/** 校验两次输入的新密码是否满足基本要求。 */
function localPasswordProblem(password: string): string | null {
  if (password.length < 8) return "密码至少需要 8 位";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "密码需同时包含字母和数字";
  return null;
}

/**
 * 邮箱注册：验证码证明邮箱归属，随后设置密码。
 * 注册成功后回到登录页，由用户用刚设置的密码完成登录。
 */
export function RegisterForm({ onRegistered, autoFocus = false }: RegisterFormProps) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [reveal, setReveal] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  /** 请求发送注册验证码，并进入倒计时。 */
  async function sendCode() {
    if (sending || busy || countdown > 0) return;
    setSending(true);
    setError(null);
    try {
      const response = await requestLoginCode(email.trim());
      setCode("");
      setDevCode(response.dev_code ?? null);
      setCountdown(response.resend_after || 0);
    } catch (err) {
      setError(describe(err));
    } finally {
      setSending(false);
    }
  }

  /** 校验表单并提交注册。 */
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const problem = localPasswordProblem(password);
    if (problem) {
      setError(problem);
      return;
    }
    if (password !== confirm) {
      setError("两次输入的密码不一致");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await registerAccount(email.trim(), code.trim(), password);
      onRegistered(result.email);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  const passwordHint = password.length === 0
    ? "至少 8 位，且同时包含字母和数字"
    : localPasswordProblem(password) ?? "密码强度符合要求";

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="register-email" className="mb-2 block text-[13px] font-medium text-ink">
          邮箱
        </label>
        <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100/70">
          <Mail className="h-4 w-4 shrink-0 text-ink-soft" />
          <input
            id="register-email"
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
        <label htmlFor="register-code" className="mb-2 block text-[13px] font-medium text-ink">
          验证码
        </label>
        <span className="flex h-12 items-center gap-2 rounded-xl border border-line bg-surface pl-3.5 transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100/70">
          <KeyRound className="h-4 w-4 shrink-0 text-ink-soft" />
          <input
            id="register-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            maxLength={6}
            pattern="\d{6}"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="6 位数字"
            className="h-full min-w-0 flex-1 bg-transparent text-[14px] tracking-[0.18em] text-ink outline-none placeholder:tracking-normal placeholder:text-ink-soft"
          />
          <button
            type="button"
            onClick={() => void sendCode()}
            disabled={sending || busy || countdown > 0 || !email.trim()}
            className="mr-1.5 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-[12px] font-medium text-ink transition hover:border-brand-300 hover:bg-brand-50/60 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-brand-50"
          >
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {countdown > 0 ? `${countdown} 秒` : "发送验证码"}
          </button>
        </span>
      </div>

      {devCode && (
        <p data-testid="dev-code" className="rounded-xl border border-clay-100 bg-clay-50 px-3.5 py-2.5 text-[12px] text-clay-700">
          开发环境验证码：<strong className="tracking-[0.2em]">{devCode}</strong>
        </p>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <label htmlFor="register-password" className="text-[13px] font-medium text-ink">
            设置密码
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
            id="register-password"
            type={reveal ? "text" : "password"}
            name="new-password"
            required
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="至少 8 位，含字母和数字"
            aria-describedby="register-password-hint"
            className="h-full w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-ink-soft"
          />
        </span>
        <span
          id="register-password-hint"
          className="mt-1.5 flex items-center gap-1 text-[11.5px] text-ink-soft"
        >
          {password.length > 0 && !localPasswordProblem(password) ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-moss-500" />
          ) : null}
          {passwordHint}
        </span>
      </div>

      <div>
        <label htmlFor="register-confirm" className="mb-2 block text-[13px] font-medium text-ink">
          确认密码
        </label>
        <span className="flex h-12 items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 transition focus-within:border-brand-400 focus-within:ring-4 focus-within:ring-brand-100/70">
          <Lock className="h-4 w-4 shrink-0 text-ink-soft" />
          <input
            id="register-confirm"
            type={reveal ? "text" : "password"}
            name="confirm-password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder="再输入一次密码"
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
        disabled={busy || !email.trim() || code.length !== 6 || !password || !confirm}
        className="btn btn-primary h-12 w-full text-[14px]"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
        注册
      </button>

      <p className="text-center text-[12px] leading-5 text-ink-soft">
        注册成功后会回到登录页，用刚设置的密码登录；验证码会发送到上面的邮箱。
      </p>
    </form>
  );
}

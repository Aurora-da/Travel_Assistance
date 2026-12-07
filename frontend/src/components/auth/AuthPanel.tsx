import { useState } from "react";
import { CheckCircle2, KeyRound, Lock } from "lucide-react";
import type { AuthVerifyResponse } from "../../types";
import { LoginForm } from "./LoginForm";
import { PasswordLoginForm } from "./PasswordLoginForm";
import { RegisterForm } from "./RegisterForm";

export type AuthTab = "login" | "register";
type LoginMethod = "code" | "password";

interface AuthPanelProps {
  tab: AuthTab;
  onTabChange: (tab: AuthTab) => void;
  onLoggedIn: (result: AuthVerifyResponse) => void;
  autoFocus?: boolean;
}

/**
 * 登录卡片的内容区。页面默认只展示登录表单，
 * 点击「立即注册」才进入注册；注册成功后回到登录并用刚设置的密码继续。
 */
export function AuthPanel({ tab, onTabChange, onLoggedIn, autoFocus = false }: AuthPanelProps) {
  const [method, setMethod] = useState<LoginMethod>("code");
  // 注册成功后的提示与待登录邮箱，用于回填密码登录表单。
  const [notice, setNotice] = useState<string | null>(null);
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null);
  const isLogin = tab === "login";

  /** 切换当前显示的登录或注册页签。 */
  function switchTab(next: AuthTab) {
    setNotice(null);
    onTabChange(next);
  }

  /** 注册成功后回到登录页并提示用户。 */
  function handleRegistered(email: string) {
    setRegisteredEmail(email);
    setNotice(`注册成功，请用 ${email} 和刚设置的密码登录。`);
    setMethod("password");
    onTabChange("login");
  }

  return (
    <div>
      <h2 id="login-heading" className="font-display text-[28px] leading-tight tracking-tight text-ink">
        {isLogin ? "登录随行" : "创建账号"}
      </h2>
      <p className="mt-2 text-[13px] leading-6 text-ink-muted">
        {isLogin
          ? "用验证码或密码登录，继续编辑你的行程；登录后可在其他设备接着走。"
          : "验证邮箱后设置密码，行程会自动同步到账号，换台设备也能继续。"}
      </p>

      {isLogin ? (
        <>
          {notice ? (
            <p
              role="status"
              className="mt-5 flex items-start gap-2 rounded-xl border border-moss-100 bg-moss-50 px-3.5 py-2.5 text-[12px] leading-5 text-moss-700"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {notice}
            </p>
          ) : null}

          <div className="auth-methods mt-6" role="group" aria-label="登录方式">
            <button
              type="button"
              aria-pressed={method === "code"}
              onClick={() => setMethod("code")}
              className="auth-method"
            >
              <KeyRound className="h-3.5 w-3.5" />
              验证码登录
            </button>
            <button
              type="button"
              aria-pressed={method === "password"}
              onClick={() => setMethod("password")}
              className="auth-method"
            >
              <Lock className="h-3.5 w-3.5" />
              密码登录
            </button>
          </div>

          <div className="mt-5">
            {method === "code" ? (
              <LoginForm onLoggedIn={onLoggedIn} autoFocus={autoFocus} />
            ) : (
              <PasswordLoginForm
                onLoggedIn={onLoggedIn}
                onUseCode={() => setMethod("code")}
                autoFocus={autoFocus}
                defaultEmail={registeredEmail ?? undefined}
              />
            )}
          </div>

          <p className="mt-5 text-center text-[12px] leading-5 text-ink-soft">
            还没有账号？
            <button
              type="button"
              onClick={() => switchTab("register")}
              className="ml-1 font-medium text-brand-700 transition hover:text-brand-800"
            >
              立即注册
            </button>
          </p>
        </>
      ) : (
        <>
          <div className="mt-6">
            <RegisterForm onRegistered={handleRegistered} autoFocus={autoFocus} />
          </div>
          <p className="mt-5 text-center text-[12px] leading-5 text-ink-soft">
            已有账号？
            <button
              type="button"
              onClick={() => switchTab("login")}
              className="ml-1 font-medium text-brand-700 transition hover:text-brand-800"
            >
              直接登录
            </button>
          </p>
        </>
      )}
    </div>
  );
}

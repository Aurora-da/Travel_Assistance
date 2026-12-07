import { useState } from "react";
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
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
 * 登录卡片的内容区：在「登录 / 注册」之间切换，
 * 登录内部再细分「验证码登录 / 密码登录」两种方式。
 */
export function AuthPanel({ tab, onTabChange, onLoggedIn, autoFocus = false }: AuthPanelProps) {
  const [method, setMethod] = useState<LoginMethod>("code");
  const isLogin = tab === "login";

  return (
    <div>
      <div className="auth-tabs" role="tablist" aria-label="登录或注册">
        <button
          type="button"
          role="tab"
          id="auth-tab-login"
          aria-selected={isLogin}
          aria-controls="auth-panel"
          onClick={() => onTabChange("login")}
          className="auth-tab"
        >
          登录
        </button>
        <button
          type="button"
          role="tab"
          id="auth-tab-register"
          aria-selected={!isLogin}
          aria-controls="auth-panel"
          onClick={() => onTabChange("register")}
          className="auth-tab"
        >
          注册
        </button>
      </div>

      <div
        id="auth-panel"
        role="tabpanel"
        aria-labelledby={isLogin ? "auth-tab-login" : "auth-tab-register"}
        className="mt-6"
      >
        <p className="eyebrow flex items-center gap-1.5">
          <ShieldCheck className="h-3 w-3" />
          {isLogin ? "安全登录" : "安全注册"}
        </p>
        <h2 id="login-heading" className="mt-2 font-display text-[28px] leading-tight tracking-tight text-ink">
          {isLogin ? "登录随行" : "创建账号"}
        </h2>
        <p className="mt-2 text-[13px] leading-6 text-ink-muted">
          {isLogin
            ? "用验证码或密码登录，继续编辑你的行程；登录后可在其他设备接着走。"
            : "验证邮箱后设置密码，行程会自动同步到账号，换台设备也能继续。"}
        </p>

        {isLogin ? (
          <>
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
                />
              )}
            </div>

            <p className="mt-5 text-center text-[12px] leading-5 text-ink-soft">
              还没有账号？
              <button
                type="button"
                onClick={() => onTabChange("register")}
                className="ml-1 font-medium text-brand-700 transition hover:text-brand-800"
              >
                立即注册
              </button>
            </p>
          </>
        ) : (
          <>
            <div className="mt-6">
              <RegisterForm onRegistered={onLoggedIn} autoFocus={autoFocus} />
            </div>
            <p className="mt-5 text-center text-[12px] leading-5 text-ink-soft">
              已有账号？
              <button
                type="button"
                onClick={() => onTabChange("login")}
                className="ml-1 font-medium text-brand-700 transition hover:text-brand-800"
              >
                直接登录
              </button>
            </p>
          </>
        )}
      </div>
    </div>
  );
}

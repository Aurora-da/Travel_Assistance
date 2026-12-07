import { useState, type FormEvent } from "react";
import { Check, Eye, EyeOff, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { changePassword } from "../../api/client";

interface PasswordSecurityPanelProps {
  /** 账号是否已设置密码。为 false 时展示「设置密码」。 */
  hasPassword: boolean;
  /** 密码保存成功后通知外层更新账号状态。 */
  onPasswordChanged: () => void;
}

/** 账号安全面板，用于修改或首次设置登录密码。 */
export function PasswordSecurityPanel({
  hasPassword,
  onPasswordChanged,
}: PasswordSecurityPanelProps) {
  const [editing, setEditing] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  /** 清空密码表单和错误状态。 */
  const resetForm = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowPasswords(false);
    setError(null);
  };

  /** 展开密码编辑表单。 */
  const openEditor = () => {
    resetForm();
    setSuccess(null);
    setEditing(true);
  };

  /** 收起密码编辑表单。 */
  const closeEditor = () => {
    resetForm();
    setEditing(false);
  };

  /** 校验并提交新密码。 */
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError("新密码至少需要 8 位");
      return;
    }
    if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError("新密码需同时包含字母和数字");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("两次输入的新密码不一致");
      return;
    }
    if (hasPassword && !currentPassword) {
      setError("请输入当前密码");
      return;
    }

    setBusy(true);
    try {
      await changePassword(
        newPassword,
        hasPassword ? currentPassword : undefined,
      );
      setSuccess(
        hasPassword ? "密码已更新" : "密码已设置，之后可使用邮箱和密码登录",
      );
      resetForm();
      setEditing(false);
      onPasswordChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "密码保存失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const inputType = showPasswords ? "text" : "password";

  return (
    <div>
      <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-white/35">
        登录密码
      </h3>

      <div className="mt-2 rounded-2xl border border-white/[0.08] bg-white/[0.035] px-4 py-4">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-400/25 bg-brand-500/10 text-brand-200">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium text-white">
              {hasPassword ? "已设置账号密码" : "当前使用验证码登录"}
            </p>
            <p className="mt-1 text-[11px] leading-5 text-white/40">
              {hasPassword
                ? "可以使用邮箱和密码登录，也可以继续使用邮箱验证码。"
                : "设置密码后，即可使用邮箱和密码快速登录。"}
            </p>
          </div>
          {!editing && (
            <button
              type="button"
              onClick={openEditor}
              className="shrink-0 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-[11.5px] text-white/75 transition hover:bg-white/[0.08] hover:text-white"
            >
              {hasPassword ? "修改密码" : "设置密码"}
            </button>
          )}
        </div>

        {success && (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/[0.08] px-3 py-2 text-[11.5px] text-emerald-300"
          >
            <Check className="h-3.5 w-3.5" />
            {success}
          </p>
        )}

        {editing && (
          <form
            onSubmit={(event) => void handleSubmit(event)}
            className="mt-4 border-t border-white/[0.07] pt-4"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="flex items-center gap-2 text-[11.5px] text-white/55">
                <KeyRound className="h-3.5 w-3.5 text-white/35" />
                {hasPassword ? "验证当前密码后设置新密码" : "为当前账号设置登录密码"}
              </p>
              <button
                type="button"
                aria-label={showPasswords ? "隐藏密码" : "显示密码"}
                onClick={() => setShowPasswords((value) => !value)}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[10.5px] text-white/40 transition hover:bg-white/[0.06] hover:text-white/70"
              >
                {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {showPasswords ? "隐藏" : "显示"}
              </button>
            </div>

            <div className="space-y-2.5">
              {hasPassword && (
                <label className="block">
                  <span className="mb-1 block text-[10.5px] text-white/40">当前密码</span>
                  <input
                    type={inputType}
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                    className="h-10 w-full rounded-xl border border-white/[0.08] bg-black/20 px-3 text-[12px] text-white outline-none transition placeholder:text-white/25 focus:border-brand-400/40"
                  />
                </label>
              )}
              <label className="block">
                <span className="mb-1 block text-[10.5px] text-white/40">新密码</span>
                <input
                  type={inputType}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="至少 8 位，包含字母和数字"
                  className="h-10 w-full rounded-xl border border-white/[0.08] bg-black/20 px-3 text-[12px] text-white outline-none transition placeholder:text-white/25 focus:border-brand-400/40"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10.5px] text-white/40">确认新密码</span>
                <input
                  type={inputType}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="h-10 w-full rounded-xl border border-white/[0.08] bg-black/20 px-3 text-[12px] text-white outline-none transition placeholder:text-white/25 focus:border-brand-400/40"
                />
              </label>
            </div>

            {error && (
              <p role="alert" className="mt-3 rounded-xl border border-rose-400/20 bg-rose-500/[0.08] px-3 py-2 text-[11.5px] text-rose-300">
                {error}
              </p>
            )}

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeEditor}
                disabled={busy}
                className="rounded-xl px-3 py-2 text-[11.5px] text-white/45 transition hover:bg-white/[0.06] hover:text-white/75 disabled:opacity-50"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex min-w-[92px] items-center justify-center gap-2 rounded-xl bg-brand-500 px-4 py-2 text-[11.5px] font-medium text-white transition hover:bg-brand-400 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {busy ? "保存中…" : hasPassword ? "确认修改" : "确认设置"}
              </button>
            </div>
          </form>
        )}
      </div>

      <p className="mt-3 px-1 text-[10.5px] leading-5 text-white/30">
        密码仅用于登录验证，系统不会以明文形式保存。
      </p>
    </div>
  );
}

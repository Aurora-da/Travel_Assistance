import { useEffect, useId, useState, type FormEvent } from "react";
import { Loader2, PencilLine, Plus, X } from "lucide-react";

type TripNameDialogMode = "create" | "rename";

interface TripNameDialogProps {
  open: boolean;
  mode: TripNameDialogMode;
  initialTitle?: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (title: string) => void;
}

const COPY: Record<TripNameDialogMode, {
  eyebrow: string;
  heading: string;
  description: string;
  confirmLabel: string;
}> = {
  create: {
    eyebrow: "新的旅程",
    heading: "新建行程",
    description: "给这次旅行起一个名字，之后也可以在行程库里修改。",
    confirmLabel: "创建行程",
  },
  rename: {
    eyebrow: "行程名称",
    heading: "重命名行程",
    description: "修改后会同步显示在行程库和行程页面。",
    confirmLabel: "保存名称",
  },
};

/** 行程命名弹窗，用于新建行程和重命名行程。 */
export function TripNameDialog({
  open,
  mode,
  initialTitle = "",
  busy = false,
  error,
  onClose,
  onConfirm,
}: TripNameDialogProps) {
  const titleId = useId();
  const [title, setTitle] = useState(initialTitle);
  const copy = COPY[mode];
  const cleaned = title.trim();

  useEffect(() => {
    if (open) setTitle(initialTitle);
  }, [open, initialTitle]);

  useEffect(() => {
    if (!open) return;
    /** 处理回车提交和 Escape 关闭。 */
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  /** 校验名称并提交。 */
  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!busy && cleaned) onConfirm(cleaned);
  }

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end justify-center bg-scrim/40 backdrop-blur-[2px] sm:items-center sm:p-4 print:hidden"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={handleSubmit}
        className="animate-rise w-full max-w-md rounded-t-2xl border border-line bg-surface p-5 shadow-pop sm:rounded-2xl sm:p-6"
      >
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow flex items-center gap-1.5 text-clay-600">
              {mode === "create" ? <Plus className="h-3 w-3" /> : <PencilLine className="h-3 w-3" />}
              {copy.eyebrow}
            </p>
            <h2 id={titleId} className="mt-1 font-display text-[22px] tracking-tight text-ink">
              {copy.heading}
            </h2>
            <p className="mt-1.5 text-[12px] leading-5 text-ink-muted">{copy.description}</p>
          </div>
          <button
            type="button"
            aria-label={`关闭${copy.heading}`}
            onClick={onClose}
            disabled={busy}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <label className="mt-5 block">
          <span className="text-[12px] font-medium text-ink">行程名称</span>
          <input
            type="text"
            aria-label="行程名称"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={busy}
            autoFocus
            required
            maxLength={200}
            placeholder="例如：成都亲子周末"
            className="mt-2 min-h-[44px] w-full rounded-xl border border-line bg-paper/60 px-3 text-[14px] text-ink outline-none transition placeholder:text-ink-soft/70 focus:border-brand-300 focus:bg-surface focus:ring-4 focus:ring-brand-100 disabled:opacity-60"
          />
          <span className="mt-1.5 block text-right text-[10.5px] tabular-nums text-ink-soft">
            {title.length}/200
          </span>
        </label>

        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-clay-50 px-3 py-2 text-[12px] text-clay-700">
            {error}
          </p>
        )}

        <footer className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="btn btn-quiet min-h-[44px] flex-1">
            取消
          </button>
          <button type="submit" disabled={busy || !cleaned} className="btn btn-primary min-h-[44px] flex-1">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === "create" ? <Plus className="h-4 w-4" /> : <PencilLine className="h-4 w-4" />}
            {copy.confirmLabel}
          </button>
        </footer>
      </form>
    </div>
  );
}

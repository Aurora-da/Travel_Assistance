import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { BellRing } from "lucide-react";
import { getTripReminder, putTripReminder } from "../api";
import type { TripReminder } from "../types";

interface Props {
  tripId: string;
  ready: boolean;
  appearance?: "light" | "dark";
}

function statusLine(reminder: TripReminder): string {
  const last = reminder.recent_deliveries[0];
  if (!last) return "还没有发送过提醒邮件。";
  const label = last.kind === "pre_trip" ? "行前提醒" : "当日提醒";
  if (last.status === "sent") return `最近一封：${label}已发送。`;
  if (last.status === "skipped") return `最近一封：${label}未发送（${last.error ?? "已跳过"}）。`;
  if (last.status === "failed") return `最近一封：${label}发送失败（${last.error ?? "未知原因"}）。`;
  return `最近一封：${label}正在发送。`;
}

export function ReminderToggle({ tripId, ready, appearance = "light" }: Props) {
  const dark = appearance === "dark";
  const queryClient = useQueryClient();
  const key = ["trip", tripId, "reminder"];

  const reminderQuery = useQuery({
    queryKey: key,
    queryFn: () => getTripReminder(tripId),
    staleTime: 30_000,
  });

  const mutation = useMutation({
    mutationFn: (enabled: boolean) =>
      putTripReminder(tripId, {
        enabled,
        daily_hour: reminderQuery.data?.daily_hour ?? 7,
        advance_days: reminderQuery.data?.advance_days ?? 3,
      }),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });

  const reminder = reminderQuery.data;
  const enabled = reminder?.enabled ?? false;
  const busy = mutation.isPending;

  return (
    <section
      className={clsx(
        "flex items-center justify-between gap-4 rounded-xl border px-4 py-3",
        dark ? "border-white/10 bg-white/[0.04]" : "border-line bg-paper/70",
      )}
    >
      <div className="min-w-0">
        <p
          className={clsx(
            "flex items-center gap-2 text-[13px] font-medium",
            dark ? "text-white" : "text-ink",
          )}
        >
          <BellRing className={clsx("h-4 w-4", dark ? "text-brand-300" : "text-brand-600")} />
          行前与每日提醒
        </p>
        <p className={clsx("mt-1 text-[12px] leading-relaxed", dark ? "text-white/45" : "text-ink-muted")}>
          {!ready
            ? "生成行程后可以开启邮件提醒。"
            : reminder
              ? `出发前 ${reminder.advance_days} 天与行程期间每天 ${String(reminder.daily_hour).padStart(2, "0")}:00 发送到 ${
                  reminder.email ?? "登录邮箱"
                }。`
              : "加载提醒设置中…"}
        </p>
        {ready && reminder && (
          <p className={clsx("mt-1 text-[11px]", dark ? "text-white/30" : "text-ink-soft")}>{statusLine(reminder)}</p>
        )}
        {ready && reminder && enabled && !reminder.smtp_ready && (
          <p className={clsx("mt-1 text-[11px]", dark ? "text-amber-300/80" : "text-clay-700")}>
            邮件服务尚未配置，开启后会记录为“已跳过”，配置 SMTP 后即可正常发送。
          </p>
        )}
        {mutation.isError && (
          <p className={clsx("mt-1 text-[11px]", dark ? "text-rose-300" : "text-clay-700")}>
            {(mutation.error as Error)?.message ?? "保存失败，请稍后重试"}
          </p>
        )}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="行前与每日提醒"
        disabled={!ready || busy || reminderQuery.isLoading}
        onClick={() => mutation.mutate(!enabled)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          enabled ? "bg-brand-600" : dark ? "bg-white/20" : "bg-line-strong"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
            enabled ? "translate-x-[22px]" : "translate-x-0.5"
          }`}
        />
      </button>
    </section>
  );
}

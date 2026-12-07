import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { BellRing } from "lucide-react";
import { getTripReminder, putTripReminder } from "../../api/client";
import type { TripReminder } from "../../types";

interface Props {
  tripId: string;
  ready: boolean;
  label?: string;
}

/** 生成提醒开关下方的状态说明文本。 */
function statusLine(reminder: TripReminder): string {
  const last = reminder.recent_deliveries[0];
  if (!last) return "还没有发送过提醒邮件。";
  const label = last.kind === "pre_trip" ? "行前提醒" : "当日提醒";
  if (last.status === "sent") return `最近一封：${label}已发送。`;
  if (last.status === "skipped") return `最近一封：${label}未发送（${last.error ?? "已跳过"}）。`;
  if (last.status === "failed") return `最近一封：${label}发送失败（${last.error ?? "未知原因"}）。`;
  return `最近一封：${label}正在发送。`;
}

/** 行前提醒开关，按行程保存提醒设置。 */
export function ReminderToggle({ tripId, ready, label = "邮件通知当天行程" }: Props) {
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
  const hint = !ready
    ? "生成行程后可以开启邮件提醒。"
    : reminder
      ? `出发前 ${reminder.advance_days} 天与行程期间每天 ${String(reminder.daily_hour).padStart(2, "0")}:00 发送到 ${reminder.email ?? "登录邮箱"}。${statusLine(reminder)}`
      : "加载提醒设置中…";

  return (
    <div className="w-full">
      <div
        className="flex min-h-[48px] w-full items-center gap-3 px-4 py-2"
        title={hint}
      >
        <BellRing className="h-4 w-4 shrink-0 text-white/40" />
        <span className="min-w-0 flex-1 truncate text-[12px] text-white/75">{label}</span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={label}
          disabled={!ready || busy || reminderQuery.isLoading}
          onClick={() => mutation.mutate(!enabled)}
          className={clsx(
            "relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50",
            enabled ? "bg-brand-600" : "bg-white/20",
          )}
        >
          <span
            className={clsx(
              "absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
              enabled ? "translate-x-[22px]" : "translate-x-0.5",
            )}
          />
        </button>
      </div>
      {ready && reminder && enabled && !reminder.smtp_ready && (
        <p className="border-t border-white/[0.06] px-4 py-2 text-[11px] text-amber-300/80">
          邮件服务尚未配置，开启后会记录为“已跳过”，配置 SMTP 后即可正常发送。
        </p>
      )}
      {mutation.isError && (
        <p role="alert" className="border-t border-white/[0.06] px-4 py-2 text-[11px] text-rose-300">
          {(mutation.error as Error)?.message ?? "保存失败，请稍后重试"}
        </p>
      )}
    </div>
  );
}

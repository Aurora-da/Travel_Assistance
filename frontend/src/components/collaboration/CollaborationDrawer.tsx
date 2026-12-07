import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  Clipboard,
  Link2,
  Loader2,
  RefreshCw,
  ShieldOff,
  UserMinus,
  Users,
  X,
} from "lucide-react";
import clsx from "clsx";
import type { CollaborationMember, TripSuggestion } from "../../types";
import {
  ApiError,
  cancelCollaboration,
  createCollaborationInvite,
  dismissTripSuggestion,
  getCollaborationTrip,
  removeCollaborationMember,
  streamAcceptSuggestion,
} from "../../api/client";
import { copyText } from "../../lib/clipboard";
import { describeSuggestion } from "../../lib/collaboration";
import { shortDate } from "../../lib/format";
import { ConfirmDialog } from "../ui/ConfirmDialog";

type ConfirmState =
  | { kind: "reset" }
  | { kind: "stop" }
  | { kind: "remove"; member: CollaborationMember };

interface CollaborationDrawerProps {
  open: boolean;
  tripId: string;
  tripTitle: string;
  onClose: () => void;
  onNotify: (message: string, type?: "success" | "error" | "info") => void;
  onTripUpdated: () => void;
}

/** 提取协作接口错误中的可读文本。 */
function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return [error.message, ...error.issues].filter(Boolean).join("；");
  }
  return error instanceof Error ? error.message : fallback;
}

const rowActionClass =
  "inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-line px-2.5 text-[11px] font-medium text-ink-muted transition hover:border-line-strong hover:text-ink disabled:opacity-50";

/** 行程协作抽屉，展示成员、邀请链接和待处理建议。 */
export function CollaborationDrawer({
  open,
  tripId,
  tripTitle,
  onClose,
  onNotify,
  onTripUpdated,
}: CollaborationDrawerProps) {
  const queryClient = useQueryClient();
  const detailQuery = useQuery({
    queryKey: ["collaboration-trip", tripId],
    queryFn: () => getCollaborationTrip(tripId),
    enabled: open,
    retry: 0,
  });

  const [inviteBusy, setInviteBusy] = useState(false);
  const [copying, setCopying] = useState(false);
  const [acceptingId, setAcceptingId] = useState<number | null>(null);
  const [dismissingId, setDismissingId] = useState<number | null>(null);
  const [acceptStatus, setAcceptStatus] = useState("");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  if (!open) return null;

  const detail = detailQuery.data;
  const pending = (detail?.suggestions ?? []).filter(
    (suggestion) => suggestion.status === "pending",
  );

  /** 刷新协作详情、邀请信息和参与行程列表。 */
  function refreshAll() {
    void detailQuery.refetch();
    void queryClient.invalidateQueries({ queryKey: ["collaboration-trips"] });
  }

  /** 创建或重置协作邀请链接。 */
  async function createInvite(reset: boolean) {
    if (inviteBusy) return;
    setInviteBusy(true);
    try {
      await createCollaborationInvite(tripId, reset);
      refreshAll();
      onNotify(reset ? "邀请链接已重置，旧链接已失效" : "邀请链接已生成");
    } catch (error) {
      onNotify(errorText(error, "生成邀请链接失败，请稍后重试"), "error");
    } finally {
      setInviteBusy(false);
    }
  }

  /** 复制邀请链接到剪贴板。 */
  async function copyInvite() {
    if (!detail?.invite_url || copying) return;
    setCopying(true);
    try {
      await copyText(detail.invite_url);
      onNotify("邀请链接已复制");
    } catch {
      onNotify("复制失败，请手动选择链接", "error");
    } finally {
      setCopying(false);
    }
  }

  /** 采纳一条协作建议并接收流式处理进度。 */
  async function accept(suggestion: TripSuggestion) {
    if (acceptingId !== null || dismissingId !== null) return;
    setAcceptingId(suggestion.id);
    setAcceptStatus("正在读取同行人的建议...");
    let failure: string | null = null;
    try {
      await streamAcceptSuggestion(tripId, suggestion.id, (event) => {
        if (event.event === "status") {
          const text = String(event.data.text ?? "");
          if (text) setAcceptStatus(text);
        }
        if (event.event === "error") {
          failure = String(event.data.message ?? "采纳建议失败，请稍后重试");
        }
      });
    } catch (error) {
      failure = errorText(error, "采纳建议失败，请稍后重试");
    } finally {
      setAcceptingId(null);
      setAcceptStatus("");
    }
    if (failure) {
      onNotify(String(failure), "error");
      refreshAll();
      return;
    }
    onNotify("已采纳建议，行程已更新");
    refreshAll();
    onTripUpdated();
  }

  /** 忽略一条协作建议。 */
  async function dismiss(suggestion: TripSuggestion) {
    if (acceptingId !== null || dismissingId !== null) return;
    setDismissingId(suggestion.id);
    try {
      await dismissTripSuggestion(tripId, suggestion.id);
      onNotify("已忽略这条建议");
      refreshAll();
    } catch (error) {
      onNotify(errorText(error, "忽略建议失败，请稍后重试"), "error");
    } finally {
      setDismissingId(null);
    }
  }

  /** 执行已经二次确认的协作操作。 */
  async function runConfirmed() {
    if (!confirm || confirmBusy) return;
    setConfirmBusy(true);
    try {
      if (confirm.kind === "reset") {
        await createCollaborationInvite(tripId, true);
        onNotify("邀请链接已重置，旧链接已失效");
      } else if (confirm.kind === "stop") {
        await cancelCollaboration(tripId);
        onNotify("已停止同行协作");
      } else {
        await removeCollaborationMember(tripId, confirm.member.user_id);
        onNotify(`已移除 ${confirm.member.email}`);
      }
      setConfirm(null);
      refreshAll();
    } catch (error) {
      onNotify(errorText(error, "操作失败，请稍后重试"), "error");
    } finally {
      setConfirmBusy(false);
    }
  }

  const confirmContent =
    confirm?.kind === "reset"
      ? {
          title: "重置邀请链接？",
          description: "旧链接会立即失效，已经加入的同行人不受影响。",
          confirmLabel: "重置链接",
          tone: "default" as const,
        }
      : confirm?.kind === "stop"
        ? {
            title: "停止同行协作？",
            description: "邀请链接会失效，所有同行人将被移出，待处理的建议会被关闭。行程本身不会删除。",
            confirmLabel: "停止协作",
            tone: "danger" as const,
          }
        : confirm?.kind === "remove"
          ? {
              title: `移除同行人「${confirm.member.email}」？`,
              description: "对方将无法再查看这份行程，其待处理的建议会被关闭。",
              confirmLabel: "移除",
              tone: "danger" as const,
            }
          : null;

  return (
    <>
      <div
        className="fixed inset-0 z-[70] flex justify-end bg-scrim/35 backdrop-blur-[2px] print:hidden"
        role="presentation"
        onClick={onClose}
      >
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="同行协作"
          onClick={(event) => event.stopPropagation()}
          className="animate-rise flex h-full w-full max-w-[440px] flex-col border-l border-line bg-surface shadow-pop"
        >
          <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <p className="eyebrow flex items-center gap-1.5 text-clay-600">
                <Users className="h-3 w-3" /> 同行协作
              </p>
              <h2 className="mt-1 truncate font-display text-[22px] tracking-tight text-ink">
                一起看看这趟旅行
              </h2>
              <p className="mt-1 truncate text-[11px] text-ink-soft">{tripTitle}</p>
            </div>
            <button
              type="button"
              aria-label="关闭同行协作"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {detailQuery.isLoading && (
              <div className="flex items-center justify-center gap-2 py-12 text-[12px] text-ink-soft">
                <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在读取协作信息...
              </div>
            )}

            {detailQuery.isError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[12px] text-rose-700">
                {detailQuery.error instanceof Error ? detailQuery.error.message : "协作信息加载失败"}
                <button
                  type="button"
                  onClick={() => void detailQuery.refetch()}
                  className="btn btn-secondary mt-2 min-h-[34px] w-full text-[11.5px]"
                >
                  重新加载
                </button>
              </div>
            )}

            {detail && detail.role !== "owner" && (
              <div className="rounded-xl border border-line bg-paper/60 px-4 py-3 text-[12px] leading-5 text-ink-muted">
                你是这次行程的同行人，可以只读查看并提交建议。邀请和管理成员由「{detail.owner_email}」负责。
              </div>
            )}

            {detail && detail.role === "owner" && (
              <>
                <section aria-label="邀请同行人" className="rounded-2xl border border-line bg-paper/50 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-ink">邀请同行人</h3>
                    <span className="text-[10.5px] tabular-nums text-ink-soft">
                      已加入 {detail.members.length}/10
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-5 text-ink-muted">
                    链接获得者可只读查看行程并提交建议，不能直接修改行程。对方需要登录后打开链接。
                  </p>

                  {detail.invite_url ? (
                    <>
                      <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-surface p-1.5">
                        <input
                          readOnly
                          aria-label="同行邀请链接"
                          value={detail.invite_url}
                          onFocus={(event) => event.target.select()}
                          className="min-w-0 flex-1 bg-transparent px-2 text-[11.5px] text-ink-muted outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void copyInvite()}
                          disabled={copying}
                          className="btn btn-primary h-9 min-h-0 shrink-0 px-3 text-[11.5px]"
                        >
                          {copying ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Clipboard className="h-3.5 w-3.5" />
                          )}
                          复制
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setConfirm({ kind: "reset" })}
                        disabled={inviteBusy}
                        className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-ink-soft transition hover:text-ink disabled:opacity-50"
                      >
                        <RefreshCw className="h-3 w-3" /> 重置链接
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void createInvite(false)}
                      disabled={inviteBusy}
                      className="btn btn-primary mt-3 min-h-[38px] w-full text-[12px]"
                    >
                      {inviteBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                      生成邀请链接
                    </button>
                  )}
                </section>

                <section aria-label="同行成员">
                  <h3 className="text-[13px] font-semibold text-ink">
                    同行成员 <span className="text-[10.5px] font-normal text-ink-soft">{detail.members.length}</span>
                  </h3>
                  {detail.members.length === 0 ? (
                    <p className="mt-2 rounded-xl border border-dashed border-line-strong bg-paper/40 px-3.5 py-3 text-[11.5px] text-ink-muted">
                      还没有同行人加入。把上面的链接发给朋友吧。
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {detail.members.map((member) => (
                        <li
                          key={member.user_id}
                          className="flex items-center gap-2.5 rounded-xl border border-line bg-paper/40 px-3 py-2.5"
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-paper">
                            {member.email.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[12px] font-medium text-ink">{member.email}</p>
                            <p className="text-[10px] text-ink-soft">
                              加入于 {shortDate(member.joined_at.slice(0, 10))}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label={`移除同行人：${member.email}`}
                            onClick={() => setConfirm({ kind: "remove", member })}
                            className={clsx(rowActionClass, "hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700")}
                          >
                            <UserMinus className="h-3 w-3" /> 移除
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-label="待处理建议">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-ink">待处理建议</h3>
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                      {pending.length}
                    </span>
                  </div>
                  {pending.length === 0 ? (
                    <p className="mt-2 rounded-xl border border-dashed border-line-strong bg-paper/40 px-3.5 py-3 text-[11.5px] text-ink-muted">
                      暂无待处理建议。同行人提交后会出现在这里。
                    </p>
                  ) : (
                    <ul className="mt-2 space-y-2">
                      {pending.map((suggestion) => (
                        <li key={suggestion.id} className="rounded-xl border border-line bg-paper/40 p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="min-w-0 truncate text-[11px] font-medium text-ink">
                              {suggestion.author_email}
                            </p>
                            <span className="rounded-full bg-surface px-2 py-0.5 text-[9.5px] text-ink-soft">
                              {describeSuggestion(suggestion)}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[12px] leading-5 text-ink">{suggestion.body}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              aria-label={`采纳建议：${suggestion.body}`}
                              onClick={() => void accept(suggestion)}
                              disabled={acceptingId !== null || dismissingId !== null}
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-ink px-2.5 text-[11px] font-medium text-paper transition hover:bg-ink/90 disabled:opacity-50"
                            >
                              {acceptingId === suggestion.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Check className="h-3 w-3" />
                              )}
                              采纳
                            </button>
                            <button
                              type="button"
                              aria-label={`忽略建议：${suggestion.body}`}
                              onClick={() => void dismiss(suggestion)}
                              disabled={acceptingId !== null || dismissingId !== null}
                              className={rowActionClass}
                            >
                              {dismissingId === suggestion.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Ban className="h-3 w-3" />
                              )}
                              忽略
                            </button>
                          </div>
                          {acceptingId === suggestion.id && acceptStatus && (
                            <p role="status" className="mt-2 text-[10.5px] text-brand-700">
                              {acceptStatus}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <button
                  type="button"
                  onClick={() => setConfirm({ kind: "stop" })}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-rose-100 px-3.5 text-[12px] font-medium text-rose-700 transition hover:bg-rose-50"
                >
                  <ShieldOff className="h-3.5 w-3.5" /> 停止同行协作
                </button>
              </>
            )}
          </div>
        </aside>
      </div>

      {confirmContent && (
        <ConfirmDialog
          open
          title={confirmContent.title}
          description={confirmContent.description}
          confirmLabel={confirmContent.confirmLabel}
          tone={confirmContent.tone}
          busy={confirmBusy}
          onClose={() => {
            if (!confirmBusy) setConfirm(null);
          }}
          onConfirm={() => void runConfirmed()}
        />
      )}
    </>
  );
}

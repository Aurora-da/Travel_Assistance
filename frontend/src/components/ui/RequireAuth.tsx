import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldAlert } from "lucide-react";
import { getMe } from "../../api/client";
import { BrandMark } from "./BrandMark";

function AuthBootScreen({ error, onRetry }: { error?: string | null; onRetry: () => void }) {
  return (
    <div className="hero-grid relative flex min-h-[100dvh] items-center justify-center overflow-hidden px-4">
      <div className="relative w-full max-w-sm rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
        <BrandMark className="mx-auto h-12 w-12" />
        <h1 className="mt-4 font-display text-[24px] tracking-tight text-ink">随行旅行助手</h1>
        {error ? (
          <>
            <p className="mt-2 flex items-start justify-center gap-2 text-[13px] leading-relaxed text-rose-700">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </p>
            <button type="button" onClick={onRetry} className="btn btn-primary mt-5 w-full">
              重新验证登录状态
            </button>
          </>
        ) : (
          <p className="mt-2 flex items-center justify-center gap-2 text-[13px] text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            正在验证登录状态...
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The workspace and Agent are account-only. Public share reading is mounted
 * outside this guard so links remain viewable without signing in.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: getMe,
    retry: 1,
  });

  if (meQuery.isPending) {
    return <AuthBootScreen onRetry={() => void meQuery.refetch()} />;
  }
  if (meQuery.isError) {
    return (
      <AuthBootScreen
        error={meQuery.error instanceof Error ? meQuery.error.message : "无法验证登录状态"}
        onRetry={() => void meQuery.refetch()}
      />
    );
  }
  if (!meQuery.data?.user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  return <>{children}</>;
}

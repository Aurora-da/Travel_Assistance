import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarPlus, Copy, Download, Loader2, Lock, TriangleAlert } from "lucide-react";
import { ApiError, copySharedTrip, getConfig, getMe, getSharedTrip, icsUrl, pdfUrl } from "../api/client";
import { ItineraryPanel } from "../components/itinerary/ItineraryPanel";
import { PrintableItinerary } from "../components/itinerary/PrintableItinerary";
import { BrandMark } from "../components/ui/BrandMark";
import { shortDate } from "../lib/format";
import { TRIP_STORAGE_KEY } from "../lib/storage";

/** 公开分享页，展示行程并支持复制、下载和打印。 */
export function SharePage() {
  const { token = "" } = useParams();
  const shareQuery = useQuery({
    queryKey: ["share", token],
    queryFn: () => getSharedTrip(token),
    enabled: Boolean(token),
    retry: 0,
  });
  const configQuery = useQuery({ queryKey: ["config"], queryFn: getConfig, retry: 0 });
  const meQuery = useQuery({ queryKey: ["me"], queryFn: getMe, retry: 0 });
  const navigate = useNavigate();
  const [copying, setCopying] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  if (shareQuery.isLoading) {
    return (
      <div className="hero-grid flex min-h-[100dvh] items-center justify-center px-4">
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-4 shadow-card">
          <BrandMark className="h-7 w-7" />
          <span className="flex items-center gap-2 text-[13px] text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在打开分享行程...
          </span>
        </div>
      </div>
    );
  }

  if (shareQuery.isError || !shareQuery.data) {
    return (
      <div className="hero-grid flex min-h-[100dvh] items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-clay-50">
            <TriangleAlert className="h-5 w-5 text-clay-600" />
          </span>
          <h1 className="mt-4 font-display text-[24px] tracking-tight text-ink">分享链接不可用</h1>
          <p className="mt-2 text-[13px] leading-6 text-ink-muted">
            链接可能不存在或已超过 90 天有效期。可以请分享者重新生成链接。
          </p>
          <Link to="/" className="btn btn-primary mt-5 w-full">
            <BrandMark className="h-4 w-4" /> 创建我的行程
          </Link>
        </div>
      </div>
    );
  }

  const share = shareQuery.data;
  const plan = share.itinerary;

  /** 跳转到登录页。 */
  function goToLogin() {
    navigate(`/login?next=${encodeURIComponent(`/s/${token}`)}`);
  }

  /** 复制分享行程的文本内容。 */
  async function handleCopy() {
    if (copying) return;
    if (!meQuery.data?.user) {
      goToLogin();
      return;
    }
    setCopying(true);
    setCopyError(null);
    try {
      const created = await copySharedTrip(token);
      try {
        localStorage.setItem(TRIP_STORAGE_KEY, created.id);
      } catch {
        setCopyError("浏览器存储不可用，无法保存副本，请检查隐私模式设置。");
        setCopying(false);
        return;
      }
      navigate("/");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setCopying(false);
        goToLogin();
        return;
      }
      setCopyError(error instanceof Error ? error.message : "复制失败，请稍后再试");
      setCopying(false);
    }
  }

  return (
    <div className="min-h-[100dvh]">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-4 sm:px-5">
          <Link to="/" className="flex items-center gap-2.5 rounded-lg" aria-label="随行旅行助手首页">
            <BrandMark className="h-9 w-9" />
            <span className="min-w-0">
              <span className="block font-display text-[19px] leading-none tracking-tight text-ink">随行</span>
              <span className="mt-1 flex items-center gap-1 text-[10px] text-ink-soft">
                <Lock className="h-2.5 w-2.5" /> 只读分享
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/" className="btn btn-quiet hidden min-h-[40px] px-2.5 text-[12px] sm:inline-flex">
              <ArrowLeft className="h-3.5 w-3.5" /> 创建我的行程
            </Link>
            {plan && (
              <a
                href={icsUrl(token)}
                aria-label="导出日历"
                className="btn btn-secondary min-h-[40px] px-3 text-[12px]"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">导出日历</span>
              </a>
            )}
            {plan && configQuery.data?.pdf_enabled !== false && (
              <a href={pdfUrl(token)} className="btn btn-primary min-h-[40px] px-3.5 text-[12px]">
                <Download className="h-3.5 w-3.5" /> 下载 PDF
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="no-print mx-auto max-w-[1200px] px-3 py-4 sm:px-5 sm:py-5">
        {plan ? (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-[11px] text-ink-muted">
              <span className="tabular-nums">
                由随行用户分享 · 更新于 {shortDate(share.updated_at.slice(0, 10))} · 版本 {share.version}
              </span>
              <span className="chip border-brand-200 bg-brand-50 text-brand-700">
                <Lock className="h-3 w-3" /> 只读，无法编辑
              </span>
            </div>
            <div className="mb-3 flex flex-col gap-2.5 rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-display text-[14px] text-ink">想改成自己的版本？</p>
                <p className="mt-0.5 text-[11.5px] leading-5 text-ink-muted">
                  复制这份行程为起点，随时对话修改，不影响分享者。
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                disabled={copying}
                className="btn btn-primary min-h-[44px] shrink-0 px-4 text-[13px]"
              >
                {copying ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                以此为起点
              </button>
            </div>
            {copyError && (
              <p role="alert" className="mb-3 rounded-lg bg-clay-50 px-3 py-2 text-[12px] text-clay-700">
                {copyError}
              </p>
            )}
            <ItineraryPanel
              title={share.title}
              plan={plan}
              editable={false}
              amapKey={configQuery.data?.amap_js_key}
              securityCode={configQuery.data?.amap_security_code}
            />
          </>
        ) : (
          <div className="rounded-2xl border border-line bg-surface p-10 text-center text-sm text-ink-muted shadow-card">
            这个行程还没有可展示的内容。
          </div>
        )}
      </main>

      {plan && (
        <div className="hidden print:block">
          <PrintableItinerary plan={plan} title={share.title} />
        </div>
      )}
    </div>
  );
}

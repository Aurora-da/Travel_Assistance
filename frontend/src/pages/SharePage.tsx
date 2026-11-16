import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Compass, Download, Loader2, Lock, TriangleAlert } from "lucide-react";
import { getConfig, getSharedTrip, pdfUrl } from "../api";
import { ItineraryPanel } from "../components/ItineraryPanel";
import { PrintableItinerary } from "../components/PrintableItinerary";
import { shortDate } from "../lib/format";

export function SharePage() {
  const { token = "" } = useParams();
  const shareQuery = useQuery({
    queryKey: ["share", token],
    queryFn: () => getSharedTrip(token),
    enabled: Boolean(token),
    retry: 0,
  });
  const configQuery = useQuery({ queryKey: ["config"], queryFn: getConfig, retry: 0 });

  if (shareQuery.isLoading) {
    return (
      <div className="hero-grid flex min-h-screen items-center justify-center px-4">
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-500 shadow-card">
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> 正在打开分享行程...
        </div>
      </div>
    );
  }

  if (shareQuery.isError || !shareQuery.data) {
    return (
      <div className="hero-grid flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-card">
          <TriangleAlert className="mx-auto h-8 w-8 text-amber-500" />
          <h1 className="mt-3 text-lg font-semibold text-slate-900">分享链接不可用</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            链接可能不存在或已超过 90 天有效期。可以请分享者重新生成链接。
          </p>
          <Link to="/" className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800">
            <Compass className="h-4 w-4" /> 创建我的行程
          </Link>
        </div>
      </div>
    );
  }

  const share = shareQuery.data;
  const plan = share.itinerary;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="no-print sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-[64px] max-w-[1200px] items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-700 text-white">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">随行 · 旅行助手</p>
              <p className="flex items-center gap-1 text-[10px] text-slate-400">
                <Lock className="h-2.5 w-2.5" /> 只读分享
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/" className="hidden items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-100 sm:inline-flex">
              <ArrowLeft className="h-3 w-3" /> 创建我的行程
            </Link>
            {plan && configQuery.data?.pdf_enabled !== false && (
              <a
                href={pdfUrl(token)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-800"
              >
                <Download className="h-3.5 w-3.5" /> 下载 PDF
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="no-print mx-auto max-w-[1200px] px-3 py-4 sm:px-5">
        {plan ? (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-500">
              <span>
                由随行用户分享 · 更新于 {shortDate(share.updated_at.slice(0, 10))} · 版本 {share.version}
              </span>
              <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] text-emerald-700">只读，无法编辑</span>
            </div>
            <ItineraryPanel
              plan={plan}
              editable={false}
              amapKey={configQuery.data?.amap_js_key}
              securityCode={configQuery.data?.amap_security_code}
            />
          </>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-card">
            这个行程还没有可展示的内容。
          </div>
        )}
      </main>

      {plan && (
        <div className="hidden print:block">
          <PrintableItinerary plan={plan} />
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from "react";
import { Loader2, MapPin, Search, X } from "lucide-react";
import type { PoiCandidate } from "../../types";

interface Props {
  open: boolean;
  title: string;
  loading: boolean;
  candidates: PoiCandidate[];
  error: string | null;
  defaultQuery: string;
  onClose: () => void;
  onSearch: (query: string) => void;
  onSelect: (candidate: PoiCandidate) => void;
}

/** 地点候选抽屉，展示搜索结果并允许替换当前行程项。 */
export function CandidateDrawer({
  open,
  title,
  loading,
  candidates,
  error,
  defaultQuery,
  onClose,
  onSearch,
  onSelect,
}: Props) {
  const [query, setQuery] = useState(defaultQuery);

  useEffect(() => {
    if (open) setQuery(defaultQuery);
  }, [defaultQuery, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end print:hidden" role="dialog" aria-modal="true" aria-label="替换地点">
      <button type="button" aria-label="关闭" className="absolute inset-0 bg-scrim/35 backdrop-blur-[2px]" onClick={onClose} />
      <section className="animate-rise relative flex h-full w-full max-w-md flex-col border-l border-line bg-surface shadow-pop">
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="eyebrow text-clay-600">换一个地点</p>
            <h2 className="mt-1 truncate font-display text-[20px] leading-tight tracking-tight text-ink">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-ink-soft transition hover:bg-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <form
          className="flex gap-2 border-b border-line bg-paper/40 px-5 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(query.trim() || defaultQuery);
          }}
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
            <input
              aria-label="搜索候选地点"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="field h-11 bg-surface pl-8 pr-3"
              placeholder="例如：博物馆、公园、美食"
            />
          </div>
          <button type="submit" className="btn btn-primary h-11 shrink-0 px-3.5">
            搜索
          </button>
        </form>

        <div className="flex-1 overflow-y-auto px-3 py-3">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-16 text-xs text-ink-soft">
              <Loader2 className="h-5 w-5 animate-spin text-brand-600" />
              正在查找高德候选地点...
            </div>
          ) : error ? (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs leading-relaxed text-rose-700">{error}</p>
          ) : candidates.length === 0 ? (
            <p className="py-16 text-center text-xs text-ink-soft">没有找到候选地点，换个关键词试试。</p>
          ) : (
            <ul className="space-y-2">
              {candidates.map((candidate) => (
                <li key={candidate.amap_id}>
                  <button
                    type="button"
                    onClick={() => onSelect(candidate)}
                    className="lift min-h-[56px] w-full rounded-xl border border-line bg-surface px-3.5 py-3 text-left hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate text-[13.5px] font-medium text-ink">{candidate.name}</span>
                        <span className="mt-1 flex items-start gap-1 text-[11px] leading-relaxed text-ink-soft">
                          <MapPin className="mt-0.5 h-3 w-3 shrink-0" />
                          <span className="line-clamp-2">{candidate.address || "地址以高德地图为准"}</span>
                        </span>
                      </span>
                      {typeof candidate.distance_m === "number" && (
                        <span className="shrink-0 rounded-full border border-line bg-paper px-2 py-1 text-[10px] tabular-nums text-ink-muted">
                          {candidate.distance_m >= 1000 ? `${(candidate.distance_m / 1000).toFixed(1)} km` : `${candidate.distance_m} m`}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="border-t border-line bg-paper/40 px-5 py-3 text-[10px] leading-relaxed text-ink-soft">
          候选地点来自高德 POI 搜索，替换后会自动重新校验时间、路线与预算。
        </p>
      </section>
    </div>
  );
}

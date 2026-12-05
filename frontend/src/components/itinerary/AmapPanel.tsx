import { useEffect, useRef, useState } from "react";
import { Map, MapPinOff, Navigation } from "lucide-react";
import type { DayPlan, POI, PlanItem } from "../../types";

declare global {
  interface Window {
    AMap?: any;
    _AMapSecurityConfig?: { securityJsCode?: string };
  }
}

let amapLoader: Promise<any> | null = null;

function loadAmap(key: string, securityCode?: string | null): Promise<any> {
  if (window.AMap) return Promise.resolve(window.AMap);
  if (amapLoader) return amapLoader;
  amapLoader = new Promise((resolve, reject) => {
    if (securityCode) window._AMapSecurityConfig = { securityJsCode: securityCode };
    const script = document.createElement("script");
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
    script.async = true;
    script.onload = () => {
      if (window.AMap) resolve(window.AMap);
      else reject(new Error("高德地图加载失败"));
    };
    script.onerror = () => reject(new Error("高德地图脚本加载失败"));
    document.head.appendChild(script);
  });
  return amapLoader;
}

interface Props {
  day: DayPlan;
  amapKey?: string | null;
  securityCode?: string | null;
  selectedItemId?: string | null;
  onSelect?: (itemId: string) => void;
  /** Hide the built-in title row when the panel is embedded in a dialog. */
  hideHeader?: boolean;
  /** Override the map/list viewport height, e.g. inside a larger dialog. */
  heightClassName?: string;
}

type LocatedItem = PlanItem & { poi: POI };

function locatedItems(day: DayPlan): LocatedItem[] {
  return day.items.filter((item): item is LocatedItem => Boolean(item.poi) && item.type !== "transit");
}

export function AmapPanel({
  day,
  amapKey,
  securityCode,
  selectedItemId,
  onSelect,
  hideHeader = false,
  heightClassName = "h-60",
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);
  const [failed, setFailed] = useState(false);
  const located = locatedItems(day);
  const pointsKey = located.map((item) => item.poi.amap_id).join("|");

  useEffect(() => {
    if (!amapKey || !containerRef.current || located.length === 0) return;
    let disposed = false;
    let map: any = null;
    setFailed(false);

    loadAmap(amapKey, securityCode)
      .then((AMap) => {
        if (disposed || !containerRef.current) return;
        map = new AMap.Map(containerRef.current, {
          zoom: 12,
          center: [located[0].poi.lng, located[0].poi.lat],
          mapStyle: "amap://styles/whitesmoke",
          viewMode: "2D",
        });
        const markers = located.map((item, index) => {
          const marker = new AMap.Marker({
            position: [item.poi.lng, item.poi.lat],
            title: item.title,
            zIndex: 100 + index,
            offset: new AMap.Pixel(-14, -28),
            content: `<div style="width:28px;height:28px;border-radius:999px;display:flex;align-items:center;justify-content:center;background:${
              selectedItemId === item.id ? "#2558e6" : "#6a94fa"
            };color:#fff;font-size:12px;font-weight:700;border:2px solid #fff;box-shadow:0 4px 12px rgba(37,88,230,.35)">${index + 1}</div>`,
          });
          marker.on("click", () => onSelectRef.current?.(item.id));
          return marker;
        });
        map.add(markers);
        if (markers.length > 1) {
          map.add(
            new AMap.Polyline({
              path: located.map((item) => [item.poi.lng, item.poi.lat]),
              strokeColor: "#2558e6",
              strokeWeight: 4,
              strokeOpacity: 0.65,
              lineJoin: "round",
              showDir: true,
            }),
          );
          map.setFitView(markers, false, [40, 40, 40, 40]);
        }
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });

    return () => {
      disposed = true;
      if (map) map.destroy();
    };
    // The map is rebuilt when the visible day, key or point set changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amapKey, securityCode, day.day_index, pointsKey, selectedItemId]);

  return (
    <aside className="card overflow-hidden" aria-label="当天路线地图">
      {!hideHeader && (
        <div className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-3">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
            <Map className="h-3.5 w-3.5 text-brand-700" />
            当天路线
          </span>
          <span className="text-[10px] tabular-nums text-ink-soft">{located.length} 个地点</span>
        </div>
      )}

      {amapKey && !failed ? (
        <div ref={containerRef} className={`${heightClassName} w-full bg-paper-deep`} aria-label="高德地图" />
      ) : (
        <div className={`flex ${heightClassName} flex-col bg-paper/50 p-3`}>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] text-ink-soft">
            <MapPinOff className="h-3.5 w-3.5" />
            {failed ? "地图加载失败，已切换为地点清单" : "未配置高德 JS Key，展示地点清单"}
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto">
            {located.length === 0 ? (
              <p className="pt-10 text-center text-xs text-ink-soft">当天没有可定位的地点</p>
            ) : (
              located.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect?.(item.id)}
                  className="flex min-h-[44px] w-full items-start gap-2 rounded-lg border border-transparent bg-surface px-2.5 py-2 text-left transition hover:border-brand-200 hover:bg-brand-50 sm:min-h-0"
                >
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[10px] font-semibold text-white">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-ink">{item.title}</span>
                    {item.poi.address && <span className="block truncate text-[10px] text-ink-soft">{item.poi.address}</span>}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
      <p className="flex items-center gap-1 border-t border-line px-3.5 py-2 text-[10px] text-ink-soft">
        <Navigation className="h-3 w-3" />
        路线为估算，出发前请以实时导航为准
      </p>
    </aside>
  );
}

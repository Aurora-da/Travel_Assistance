import { useId } from "react";
import clsx from "clsx";

/**
 * 品牌标志统一使用 README 中的“随行导航罗盘”。
 * variant 参数保留给深浅色调用场景，图形本身保持一致，避免品牌形象分裂。
 */
export function BrandMark({
  className,
  variant = "default",
}: {
  className?: string;
  variant?: "default" | "inverse";
}) {
  // 同一页面可能渲染多个标志，渐变 id 必须唯一，否则浏览器会复用第一个渐变。
  const gradientKey = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const backgroundId = `brand-background-${gradientKey}`;
  const needleId = `brand-needle-${gradientKey}`;

  return (
    <svg
      viewBox="0 0 240 240"
      className={clsx("shrink-0", className)}
      role="img"
      aria-label="随行 · 导航罗盘标志"
      data-variant={variant}
    >
      <defs>
        <linearGradient id={backgroundId} x2="1" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#173b43" />
          <stop offset="1" stopColor="#0b1b26" />
        </linearGradient>
        <linearGradient id={needleId} x2="1" y2="1" gradientUnits="objectBoundingBox">
          <stop stopColor="#fff0c4" />
          <stop offset="1" stopColor="#d7a66d" />
        </linearGradient>
      </defs>
      <rect
        x="4"
        y="4"
        width="232"
        height="232"
        rx="56"
        fill={`url(#${backgroundId})`}
        stroke="#627e7c"
        strokeWidth="2"
      />
      <circle
        cx="120"
        cy="120"
        r="77"
        fill="none"
        stroke="#8fb9b1"
        strokeOpacity=".45"
        strokeWidth="1.5"
      />
      <circle
        cx="120"
        cy="120"
        r="66"
        fill="none"
        stroke="#8fb9b1"
        strokeOpacity=".24"
        strokeDasharray="1 6"
      />
      <path d="M120 43v11m0 132v11M43 120h11m132 0h11" stroke="#a6c5bd" strokeWidth="2" />
      <path d="M161 75 138 139 80 166 105 107Z" fill={`url(#${needleId})`} strokeLinejoin="round" />
      <path d="m161 75-40 48-41 43 25-59Z" fill="#a5cfc0" />
      <circle cx="121" cy="123" r="5" fill="#173b43" />
    </svg>
  );
}

interface BrandLockupProps {
  className?: string;
  markClassName?: string;
  showTagline?: boolean;
  tone?: "default" | "inverse";
}

/**
 * 工作区页头和登录页共用同一套品牌标识，
 * 使两个界面看起来属于同一产品。
 */
export function BrandLockup({
  className,
  markClassName,
  showTagline = false,
  tone = "default",
}: BrandLockupProps) {
  const inverse = tone === "inverse";
  return (
    <div className={clsx("flex items-center gap-3", className)}>
      <BrandMark variant={tone} className={clsx("h-9 w-9", markClassName)} />
      <div className="min-w-0">
        <p
          className={clsx(
            "flex items-baseline gap-1.5 whitespace-nowrap font-display text-[21px] leading-none tracking-tight",
            inverse ? "text-white" : "text-ink",
          )}
        >
          随行
          <span
            className={clsx(
              "rounded-full px-1.5 py-0.5 font-sans text-[9px] font-medium tracking-normal max-[430px]:hidden",
              inverse ? "bg-white/10 text-white/70" : "bg-brand-50 text-brand-700",
            )}
          >
            Agent
          </span>
        </p>
        {showTagline && (
          <p className={clsx("mt-1.5 text-[12px]", inverse ? "text-white/55" : "text-ink-muted")}>
            把想去的地方，变成走得通的行程
          </p>
        )}
      </div>
    </div>
  );
}

/** 品牌标识背后的等高线装饰。 */
export function ContourField({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 760 320"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={clsx("pointer-events-none absolute inset-0 h-full w-full", className)}
    >
      <g fill="none" stroke="#d8a088" strokeWidth="1" opacity="0.2">
        <path d="M-60 268C70 218 150 292 262 250S450 178 560 214 700 268 820 214" />
        <path d="M-60 232C74 182 148 254 258 214S448 142 558 178 702 232 820 178" />
        <path d="M-60 196C78 146 146 216 254 178S446 106 556 142 704 196 820 142" />
        <path d="M-60 160C82 110 144 178 250 142S444 70 554 106 706 160 820 106" />
        <path d="M470 316c54-46 38-104 92-140s104-4 138-56" opacity="0.8" />
        <path d="M500 326c58-50 42-112 96-148s110-4 146-58" opacity="0.6" />
      </g>
      <g fill="none" stroke="#c2603f" strokeWidth="1" opacity="0.3">
        <circle cx="606" cy="86" r="26" />
        <circle cx="606" cy="86" r="44" />
      </g>
      <path
        d="M120 250C260 214 330 236 420 196S560 132 662 124"
        fill="none"
        stroke="#d8a088"
        strokeWidth="1.5"
        strokeDasharray="2 7"
        strokeLinecap="round"
        opacity="0.5"
      />
      <circle cx="120" cy="250" r="4" fill="#d8a088" opacity="0.7" />
      <circle cx="662" cy="124" r="4" fill="#c2603f" />
    </svg>
  );
}

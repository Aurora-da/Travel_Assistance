import clsx from "clsx";

export function BrandMark({
  className,
  variant = "default",
}: {
  className?: string;
  variant?: "default" | "inverse";
}) {
  const inverse = variant === "inverse";
  return (
    <svg
      viewBox="0 0 32 32"
      className={clsx("shrink-0", className)}
      role="img"
      aria-label="随行标志"
    >
      <rect width="32" height="32" rx="9" fill={inverse ? "#f7f6f3" : "#1e1f1c"} />
      <path
        d="M9 22c3.2-7 7.2-9.2 14-12"
        fill="none"
        stroke={inverse ? "#1e1f1c" : "#ffffff"}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="9" cy="22" r="2.4" fill={inverse ? "#1e1f1c" : "#ffffff"} />
      <circle cx="23" cy="10" r="2.4" fill={inverse ? "#c2603f" : "#d8a088"} />
      <circle cx="16" cy="15.6" r="1.2" fill={inverse ? "#5c6b62" : "#c2603f"} />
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
 * One brand lockup shared by the workspace header and the login page, so the
 * two screens read as the same product.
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

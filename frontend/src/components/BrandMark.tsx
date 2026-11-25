import clsx from "clsx";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={clsx("shrink-0", className)}
      role="img"
      aria-label="随行标志"
    >
      <rect width="32" height="32" rx="9" fill="#0f172a" />
      <path
        d="M9 22c3.2-7 7.2-9.2 14-12"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="9" cy="22" r="2.4" fill="#ffffff" />
      <circle cx="23" cy="10" r="2.4" fill="#6a94fa" />
      <circle cx="16" cy="15.6" r="1.2" fill="#c2703b" />
    </svg>
  );
}

interface BrandLockupProps {
  className?: string;
  markClassName?: string;
  showTagline?: boolean;
}

/**
 * One brand lockup shared by the workspace header and the login page, so the
 * two screens read as the same product.
 */
export function BrandLockup({
  className,
  markClassName,
  showTagline = false,
}: BrandLockupProps) {
  return (
    <div className={clsx("flex items-center gap-3", className)}>
      <BrandMark className={clsx("h-9 w-9", markClassName)} />
      <div className="min-w-0">
        <p className="flex items-baseline gap-1.5 whitespace-nowrap font-display text-[21px] leading-none tracking-tight text-ink">
          随行
          <span className="rounded-full bg-brand-50 px-1.5 py-0.5 font-sans text-[9px] font-medium tracking-normal text-brand-700 max-[430px]:hidden">
            Agent
          </span>
        </p>
        {showTagline && (
          <p className="mt-1.5 text-[12px] text-ink-muted">把想去的地方，变成走得通的行程</p>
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
      <g fill="none" stroke="#bed3ff" strokeWidth="1" opacity="0.28">
        <path d="M-60 268C70 218 150 292 262 250S450 178 560 214 700 268 820 214" />
        <path d="M-60 232C74 182 148 254 258 214S448 142 558 178 702 232 820 178" />
        <path d="M-60 196C78 146 146 216 254 178S446 106 556 142 704 196 820 142" />
        <path d="M-60 160C82 110 144 178 250 142S444 70 554 106 706 160 820 106" />
        <path d="M470 316c54-46 38-104 92-140s104-4 138-56" opacity="0.8" />
        <path d="M500 326c58-50 42-112 96-148s110-4 146-58" opacity="0.6" />
      </g>
      <g fill="none" stroke="#c2703b" strokeWidth="1" opacity="0.35">
        <circle cx="606" cy="86" r="26" />
        <circle cx="606" cy="86" r="44" />
      </g>
      <path
        d="M120 250C260 214 330 236 420 196S560 132 662 124"
        fill="none"
        stroke="#2558e6"
        strokeWidth="1.5"
        strokeDasharray="2 7"
        strokeLinecap="round"
        opacity="0.45"
      />
      <circle cx="120" cy="250" r="4" fill="#2558e6" opacity="0.7" />
      <circle cx="662" cy="124" r="4" fill="#c2703b" />
    </svg>
  );
}

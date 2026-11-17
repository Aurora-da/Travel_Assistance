import clsx from "clsx";

export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={clsx("shrink-0", className)}
      role="img"
      aria-label="随行标志"
    >
      <rect width="32" height="32" rx="9" fill="#1e3f2b" />
      <path
        d="M9 22c3.2-7 7.2-9.2 14-12"
        fill="none"
        stroke="#f5f1e8"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="9" cy="22" r="2.4" fill="#f5f1e8" />
      <circle cx="23" cy="10" r="2.4" fill="#b4623a" />
      <circle cx="16" cy="15.6" r="1.2" fill="#93b8a1" />
    </svg>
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
      <g fill="none" stroke="#dbeadf" strokeWidth="1" opacity="0.22">
        <path d="M-60 268C70 218 150 292 262 250S450 178 560 214 700 268 820 214" />
        <path d="M-60 232C74 182 148 254 258 214S448 142 558 178 702 232 820 178" />
        <path d="M-60 196C78 146 146 216 254 178S446 106 556 142 704 196 820 142" />
        <path d="M-60 160C82 110 144 178 250 142S444 70 554 106 706 160 820 106" />
        <path d="M470 316c54-46 38-104 92-140s104-4 138-56" opacity="0.8" />
        <path d="M500 326c58-50 42-112 96-148s110-4 146-58" opacity="0.6" />
      </g>
      <g fill="none" stroke="#b4623a" strokeWidth="1" opacity="0.4">
        <circle cx="606" cy="86" r="26" />
        <circle cx="606" cy="86" r="44" />
      </g>
      <path
        d="M120 250C260 214 330 236 420 196S560 132 662 124"
        fill="none"
        stroke="#f5f1e8"
        strokeWidth="1.5"
        strokeDasharray="2 7"
        strokeLinecap="round"
        opacity="0.5"
      />
      <circle cx="120" cy="250" r="4" fill="#f5f1e8" opacity="0.8" />
      <circle cx="662" cy="124" r="4" fill="#b4623a" />
    </svg>
  );
}

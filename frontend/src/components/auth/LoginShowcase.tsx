import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  Library,
  MapPin,
  MessageSquare,
  Route,
  Share2,
  ShieldCheck,
  Sparkles,
  TrainFront,
  Wallet,
} from "lucide-react";
import clsx from "clsx";

interface LoginShowcaseProps {
  onStartRegister: () => void;
  onStartLogin: () => void;
}

type Slide = {
  id: string;
  step: string;
  title: string;
  description: string;
  render: () => ReactNode;
};

/** 判断用户是否开启了“减少动态效果”偏好。 */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
  );

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    /** 系统配色偏好变化时触发重新渲染。 */
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

/** 监听滚动位置，让演示区块在进入视口时播放出现动画。 */
function useRevealOnScroll<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    if (reduced || typeof IntersectionObserver === "undefined") {
      node.classList.add("is-visible");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return ref;
}

/** 演示用的聊天窗口头部。 */
function ChatHeader({ label, meta }: { label: string; meta?: string }) {
  return (
    <div className="login-demo-bar">
      <span className="login-demo-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="truncate font-medium text-ink">{label}</span>
      {meta ? <span className="ml-auto hidden shrink-0 text-[11px] text-ink-soft sm:inline">{meta}</span> : null}
    </div>
  );
}

/** 演示用的单张对话气泡卡片。 */
function ChatSlide() {
  return (
    <div>
      <ChatHeader label="新建行程" meta="随行助手" />
      <div className="space-y-4 p-4 sm:p-5">
        <div className="ml-auto max-w-[86%] rounded-2xl rounded-br-md bg-ink px-4 py-3 text-[12.5px] leading-6 text-paper sm:text-[13px]">
          10 月去济南玩两天，从北京出发，两个人，预算 3000，想慢一点。
        </div>
        <div className="flex gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-ink">
              随行助手
              <span className="ml-2 font-normal text-ink-soft">正在核对地点与交通</span>
            </p>
            <p className="mt-1.5 text-[12.5px] leading-6 text-ink-muted">
              先从你提到的区域里核验真实地点和开放时间，再把它们排进两天。
            </p>
            <ul className="mt-3 space-y-2">
              {[
                { name: "趵突泉", note: "开放至 17:00" },
                { name: "山东博物馆", note: "周一闭馆" },
                { name: "大明湖", note: "免费开放" },
              ].map((item) => (
                <li key={item.name} className="login-demo-row">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                  <span className="font-medium text-ink">{item.name}</span>
                  <span className="ml-auto text-ink-soft">{item.note}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex items-center gap-1.5 text-[11.5px] text-ink-soft">
              正在把 3 个地点排进两天
              <span className="typing-dot h-1 w-1 rounded-full bg-ink-soft" />
              <span className="typing-dot h-1 w-1 rounded-full bg-ink-soft" />
              <span className="typing-dot h-1 w-1 rounded-full bg-ink-soft" />
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 产品演示中的路线规划幻灯片。 */
function RouteSlide() {
  return (
    <div>
      <ChatHeader label="济南 · 2 天" meta="10 月 18 日 — 19 日" />
      <div className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
        {[
          {
            day: "第一天",
            items: [
              { time: "09:00", name: "趵突泉", transit: "步行 12 分" },
              { time: "11:30", name: "芙蓉街 · 午餐", transit: "步行 8 分" },
              { time: "14:00", name: "大明湖", transit: "步行 15 分" },
              { time: "18:30", name: "宽厚里 · 晚餐", transit: "公交 3 站" },
            ],
          },
          {
            day: "第二天",
            items: [
              { time: "09:30", name: "山东博物馆", transit: "地铁 2 号线" },
              { time: "13:00", name: "千佛山", transit: "公交 4 站" },
              { time: "17:00", name: "返程 · 济南西站", transit: "预留 60 分" },
            ],
          },
        ].map((day) => (
          <div key={day.day} className="login-day-card">
            <p className="flex items-center justify-between text-[12px] font-medium text-ink">
              <span className="flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-brand-600" />
                {day.day}
              </span>
              <span className="text-[10.5px] font-normal text-ink-soft">{day.items.length} 站</span>
            </p>
            <ol className="mt-3 space-y-2.5">
              {day.items.map((item) => (
                <li key={item.time} className="grid grid-cols-[38px_1fr] gap-2">
                  <span className="pt-0.5 text-[10.5px] tabular-nums text-ink-soft">{item.time}</span>
                  <span className="border-l border-line pl-2.5">
                    <span className="block text-[12px] leading-5 text-ink">{item.name}</span>
                    <span className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] text-ink-soft">
                      <TrainFront className="h-3 w-3" />
                      {item.transit}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 产品演示中的智能体幻灯片。 */
function AgentSlide() {
  return (
    <div>
      <ChatHeader label="调整第二天" meta="Agent 对话" />
      <div className="space-y-4 p-4 sm:p-5">
        <div className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-ink px-4 py-3 text-[12.5px] leading-6 text-paper sm:text-[13px]">
          第二天下午想改成室内，别太赶。
        </div>
        <div className="flex gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-ink">已调整第二天下午</p>
            <ul className="mt-2 space-y-1.5">
              <li className="login-demo-diff is-remove">
                <span aria-hidden="true">−</span>
                千佛山 16:00
              </li>
              <li className="login-demo-diff is-add">
                <span aria-hidden="true">＋</span>
                山东博物馆 14:30
              </li>
            </ul>
            <p className="mt-3 text-[12.5px] leading-6 text-ink-muted">
              换乘公交 2 站、约 18 分钟；当天步行减少约 2 公里，预算不变。
            </p>
            <div className="mt-3 flex gap-2">
              <span className="login-demo-action is-primary">
                <Check className="h-3 w-3" /> 应用修改
              </span>
              <span className="login-demo-action">撤销</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const SLIDES: Slide[] = [
  {
    id: "brief",
    step: "01",
    title: "说出想法",
    description: "从哪出发、玩几天、预算多少，一句话讲清楚。",
    render: () => <ChatSlide />,
  },
  {
    id: "route",
    step: "02",
    title: "核对与排程",
    description: "真实地点、开放时间与交通先核验，再排进每天。",
    render: () => <RouteSlide />,
  },
  {
    id: "revise",
    step: "03",
    title: "对话里修改",
    description: "换地点、调节奏，改动会同步到整份行程。",
    render: () => <AgentSlide />,
  },
];

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "真实地点核验",
    body: "地点是否存在、开放时间与是否需要预约，先核对再写进行程。",
  },
  {
    icon: Route,
    title: "逐日路线与交通",
    body: "每天怎么走、坐什么车、路上多久，都和景点排在一起。",
  },
  {
    icon: Wallet,
    title: "预算自动合计",
    body: "门票、餐饮、交通与住宿按天汇总，改行程时同步更新。",
  },
  {
    icon: MessageSquare,
    title: "对话式修改",
    body: "直接说想改什么，Agent 先给出方案和影响，再由你确认。",
  },
  {
    icon: Library,
    title: "行程库与模板",
    body: "草稿、进行中的行程和模板分开放置，随时打开或复用。",
  },
  {
    icon: Bell,
    title: "分享与行前提醒",
    body: "生成只读分享链接，行前按天提醒，把准备事项收在一起。",
  },
];

/**
 * 登录页折叠线以下的产品介绍：三段可自动切换的演示（PPT 式滑入滑出）
 * 加一块功能说明。所有动效都会遵循系统的“减少动态效果”设置。
 */
export function LoginShowcase({ onStartRegister, onStartLogin }: LoginShowcaseProps) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [deckHeight, setDeckHeight] = useState<number | null>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const reducedMotion = usePrefersReducedMotion();
  const stageRef = useRevealOnScroll<HTMLElement>();

  useEffect(() => {
    if (paused || reducedMotion) return;
    const timer = window.setInterval(() => {
      setActive((value) => (value + 1) % SLIDES.length);
    }, 5600);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion]);

  // 让演示卡的高度跟随当前幻灯片，避免较短的页留下大片空白。
  useEffect(() => {
    const node = slideRefs.current[active];
    if (!node) return;
    /** 测量滚动容器与各演示区块的位置，用于计算动画进度。 */
    const measure = () => setDeckHeight(node.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [active]);

  /** 平滑滚动到页面下方的登录/注册表单。 */
  const scrollToForm = (callback: () => void) => {
    callback();
    window.requestAnimationFrame(() => {
      document.getElementById("login-form")?.scrollIntoView({
        behavior: reducedMotion ? "auto" : "smooth",
        block: "center",
      });
    });
  };

  return (
    <section
      id="showcase"
      ref={stageRef}
      className="login-showcase"
      aria-labelledby="showcase-heading"
    >
      <div className="login-showcase-head login-reveal-item">
        <p className="login-kicker flex items-center gap-3">
          <span className="h-px w-8 bg-line-strong" aria-hidden="true" />
          产品演示
        </p>
        <h2 id="showcase-heading" className="login-showcase-title">
          一句话出发，沿途都有据可依
        </h2>
        <p className="login-showcase-lead">
          随行不会直接甩来一份模板行程。它先核实地点、开放时间与交通，再排进每天，
          并且允许你在对话里随时改。
        </p>
      </div>

      <div
        className={clsx("login-stage login-reveal-item", paused && "is-paused")}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
        }}
      >
        <div className="login-steps" role="tablist" aria-label="产品演示步骤">
          {SLIDES.map((slide, index) => {
            const isActive = index === active;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                id={`showcase-tab-${slide.id}`}
                aria-selected={isActive}
                aria-controls={`showcase-panel-${slide.id}`}
                onClick={() => setActive(index)}
                className={clsx("login-step", isActive && "is-active")}
              >
                <span className="login-step-number">{slide.step}</span>
                <span className="min-w-0">
                  <span className="login-step-title">{slide.title}</span>
                  <span className="login-step-desc">{slide.description}</span>
                </span>
                <span className="login-step-progress" aria-hidden="true">
                  <span />
                </span>
              </button>
            );
          })}
        </div>

        <div className="login-screen">
          <div className="login-screen-chrome" aria-hidden="true">
            <span className="login-demo-dots">
              <i />
              <i />
              <i />
            </span>
            <span className="login-screen-label">随行 · 产品演示</span>
            <span className="ml-auto hidden text-[10.5px] text-ink-soft sm:inline">
              {SLIDES[active].step} / 03
            </span>
          </div>
          <div
            className="login-deck"
            style={deckHeight ? { height: `${deckHeight}px` } : undefined}
          >
            {SLIDES.map((slide, index) => {
              const isActive = index === active;
              return (
                <div
                  key={slide.id}
                  id={`showcase-panel-${slide.id}`}
                  role="tabpanel"
                  aria-labelledby={`showcase-tab-${slide.id}`}
                  aria-hidden={!isActive}
                  className={clsx(
                    "login-slide",
                    isActive && "is-active",
                    index < active && "is-left",
                    index > active && "is-right",
                  )}
                >
                  <div
                    ref={(element) => {
                      slideRefs.current[index] = element;
                    }}
                    className="login-slide-body"
                  >
                    {slide.render()}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="login-screen-foot">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-moss-500" />
              演示数据仅用于展示产品形态
            </span>
            <span className="hidden sm:inline">{SLIDES[active].title}</span>
          </div>
        </div>
      </div>

      <div className="login-feature-grid login-reveal-item">
        {FEATURES.map((feature) => (
          <article key={feature.title} className="login-feature-card">
            <span className="login-feature-icon">
              <feature.icon className="h-4 w-4" />
            </span>
            <h3 className="mt-3 text-[14px] font-semibold text-ink">{feature.title}</h3>
            <p className="mt-1.5 text-[12.5px] leading-6 text-ink-muted">{feature.body}</p>
          </article>
        ))}
      </div>

      <div className="login-cta login-reveal-item">
        <div className="max-w-[520px]">
          <p className="eyebrow">开始使用</p>
          <h2 className="mt-2 font-display text-[clamp(1.6rem,3vw,2.4rem)] leading-tight tracking-tight text-ink">
            下一趟旅行，先把话说清楚
          </h2>
          <p className="mt-3 text-[13px] leading-7 text-ink-muted">
            注册后会自动保存这台设备上的匿名草稿，换设备也能接着改。也可以先用验证码登录。
          </p>
        </div>
        <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:min-w-[220px]">
          <button type="button" className="btn btn-primary h-11" onClick={() => scrollToForm(onStartRegister)}>
            创建账号
            <ArrowRight className="h-4 w-4" />
          </button>
          <button type="button" className="btn btn-secondary h-11" onClick={() => scrollToForm(onStartLogin)}>
            已有账号，去登录
          </button>
          <a
            href="#login-form"
            className="mt-1 inline-flex items-center justify-center gap-1 text-[11.5px] text-ink-soft transition hover:text-ink"
          >
            <ArrowDown className="h-3 w-3" />
            回到上方表单
          </a>
        </div>
      </div>

      <footer className="login-showcase-foot login-reveal-item">
        <span className="flex items-center gap-2">
          <Share2 className="h-3.5 w-3.5" />
          行程可以分享给同行的人，一起看路线与预算
        </span>
        <span className="hidden sm:inline">Travel, made walkable</span>
      </footer>
    </section>
  );
}

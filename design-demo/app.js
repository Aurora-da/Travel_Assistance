/* 随行 · 行程工作台改版建议稿
   纯静态交互 Demo。所有数据均为示例，不连接现有前后端。 */
(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const icon = (name, className = "icon") =>
    `<svg class="${className}" aria-hidden="true"><use href="#${name}"></use></svg>`;

  const esc = (value) =>
    String(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[ch]);

  const kindIcons = { museum: "i-museum", food: "i-food", walk: "i-walk", pin: "i-pin" };

  const days = [
    {
      week: "今天",
      date: "11月29日",
      theme: "人民广场人文日：博物馆 + 南京路",
      weather: "小雨 3–6℃",
      cost: "¥1,044–1,334",
      items: [
        { time: "09:30", duration: "2 小时", kind: "museum", kindLabel: "博物馆", title: "上海博物馆", desc: "从青铜馆开始，重点看中国古代陶瓷与书画。", place: "人民大道 201 号", stay: "约 2 小时", walk: "地铁 8 分钟", cost: "¥0", done: true },
        { time: "11:52", duration: "1 小时", kind: "food", kindLabel: "午餐", title: "威皇广福和小海鲜", desc: "离博物馆步行可达，适合两人点三菜一汤。", place: "西藏中路 188 号", stay: "约 1 小时", walk: "步行 6 分钟", cost: "¥286", done: true },
        { time: "13:16", duration: "1.5 小时", kind: "walk", kindLabel: "步行", title: "南京路步行街", desc: "从西藏中路往东慢走，途中可进第一食品商店休息。", place: "南京东路", stay: "约 1.5 小时", walk: "步行 482 米", cost: "¥0", now: true },
        { time: "14:57", duration: "1.5 小时", kind: "museum", kindLabel: "博物馆", title: "上海市历史博物馆", desc: "看城市变迁常设展，室内避雨，闭馆前 30 分钟停止入场。", place: "南京西路 325 号", stay: "约 1.5 小时", walk: "步行 9 分钟", cost: "¥0" },
        { time: "17:30", duration: "1.5 小时", kind: "food", kindLabel: "晚餐", title: "人民广场附近晚餐", desc: "选一家不需要排长队的本帮菜，饭后可直接回酒店。", place: "人民广场地铁站周边", stay: "约 1.5 小时", walk: "步行 5 分钟", cost: "¥260" }
      ]
    },
    {
      week: "周一",
      date: "11月30日",
      theme: "衡复风貌区：武康路慢行",
      weather: "阴 5–8℃",
      cost: "¥780–1,020",
      items: [
        { time: "09:40", duration: "1 小时", kind: "walk", kindLabel: "步行", title: "武康路历史街区", desc: "从武康路北段往南走，挑两三条弄堂进去看看老房子。", place: "武康路", stay: "约 1 小时", walk: "地铁 22 分钟", cost: "¥0" },
        { time: "11:00", duration: "30 分钟", kind: "pin", kindLabel: "地标", title: "武康大楼", desc: "路口拍照后不逗留，避开午间人流。", place: "淮海中路 1850 号", stay: "约 30 分钟", walk: "步行 8 分钟", cost: "¥0" },
        { time: "12:20", duration: "1 小时", kind: "food", kindLabel: "午餐", title: "本地小馆午餐", desc: "选一家社区小馆，留出午休时间。", place: "湖南路周边", stay: "约 1 小时", walk: "步行 6 分钟", cost: "¥168" },
        { time: "14:00", duration: "1.5 小时", kind: "museum", kindLabel: "书店", title: "徐家汇书院", desc: "室内看书休息，顺便确认第二天返程时间。", place: "漕溪北路 158 号", stay: "约 1.5 小时", walk: "地铁 14 分钟", cost: "¥0" },
        { time: "16:30", duration: "1 小时", kind: "walk", kindLabel: "散步", title: "徐家汇公园", desc: "轻松收尾，不安排额外景点。", place: "肇嘉浜路 889 号", stay: "约 1 小时", walk: "步行 7 分钟", cost: "¥0" }
      ]
    },
    {
      week: "周二",
      date: "12月1日",
      theme: "老城厢到外滩：收尾半日",
      weather: "多云 6–10℃",
      cost: "¥620–860",
      items: [
        { time: "09:20", duration: "1.5 小时", kind: "museum", kindLabel: "园林", title: "豫园", desc: "开门后先进园，避开旅行团高峰。", place: "福佑路 168 号", stay: "约 1.5 小时", walk: "地铁 16 分钟", cost: "¥40" },
        { time: "11:40", duration: "1 小时", kind: "food", kindLabel: "小吃", title: "城隍庙小吃", desc: "挑两样尝鲜即可，正餐留到外滩附近。", place: "方浜中路", stay: "约 1 小时", walk: "步行 5 分钟", cost: "¥120" },
        { time: "13:30", duration: "1.5 小时", kind: "walk", kindLabel: "步行", title: "外滩万国建筑群", desc: "沿中山东一路往北走，选两栋建筑入内参观。", place: "中山东一路", stay: "约 1.5 小时", walk: "地铁 12 分钟", cost: "¥0" },
        { time: "15:40", duration: "1 小时", kind: "walk", kindLabel: "散步", title: "浦东滨江大道", desc: "坐轮渡过江，沿滨江走一段再回酒店取行李。", place: "滨江大道", stay: "约 1 小时", walk: "轮渡 10 分钟", cost: "¥4" },
        { time: "17:20", duration: "1 小时", kind: "food", kindLabel: "晚餐", title: "陆家嘴晚餐", desc: "吃完直接去机场，预留 90 分钟交通时间。", place: "陆家嘴环路", stay: "约 1 小时", walk: "步行 8 分钟", cost: "¥260" }
      ]
    }
  ];

  const library = [
    { id: 1, glyph: "上", tone: "", status: "ready", statusLabel: "已就绪", title: "上海 3 日人文美食慢行", meta: "上海 · 11月29日–12月1日 · 2 人 · ¥5,490", progressLabel: "2 / 5 已完成", progress: 40 },
    { id: 2, glyph: "京", tone: "tone-2", status: "ready", statusLabel: "已就绪", title: "京都 5 日红叶散步", meta: "京都 · 11月18日–22日 · 2 人 · ¥12,800", progressLabel: "5 / 5 已完成", progress: 100 },
    { id: 3, glyph: "泉", tone: "tone-3", status: "draft", statusLabel: "草稿", title: "泉州 2 日古城小吃", meta: "泉州 · 12月6日–7日 · 2 人 · 预算待定", progressLabel: "1 / 4 已排", progress: 25 },
    { id: 4, glyph: "杭", tone: "tone-2", status: "ready", statusLabel: "已就绪", title: "杭州周末亲子两日", meta: "杭州 · 12月12日–13日 · 3 人 · ¥3,260", progressLabel: "0 / 6 已完成", progress: 0 },
    { id: 5, glyph: "成", tone: "tone-4", status: "ready", statusLabel: "已就绪", title: "成都 4 日慢生活", meta: "成都 · 1月2日–5日 · 2 人 · ¥7,940", progressLabel: "4 / 7 已完成", progress: 57 },
    { id: 6, glyph: "厦", tone: "tone-3", status: "draft", statusLabel: "草稿", title: "厦门鼓浪屿三日", meta: "厦门 · 时间待定 · 2 人 · 预算待定", progressLabel: "0 / 5 已排", progress: 0 },
    { id: 7, glyph: "西", tone: "tone-4", status: "ready", statusLabel: "已就绪", title: "西安 4 日历史线", meta: "西安 · 12月20日–23日 · 2 人 · ¥6,120", progressLabel: "3 / 8 已完成", progress: 37 },
    { id: 8, glyph: "阿", tone: "tone-2", status: "draft", statusLabel: "草稿", title: "阿那亚海边周末", meta: "秦皇岛 · 时间待定 · 2 人 · 未排期", progressLabel: "0 / 3 已排", progress: 0 },
    { id: 9, glyph: "模", tone: "", status: "template", statusLabel: "模板", title: "城市漫步 · 半日模板", meta: "通用模板 · 4 个地点 · 可复制到任意城市", progressLabel: "可直接复用", progress: 100 }
  ];

  const timeline = $("#timeline");
  const planGrid = $(".plan-grid");
  const executeList = $("#execute-list");
  const libraryList = $("#library-list");
  const emptyState = $("[data-empty]");
  const budgetDetail = $(".budget-detail");
  const moreButton = $("[data-more]");
  const moreMenu = $(".menu");
  const sheet = $("[data-sheet]");
  const toastEl = $("[data-toast]");
  const composer = $("[data-composer]");
  const chatScroll = $(".chat-scroll");

  let activeDay = 0;
  let activeFilter = "all";
  let toastTimer = 0;
  let lastFocused = null;

  /* Rendering ------------------------------------------------------------- */
  function renderDay(index) {
    activeDay = index;
    const day = days[index];

    $$("[data-day]").forEach((button) => {
      const on = Number(button.dataset.day) === index + 1;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-selected", String(on));
    });

    $("#day-kicker").textContent = `第 ${index + 1} 天 · ${day.week}`;
    $("#day-theme").textContent = day.theme;
    $("#day-meta").innerHTML = `
      <span class="chip weather">${icon("i-compass")}${esc(day.weather)}</span>
      <span class="chip">当天约 ${esc(day.cost)}</span>`;

    timeline.innerHTML = day.items.map((item) => `
      <article class="timeline-item${item.done ? " is-done" : ""}${item.now ? " is-now" : ""}">
        <div class="t-time"><strong>${esc(item.time)}</strong><small>${esc(item.duration)}</small></div>
        <div class="t-rail"><span class="t-dot">${icon("i-check")}</span></div>
        <div class="t-card">
          <div class="t-card-head">
            <span class="t-kind">${icon(kindIcons[item.kind])}${esc(item.kindLabel)}</span>
            <h3>${esc(item.title)}</h3>
            <span class="t-cost">${esc(item.cost)}</span>
          </div>
          <p class="t-desc">${esc(item.desc)}</p>
          <div class="t-meta">
            <span>${icon("i-pin")}${esc(item.place)}</span>
            <span>${icon("i-clock")}${esc(item.stay)}</span>
            <span>${icon("i-walk")}${esc(item.walk)}</span>
          </div>
          ${item.now ? `<button type="button" class="t-nav" data-nav-item>${icon("i-navigation")}导航到这里</button>` : ""}
        </div>
      </article>`).join("");
  }

  function renderExecute() {
    const items = days[0].items;
    executeList.innerHTML = items.map((item, index) => `
      <label class="execute-item${item.done ? " is-done" : ""}">
        <input type="checkbox" data-exec="${index}"${item.done ? " checked" : ""} />
        <span class="check-box">${icon("i-check")}</span>
        <span class="ex-time">${esc(item.time)}</span>
        <span class="ex-body"><strong>${esc(item.title)}</strong><small>${esc(item.place)} · ${esc(item.stay)}</small></span>
        <span class="ex-cost">${esc(item.cost)}</span>
      </label>`).join("");
    updateProgress();
  }

  function updateProgress() {
    const items = days[0].items;
    const done = items.filter((item) => item.done).length;
    const percent = Math.round((done / items.length) * 100);

    $("#progress-text").textContent = `${done} / ${items.length}`;
    $("#progress-fill").style.width = `${percent}%`;
    const bar = $(".progress-bar");
    bar.setAttribute("aria-valuenow", String(done));

    const next = items.find((item) => !item.done);
    $(".next-item").innerHTML = next
      ? `<span class="next-label">下一项</span><strong>${esc(next.time)} · ${esc(next.title)}</strong><p>${esc(next.walk)} · ${esc(next.stay)}</p>`
      : `<span class="next-label">今日完成</span><strong>今天的安排都完成了</strong><p>可以回到规划模式调整明天。</p>`;
  }

  function renderLibrary() {
    const query = ($("[data-search]").value || "").trim().toLowerCase();
    const filtered = library.filter((item) => {
      const matchFilter = activeFilter === "all" || item.status === activeFilter;
      const matchQuery = !query || `${item.title} ${item.meta}`.toLowerCase().includes(query);
      return matchFilter && matchQuery;
    });

    libraryList.innerHTML = filtered.map((item) => {
      const badge = item.status === "ready" ? "badge-success" : item.status === "draft" ? "badge-draft" : "badge-template";
      return `
        <article class="library-row">
          <span class="lib-thumb ${item.tone}">${esc(item.glyph)}</span>
          <div class="lib-main">
            <div class="lib-title"><span>${esc(item.title)}</span><span class="badge ${badge}">${esc(item.statusLabel)}</span></div>
            <p class="lib-meta">${esc(item.meta)}</p>
          </div>
          <div class="lib-progress">
            <small><span>${esc(item.progressLabel)}</span><span>${item.progress}%</span></small>
            <div class="mini-bar"><span style="width:${item.progress}%"></span></div>
          </div>
          <div class="lib-actions">
            <button type="button" class="lib-open" data-open-trip="${item.id}">打开${icon("i-chevron-right")}</button>
            <button type="button" class="icon-btn" aria-label="${esc(item.title)}的更多操作" data-row-more="${item.id}">${icon("i-more")}</button>
          </div>
        </article>`;
    }).join("");

    emptyState.hidden = filtered.length > 0;
  }

  /* Views and modes ------------------------------------------------------- */
  function setView(view) {
    $$("[data-view]").forEach((button) => {
      const on = button.dataset.view === view;
      button.classList.toggle("is-active", on);
      if (on) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    $("#trip-view").hidden = view !== "trip";
    $("#library-view").hidden = view !== "library";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function setMode(mode) {
    $$("[data-mode]").forEach((button) => {
      const on = button.dataset.mode === mode;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-selected", String(on));
    });
    $("#plan-panel").hidden = mode !== "plan";
    $("#execute-panel").hidden = mode !== "execute";
  }

  function setPane(pane) {
    planGrid.dataset.activePane = pane;
    $$("[data-pane]").forEach((button) => {
      const on = button.dataset.pane === pane;
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-selected", String(on));
    });
  }

  /* Feedback -------------------------------------------------------------- */
  function toast(message) {
    window.clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.hidden = false;
    toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, 2400);
  }

  function openSheet() {
    lastFocused = document.activeElement;
    sheet.hidden = false;
    document.body.style.overflow = "hidden";
    $("[data-close-sheet]").focus();
  }

  function closeSheet() {
    sheet.hidden = true;
    document.body.style.overflow = "";
    if (lastFocused) lastFocused.focus();
  }

  function closeMenu() {
    if (!moreMenu.hidden) {
      moreMenu.hidden = true;
      moreButton.setAttribute("aria-expanded", "false");
    }
  }

  /* Events ---------------------------------------------------------------- */
  $$("[data-day]").forEach((button) => {
    button.addEventListener("click", () => renderDay(Number(button.dataset.day) - 1));
  });

  $$("[data-mode]").forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.mode));
  });

  $$("[data-pane]").forEach((button) => {
    button.addEventListener("click", () => setPane(button.dataset.pane));
  });

  $$("[data-view]").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.view));
  });

  $$("[data-filter]").forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.filter;
      $$("[data-filter]").forEach((item) => {
        const on = item === button;
        item.classList.toggle("is-active", on);
        item.setAttribute("aria-selected", String(on));
      });
      renderLibrary();
    });
  });

  $("[data-search]").addEventListener("input", renderLibrary);

  $("[data-budget]").addEventListener("click", (event) => {
    const button = event.currentTarget;
    const expanded = button.getAttribute("aria-expanded") === "true";
    button.setAttribute("aria-expanded", String(!expanded));
    budgetDetail.hidden = expanded;
  });

  moreButton.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = moreMenu.hidden;
    moreMenu.hidden = !open;
    moreButton.setAttribute("aria-expanded", String(open));
  });

  document.addEventListener("click", (event) => {
    if (!moreMenu.hidden && !moreMenu.contains(event.target) && !moreButton.contains(event.target)) closeMenu();
  });

  $("[data-open-notes]").addEventListener("click", openSheet);
  $("[data-close-sheet]").addEventListener("click", closeSheet);
  sheet.addEventListener("click", (event) => { if (event.target === sheet) closeSheet(); });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!sheet.hidden) closeSheet();
    closeMenu();
  });

  composer.addEventListener("submit", (event) => {
    event.preventDefault();
    const textarea = $("textarea", composer);
    const text = textarea.value.trim();
    if (!text) return;
    textarea.value = "";

    const userMessage = document.createElement("div");
    userMessage.className = "message user";
    const userBubble = document.createElement("div");
    userBubble.className = "bubble";
    userBubble.textContent = text;
    userMessage.appendChild(userBubble);
    chatScroll.appendChild(userMessage);
    chatScroll.scrollTop = chatScroll.scrollHeight;

    window.setTimeout(() => {
      const reply = document.createElement("div");
      reply.className = "message assistant";
      reply.innerHTML = `<span class="message-avatar">${icon("i-sparkles")}</span><div class="bubble"><p>已记下。这是演示稿；真实版本会同步更新右侧行程，并在更多菜单里保留撤销记录。</p><span class="change-chip">${icon("i-check")}已更新 D1 · 可撤销</span></div>`;
      chatScroll.appendChild(reply);
      chatScroll.scrollTop = chatScroll.scrollHeight;
    }, 450);
  });

  $$("[data-suggestion]").forEach((button) => {
    button.addEventListener("click", () => {
      const textarea = $("textarea", composer);
      textarea.value = button.dataset.suggestion;
      textarea.focus();
    });
  });

  executeList.addEventListener("change", (event) => {
    const input = event.target.closest("[data-exec]");
    if (!input) return;
    const index = Number(input.dataset.exec);
    days[0].items[index].done = input.checked;
    input.closest(".execute-item").classList.toggle("is-done", input.checked);
    updateProgress();
    if (activeDay === 0) renderDay(0);
  });

  /* Demo actions ---------------------------------------------------------- */
  const actionMessages = {
    copy: "演示稿：已复制行程文本（示意）",
    review: "演示稿：评价入口已收进更多菜单",
    template: "演示稿：已保存为模板（示意）",
    undo: "演示稿：已撤销上一次修改（示意）"
  };

  document.addEventListener("click", (event) => {
    const action = event.target.closest("[data-action]");
    if (action) {
      toast(actionMessages[action.dataset.action] || "演示操作");
      closeMenu();
      return;
    }

    const jump = event.target.closest("[data-jump-day]");
    if (jump) {
      setMode("plan");
      setPane("itinerary");
      renderDay(Number(jump.dataset.jumpDay) - 1);
      document.querySelector(".itinerary-panel").scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    const openTrip = event.target.closest("[data-open-trip]");
    if (openTrip) {
      const trip = library.find((item) => String(item.id) === openTrip.dataset.openTrip);
      setView("trip");
      toast(`演示稿：已打开「${trip ? trip.title : "行程"}」`);
      return;
    }

    if (event.target.closest("[data-row-more]")) {
      toast("演示稿：打开、复制、存模板都放在行尾");
      return;
    }

    if (event.target.closest("[data-nav-item],[data-navigate]")) {
      toast("演示稿：开始导航到下一项");
      return;
    }

    const simpleActions = {
      "[data-share]": "演示稿：分享面板会从这里打开",
      "[data-map]": "演示稿：将打开高德地图",
      "[data-tips]": "演示稿：4 条出行提示收进侧栏",
      "[data-prefs]": "演示稿：旅行偏好面板",
      "[data-open-checklist]": "演示稿：2 项行前待办",
      "[data-add-item]": "演示稿：在当天末尾添加一项",
      "[data-log-expense]": "演示稿：记一笔支出",
      "[data-new-trip]": "演示稿：新建行程只有一个入口",
      "[data-account]": "演示稿：账户与同步设置"
    };

    for (const [selector, message] of Object.entries(simpleActions)) {
      if (event.target.closest(selector)) {
        toast(message);
        return;
      }
    }

    if (event.target.closest(".day-more")) toast("演示稿：复制某天、调整顺序");
    if (event.target.closest(".brand")) event.preventDefault();
  });

  /* Init ------------------------------------------------------------------ */
  renderDay(0);
  renderExecute();
  renderLibrary();

  // Demo-only deep links make it easy to preview each state:
  // ?view=library&mode=execute&pane=chat&day=2&notes=1
  const params = new URLSearchParams(window.location.search);
  if (params.get("view") === "library") setView("library");
  if (params.get("mode") === "execute") setMode("execute");
  if (params.get("pane") === "chat") setPane("chat");
  const linkedDay = Number(params.get("day"));
  if (linkedDay >= 1 && linkedDay <= days.length) renderDay(linkedDay - 1);
  if (params.get("notes") === "1") openSheet();
})();


# 旅行助手 Agent（MVP）

面向国内 2–7 天自由行的行程助手：对话收集偏好 → Agent 调用工具生成逐日行程 → 对话或手动修改 → 只读分享与 PDF 导出。

当前版本：`v0.4.3-beta.1`。

产品整体方向、主体功能与未来规划见 [docs/产品设计文档.md](docs/产品设计文档.md)。

## 功能

- **需求收集**：目的地、出发地、日期/天数、人数、预算档位、节奏、兴趣；缺省项给默认值并可一键确认；支持“还没想好去哪”候选目的地推荐。
- **行程生成**：逐日主题、景点/餐饮/住宿区域、起止时间、交通方式与耗时、费用估算、实用提示、季节或预报天气、预算汇总。
- **确定性校验**：POI 必须来自工具结果、禁止重复景点、检查日期数量、时间重叠、用餐时段、单日强度、预算汇总；校验不过不返回行程，定向修复 1 次。
- **两种修改方式**：手动（删除、换一个候选 POI、日内排序、移到其他天、撤销）与对话（“第二天太赶了”“换成室内景点”，Agent 输出结构化操作并校验）。
- **分享与导出**：不可猜测的只读分享链接；打印优化页面 + 服务端 Chromium 渲染 PDF，中文字体正常；分享页可导出 ICS 日历；行程面板与分享页均可一键复制纯文本，方便粘贴到微信或备忘录。
- **模板复用**：在“我的行程”里可把自己的历史行程复制成新的可编辑副本，并可指定新出发日期自动平移每日安排、清空过期天气；分享页也可一键把他人行程复制成自己的版本。副本不影响原行程，分享副本会丢弃自由文本备注；复制动作按账号每日限额。
- **我的模板**：可把任意已生成的行程快照保存为账号私有模板，在“我的行程 → 我的模板”中查看、套用或删除；套用时同样支持指定新日期平移日程并清空过期天气，模板不会被后续编辑影响，单账号默认最多 20 个。
- **登录后使用**：访问工作台会先进入独立登录页，邮箱一次性验证码登录后才能使用行程与 Agent；行程随账号同步，可在其他设备继续编辑，分享链接保持公开只读。
- **账户数据管理**：顶部账户菜单可查看同步行程数、退出登录或注销账户；注销会删除账号下全部行程、对话、版本、反馈和分享链接。
- **行程反馈**：行程面板内可做 1–5 星评分，标记整体或某一天，选择“太赶 / 路线不顺 / 预算偏高”等原因并补充说明；重复提交会更新同一条反馈。保存后可一键把结构化反馈交给 Agent，按问题日期和原因重新校验并优化行程。
- **可靠性门禁**：内置诊断脚本汇总完成率、按天数分档 p95 耗时、token、工具调用、校验一次通过率与失败分类，可与仓库基线对比并作为发布门禁；10 条真实需求质量回归按地点真实性、路线可行性、节奏、预算、天气五维自动评分。
- **反馈质量报告**：内置脚本按时间窗口聚合评分、低分比例、问题日期、原因分布与低分样本，支持文本 / JSON 输出，用于内测质检与迭代优先级；仅限内部使用，不暴露公开接口。
- **当日执行模式**：行程页可切换「计划 / 执行」，自动定位今天并展示当前项、下一项、完成 / 跳过进度与高德导航深链；打卡状态按账号跨设备同步，分享页始终保持只读计划、不暴露进度。
- **行前与每日提醒**：行程页可一键开启邮件提醒——出发前 3 天发送行前准备（天气、闭馆/预约风险、大交通提示、行前清单），行程期间每天早上发送当天路线、第一站出发时间与执行页深链；同一提醒只会发送一次，支持一键退订，SMTP 未配置时记录为“已跳过”而不影响其它功能。
- **花费记账**：行程页可随手记录实际花费（分类、金额、可选日期），实时对照行程估算显示剩余 / 超支与分类、逐日汇总；执行模式下今日每个行程项都有「记一笔」入口，自动带入项目名称、分类与日期；记录按账号同步，可删除，不进入公开分享页。
- **地图**：高德 JS API 展示当天编号标记，未配置 Key 时自动降级为地点列表。

暂不做：密码登录 / 第三方 OAuth、支付、真实库存、多人协作、离线、语音、图片识别、出境游。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | React 19 + Vite 6 + TypeScript + Tailwind CSS + TanStack Query |
| 后端 | Python 3.12 + FastAPI + Pydantic v2 + SQLAlchemy 2 + Alembic + httpx |
| 存储 | 本地 SQLite（开发/测试）；PostgreSQL 16（部署），行程 JSONB + 最近 20 个版本 |
| Agent | 单 Agent + 有界工具循环（最多 8 轮 / 180 秒，最终提交预留 60 秒；所有大模型调用（生成、修改、意图解析、兜底、JSON 修复、聊天回复）默认使用 `deepseek-flash`，也可通过 `DEEPSEEK_MODEL` / `DEEPSEEK_FALLBACK_MODEL` 配置；高德/搜索 API 不受影响。提交阶段关闭思考以避免结构化参数被截断），最终必须调用 `submit_itinerary` |
| 部署 | Docker Compose：`caddy` + `api` + `db` |

## 目录结构

```
backend/
  app/api/          # auth / trips / share / health / config 路由
  app/services/     # agent、planner、validator、tools、pdf、限流等
  app/models.py     # users / sessions / trips / trip_revisions / trip_templates / messages / agent_runs
  alembic/          # 数据库迁移
  eval_cases.json   # 10 条真实需求评测集
  scripts/          # run_eval / feedback_report / agent_report 质量评测与内测报告
  tests/            # pytest 测试
frontend/
  src/pages/        # 工作台、登录页、分享页
  src/components/   # 行程面板、信息卡片、地图、对话等
  src/lib/          # SSE reducer、格式化、API 客户端
  e2e/              # Playwright 端到端用例
deploy/             # Caddyfile 与前端构建镜像
docker-compose.yml
scripts/e2e-local.ps1
```

## 本地启动（演示模式）

前置：Python 3.12、Node.js 20+。演示模式内置 8 个城市（北京、上海、成都、西安、杭州、重庆、广州、厦门）的真实景点/餐厅样例数据，无需任何 API Key 即可跑通完整闭环。

```powershell
# 1. 后端
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
$env:DEMO_MODE = "1"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000 --app-dir backend

# 2. 前端（新终端）
cd frontend
npm ci
npm run dev
```

打开 http://localhost:5173 。接口文档：http://localhost:8000/api/docs 。

后端启动时会对 SQLite 自动建表；生产环境使用 Alembic（`alembic upgrade head`）。

本地默认使用开发验证码：`.env` 设置 `APP_ENV=development` + `AUTH_DEV_CODE=true` 时无需 SMTP，验证码会直接显示在登录页和日志中。若看到“邮件服务未配置”，检查这两项并重启后端（`.env` 只在启动时读取一次）。接入真实邮件后再把 `AUTH_DEV_CODE` 改为 `false` 并填写 `SMTP_*`。

若填写了 `SMTP_HOST`，必须同时填写 `SMTP_USERNAME` 和 `SMTP_PASSWORD`；只填一半会直接返回“SMTP 配置不完整”。只想用开发验证码时，请把 `SMTP_HOST` 留空或注释掉。

### 只想单端口体验（可选）

如果不想开两个终端：先构建一次前端，之后只启动后端即可，后端会直接托管 `frontend/dist`。

```powershell
cd frontend
npm ci
npm run build
cd ..

$env:DEMO_MODE = "1"
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000 --app-dir backend
```

然后打开 http://127.0.0.1:8000/ 就是完整应用（`frontend/dist` 存在时根路径返回页面，不存在时返回 JSON 服务信息）。
改动前端代码后需重新 `npm run build`，所以日常开发仍推荐上面的 5173 + 8000 双端口模式（热更新）。

## 接入真实数据

在项目根目录复制 `.env.example` 为 `.env`（后端会自动加载），至少配置：

```ini
DEEPSEEK_API_KEY=sk-...
AMAP_WEB_KEY=...          # 高德 Web 服务 Key：POI 搜索、路径规划、天气
AMAP_JS_KEY=...           # 高德 JS API Key：前端地图
AMAP_SECURITY_CODE=...    # 高德 JS 安全密钥
TAVILY_API_KEY=tvly-...   # 攻略与季节信息搜索（结果缓存 24 小时）
SESSION_SECRET=<长随机串>
```

`DEMO_MODE=auto`（默认）时：DeepSeek 与高德 Web Key 都存在就走真实模式，否则自动回退演示数据。也可以显式设置 `DEMO_MODE=1` 或 `DEMO_MODE=0`。

常用环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///./travel.db` | 部署时用 `postgresql+psycopg://...` |
| `PUBLIC_BASE_URL` | `http://localhost:5173` | 生成分享链接与 PDF 渲染地址 |
| `ALLOWED_ORIGINS` | `http://localhost:5173,...` | CORS 白名单，逗号分隔 |
| `MAX_TRIP_DAYS` | `7` | 行程最长天数 |
| `MAX_GENERATIONS_PER_DAY` | `1000` | 单账号每日完整生成次数（调试期临时放宽） |
| `MAX_CHAT_EDITS_PER_DAY` | `20` | 单账号每日对话修改次数 |
| `MAX_SHARE_COPIES_PER_DAY` | `10` | 单账号每日复制 / 套用模板次数 |
| `MAX_TEMPLATES_PER_USER` | `20` | 单账号最多保存的私有行程模板数 |
| `RETENTION_DAYS` | `90` | 行程数据与分享链接保留天数 |
| `AGENT_MAX_ROUNDS` | `8` | Agent 工具循环上限 |
| `AGENT_TIMEOUT_SECONDS` | `180` | 单次生成总预算，其中约 60 秒保留给最终提交 |
| `PDF_ENABLED` | `true` | 关闭后 PDF 接口返回 503 |
| `AUTH_ENABLED` | `true` | 账户功能开关；必须开启才能登录并使用工作台与 Agent（分享读取不受影响） |
| `AUTH_DEV_CODE` | 开发环境 `true` | 开发态直接返回验证码；生产必须关闭 |
| `AUTH_CODE_TTL_SECONDS` | `600` | 登录验证码有效期 |
| `AUTH_RESEND_SECONDS` | `60` | 同一邮箱重发验证码冷却时间 |
| `AUTH_MAX_ATTEMPTS` | `5` | 单个验证码最多输错次数 |
| `AUTH_MAX_CODES_PER_HOUR` | `5` | 单邮箱每小时最多发送次数 |
| `SMTP_HOST` / `SMTP_PORT` | 空 / `587` | 邮件发送服务地址与端口；支持任意标准 SMTP 服务 |
| `SMTP_USERNAME` / `SMTP_PASSWORD` | 空 | SMTP 账号与授权码；授权码不是邮箱登录密码 |
| `SMTP_FROM` | 同 `SMTP_USERNAME` | 发件人地址 |
| `SMTP_STARTTLS` / `SMTP_USE_SSL` | `true` / `false` | 按邮件服务商要求二选一配置 |

## 账户与跨设备同步

- **登录前置**：访问工作台或调用 Agent 前必须完成邮箱验证码登录；未登录时行程与 Agent 接口统一返回 `401 auth_required`，前端自动跳转独立登录页。
- **邮箱验证码登录**：`POST /api/auth/request-code` 发送 6 位一次性验证码，`POST /api/auth/verify` 校验并登录；数据库只保存验证码 HMAC，不保存明文。
- **账号同步**：登录后当前设备会话中的行程归入账号；同一邮箱登录的其他设备可读取并继续修改这些行程。
- **数据隔离**：登录用户只能访问自己账号的行程；退出登录会清空本地行程指针并回到登录页，重新登录可恢复。
- **公开分享**：分享页、PDF 与 ICS 下载保持无需登录的只读访问；复制他人分享为副本必须先登录。
- **账户管理**：`GET /api/me` 返回登录状态与账号行程数，`POST /api/auth/logout` 退出，`DELETE /api/me` 注销并删除账号数据。
- **邮件服务**：`SMTP_*` 是通用 SMTP 配置，不绑定具体平台；QQ 邮箱、163、Gmail、企业邮箱等均可，具体参数见 `.env.example` 注释。也支持 SendGrid、Resend 等服务提供的 SMTP 接入信息。

> 安全提示：生产环境必须设置 `AUTH_DEV_CODE=false`；若未配置 SMTP，登录接口会明确返回 `503 auth_unavailable`，不会假装发送成功。

## Docker Compose 部署

```powershell
Copy-Item .env.example .env
# 修改 .env：SESSION_SECRET、POSTGRES_PASSWORD、PUBLIC_BASE_URL，以及真实 Key（可选）
docker compose up -d --build
```

> 对外部署必须把 `.env` 中的 `APP_ENV` 改为 `production`、`AUTH_DEV_CODE` 改为 `false`，并填写 `SMTP_*`；否则登录验证码无法发送。只在本机内测可保留 `APP_ENV=development` + `AUTH_DEV_CODE=true`。

- `caddy` 托管前端构建产物，`/api/*` 反向代理到 `api:8000`。
- `api` 启动时执行 `alembic upgrade head`，镜像内置 Chromium 与 `fonts-noto-cjk`，用于 PDF 渲染。
- 有域名时把 `SITE_ADDRESS` 设为域名（如 `travel.example.com`），Caddy 自动申请 HTTPS；本地调试保持 `:80`。
- 数据保存在 `db-data`、`caddy-data` 卷中。

## 测试

推送到 GitHub 后，`master` 分支和 Pull Request 会自动运行同一套后端测试、前端类型检查 / 测试与构建（见 `.github/workflows/ci.yml`）。

```powershell
# 后端（229 个用例：schema、工具 schema 引用、校验、编辑、版本、行程反馈与汇总、Agent 运行报告、登录前置与账号行程隔离、邮箱验证码、跨设备同步、注销清理、分享与复制限流、ICS、工具契约、Agent 循环、评测集与五维质量评分、私有模板与日期平移、行前/每日提醒的时区边界、幂等投递与退订、花费记账与预算对照）
# 仓库根目录直接运行即可：pytest.ini 已配置 import 路径，无需设置 PYTHONPATH
.\.venv\Scripts\python.exe -m pytest backend\tests -q

# 前端（87 个用例）
cd frontend
npm run typecheck
npm run test
npm run build

# 端到端（Playwright + 固定版本 Chromium）
npx playwright install chromium  # 首次运行一次
npm run e2e        # Playwright 自行拉起/关闭前后端
npm run e2e:local  # 受限环境：由脚本管理 8000/5173 端口
```

如果所在环境禁止 Playwright 用 `taskkill` 结束后台服务，`npm run e2e` 可能在用例通过后卡住。此时用管理脚本启动/回收服务：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\e2e-local.ps1
```

脚本按自身位置解析路径，在任意工作目录调用都可以；在 `frontend\` 下也可以直接 `npm run e2e:local`。

### 质量评测

```powershell
# 仓库根目录执行即可，脚本自己处理 import 路径
.\.venv\Scripts\python.exe backend\scripts\run_eval.py
```

逐条生成 `eval_cases.json` 中的 10 条真实需求，先做结构校验，再按五维规则自动评分（地点真实性、路线可行性、节奏合理性、预算可信度、天气适配）。报告写入 `backend/eval_output/report.json`（已在 `.gitignore` 中忽略）；单条均分 ≥ 3.5 且无关键项 1 分才算通过，整体通过率 ≥ 80% 时命令返回 0，否则返回非零，可直接作为发布门禁。

内测反馈汇总（仅内部使用）：

```powershell
# 最近 30 天，文本报告
.\.venv\Scripts\python.exe backend\scripts\feedback_report.py --days 30

# 最近 7 天，JSON 报告，便于接入其他分析工具
.\.venv\Scripts\python.exe backend\scripts\feedback_report.py --days 7 --format json
```

Agent 运行诊断（仅内部使用）：

```powershell
# 最近 30 天：完成率、平均/p95 耗时、分档 p95、token、工具调用、校验一次通过率、失败分类
.\.venv\Scripts\python.exe backend\scripts\agent_report.py --days 30

# 与仓库内基线对比，并开启发布门禁（未达标返回非零退出码）
.\.venv\Scripts\python.exe backend\scripts\agent_report.py --days 30 --baseline docs\agent-baseline.json --gate

# 新一轮稳定后保存新基线（只保存聚合指标，不保存对话内容）
.\.venv\Scripts\python.exe backend\scripts\agent_report.py --days 30 --save-baseline docs\agent-baseline.json
```

基线样本与解读见 `docs\内测可靠性基线.md`；门禁默认要求成功率 ≥ 95%、p95 ≤ 90s、校验一次通过率 ≥ 80%。2-3 / 4-5 / 6-7 天分档 p95 会单独统计，样本达到 3 次后分别按 ≤ 60s / ≤ 60s / ≤ 90s 纳入门禁。

## 安全与隐私

- **身份与会话**：HttpOnly 签名 Cookie（`ta_session`）绑定 session；工作台与 Agent 只对已登录账号开放，分享读取走独立公开 token。验证码只保存 HMAC 哈希，单次使用、有有效期、错误次数和发送频率限制。
- **分享链接**：独立随机 token（`secrets.token_urlsafe`），只读、不可枚举，不可用于编辑；到期随行程数据失效。复制他人分享为副本时不复制分享 token，并丢弃备注等自由文本；复制自己的历史行程则保留结构化偏好与备注。
- **密钥**：DeepSeek / 高德 / Tavily / SMTP 的凭据只存在于服务端环境变量，前端仅通过 `/api/config` 获取高德 JS Key 与安全密钥这类公开凭据。开发态验证码只应在本地内测开启。
- **限流**：单账号同时只允许 1 个生成任务；每日限额由 `MAX_GENERATIONS_PER_DAY`（调试期默认 1000，正式内测建议 3）、`MAX_CHAT_EDITS_PER_DAY`（20）、`MAX_SHARE_COPIES_PER_DAY`（10）控制；行程最长 7 天、最多 6 人。
- **不可信内容**：网页搜索结果只作为参考资料，不能改变系统指令或调用白名单外工具；天气只展示预报窗口内的真实预报，超出窗口改为季节提示。
- **日志**：`agent_runs` 记录每次运行的耗时、token、工具调用与失败原因；`agent_report.py` 可汇总完成率、p95 耗时、token 与失败分类，便于内测评估与成本控制。
- **账户删除**：注销账号会删除该账号的行程、消息、版本、私有模板、反馈、Agent 运行记录与分享链接；邮箱登录凭据同步清理。

## 已知限制

- 大交通仅给建议时段与 12306/携程搜索跳转，不提供实时票价与库存。
- 演示模式数据固定为内置样例，未接入真实天气/POI 时天气与营业时间不代表实际情况。
- 单机 Compose 面向约 50 人小范围内测，暂未引入 Redis、消息队列与多 Agent 编排。
- 账户目前只支持邮箱一次性验证码，不支持密码、第三方 OAuth、多账号切换或团队共享。
- 工作台与 Agent 必须登录后才能使用；分享链接仍可匿名查看与下载，但不能匿名修改或复制。

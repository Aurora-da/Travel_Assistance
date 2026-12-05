<div align="center">

<img src="docs/logo.svg" width="144" height="144" alt="随行标志">

<p>
<img src="https://img.shields.io/badge/React%2019-166B82?style=flat-square&amp;logo=react&amp;logoColor=white" alt="React 19">
<img src="https://img.shields.io/badge/TypeScript-265D99?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript">
<img src="https://img.shields.io/badge/Vite-6445A3?style=flat-square&amp;logo=vite&amp;logoColor=white" alt="Vite">
<img src="https://img.shields.io/badge/Tailwind%20CSS-08716F?style=flat-square&amp;logo=tailwindcss&amp;logoColor=white" alt="Tailwind CSS">
<br>
<img src="https://img.shields.io/badge/Python%203.12-9C591F?style=flat-square&amp;logo=python&amp;logoColor=white" alt="Python 3.12">
<img src="https://img.shields.io/badge/FastAPI-176B54?style=flat-square&amp;logo=fastapi&amp;logoColor=white" alt="FastAPI">
<img src="https://img.shields.io/badge/PostgreSQL%2016-354D79?style=flat-square&amp;logo=postgresql&amp;logoColor=white" alt="PostgreSQL 16">
<img src="https://img.shields.io/badge/Docker%20Compose-205DA4?style=flat-square&amp;logo=docker&amp;logoColor=white" alt="Docker Compose">
<img src="https://img.shields.io/badge/Caddy-635788?style=flat-square&amp;logo=caddy&amp;logoColor=white" alt="Caddy">
</p>

<h1>随行 · 旅行助手 Agent</h1>

<p><strong>从「想去哪」到「今天怎么走」，一份行程贯穿旅程。</strong></p>

<p>国内 2–7 天自由行 · 对话规划 · 当日导航 · 花费记账</p>

<p>
<a href="#docker-compose-部署">Docker 快速体验</a> ·
<a href="#界面设计预览">界面预览</a> ·
<a href="#技术栈">技术架构</a> ·
<a href="#公网部署">公网部署</a>
</p>

</div>

> [!TIP]
> **v0.4.3-beta.1** · 演示模式内置 8 个城市的样例数据，无需申请 API Key。

「想去成都玩三天，两个人，想吃川菜，第二天别太赶。」

你可以从这样一句话开始。随行会补齐日期、预算和旅行偏好，再把景点、餐饮、交通耗时与费用估算排成逐日时间线。出发前可以改路线、开提醒，到了当地就切换执行模式，查看下一站、打开导航、记录实际花费。

<p align="center"><img src="docs/route.svg" width="720" alt="旅程路线，从规划、出发到分享与复用"></p>

## 一份行程，四个使用场景

| 场景 | 你可以做什么 |
| --- | --- |
| 🧭 **出发前规划** | 让 Agent 推荐目的地或生成逐日行程。用「把第二天下午换成室内景点」调整安排，也可以手动替换地点、排序、跨天移动或撤销。 |
| 📍 **旅途中执行** | 查看当前项与下一项，标记完成或跳过，打开高德导航。随手记一笔，对照预计花费查看剩余预算或超支。 |
| 💌 **发给同行人** | 生成公开只读链接，同行人无需登录即可查看。支持 PDF、ICS 日历与纯文本，便于打印、导入日历或发到微信。 |
| 🗂️ **下次继续用** | 同一账号可跨设备编辑。复制历史行程或把它存为私有模板，指定新日期后自动平移每日安排并清理过期天气。 |

行前与每日邮件提醒可按行程开启。体验后也可以为整趟行程或某一天评分，把「太赶」「预算偏高」等反馈交给 Agent 继续调整。

## 界面设计预览

![随行静态改版稿，桌面规划模式](docs/design-demo/preview-desktop.png)

上图来自仓库内的静态改版提案，使用示例数据。提案还包含执行模式、行程库和移动端预览。参见 [交互稿与运行方式](docs/design-demo/README.md)。

## Agent 如何生成行程

1. **补齐需求**。收集目的地、日期、人数、预算和偏好，并让用户确认缺省值。
2. **查询地点与路线**。真实模式通过高德等工具查询候选地点、交通和天气，再生成结构化的逐日安排。
3. **校验后提交**。程序检查地点来源、重复景点、日期数量、时间冲突、用餐时段、单日强度和预算汇总。首次校验失败时允许一次定向修复，行程通过校验后才返回。

维护者可以运行质量评测和 Agent 诊断，用地点真实性、路线可行性、节奏、预算、天气，以及生成成功率和耗时等指标跟踪版本表现。参见 [质量评测](#质量评测)、[产品设计](docs/产品设计文档.md)与[内测可靠性基线](docs/内测可靠性基线.md)。

## Docker Compose 部署

用 Docker 在自己的电脑上先跑通一份成都行程。从此处开始只需启动 Docker，并准备一份仓库源码。演示模式使用内置数据，无需 Python、Node.js、邮件服务或第三方 API Key。

### 1. 检查 Docker 并打开项目目录

Windows 和 macOS 可启动 Docker Desktop，Linux 可使用 Docker Engine 和 Compose 插件。在终端执行 `docker info` 和 `docker compose version`，确认 Docker 引擎和 Compose 都可用。

已有源码时，直接在含有 `docker-compose.yml` 的目录打开终端。通过 Git 获取源码时，执行以下命令。

```sh
git clone https://github.com/Aurora-da/Travel_Assistance.git
cd Travel_Assistance
```

### 2. 创建本地配置

首次部署时复制配置模板。已有 `.env` 时直接编辑它。

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```sh
# macOS / Linux
cp .env.example .env
```

用文本编辑器打开 `.env`，找到下列各行并更新。为 `SESSION_SECRET` 和 `POSTGRES_PASSWORD` 分别生成不同的随机字符串。数据库密码可使用随机生成的字母和数字，以便直接用于 Compose 的数据库连接地址。

```dotenv
APP_ENV=development
AUTH_DEV_CODE=true
SMTP_HOST=
DEMO_MODE=1
SITE_ADDRESS=:80
PUBLIC_BASE_URL=http://localhost
ALLOWED_ORIGINS=http://localhost
```

### 3. 构建并打开网页

```sh
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

首次运行会下载镜像、安装依赖并构建前端。看到 `db` 和 `api` 为 `healthy`，且 `caddy` 正在运行后，打开 [随行工作台](http://localhost) 或访问 [健康检查](http://localhost/api/health)。

在登录页填写邮箱，点击发送验证码，再输入页面显示的开发验证码。登录后输入「想去成都玩三天，两个人」，确认偏好并生成第一份行程。

| 遇到的情况 | 怎么检查 |
| --- | --- |
| Docker 无法连接 | 启动 Docker Desktop 或 Docker Engine，重新执行 `docker info`。 |
| 端口已被占用 | 检查是否有其他服务使用 80 或 443，释放端口后重新执行启动命令。 |
| 网页打不开或启动失败 | 运行 `docker compose ps -a`，再执行 `docker compose logs --tail=100 db api caddy` 查看报错。 |
| 登录页提示邮件服务未配置 | 核对 `.env` 中的 `APP_ENV=development`、`AUTH_DEV_CODE=true` 和空的 `SMTP_HOST`，然后执行 `docker compose up -d` 应用配置。 |

停止服务时运行 `docker compose down`，数据库卷会保留。修改 `.env` 后运行 `docker compose up -d`，更新源码后运行 `docker compose up -d --build`。如果要修改已经初始化的数据库密码，也要同步更新 PostgreSQL 用户密码。

### 公网部署

准备有公网入口的服务器和域名。将域名解析到服务器，放通入站 TCP 80 和 443，供 Caddy 签发证书和提供 HTTPS。对外开放前，在服务器上的 .env 中完成以下配置。

> [!IMPORTANT]
> 开发验证码仅供本机体验。公网部署需配置 SMTP，并关闭开发验证码。

```dotenv
APP_ENV=production
SITE_ADDRESS=travel.example.com
PUBLIC_BASE_URL=https://travel.example.com
ALLOWED_ORIGINS=https://travel.example.com
AUTH_ENABLED=true
AUTH_DEV_CODE=false
```

把示例域名换成自己的域名，填写 [配置模板](.env.example) 中的 `SMTP_HOST`、`SMTP_PORT`、`SMTP_USERNAME` 和 `SMTP_PASSWORD`，并按邮件服务商要求选择 STARTTLS 或 SSL。可保留 `DEMO_MODE=1` 先验收部署，再按需[接入真实数据](#接入真实数据)。

执行 `docker compose config --quiet` 和 `docker compose up -d --build`，随后用自己的 HTTPS 域名访问工作台，验证邮件验证码能够送达、登录后能够生成行程，并打开一次分享链接。容器启动时会自动运行数据库迁移。数据库保存在 `db-data` 卷，Caddy 证书保存在 `caddy-data` 卷。

## 源码开发（演示模式）

前置环境为 Python 3.12 和 Node.js 20+。演示模式内置 8 个城市（北京、上海、成都、西安、杭州、重庆、广州、厦门）的真实景点/餐厅样例数据，无需任何 API Key 即可跑通完整闭环。

```powershell
# 1. 后端（在仓库根目录运行）
Copy-Item .env.example .env  # 首次启动时执行，已有 .env 可跳过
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
Travel_Assistance/
  backend/
    app/
      api/                # auth / trips / templates / collaboration / share / reminders / health / config 路由
      core/               # 配置、数据库会话与依赖注入
      services/
        agent/            # Agent 循环、LLM 客户端、意图解析与提示词
        planning/         # 行程生成、校验、日历、地点与演示数据
        trips/            # 行程读写、版本、复制与序列化
        reports/          # 质量评测与内测报告
        notifications/    # 邮件与提醒
        auth.py           # 登录与账号服务
        chat_service.py   # 对话编排
        expenses.py       # 花费账本
        pdf.py            # PDF 导出
        rate_limit.py     # 限流
      models.py           # users / sessions / trips / trip_revisions / trip_templates / messages / agent_runs 等
      schemas.py          # API 请求与响应模型
      main.py             # FastAPI 应用入口
    alembic/              # 数据库迁移
    eval_cases.json       # 10 条真实需求评测集
    scripts/              # run_eval / feedback_report / agent_report 质量评测与内测报告
    tests/                # pytest 测试（仅本地维护，不提交远程）
  frontend/
    src/
      app/                # 应用入口与根组件
      pages/              # 工作台、行程库、登录页、分享页、同行协作
      components/         # 按领域分组的组件
        ui/  auth/  layout/  itinerary/  chat/
        library/  settings/  expenses/  trips/  collaboration/
      api/                # 后端接口客户端
      lib/                # SSE reducer、格式化、执行与反馈逻辑
      types/              # 共享类型定义
    e2e/                  # Playwright 端到端用例（仅本地维护，不提交远程）
  docs/                   # 产品文档、设计稿与静态演示
  deploy/                 # Caddyfile 与前端构建镜像
  scripts/                # 本地开发与端到端辅助脚本
  docker-compose.yml
```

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

## 测试

测试文件仅在本地维护，不提交到远程仓库（见 `.gitignore`）。推送到 GitHub 后，CI 会运行前端的类型检查与构建；若当前检出中不存在测试目录，则自动跳过对应的测试步骤（见 `.github/workflows/ci.yml`）。

```powershell
# 后端
# 仓库根目录直接运行即可：pytest.ini 已配置 import 路径，无需设置 PYTHONPATH
.\.venv\Scripts\python.exe -m pytest backend\tests -q

# 前端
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

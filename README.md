# 超声智慧课程平台

面向医学影像（超声）研究生教学的智慧课程平台，支持管理员、教师、学生三种角色。

## 功能

| 模块               | 说明                                                     | 可见角色     |
| ------------------ | -------------------------------------------------------- | ------------ |
| 教学总览           | 学期进度、学习数据概览                                   | 全部         |
| 病例库浏览         | 按系统、病种浏览病例图文，记录浏览时长                   | 全部         |
| 题库练习           | 按题集练习、即时判分、练习记录                           | 全部         |
| AI 图像判读        | 上传或选取超声图像，由大模型给出判读结果；病例引导式训练 | 全部         |
| 学情统计           | 章节掌握度（按课程六大系统）、学生画像、AI 学习建议      | 管理员、教师 |
| 用户 / 班级 / 学期 | 账号管理（含邀请、批量操作）、授课班级、学期设置         | 管理员       |
| 设置               | 个人资料、头像、密码、外观；AI 模型配置（仅管理员）      | 全部         |

## 技术栈

- **前端**：React 19、TypeScript、Vite、TanStack Router / Query、Zustand、axios、shadcn/ui（Tailwind CSS + Radix UI）、react-hook-form + zod、ECharts
- **后端**：Python 3.13、Flask 3、SQLAlchemy 2 + Flask-Migrate（Alembic）、Flask-JWT-Extended、pydantic 2、Pillow
- **数据库**：PostgreSQL 16
- **AI 模型**：支持 Anthropic Messages API 与 OpenAI Chat Completions API 两种格式，可配置自定义服务地址；未配置模型时返回演示结果
- **测试**：前端 Vitest（浏览器模式，Playwright）；后端 pytest（真实 PostgreSQL）
- **部署**：单镜像（gunicorn 同时提供页面与 `/api`）+ PostgreSQL，HTTPS 由服务器反向代理负责

## 目录结构

```
├── src/                     # 前端
│   ├── main.tsx             # 入口
│   ├── routes/              # 文件路由（routeTree.gen.ts 自动生成，勿手改）
│   ├── features/            # 业务模块：cases、question-bank、ai-reading、learning-stats、users ...
│   ├── lib/api/client.ts    # axios 封装：token 注入、过期自动刷新
│   ├── lib/permissions.ts   # 前端路由的角色可见性
│   └── components/          # 布局与通用组件（ui/ 为 shadcn 组件）
├── backend/
│   ├── app/
│   │   ├── api/             # 接口（Blueprint，统一挂在 /api）
│   │   ├── services/        # 业务逻辑（AI 判读、病例训练、学情统计、练习等）
│   │   ├── models/          # 数据模型：identity / content / activity
│   │   ├── auth/            # @auth_required 鉴权装饰器
│   │   ├── cli/             # flask 命令行：内容导入、演示数据、创建管理员
│   │   └── config.py        # 配置（全部来自环境变量）
│   ├── content/             # 公开教学内容：病种、病例、题库、AI 示例及图片
│   ├── migrations/          # 数据库迁移
│   └── tests/               # 后端测试
├── deploy/README.md         # 生产部署说明
├── docker-compose.dev.yml   # 开发环境
└── docker-compose.prod.yml  # 生产环境
```

## 本地开发

需要 Docker。启动前端（Vite）、后端（Flask）和数据库三个容器，后端启动时会自动执行数据库迁移：

```bash
docker compose -f docker-compose.dev.yml up --build
```

首次启动后初始化数据（导入教学内容 + 演示账号 + 演示学习记录）：

```bash
docker compose -f docker-compose.dev.yml exec api flask seed all
```

打开 <http://localhost:5173>。开发环境开启了演示登录，可以用 `admin@demo.com`、`teacher@demo.com`、`student@demo.com` 登录，密码 `demo1234`。

| 端口 | 服务                                          |
| ---- | --------------------------------------------- |
| 5173 | 前端（`/api` 代理到后端）                     |
| 5000 | 后端接口                                      |
| 5433 | PostgreSQL（账号、密码、库名均为 `chongqin`） |

不用 Docker 跑前端时：`pnpm install && pnpm dev`，`/api` 默认代理到 `http://localhost:5000`（可用 `VITE_API_PROXY_TARGET` 修改）。

### 常用命令

在 `api` 容器内执行（`docker compose -f docker-compose.dev.yml exec api <命令>`）：

| 命令                           | 作用                                       |
| ------------------------------ | ------------------------------------------ |
| `flask seed all`               | 一键初始化演示环境                         |
| `flask seed accounts`          | 创建当前学期、班级与演示账号               |
| `flask seed history`           | 重新生成演示学习记录                       |
| `flask content import`         | 导入 / 更新 `backend/content` 中的教学内容 |
| `flask content licenses`       | 按许可统计已发布病例                       |
| `flask training import <目录>` | 导入病例训练（见下文“院内病例”）           |
| `flask users create-admin`     | 交互式创建管理员账号                       |
| `flask db migrate -m "说明"`   | 修改模型后生成迁移                         |

## 测试与检查

```bash
# 前端
pnpm lint
pnpm format:check
pnpm test            # 首次需要 pnpm test:browser:install 安装 Chromium
pnpm build

# 后端（使用开发环境中的 chongqin_test 测试库）
docker compose -f docker-compose.dev.yml exec api pytest
```

CI（`.github/workflows/ci.yml`）在推送 `main` 时运行前端的 lint、格式检查、单测和构建。

## 部署

推送 `v*` 标签时由 GitHub Actions 构建镜像 `ghcr.io/peanut2001/chongqin_admin`。服务器上只需要 `docker-compose.prod.yml` 和 `.env.prod`，详见 [deploy/README.md](deploy/README.md)。

生产环境需要注意：

- `JWT_SECRET_KEY`、`MEDIA_SIGNING_KEY`、`MODEL_KEY_SECRET` 缺失或仍是开发默认值时，应用会拒绝启动；
- 演示登录默认关闭，由 `ALLOW_DEMO_LOGIN` 控制，可运行时开关，无需重新打包；
- AI 模型的 API Key 在“设置 → AI 模型”中填写，加密保存在数据库中。

## 教学内容与许可

`backend/content` 中的病例来自 PubMed Central 开放获取的公开病例报告，每个病例都保留了出处（PMCID、标题、作者、期刊、DOI）与许可：绝大多数为 CC BY，少量为 CC BY-NC / CC BY-NC-SA（仅限非商业教学使用）。

**院内病例不进入本仓库。** 本仓库公开，医院提供的病例须脱敏后放在被 git 忽略的 `backend/content-private/`，通过 `flask training import` 导入数据库。

## 致谢与许可证

前端界面基于 [shadcn-admin](https://github.com/satnaing/shadcn-admin)（MIT License，© Sat Naing）改造。本项目以 [MIT License](LICENSE) 发布（© 2026 peanut2001）。

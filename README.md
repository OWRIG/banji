# 班主任工作台

给老师用的班级数据工作台，按班级、学科记录检查、待过关、考试成绩、积分和学生档案。网页、命令行、AI agent 三种方式都能用，数据在老师自己手里。

- **今天要追谁**：「今天」按班显示待登记、待过关和最近考试，可折叠。补过后在该班的「检查 → 待过关」点「已过关」。
- **课上记得快**：输入后自动保存，按回车跳下一位；可以从 Excel 整列粘贴；满分、请假一键填。未保存的输入在本页保留草稿，刷新后可恢复；页面会明确显示保存状态。
- **当天未登记提醒**：新建默写、背书表默认开启当天未登记扣 1 分（可取消）。按北京时间建表当天结束后结算，补填或主动清空登记会退回扣分，请假、免测不扣。旧表不会追扣。服务启动及每分钟自动结算，分值和开关可在「数据与设置 → 自动积分」调整。
- **加分、扣分**：老师可用自己的常用原因，也可以现场填写。默写满分、背书一次过默认自动加 1 分。学生档案能查看全部积分，编辑手动记录，点自动积分的来源可修改相关登记。
- **点错能撤销**：每一次修改都有记录（谁、什么时候、做了什么），网页、命令行、agent 的操作都能撤销。
- **让 AI 帮忙**：内置 MCP 服务，Claude、Codex 等 agent 可以直接查待过关、登记成绩、写周报。
- **数据安全**：每天自动备份；只存学号、姓名、性别、小组，不存家长信息和身份证号。

> 成绩和积分排名只供老师本人参考，请不要公开学生的成绩和排名。

## 两种部署方式

| | 本地部署 | 云端部署 |
|---|---|---|
| 适合 | 先用起来、数据不出电脑 | 手机随时随地要用 |
| 跑在哪 | 自己的 Mac | 自己租的云服务器（Docker） |
| 手机访问 | 同一 Wi-Fi 或 Tailscale，电脑要开着 | 任何地方 |
| 怎么装 | 见下面「本地部署」 | 见 [deploy/DEPLOY.md](deploy/DEPLOY.md)，可以直接交给 agent 执行 |

两种方式的数据就是同一个数据库文件，可以随时迁移（`banji backup` → `banji restore`）。

### 本地部署（macOS）

需要 [Node.js](https://nodejs.org) 22.12 以上和 [pnpm](https://pnpm.io)。

```bash
pnpm install
bin/banji service install          # 开机自动启动；加 --lan 允许同一 Wi-Fi 的手机访问
```

然后浏览器打开 http://localhost:3000，创建账号。**第一个创建的账号就是主人，之后自动关闭注册。**

这条命令会生成 `.env`（登录密钥、备份目录），每日备份默认放在「文稿/班级工作台备份」。

### 云端部署

按 [deploy/DEPLOY.md](deploy/DEPLOY.md) 操作：准备一台装了 Docker 的服务器和一个域名（国内服务器需要 ICP 备案），`docker compose up -d --build`，Caddy 会自动配置 HTTPS。

## 导入名册

在「数据与设置 → 导入名册」粘贴 JSON（格式见 [examples/roster.example.json](examples/roster.example.json)），或者：

```bash
bin/banji import 名册.json          # 先预览
bin/banji import 名册.json --yes    # 确认导入
```

Excel 名单格式五花八门，最省事的办法是让 agent 读你的 Excel，整理成上面的格式再导入。

第一次使用可跟着「今天 → 开始使用」导入名册。侧栏每班一个入口，默认打开座位看板，也可切到概览、学生、检查、考试和积分。「学生」可跨班搜索。检查页记住每班上次选的学科，新建时沿用，选全部学科时默认英语。学科可自定义。网页导航的「使用说明」也有每天的操作步骤、撤销方法和 AI 助手连接说明。


座位默认按小组、学号排列。点「调整座位」可拖动，手机上依次点选两个座位即可交换。点学生卡片可看成绩走势、待过关、近期积分和谈话记录，也能直接记分。

## 命令行

`bin/banji` 直接读写本机的数据库，网页服务没开也能用。常用命令：

```bash
banji brief                                  # 今日概览
banji call seats.get '{"class":"705"}'          # 查看座位和未排座学生
banji call brief.today '{"class":"705","subject":"数学"}'
banji pending 705                            # 705 班待过关名单
banji record 12 李明=95 王芳=请假 张三=100    # 登记第 12 场检查
banji deduct 未交作业 李明 王芳               # 手动扣分
banji call points.add '{"students":["李明"],"delta":1,"note":"课堂表现好"}'  # 手动加分
banji undo                                   # 撤销最近一次操作
banji history                                # 操作记录
banji ops                                    # 全部操作；banji call <操作> '<JSON>' 调用任意操作
```

## 让 AI 助手帮忙

MCP 让 AI 助手在你授权后直接查询和操作工作台。网页「使用说明 → 让 AI 助手帮忙」提供可复制的配置。

**本机电脑**：Claude Desktop 可在 Settings → Developer → Edit Config 中添加以下配置。将路径替换为实际安装路径，保存并重启 Claude Desktop：

```json
{ "mcpServers": { "banji": { "command": "/项目路径/bin/banji", "args": ["mcp", "--name", "claude"] } } }
```

**远程（手机或云端）**：在网页「数据与设置 → 远程 AI 助手访问」生成令牌，从使用说明复制带当前地址的配置。替换令牌占位文字后，在 Cherry Studio「设置 → MCP → MCP 服务器 → 添加 → 从 JSON 导入」粘贴并启用。其他客户端可用可流式传输的 HTTP（Streamable HTTP），地址是工作台网址加 `/mcp`，请求头是 `Authorization: Bearer <令牌>`。

系统不管理老师职责。请告诉 AI 助手你负责哪些班、哪些科，方便它按职责汇报。连接后可以选「开始使用班级工作台」（`getting_started`），或说「705 班数学谁还没过关？」「给第一组每人加 1 分，原因是课堂表现好」。助手可以查询、登记、销账、手动加扣分和撤销。修改会记录由哪个助手执行，导入名册、删除场次等操作需要先由老师确认。

## 开发

本项目基于 [磐石 Panshi](https://github.com/OWRIG/panshi) 模板：React + Hono + SQLite + Drizzle + zod。给 AI 协作者的开发规则在 [AGENTS.md](AGENTS.md)。

```bash
pnpm dev       # 开发环境
pnpm check     # 类型、代码规范、测试，必须全部通过
```

设计思路见 [docs/design.md](docs/design.md)。

# Day 1 环境验证记录

- 日期：2026-12-24（Asia/Hong_Kong）
- 对应任务：下载并运行 Juice Shop；打开首页确认可登录、可搜索；写清测试范围（测什么、不测什么）
- 结论：**通过**。系统可访问，首页 / 登录 / 搜索均在真实 Chrome 中验证成功；未启用备用方案。
- 实际墙钟用时：约 25–30 分钟（23:28 开始，含下载排障与等待确认 VPN；Day 1 预算 1.5 小时，未超时）

## 1. 实际环境与来源

| 项目 | 实际值 |
|---|---|
| 操作系统 | Windows 11 家庭版 中文版 |
| Node.js | v22.23.2 |
| npm | 10.9.8 |
| Python | 3.10.6 |
| Git | 2.55.0.windows.5 |
| Chrome | 158.0.8127.108 |
| 被测系统 | OWASP Juice Shop v20.5.0（Node 22 / win32 x64 预编译包） |
| 访问地址 | <http://localhost:3000> |
| 解压后的应用目录 | `juice-shop/juice-shop_20.5.0/` |
| 启动命令 | 在应用目录执行 `node build/app` |
| 服务日志 | `logs/juice-shop.out.log`（stderr：`logs/juice-shop.err.log`） |
| 本次启动的 Node PID | 30308（写入 `logs/juice-shop.pid`） |

下载包来源：GitHub Release `v20.5.0` 的 `juice-shop-20.5.0_node22_win32_x64.zip`，大小 77,353,840 字节。

- 下载地址：<https://github.com/juice-shop/juice-shop/releases/download/v20.5.0/juice-shop-20.5.0_node22_win32_x64.zip>
- 本地 SHA-256：`FDB31EF80AD281B69B33B306C9FF4F952AF356BAD66677FE54FD668C77173623`
- GitHub Release API 返回的官方摘要：`sha256:fdb31ef80ad281b69b33b306c9ff4f952af356bad66677fe54fd668c77173623`，**一致**
- 解压文件数 17,993，与压缩包内文件条目数一致；`build/app.js`、`frontend/dist` 均存在。

下载说明：命令行直连 GitHub 很慢（单连接约 10–22 KB/s）。VPN 开启后系统代理为 `127.0.0.1:7897`，但 `curl` 默认没有走它；随后在**单次命令**中使用 `curl.exe -x http://127.0.0.1:7897` 走代理，整包下载成功。没有修改系统代理或 npm 全局镜像配置。

## 2. Day 1 验收结果

| 编号 | 检查项 | 实际操作 / 观察 | 结果 |
|---|---|---|---|
| D1-V01 | 服务可启动、首页可访问 | `node build/app` 启动；日志出现 `Server listening on port 3000`；`GET http://127.0.0.1:3000/` 返回 HTTP 200，页面 `<title>` 为 `OWASP Juice Shop` | 通过 |
| D1-V02 | 首页可正常展示 | 无头 Chrome 以 1440×1000 打开首页；关闭欢迎弹窗和 Cookie 提示后，首页显示 16 个商品卡片，分页文字为 `1 – 16 of 46`，首个商品为 `Apple Juice (1000ml)` | 通过 |
| D1-V03 | 可登录（真实 UI） | 进入 `#/login`，在邮箱、密码输入框填入默认演示账号 `admin@juice-sh.op` / `admin123`，点击 `button#loginButton`。登录后 `localStorage` 存在 `token`；重载到 `#/` 后仍保持登录；账户菜单显示 `admin@juice-sh.op` 和 `Logout` | 通过 |
| D1-V04 | 可搜索（真实 UI） | 点击顶部 `Open search`，在可见搜索框输入 `apple` 并回车；路由变为 `#/search?q=apple`，分页文字 `1 – 3 of 3`，结果为 `Apple Juice (1000ml)`、`Apple Pomace`、`Pineapple Juice (1000ml)` | 通过 |

### 观察与说明

- 使用默认管理员演示账号登录后，Juice Shop 弹出 `Password Strength`、`Login Admin` 两条“挑战完成”奖励横幅。这是教学靶场的预期行为，**不是缺陷**，不写入缺陷清单；页面重载后横幅不再显示。
- 首次打开时浏览器语言提示条显示 `Language has been changed to English` / `Force page reload`；点击重载后提示条消失，不影响验证。
- Day 1 的 4 项检查只是**环境可用性冒烟**，**不计入** Day 2 的正式测试用例数、缺陷数，也不计入 Day 7 起的 Selenium 自动化用例数。
- 本次未执行 Day 2 的手工用例设计 / 缺陷记录，也未执行接口测试和 Selenium 自动化；这些按两天计划从 Day 2 开始。

## 3. 证据文件

| 证据 | 文件 |
|---|---|
| 首页正常展示 | [day1-home.png](../screenshots/day1-home.png) |
| 登录成功：账户菜单显示账号与 Logout | [day1-logged-in.png](../screenshots/day1-logged-in.png) |
| 搜索 `apple` 得到 3 条结果 | [day1-search.png](../screenshots/day1-search.png) |
| 机器可读的冒烟结果（PASS、时间戳、文案） | [day1-smoke-evidence.json](evidence/day1-smoke-evidence.json) |
| 冒烟脚本（Chrome CDP，非后续 Selenium 自动化） | [day1-browser-smoke.mjs](../scripts/day1-browser-smoke.mjs) |
| 服务启动日志 | `logs/juice-shop.out.log`、`logs/juice-shop.err.log` |

复跑冒烟：在项目根目录执行 `node scripts/day1-browser-smoke.mjs`（需 Juice Shop 已在 3000 端口运行；脚本假设 Chrome 位于 `C:/Program Files/Google/Chrome/Application/chrome.exe`，并使用 9333 调试端口和 `logs/chrome-profile-day1` 临时配置目录）。

## 4. 后续如何启动 / 停止服务

### 推荐：根目录启动脚本

在项目根目录执行（PowerShell 7）：

```powershell
pwsh -File .\start-juice-shop.ps1
# 或启动后自动用默认浏览器打开首页
pwsh -File .\start-juice-shop.ps1 -OpenBrowser
```

脚本 [start-juice-shop.ps1](../start-juice-shop.ps1) 会启动 `node build/app`、等待首页返回 HTTP 200，并将 PID 与日志写入 `logs/`。若 Juice Shop 已在 3000 端口运行，不会重复启动；若 3000 被其他进程占用会报错退出。

### 手动方式（等价）

```powershell
# 前台启动：在终端里按 Ctrl+C 停止
cd juice-shop/juice-shop_20.5.0
node build/app

# 或在项目根目录后台启动并记日志
$wd = (Resolve-Path 'juice-shop/juice-shop_20.5.0').Path
$p = Start-Process node -ArgumentList 'build/app' -WorkingDirectory $wd -RedirectStandardOutput (Join-Path $PWD 'logs/juice-shop.out.log') -RedirectStandardError (Join-Path $PWD 'logs/juice-shop.err.log') -PassThru -WindowStyle Hidden
$p.Id | Set-Content logs/juice-shop.pid
```

### 推荐：根目录停止脚本

在项目根目录执行（PowerShell 7）：

```powershell
pwsh -File .\stop-juice-shop.ps1
```

脚本 [stop-juice-shop.ps1](../stop-juice-shop.ps1) 会检查 3000 端口监听进程和 `logs\juice-shop.pid`，只有确认是 `node.exe` 且命令行为 `build/app` 的本项目 Juice Shop 才停止；如果 3000 被其他程序占用，会报错退出而不会误杀。未在运行时重复执行也正常（退出码 0），停止后会清理 PID 文件。

如果不用脚本，也可手动停止后台服务：`Stop-Process -Id (Get-Content logs/juice-shop.pid)`（在项目根目录执行）。如果 PID 文件不存在或已过期，可在根目录用 `Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object OwningProcess` 找到监听 3000 的进程，再用 `Stop-Process -Id <PID>` 结束。

## 5. 交付与下一步

- Day 1 范围说明：[测试范围说明.md](测试范围说明.md)
- 下一步（Day 2）：探索系统，用等价类、边界值、场景法设计登录、商品搜索约 20 条用例并手工执行，开始记录真实缺陷。
- 止损：Day 1 未触发止损，不用切换到 SauceDemo + Petstore 备用方案。
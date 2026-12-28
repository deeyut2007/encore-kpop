# 部署与维护

## 三种运行方式

| 组件 | 用途 | 状态保存位置 |
| --- | --- | --- |
| `web/` 与 GitHub Pages | 面向访客的只读界面。公开版每次构建附最新的可展示数据 | 发布文件与 GitHub Actions 缓存 |
| Go 服务 | 桌面安装版、自建内网服务、来源管理和人工复核 | 单实例持久数据目录 |
| `hosting/worker.mjs` 与 SQLite | 公开版生成器也复用这一组官网解析规则。可单独接到带鉴权的私有 Worker | 本地 SQLite 或兼容 D1 的数据库 |

客户端没有公开写接口。运行中的 Go 服务会重新读取自己的 `config.json`。修改仓库目录和重新部署静态页面是独立操作。公开版只发布前端文件和可展示的数据字段。请勿将包含密钥的环境文件、Google 项目配置、私人地址、原始队列或审计日志提交到仓库。

## 运行 Go 服务

Go 1.23 或更高版本，标准库依赖。以下命令在仓库根目录执行。

```sh
go test -count=1 .
go vet .
go build -trimpath -o encore-service .
mkdir -p data
./encore-service -data ./data -listen 127.0.0.1:17623
```

若使用已下载的 Linux x64 程序，可省略构建，用下列命令启动。

```sh
chmod +x encore-linux-x64
./encore-linux-x64 -data ./data -listen 127.0.0.1:17623
```

浏览器访问 `http://127.0.0.1:17623/`。健康检查为 `GET /status`，正常返回 Encore。用 `GET /api/v1` 读取 Groups、Sources、Notices、Events、Health、History 和 Updated。前端直接请求完整公开目录，默认允许跨域读取。写入只在文件系统进行。桌面 Windows 使用 17623，Mac 外壳使用 17625。

多端共用时，在可信网络的 HTTPS 反向代理后提供服务。为后端设置访问限制，只转发所需路由。禁止将数据目录做成静态文件目录。不要把未配置保护的 Go 服务或 Worker 写入接口直接暴露至公网。客户端输入不含 `/api/v1` 的根地址。iPhone 的 127.0.0.1 只指向手机自身。

Linux 常驻部署可参考 [systemd 示例](../deploy/encore.service)。该示例假定程序位于 `/opt/encore/encore-linux-x64`，数据目录为 `/var/lib/encore`，仅监听回环接口。更新程序前应先停止服务并备份配置。避免并发写同一目录。

## 维护来源和复核公告

1. 首次启动会复制默认配置。维护时编辑数据目录内的 `config.json`。Groups 使用稳定 ID，Members 每项依次为成员 ID、显示名和多语别名。跨组合关系按档案单独记录。
2. 在 Sources 记录官方发布方、平台、账号、原文前缀、归属证据和核验原因。Feed 与 Mode 选择支持的解析器，Minutes 为检查间隔，人工来源设为 0。服务约每分钟检查到期情况。新增栏目若使用全新页面格式，需要补相应解析器和测试。
3. 在 Notices 中记录公告唯一 ID、URL、来源 ID、复核人和核验说明。自动源还需提供 Checks。多个平台公告各用独立 ID。发布时间未知时留空。不得用本站抓取时间代替官方发布时间。
4. Events 的 Refs 引用公告，Tickets 各阶段也有独立 Refs。仅公布团名时 Members 留空。At 接受空字符串、当地日期或当地日期和时分，Zone 使用 IANA 时区。Until 保存区间结束时间。按场次沿用 ID 处理延期、取消、阵容及票期修改，跨多场的同一票期复用阶段 ID。
5. 停止服务并备份数据。准备带 Notices 和 Events 数组的补丁，可参照 `config.json` 中已有的 `mbc` 与 `mbc30` 记录。补丁须给完整事件，旧的引用将保留。按下面命令复核、同步，再启动服务。

```sh
./encore-service -data ./data -review patch.json
./encore-service -data ./data -sync -export ./data/checked.json
```

`state.json` 保存检查元数据、候选队列和当前结果，`audit.jsonl` 保存批次记录。定期备份并轮转日志。导出为 JSON 便于检查，改用 `-export web/data.js` 可生成前端快照。更新本地服务无需重新打包客户端。替换内置启动数据时要保持配置、`bootstrap.json` 和 `web/data.js` 一致，不要将含候选、敏感字段或个人记录的运行状态直接提交。

可选的 JYP 浏览器采集需要 Chrome、Node.js 与 Playwright。在数据目录安装 Playwright 后，启动服务时设置 `ENCORE_BROWSER_READER=1`。读取器按组生成月历缓存，并尝试匹配 STARSHIP 名录。它不属于 GitHub Pages 的定时采集范围。

社交媒体适配器默认关闭。只有获得对应平台许可后，才在受控服务端注入所需环境变量。Instagram 需要业务账号相关权限，Facebook 需要页面 ID 与读取权限，Threads 需要先核验账号。X 另有明确的费用开关。详见 [读取器](../automatic.go)。这些令牌不属于本项目运行的必要条件。

## GitHub Pages 与定时更新

公开版使用 [工作流](../.github/workflows/pages.yml) 的标准 Linux 运行器，UTC 每个偶数小时第 37 分钟尝试执行。北京时间同样为偶数小时的第 37 分钟。页面按两分钟间隔拉取已发布数据。高峰时段的实际执行和 CDN 生效可能延迟。

- 用 Node.js 24 和内置 SQLite 运行 `node hosting/pages.mjs`。仅想在本机预览内置快照时使用 `node hosting/pages.mjs --snapshot`。在新生成的 public 目录查看产物，静态 JSON 路径为 `api/v1.json`。
- 同步任务只具备源码读取权限，部署任务单独获得 Pages 和 OIDC 权限。任务不会向 main 分支回写。缓存仅保存公开来源处理状态，缓存被清理后会从内置快照重建。部分来源失败沿用已有数据。全部栏目失败或原文引用校验不通过会终止发布，保留上次成功部署。
- CUBE 页面缺少中间证书时，生成器只为该域名补充核验过的公开签发证书，并核对摘要、根签名和有效期。未修改系统证书库。证书更换后如仍有问题，应重新核验来源和摘要。
- 自行 Fork 时先核对并替换工作流的仓库限制、网页中的项目地址和文档链接。在仓库 Settings → Pages 选择 GitHub Actions，审阅权限后手动运行一次。只需部署静态站，不需要 Google 账号或个人访问密钥。
- 公开仓库长期没有活动时，GitHub 可能停用定时工作流。查看 Actions → Encore public calendar，必要时选择 Enable workflow 和 Run workflow。参见 [GitHub 定时触发条件](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule) 与 [用量说明](https://docs.github.com/en/billing/concepts/product-billing/github-actions)。

`deploy/google-timer/` 为可选私有部署模板，域名是不可用的占位符。只在自有、已设置访问控制的 Worker 站点使用，核对脚本和清单的目标域名一致后，在仅本人可编辑的项目属性中配置 SITE_KEY。不要把凭据写入源文件，也不要对公开 Pages 配置该模板。公开发布无需运行此脚本。

## 构建与测试

在带 Xcode 命令行工具的 macOS 上运行 `bash build.sh`。脚本执行 Go 测试、交叉构建 Windows x64 安装器和 Linux x64 程序，编译 Swift 外壳和两种架构的服务，再验证签名和 DMG 校验和。使用空的输出目录。非 macOS 主机仅执行 Go 构建部分。

iOS 工程位于 `ios/Encore.xcodeproj`，需保留相邻的 web 目录。使用完整 Xcode 和 iOS SDK，配置自己的开发团队、唯一 Bundle ID、签名及目标设备。分发 TestFlight 还需 Apple Developer 与 App Store Connect 权限。工程默认先使用随包快照，可以配置同一 HTTPS 服务。

```sh
node tests/cloud.cjs
node tests/google-timer.cjs
node tests/scheduled-sync.mjs
```

交互回归使用 Chrome 与 Playwright。先用另一终端启动本地服务，再执行以下命令。测试固定时钟并按初始数据断言，真实来源发生变化时应先核对差异。测试脚本会生成仅供检查的截图。

```sh
npm install --no-save playwright
URL=http://127.0.0.1:17623/ node tests/browser.cjs
```

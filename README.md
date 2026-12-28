<div align="center">

<img src="web/icon.png" width="86" alt="Encore 图标">

# Encore · K-pop 公开行程日历

**把演出日和开票日放在一起看，保留每一条官方出处。**

[打开网页版](https://deeyut2007.github.io/encore-kpop/)　·　[下载安装包](https://github.com/deeyut2007/encore-kpop/releases/latest)　·　[安装与使用](docs/guide.md)　·　[来源清单](docs/sources.md)　·　[更新记录](https://github.com/deeyut2007/encore-kpop/actions/workflows/pages.yml)

</div>

Encore 是独立开发的简体中文行程工具，无需注册。你可以在手机上查今天的节目，在电脑上对照不同场次和预售资格，也可以只追一位成员的个人活动。活动保留官方原名，默认显示北京时间，展开详情可核对当地时间与原文。

> Encore 与艺人、经纪公司及售票平台没有隶属关系。这里的“官方”指公告出处。购票、入场资格、阵容和临时调整请以主办方最新公告为准。Encore 不代购、不接收付款，也不会索要会员密码。

![即将开票列表、两场演出切换和分阶段购票详情](docs/tickets.png)

*图为历史票期演示，使用 2026 年 12 月 23 日的测试时钟。当前可购买的场次请打开网页版核对。*

## 选择使用方式

| 设备 | 推荐入口 | 适用场景 |
| --- | --- | --- |
| iPhone | [Safari 打开网页版](https://deeyut2007.github.io/encore-kpop/) → 分享 → 添加到主屏幕 | 无需安装描述文件。暂无 App Store 或 TestFlight 版本 |
| Mac | [下载通用 DMG](https://github.com/deeyut2007/encore-kpop/releases/latest/download/Encore-Mac.dmg) | macOS 13 及以上，支持 Apple 芯片和 Intel。本地签名，未公证 |
| Windows | [下载 x64 安装程序](https://github.com/deeyut2007/encore-kpop/releases/latest/download/Encore-Setup-x64.exe) | Windows 10 / 11 x64，当前用户安装，未做发行商签名 |
| 跨端浏览器 | [直接使用](https://deeyut2007.github.io/encore-kpop/) | 三端共用定时更新的公开数据，无需一直开着电脑 |
| 自建服务 | [Linux x64](https://github.com/deeyut2007/encore-kpop/releases/latest/download/encore-linux-x64) · [部署说明](docs/deployment.md) | 自行管理数据源、同步与复核记录 |

**希望手机和电脑看到同一份行程？** 两端都打开网页版，或在桌面应用右上角「同步与设置 → 共享后端」填写 `https://deeyut2007.github.io/encore-kpop`，选择「保存并连接」。默认桌面版使用本机服务。关注、提醒和通知权限保留在各设备上。

## 从一条行程开始

- **发现艺人**　首页优先排列近期有已公布行程的艺人。进入「艺人库」按公司查找，或搜索「多贤」「DAHYUN」「다현」。热门推荐使用预设顺序和近期行程，不代表实时人气排名。
- **只看关注对象**　点团体卡片上的加号，或进入成员页单独关注。切到「我关注的」查看汇总。公告只写团名时，成员待确认，个人页不会推断全员出席。
- **查冲突**　用公司、艺人、成员、类型和地区缩小范围。列表适合连续浏览，日历可按日查看。支持演唱会、拼盘、音乐节、音乐节目、综艺、品牌活动和直播等类别。
- **区分演出和开票**　「即将开票」按售票阶段排列，打开详情核对适用场次、登记或抽选窗口、预售、公开发售及平台入口。同一轮覆盖多场时，列表合并显示。未公布的信息保持空缺提示。
- **追溯变化**　同场保留多份官方公告，票务可有独立出处。查看变更记录可核对改期与阵容调整。仅日期公告沿用当地日期，不虚构零点。
- **主动开启提醒**　在具体票期设置提前 15 分钟提醒，或点铃铛打开关注对象的变更通知。提醒依赖前台运行，页面关闭或系统挂起后不保证送达。

## 数据覆盖与更新

内置快照截至 2026 年 12 月 26 日，共 **113 份艺人及组合档案、252 条去重行程、122 条原文记录**，包含历史活动。47 份档案已有可核验行程。目录覆盖 JYP、SM、HYBE、YG、STARSHIP、CUBE 及部分音乐节出演者。初始档案含 TWICE、Hearts2Hearts 和 IVE。

网页版由 GitHub Actions 每两小时尝试检查 **20 个公开栏目和 41 个官方图片位置**，再发布到 GitHub Pages。不会调用语言模型或访问个人账号。右上角可查看实际成功时间、栏目数和照片匹配情况。任务可能排队，数据不保证准点更新。来源清单包含手工核验和未启用的来源，数量与云端任务不同。

- 官网页面能读到栏目，不代表所有公告都能被识别。跨场次、复杂票期、撤演及纯图片公告仍可能需要复核。Instagram、Threads、X 和 Facebook 暂无经授权的实时接入。
- 团照直接指向官方站点，尽量跟随指定图位更新。某些档案仅有活动海报或旧照，无法保证均为最近一次回归的全员照。
- 没有记录只表示缺少已核验信息。若发现错漏，请附原文在 [Issues](https://github.com/deeyut2007/encore-kpop/issues) 反馈，勿附票码、证件、付款信息或私人账号资料。

## 本地启动

准备 Go 1.23 或更高版本。后端仅用 Go 标准库，网页无需前端打包工具。

```sh
git clone https://github.com/deeyut2007/encore-kpop.git
cd encore-kpop
go test -count=1 .
go run . -data ./data -listen 127.0.0.1:17623
```

打开 [本机页面](http://127.0.0.1:17623/)。首次运行会将默认配置写入数据目录。按 Ctrl+C 退出。请勿直接将该无鉴权服务暴露到公网。

## 进一步阅读

[安装、通知与常见问题](docs/guide.md) · [官方来源与归属证据](docs/sources.md) · [服务部署与数据复核](docs/deployment.md) · [验收记录](docs/verification.md) · [隐私说明](docs/privacy.md) · [版本记录](CHANGELOG.md)

艺人名称、商标、图片和原文归相应权利人所有。仓库提供项目源码供查看，未附第三方素材的再分发授权。

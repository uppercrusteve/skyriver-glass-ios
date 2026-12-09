# 天河助手 · iOS（未签名 IPA + 自签说明）

把 `skyriver-glass` 的**天河助手**本地 HTML 应用（`localApp: true` 模式）原样搬进一个
WKWebView 壳，功能与 Android 版一致：查进度、重刷、接单、余额、订单进度等。

页面用 `file://` 加载，平台接口（`skyriver.icu` / `*.skyriver.top`）的 `fetch` 由注入脚本
转给原生 `URLSession` 发送——因为平台接口不返回 CORS 头，而 WKWebView 没有 Android 的
`allowUniversalAccessFromFileURLs`。数据仍直连平台，不经过任何中转服务器。

> 只实现本地 App 模式；原网页壳（`localApp: false`）和 Cloudflare 网页验证不在此版本内。

## 构建（GitHub Actions · macOS）

Windows 上没有 Xcode，用仓库自带的 workflow 在 macOS runner 上出包：

1. 仓库已推送，Actions 里运行 `build-ipa`（或 `gh workflow run build-ipa`）。
2. 构建完成后下载 `Tianhe-unsigned-ipa` artifact，得到 `Tianhe-unsigned.ipa`。

本地产物结构：`Payload/Tianhe.app`，`CFBundleIdentifier = com.skyriver.tianhe`，
最低 iOS 15，仅 iPhone 竖屏。

## 自签安装（Windows）

需要一台 Windows + 数据线 + 一个 Apple ID（免费个人账号即可，不用开发者账号）。

1. 安装开源/免费签名工具 **Sideloadly**（https://sideloadly.io）或 **AltStore**。
2. iPhone 用数据线连电脑，解锁并点「信任此电脑」。
3. 把 `Tianhe-unsigned.ipa` 拖进 Sideloadly，填写你的 Apple ID，
   Bundle ID 可改成唯一值（如 `com.yourname.tianhe`）。
4. 点 Start，输入 Apple ID 密码（双重认证时填 App 专用密码）。
5. 首次运行到 `设置 → 通用 → VPN与设备管理` 信任你的开发者证书。

免费 Apple ID 的限制：有效期 7 天、最多同时签 3 个 App、重新签名需再连电脑。
想免 7 天续签可用 AltStore + AltServer 自动续签，或购买开发者账号。

## 目录

```
project.yml                     XcodeGen 工程描述
Tianhe/AppDelegate.swift        启动
Tianhe/WebViewController.swift  WKWebView + 原生 fetch 桥
Tianhe/Web/                     天河助手本地页面（与 Android assets/app 同步）
Tianhe/Assets.xcassets/         图标 / 启动色
.github/workflows/build-ipa.yml macOS 无签名构建 + artifact
```

## 同步 Android 端改动

`Tianhe/Web/` 是 `skyriver-glass/app/src/main/assets/app/` 的副本。改了那边之后：

```bash
cp ../skyriver-glass/app/src/main/assets/app/* Tianhe/Web/
```

（`fetch` 桥是全局注入的，`app.js` 无需为 iOS 改动。）

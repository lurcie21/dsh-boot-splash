# dsh-boot-splash

> DSH 开机动画：启动时全屏播一段黑白科幻片头，前两处停等按 **空格 / 回车** 继续，
> 之后自动播完并淡出进入系统，右上角随时可 `SKIP`。

一个只做一件事的 [DeepSeek Harness](https://github.com/deepseek-ai) 插件：把开机过程
变成一段有仪式感的动画。不依赖任何其它插件，装上即用，卸下即恢复原样。

## 效果

- 全屏覆盖 DSH 窗口，铺满不留黑边（`object-fit: cover`）；
- 30.4 秒片源，**两处停等**：`6.40 s`（身份确认）、`12.16 s`（连接建立）；
- 停等时按 **空格**、**回车**，或点底部的按钮继续；刷新窗口会接着播，不从 0 重来；
- 右上角 `SKIP ▸` 随时跳过，`Esc` 也可以；
- 播完淡出并把自己从 DOM、`<style>`、`window.__DSH_BOOT_SPLASH__` 中清干净；
- 临时关闭：`localStorage['dsh.boot.splash']='off'`，或 URL 加 `?splash=off`。

自带的片源是 30.4 秒的《ARK-01 登录引导》黑白版（1920×1280，无音轨）。想换成自己的
片子见下文「换片」。

## 环境要求

| 依赖 | 版本 | 说明 |
|---|---|---|
| DSH（桌面版） | ≥ 0.1.0 | 插件通过 `dsh.bundle.patch` + `dsh.client` 两段声明加载 |
| Node.js | ≥ 22 | DSH 自带的运行时即可，不需要另外安装 |
| 浏览器 | 任意现代 Chromium / Electron | 用到 `<video>`、`fetch`、`ResizeObserver` |

不需要 ffmpeg、不需要构建工具、没有 npm 依赖。片源已随包提供。

## 安装

### 方式一：从本地目录安装（开发 / 自用）

1. 下载本仓库（`git clone` 或 Release 里的 zip 并解压到任意目录）；
2. 打开 DSH，让助手执行一次插件安装，把**包目录**交给它：

   ```
   plugin_manager  action=install_bundle  target=<包目录的绝对路径>
   ```

   也可以走界面：**设置（Ctrl+,）→ 插件 → 添加插件**，选择该目录。
   桌面版 profile 由应用托管，`dsh plugin` CLI 对它是只读的，别用 CLI 装。

3. 重启 DSH（或刷新窗口）。第一件事就是这段动画。

### 方式二：从 Release 安装

1. 到 [Releases](https://github.com/lurcie21/dsh-boot-splash/releases) 下载
   `dsh-boot-splash-1.0.0.zip`；
2. 解压到一个固定目录（比如 `~/plugins/dsh-boot-splash`，**不要解压到临时目录**，
   安装记录的是这个路径）；
3. 同方式一第 2、3 步。

### 方式三：从 npm 安装

已发布到 npm：[`dsh-boot-splash`](https://www.npmjs.com/package/dsh-boot-splash)。

1. 在 DSH 里调用：

   ```
   plugin_manager  action=install_bundle  target=dsh-boot-splash@1.0.0
   ```

2. 重启 DSH（或刷新窗口）。

npm 包内已包含同样的 13 个文件（含 `media/boot.mp4` 与 `media/poster.jpg`），
安装路径由 DSH 的包管理器维护，升级用 `target=dsh-boot-splash@<新版本>` 即可。

## 使用

装好即可，无需配置。三个开关：

| 想做什么 | 怎么做 |
|---|---|
| 这次不看 | 地址后面加 `?splash=off` |
| 临时关掉（直到再打开） | 控制台 `localStorage.setItem('dsh.boot.splash','off')` 后刷新；恢复用 `removeItem` |
| 长期关掉 | 设置 → 插件 → 关掉 `开机动画 / Boot splash`，或移除该 bundle |

## 换片

1. 用你自己的 mp4 覆盖 `media/boot.mp4`（H.264，`-movflags +faststart`，无音轨最省事）；
2. 用第一帧导一张 `media/poster.jpg`（解码前显示它，避免黑一下就跳）；
3. 如果时长变了，改 `client.js` 顶部的两个时间点：

   ```js
   const GATE_ONE = 6.40   // 第一处停等（秒）
   const GATE_TWO = 12.16  // 第二处停等（秒）
   ```

4. 画幅建议接近 **3:2**（如 1920×1280）。16:9 的片源在窄窗口里会被左右各裁一点。

## 卸载

- 设置 → 插件 → 移除 `dsh-boot-splash`；
- 或让助手执行 `plugin_manager action=remove_bundle target=dsh-boot-splash`；
- 移除后重载窗口即恢复原生启动界面。插件不写任何持久数据，唯一留下的是
  `sessionStorage` 里的续播记录，关掉窗口就没了。

## 排障

| 现象 | 原因 / 处理 |
|---|---|
| 只有黑屏、没动画 | 确认 `media/boot.mp4` 存在且能被浏览器播放（H.264 + yuv420p 最稳）；查 DSH 日志里有没有 `boot film missing` |
| 播放到一半从头开始 | 说明有代码对正在播的 `<video>` 调了 `load()`。本版本已修复；自改过代码的话检查接管分支 |
| 画面上下有黑边 | 片源比例与窗口差异过大；换 3:2 片源，或把 `object-fit` 改成 `cover` |
| 停等按了没反应 | 焦点不在页面上（比如输入法/别的窗口）；点一下画面再按空格 |
| 想确认渲染的是哪一版 | 控制台 `window.__DSH_BOOT_SPLASH__.state()` 看当前时间与门控状态 |

需要更细的日志时（默认全关）：

1. Host 以环境变量 `DSH_BOOT_SPLASH_DEBUG=1` 启动；
2. 控制台 `localStorage['dsh-boot-splash:debug']='1'` 后刷新；
3. 事件写到**启动目录**下的 `dsh-boot-splash.ndjson`。

## 隐私

- 不联网、不上报、不遥测；
- 默认不写任何日志文件（只有显式开 debug 才会写，见上）；
- 只读写自己目录里的 `media/`，不碰用户其它数据；
- 诊断日志里只有播放事件与时间戳，不含任何文件路径或用户标识。

## 目录结构

```
.
├─ index.js           Host 半：媒体路由 + 解析期注入
├─ client.js          Web 半：覆盖层、播放器、门控、SKIP
├─ cordis.patch.yml    loader 里插入一行
├─ locale/            设置页文案（中/英）
├─ media/             片源与海报
├─ docs/DESIGN.md     实现细节与改动注意点
└─ icon.svg
```

实现细节（三段接力、为什么不能调 `load()`、卡点怎么算）写在 [docs/DESIGN.md](docs/DESIGN.md)。

## 许可

[MIT](LICENSE)。片源（`media/boot.mp4`）由本仓库作者自制，随 MIT 一并授权；
如需商用请自行确认影片里不包含第三方素材。

## 免责

这是一个第三方插件，与 DeepSeek 官方无关。它只使用 DSH 公开的插件接口
（`shell.overlay` 槽位、`connection.fetch` 路由、`webserver/index-inject` 注入）。
# 设计说明 / Design notes

这份文档写给想改它的人：它为什么分两半、片子在什么时候被接管、两处停等怎么工作、
以及哪些地方是刻意这么写的（改之前先看一眼，能少踩坑）。

## 1. 它由哪几块组成

```
dsh-boot-splash/
├─ index.js            Host 半：注册媒体路由、注入解析期脚本、可选诊断日志
├─ client.js           Web 半：覆盖层、播放器、两处停等、SKIP、结束卸载
├─ cordis.patch.yml    往 loader 里插入一行 dsh-boot-splash
├─ locale/{zh,en}.json 插件在设置页里的名字与说明
├─ media/boot.mp4      片源（1920×1280，30.4 s，无音轨）
├─ media/poster.jpg    首帧海报，视频解码前先显示它
└─ icon.svg            设置页图标
```

`package.json` 里两段声明缺一不可：

- `dsh.bundle.patch` 指向 `cordis.patch.yml`，让 Host 侧加载 `index.js`；
- `dsh.client` 声明 `platform: web` + `immediately: true`，让 Web 侧加载 `client.js`。

## 2. 启动时的三段接力

DSH 启动时，页面要等主线程把宿主与插件都执行完才会第一次绘制。如果只靠
`client.js`，那么动画一定晚于系统自己的「Loading plugins…」卡片，所以这里分三段：

1. **解析期脚本**（`index.js` 的 `PRE_SCRIPT`）：Host 通过 `webserver/index-inject`
   往返回的 `index.html` 里插入一小段脚本与几条 CSS。浏览器解析到这段脚本时立刻创建
   一个 `<video id="dshbs-pre">` 开始播放，并铺一层纯黑底——此时主线程还没被占满，
   视频解码在合成线程上跑，所以**画面能先于界面出来**。
2. **接管**：`client.js` 在自己的模块求值完成、覆盖层挂上 DOM 之后，把正在播的那个
   `<video>` **整块搬进覆盖层**（不是新建一个），时钟、解码器、已缓冲区间都保留，
   所以画面是连续的，不会从 0 重来。
3. **收尾**：播完（或 SKIP）后覆盖层淡出并从 DOM 移除，同时删掉 `style` 标签与
   `window.__DSH_BOOT_SPLASH__`，恢复到没有这个插件的状态。

> 改这段接力代码时最容易踩的坑：**不要对正在播放的 `<video>` 调用 `load()`**。
> 它会把媒体重置到 0 并重新加载，表现就是「播了一截又从头开始」。

## 3. 两处停等（gate）

`client.js` 顶部：

```js
const GATE_ONE = 6.40   // 第一幕末：身份确认
const GATE_TWO = 12.16  // 第二幕末：连接建立
```

播放到这两个时间点会吸附（±0.4 s 内）并暂停，等**空格**或**回车**。按过的那一处会记在
`sessionStorage`（120 s 内有效），所以刷新窗口会接着播，而不是从头再来。
底部按钮也可以点，等于按键。

## 4. 片源要求

- 容器 H.264 / AAC，无 B 帧更稳；`-movflags +faststart`；
- 建议 **3:2 左右画幅**（例如 1920×1280）。DSH 窗口比例随分辨率变化，`object-fit: cover`
  会按短边铺满，接近 3:2 的片源在常见窗口里几乎不裁；16:9 片源在窄窗口会被左右各裁一条。
- 换片后如果时长变了，把 `GATE_ONE` / `GATE_TWO` 一起调；
- 没有音轨就不必处理音频；有音轨时浏览器会在第一次交互后才允许出声。

## 5. 三个开关

| 开关 | 用途 |
|---|---|
| `localStorage['dsh.boot.splash']='off'` | 临时关掉，刷新即生效（删掉该键恢复） |
| URL 加 `?splash=off` | 本次加载不看动画（排错用） |
| 设置 → 插件 → 关掉本插件 | 长期关闭 |

## 6. 诊断（默认完全关闭）

默认安装**不写日志、不上报任何东西**。需要排查时才开：

1. Host 以 `DSH_BOOT_SPLASH_DEBUG=1` 启动（环境变量）；
2. 浏览器控制台执行 `localStorage['dsh-boot-splash:debug']='1'` 并刷新；
3. 事件会 POST 到 `/api/boot-splash/log`，Host 追加到**启动目录**下的
   `dsh-boot-splash.ndjson`。

关掉诊断后这些代码路径不会执行，也不会产生任何文件。

## 7. 浏览器半用到的 DSH 接口

- `ctx.slots.register({ name: 'shell.overlay', order: 9999 }, …)`：整帧覆盖槽位；
- `ctx.connection.fetch.register({ method, path, handler })`：带鉴权的媒体路由；
- `ctx.on('webserver/index-inject', table => …)`：往 HTML 里插头部样式与解析期脚本。

三个都是公开接口；不依赖任何其它插件。`@deepseek-ai/dsh-client-ui-layout` 只用于
`inject` 的加载顺序，写在 `peerDependencies` 且标为 optional。
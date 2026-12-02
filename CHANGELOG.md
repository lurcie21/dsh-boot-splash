# Changelog

## 1.0.0 — 2026-12-02

首个公开版本。

- 启动时全屏播放片头动画，`object-fit: cover` 铺满窗口，不留黑边；
- 两处停等（6.40 s / 12.16 s），空格、回车或点击继续；按过的门控记在 `sessionStorage`，
  120 秒内刷新会接着播；
- `SKIP ▸` 按钮与 `Esc` 跳过；播完自动淡出并清理覆盖层、`<style>`、全局句柄；
- 解析期注入预播放器，让画面先于「Loading plugins…」界面出现；宿主就绪后把正在播放的
  元素整体接管，画面连续不重启；
- 媒体路由支持 `Range` 请求，跳转与续播不再依赖完整下载；
- 关闭开关：`localStorage['dsh.boot.splash']='off'`、`?splash=off`、设置页移除；
- 诊断日志默认关闭，需 `DSH_BOOT_SPLASH_DEBUG=1` + `localStorage['dsh-boot-splash:debug']='1'`；
- 无 npm 运行时依赖；Node ≥ 22、DSH ≥ 0.1.0。

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.4.0] - 2026-12-11

### Added

- 新增设置页面，可管理缓存目录、关闭主窗口时打开悬浮播放器，以及剪贴板链接检测；支持迁移缓存并查看迁移进度。
- 支持在设置页查看并通过文件浏览器打开当前缓存目录。

### Changed

- 托盘菜单提供显示、设置和退出操作；悬浮播放器偏好集中在设置页管理。
- 调整音量滑块的分贝映射，让整个调节范围更均匀。

### Fixed

- 修复悬浮播放器的动态样式未加载，导致窗口外观样式消失的问题。
- 修复 Windows 上启动期间媒体服务状态竞争导致应用立即退出的问题。

## [1.3.0] - 2026-12-07

### Added

- **悬浮播放器**。新增一个悬浮播放器，可以在关闭窗口和任务栏图标的时候控制播放，不用的时候可以收到屏幕边缘，隐藏性拉满。可以通过主界面的悬浮按钮启用，或者托盘右键设置关闭窗口自动打开。
- **直接导入到具体歌单**。现在点击「添加」或从剪贴板导入视频时，可以在「导入到」选择直接导入到某个已有歌单，也可以新建歌单并且导入。

## [1.2.0] - 2026-11-13

### Added

- 任务栏缩略图可控制上一首、播放/暂停、下一首。
- 应用内可提交 Bug 或功能需求。

### Changed

- 发现新版本时先展示更新说明并下载，下载完成后再安装。已跳过的版本不再在启动时弹出。

## [1.1.0] - 2026-11-05

### Added

- 删除歌曲或卸载应用时同步清理音频与封面缓存。

### Changed

- 统一全部弹窗的视觉风格、布局和内部控件样式。

### Fixed

- 应用更新改用 Release 直接下载地址，提升更新下载可靠性。

## [1.0.0] - 2026-10-29

First stable release.

### Added

- GitHub Actions Check / CI / Release：合 `master` 按 `VERSION` 自动打补丁版；Windows NSIS + Linux deb/AppImage + `latest.json` + `SHA256SUMS`
- In-app updater (signed artifacts + `latest.json`). Private repositories cannot serve update assets until the repo is public
- `VERSION`（`X.Y`）与 `scripts/next-version.mjs` 计算下一号；develop 发 `vX.Y.Z-rc.N`（不计入正式 Z）

### Fixed

- Shuffle and repeat modes are now mutually exclusive.
- Scrollbars across the library, song list, play queue, and pickers share the app theme.
- A clipboard URL only prompts for import once per app session.
- Release workflow can tag a commit whose version files are already bumped.

## [0.2.0] - 2026-09-21

- Playlists and bottom player bar

## [0.1.2] - 2026-09-20

- Preparing status, empty-board guide, duplicate-import feedback

## [0.1.1] - 2026-09-20

- Promote develop; Chinese errors for playback / sidecar / import

[Unreleased]: https://github.com/awrff/zi-player/compare/v1.4.0...HEAD
[1.4.0]: https://github.com/awrff/zi-player/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/awrff/zi-player/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/awrff/zi-player/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/awrff/zi-player/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/awrff/zi-player/compare/v0.3.6...v1.0.0
[0.2.0]: https://github.com/awrff/zi-player/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/awrff/zi-player/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/awrff/zi-player/releases/tag/v0.1.1

<div align="center">

# Passalong

把照片变成拼图，看起来、拼起来都像真的纸板。

[![CI](https://github.com/2562771185/passalong/actions/workflows/ci.yml/badge.svg)](https://github.com/2562771185/passalong/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[English](README.md) · 简体中文

<img src="docs/images/play-desktop.jpg" width="820" alt="蓝色桌面上一盘拼到一半的红桥拼图，托盘四周散着碎片">

</div>

选一张照片，看它炸开成碎片，再用鼠标或手指拼回去。没有服务器，也不用注册，照片和进度只存在你的浏览器里。

项目还在早期。现在可以一个人完整拼完一盘；把拼到一半的拼图传给别人接着拼，也就是这个名字的由来，是[路线图](#路线图)上的下一步。

<p align="center">
  <img src="docs/images/confirm-phone.jpg" width="230" alt="手机上选择 24、48 或 96 块">
  <img src="docs/images/play-phone.jpg" width="230" alt="手机上拼图，散块放在底部的架子里">
  <img src="docs/images/finished-phone.jpg" width="230" alt="手机上拼完的照片">
</p>

## 特点

- **放大也清晰**：碎片按屏幕分辨率从照片上裁切，照片长边最多保留 4096 像素，广色域颜色不丢。
- **像真拼图**：碎片有厚度、有影子、有纸板声。差一点没对准时会卡一下边，不会自动跳过去。想省力可以打开「轻松吸附」。
- **24、48、96 块**，还可以打乱碎片方向来增加难度。
- **手机和电脑都能玩**：竖屏、横屏、大屏各有布局。
- **每动一步就保存**：随时关掉，下次接着拼，可以同时留着很多盘。
- **能离线玩**：打开过一次之后断网也能用，可以装到主屏幕。
- **不上传照片**：存储前会去掉拍摄地点等 EXIF 信息。
- 支持英文和简体中文。

## 快速开始

需要 [Node.js](https://nodejs.org) 22.13 以上和 [pnpm](https://pnpm.io)。

```bash
git clone https://github.com/2562771185/passalong.git
cd passalong
pnpm install
pnpm dev
```

然后打开 Vite 打印出来的地址。

自己部署时，运行 `pnpm build`，把 `dist/` 放到任意静态托管的根路径下。离线和安装功能需要 HTTPS（或 localhost）。

## 操作

| 动作 | 触屏 | 鼠标和键盘 |
| --- | --- | --- |
| 移动碎片 | 拖动 | 拖动 |
| 转 90 度 | 轻点碎片，或拖着时用另一根手指点一下 | 单击或右键碎片，或拖着时按 <kbd>R</kbd> |
| 缩放 | 双指捏合 | 滚轮、<kbd>+</kbd>、<kbd>-</kbd> |
| 看全桌 | 「看全桌」按钮 | <kbd>0</kbd> |

开局前打开「碎片也打乱方向」，才能旋转碎片。

## 使用须知

- 进度只存在这台设备的这个浏览器里。清除网站数据会一起删掉；Safari 在使用七天都没打开过本站时，也可能清掉。
- 照片最大 40 MB。JPEG 和 PNG 都能打开，其他格式取决于浏览器。
- 自动测试覆盖 Chromium 和 WebKit，还没有在真手机上系统测过，欢迎反馈。

## 路线图

- [x] 照片变拼图、自动保存、离线可玩
- [x] 碎片旋转
- [ ] 同一台设备轮流拼，拼完揭晓每块是谁放的
- [ ] 把进度导出成文件，换台设备接着拼
- [ ] 备份提醒、删除拼图

## 开发

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 启动开发服务器 |
| `pnpm build` | 构建到 `dist/` |
| `bash ci/check.sh` | 类型检查、lint、单元测试和构建 |
| `pnpm e2e` | 在 Chromium 和 WebKit 里完整玩一遍 |

用 TypeScript、Canvas 2D 和原生 DOM 写成，没有运行时依赖。代码结构见 [docs/architecture.md](docs/architecture.md)（英文）。

## 参与贡献

欢迎提 bug、想法和 PR，请先看 [CONTRIBUTING.md](CONTRIBUTING.md)（英文）。

## 许可证

[MIT](LICENSE)。示例图片由 [`scripts/samples.mjs`](scripts/samples.mjs) 生成，适用同一许可证。

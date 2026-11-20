# 流程型 MES 小程序

流程型 MES 的移动端（uni-app + Vue 3），当前版本只做**批次指令执行**。生产计划的新增、拆分和下发留在 Web。

## 目录位置

```
CURSOR/
├── MES-for-PROCESS/         # PC 端 Web
└── MES-FOR-PROCESS-MOBILE/  # 移动端（本项目）
```

## 功能模块

| 模块 | 状态 |
|------|------|
| **批次指令** | 整批与槽次执行：参数、投料、取样、补加、本步确认、产出过账 |
| **交班能耗** | 按天、班次、车间登记用电、蒸汽和故障停时，不拆到槽次 |

## 环境要求

- Node.js 18+
- [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)
- （可选）HBuilderX

## 安装与运行

```bash
cd MES-FOR-PROCESS-MOBILE
npm install

# 编译到微信小程序
npm run dev:mp-weixin
```

编译产物目录：`dist/dev/mp-weixin`

1. 打开微信开发者工具  
2. 导入项目 → 选择 `dist/dev/mp-weixin`  
3. 在 `src/manifest.json` → `mp-weixin.appid` 填入你的小程序 AppID（测试可用测试号）

### H5 预览（浏览器）

```bash
npm run dev:h5
```

### GitHub Pages 在线预览

地址：**https://lianghaiye.github.io/MES-FOR-PROCESS-MOBILE/**

- 代码仓库：https://github.com/lianghaiye/MES-FOR-PROCESS-MOBILE  
- 配套 Web：https://github.com/lianghaiye/MES-for-PROCESS  

仓库已配置 GitHub Actions（`.github/workflows/deploy-github-pages.yml`），推送 `main` 后会自动构建 H5 并发布。

**首次请在 GitHub 仓库设置中启用 Pages：**

1. 打开 **Settings → Pages**
2. **Build and deployment → Source** 选择 **GitHub Actions**（不要点 Jekyll / Static HTML 的 Configure）
3. 在 Actions 中运行 **Deploy H5 to GitHub Pages**，成功后刷新上述链接

> 说明：微信小程序请用微信开发者工具导入 `dist/dev/mp-weixin`；GitHub Pages 仅用于 H5 浏览器预览，不是小程序运行环境。

## 演示账号

- 账号：`admin`（或任意非空账号）  
- 密码：任意非空  

登录后进入工作台，打开「批次指令」。执行中有整批指令和连续线槽次，待下发的指令只能查看。

## 与 Web 的分工

- 小程序执行已下发的批次指令：记参数、投料、取样、补加、确认本步、申请产出过账。
- 生产计划、下发、放行改判、作废留在 Web。
- 当前数据是本机演示种子，不与 Web 的 localStorage 互通。我的 → 重置演示数据可恢复。

## 生产构建

```bash
npm run build:mp-weixin
```

上传 `dist/build/mp-weixin` 到微信公众平台。

# gzucm-campus-3d

广州中医药大学 · 大学城校区 3D 交互导览页。当前进度：**M0–M5 完成，本地已可完整游玩；待部署**。

## 运行

```bash
npm.cmd install
npm.cmd run dev        # 本地开发 http://127.0.0.1:5173/
npm.cmd run build      # 构建到 dist/
npm.cmd run preview    # 预览构建产物 http://127.0.0.1:4173/
npm.cmd run verify -- http://127.0.0.1:4173/   # 交互冒烟测试（需先起 preview）
```

> Windows PowerShell 若提示 npm 执行策略问题，用 `npm.cmd` 代替 `npm`。

## 操作

| 操作 | 说明 |
|---|---|
| 轨道模式（默认） | 左键拖拽旋转、滚轮缩放、右键拖拽平移 |
| 第一人称 | 顶部「视角 → 第一人称」切换；点击画面锁定鼠标；WASD/方向键移动、鼠标转视角、Shift 加速 |
| 地标 | 左侧列表点击 → 相机飞过去 + 弹简介卡片；场景里可悬停/点击地标标记 |
| 走近地标 | 第一人称靠近地标自动弹简介卡片 |
| 小地图 | 右下角常驻，可收起；点击可定位 |
| 主题 | 右上角：白模 / 写实 / 卡通 |

## 目录

```
index.html
vite.config.js
src/
  main.js                 入口：加载数据、装配场景、交互、动画循环
  core/scene.js           场景/相机/渲染器/光照
  core/loader.js          数据加载（layout.json / landmarks.json）+ 进度
  ui/loading.js           进度条浮层
  ui/list.js              左侧地标列表
  ui/minimap.js           右下角小地图（可收起）
  ui/topbar.js            顶部栏（视角 / 主题切换）
  world/terrain.js        校园底托、轮廓、水系、道路、绿地
  world/buildings.js      概览级建筑体块（主盒 + 屋顶 + 基座 + 窗带）
  world/trees.js          简化低多边形树木
  controls/orbit.js       轨道相机（拖拽/缩放/平移/阻尼/触屏）
  controls/walk.js        第一人称（WASD + 鼠标视角 + 碰撞 + 边界）
  controls/switch.js      两模式切换，保持位置/朝向连续
  landmarks/registry.js   地标注册、标签、悬停/点击、走近检测
  landmarks/flyTo.js      相机平滑飞向地标
  landmarks/card.js       地标简介卡片
  theme/themes.js         三个主题配置（颜色/光照）
  theme/controller.js     主题应用（按 userData.themeKey 统一换色）
  utils/coord.js          像素坐标 → 场景坐标、点在多边形内
public/data/
  layout.json             校园布局（像素坐标，estimated）
  landmarks.json          5 个核心地标元数据与简介
scripts/
  verify.mjs              交互冒烟测试（Playwright）
  shots.mjs               截图脚本
  debug-walk.mjs          第一人称调试（可删）
  根目录：trace-grid.mjs、trace-overlay.mjs、shot-page.mjs（量坐标/核对/截图工具）
```

## 进度

- [x] M0 项目初始化与骨架
- [x] M1 数据准备与场地（官网平面图量取 + 概览级白模校园）
- [x] M2 相机与移动（轨道相机 + 第一人称 + 碰撞 + 切换）
- [x] M3 地标交互（列表/悬停/点击/飞行/卡片/走近触发/标签）
- [x] M4 UI 与主题（列表、小地图、顶部栏、白模/写实/卡通）
- [x] M5 打磨与性能（树木、加载、边界兜底、碰撞、主题）
- [ ] M6 测试、构建与部署：本地构建 + 验证脚本已完成；**待建 GitHub 仓库并部署 Pages**

## 已知事项
- 坐标为官网平面图估算（`confidence: estimated`），未现场测绘。
- 第一人称碰撞用 AABB 近似（忽略建筑旋转），够用于概览级漫游。
- 部署 Pages 需要你提供/确认 GitHub 仓库，或授权我创建。

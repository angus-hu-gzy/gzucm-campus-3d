# gzucm-campus-3d

广州中医药大学 · 大学城校区 3D 交互导览页（Three.js + Vite，纯静态，GitHub Pages 部署）。

**线上访问**：<https://angus-hu-gzy.github.io/gzucm-campus-3d/>
**仓库**：<https://github.com/angus-hu-gzy/gzucm-campus-3d>

当前进度：**M0–M6 全部完成，已部署上线**。

## 空间基准与校准

- 唯一空间基准：OpenStreetMap Zoom 17 正射平面图 `osm-ortho-17.png`（1024×720，上北下南左西右东，中心 (512,360) = 23.060400, 113.399205，1px ≈ 1.099 m，与图上 100 m 比例尺一致）。
- 校园轮廓只含教学区（药王山/图书馆/博物馆/楼群/秀坎涌），排除校外 3 个运动场与广药路以南地块；路网只用图上真实路名（红棉路/芒果路/榕荫路/香樟路/玉兰路/蒲影路 + 4 条边界路）。
- 22 栋建筑逐点读图对齐（网格放大工具 `scripts/_gridcrop.mjs`），叠图验证 `ortho-verify.png`；其中 **18 栋已挂 OSM 真实轮廓 `footprintPx`**（Overpass way polygon，`scripts/osm-footprints.mjs` 拉取转换，ExtrudeGeometry 挤出 U/L/折线/圆角真实楼体）。
- 地形：药王山双层台地绿坡、秀坎涌两座人行小桥；PCFSoft 阴影 + normalBias 根除地面摩尔纹。
- **软装精修（零外部资源）**：渐变天空穹顶（ShaderMaterial 天顶→地平线，随三主题换色并与 fog 融合）；全部程序化 Canvas 灰度贴图 × themeKey 着色——教学楼真窗户阵列（窗框/玻璃反光/分缝，UV 按米缩放不拉伸）、图书馆/博物馆幕墙竖梃网格、沥青微颗粒、广场/桥面地砖、草地微纹理、外围地面淡网格；秀坎涌水波 UV 缓慢滚动；40 盏 InstancedMesh 路灯沿红棉路/香樟路等成排（避让路面/水体/树木/建筑）+ 西北广中医路/东南广药路两座校门门楼（横梁净空 ≥6m 不堵第一人称，均不进碰撞体）。
- **教学楼 A/B 栋连体群与架空连廊**：西侧 `b-weiming3` / `b-weiming1` 为教学楼A栋（北/南段），东侧 `b-weiming2` / `b-jiaoxue` 为教学楼B栋（北/南段），已核实（`confidence: "verified"`）；4 处二层以上架空连廊（`layout.skybridges`）底层悬空 ≥4.5m（不进第一人称碰撞体），可自由穿行，挂 `userData.themeKey` 兼容三主题换色。
- **5 个核心地标**：图书馆 (642,308)、广东中医药博物馆 (568,330)——方位以正射图为准（博物馆在西/左，图书馆在东/右）；一河两岸 (606,396) 贴合秀坎涌主道；校训石 (625,360)、同心园 (492,352) 图上无标注，`confidence: estimated`，卡片显示"位置为估算，待核对"。
- 详细校准记录见仓库外的 `spec.md` §12/15/17/19/20/21。

## 运行

```bash
npm.cmd install
npm.cmd run dev        # 本地开发 http://127.0.0.1:5173/
npm.cmd run build      # 构建到 dist/（three 引擎独立分包，业务包 ~89kB）
npm.cmd run preview    # 预览构建产物 http://127.0.0.1:4173/
```

> Windows PowerShell 用 `npm.cmd` 代替 `npm`。

## 操作

| 操作 | 说明 |
|---|---|
| 轨道模式（默认） | 左键拖拽旋转、滚轮缩放、右键拖拽平移；触屏单指旋转/双指缩放 |
| 第一人称（桌面） | 顶部「视角 → 第一人称」；点击画面锁定鼠标，WASD/方向键移动、Shift 加速、Esc 释放；指针锁定不可用时按住左键拖拽转视角 |
| **第一人称（触屏/小屏）** | 左下角虚拟摇杆行走（半推半速，共用碰撞/边界/走近触发）+ 右半屏单指拖拽平滑转视角；双指同操互不干扰（V2-3） |
| **搜索** | 左上搜索框合并 5 地标 + 22 栋建筑（去重），模糊匹配下拉、↑↓/Enter 键盘选择；地标→飞行+卡片，建筑→飞行聚焦+提亮+名称浮标 |
| **直达分享（V2-4）** | URL 支持 `?focus=<地标id\|建筑id>&theme=<blueprint\|realistic\|cartoon>`：打开即应用主题并飞行弹卡；卡片「分享」按钮复制当前目标直达链接（clipboard API + execCommand 兜底，"已复制"反馈） |
| **方位路牌（V2-4）** | 校外真实方位 4 块半透明悬浮路牌（西南·教师公寓/第一饭堂、东侧·体育场、西北·广中医路校门、东南·广药路方向）；仅轨道远/中景显示，第一人称/近景隐藏，零 Mesh 不进碰撞体 |
| **回到全景** | 顶栏按钮一键复位初始鸟瞰机位，清除高亮与卡片 |
| 地标 | 左侧列表点击 → 相机飞行 + 简介卡片；场景中悬停/点击地标标记；飞行机位可按地标 `cameraView` 定制防遮挡 |
| 建筑识别 | 轨道模式悬停任意建筑 → 提亮 + 名称浮标 |
| 走近地标 | 第一人称靠近自动弹卡片（建筑按到造型包围盒距离触发） |
| 小地图 | 右下角常驻可收起；小屏默认收起；收起时卡片自动下移补位 |
| 主题 | 右上角：白模 / 写实 / 卡通（所有 Mesh 按 `userData.themeKey` 统一换色） |
| 移动端 | ≤640px：标题/顶栏/搜索/横向列表分行、卡片居底、小地图收起，画布保留拖拽空间；第一人称显示虚拟摇杆，简介卡片改挂右上避开摇杆（× 快速关闭），提示条上移让位 |

## GLB 精模替换接口（spec §9）

`public/data/landmarks.json`（及 layout.json 建筑）支持可选 `model` 字段：

```json
{ "id": "library", "model": null }            // null / 缺省 → 程序化概览造型
{ "id": "library", "model": "models/library.glb" }  // 相对 public/ 的 GLB 路径
```

- 配置有效路径时异步加载 GLB，按数据位置/旋转/尺寸对齐替换概览造型（底面贴地、XZ 居中、缩放到 sizePx/height 名义尺寸）。
- 加载失败**静默回退**程序化造型，不阻塞其他地标；替换成功后自动重建碰撞包围盒并重放当前主题。
- GLTFLoader 懒加载：没有任何 model 配置时不拉取解析器代码。
- 接口测试：`node scripts/glb-check.mjs`（临时注入测试 GLB，结束后自动还原数据）。

## 验收脚本

先 `npm.cmd run preview`（除 coord/layout 外均需 preview 在 4173 端口）：

```bash
node scripts/coord-check.mjs    # 坐标换算/方位/尺度/轮廓内外/包围盒相交 自检（无需 preview）
node scripts/layout-check.mjs   # 建筑两两不相交/四角在轮廓内/河道净距/景观不穿模（无需 preview）
node scripts/verify.mjs         # 46 项交互验收：列表/卡片/行走/碰撞/走近/主题/悬停/提示条/搜索/全景/小屏响应式 + V2-4 路牌/直达链接/分享/连廊穿行/药王山避让
node scripts/ux-check.mjs       # 出生点/拖拽兜底/卡片-小地图联动/控制台零报错（截图到 debug/）
node scripts/scenic-check.mjs   # 景观地标 themeKey/三主题换色/走近触发/通路采样
node scripts/glb-check.mjs      # GLB 替换成功 + 失败静默回退
node scripts/gate-check.mjs     # 校门落位自检：路面中心吸附/双柱避水体绿地/横梁垂直路向（无需 preview）
node scripts/mobile-walk-check.mjs  # V2-3/2-4 移动端 23 项：390×844 触控摇杆/转视角/双指隔离/碰撞/卡片协调/防穿透误触/提示条恢复/出生圈内不弹卡
```

截图/读图工具：`scripts/_gridcrop.mjs`（网格放大读图）、`_overlay.mjs`（叠图验证）、`_annotate.mjs`、`_overview.mjs`、`shot-landmarks.mjs`（三主题截图）。

## 目录

```
index.html                入口页（标题 HUD + 小屏适配）
vite.config.js            base './'；three 引擎 advancedChunks 独立分包
src/
  main.js                 入口：数据/场景/交互/动画循环 + GLB 升级挂载
  core/scene.js           场景/相机/渲染器/光照（阴影 bias/normalBias 调优）
  core/loader.js          数据加载 + 进度
  ui/loading.js           进度条浮层
  ui/list.js              地标列表（小屏横向滚动）
  ui/minimap.js           小地图（可收起；小屏默认收起；联动卡片）
  ui/topbar.js            顶部栏（回到全景/视角/主题）
  ui/search.js            全校建筑/地标搜索（模糊匹配/键盘选择/跳转）
  ui/hintbar.js           底部操作提示条（模式化文案，8s 淡出可关闭；触屏 walk 摇杆文案）
  ui/touchControls.js     移动端第一人称虚拟摇杆（Pointer Events + 捕获，归一化向量，V2-3）
  ui/buildingHover.js     建筑悬停提亮 + 名称浮标
  world/terrain.js        底托/轮廓/水系/道路/绿地
  world/buildings.js      建筑体块 + 图书馆/博物馆/景观专用造型 + computeBounds
  world/glbUpgrade.js     GLB 精模替换接口（懒加载 GLTFLoader，静默回退）
  world/trees.js          低多边形树木
  world/textures.js       程序化灰度 Canvas 纹理库（窗户/幕墙/沥青/铺装/草地/水波 + UV 工具，V2 软装）
  world/props.js          路灯 InstancedMesh + 校门门楼（挂 themeKey，不进碰撞体，V2 软装）
  world/signposts.js      外围方位路牌（CSS2D 悬浮，轨道远/中景可见，零 Mesh 不进碰撞，V2-4）
  controls/orbit.js       轨道相机（阻尼/触屏）
  controls/walk.js        第一人称（WASD/摇杆共用管线/碰撞/边界/PointerLock 兜底拖拽/触控平滑视角）
  controls/switch.js      模式切换（开阔点出生 + 水平朝向）
  landmarks/registry.js   地标注册/标签/悬停点击/走近检测（按包围盒距离）
  landmarks/flyTo.js      相机飞行（支持地标级 cameraView 防遮挡）
  landmarks/card.js       简介卡片（置信度标签/小屏居底/小地图联动）
  theme/themes.js         三主题配色与光照
  theme/controller.js     按 userData.themeKey 统一换色
  utils/coord.js          OSM 像素 ↔ 场景/经纬度换算
public/data/
  layout.json             校园布局（22 栋建筑，正射逐点校准）
  landmarks.json          5 地标元数据（confidence/cameraView/model）
scripts/                  验收与读图工具（见上）
debug/                    调试产物（gitignore）
```

## 进度

- [x] M0 项目初始化与骨架
- [x] M1 数据准备与场地（OSM 正射逐点校准 + 概览级白模校园）
- [x] M2 相机与移动（轨道 + 第一人称 + 碰撞 + 切换 + PointerLock 兜底）
- [x] M3 地标交互（列表/悬停/点击/飞行/卡片/走近触发/标签/防遮挡机位）
- [x] M4 UI 与主题（列表、小地图、顶部栏、提示条、白模/写实/卡通）
- [x] M5 打磨与性能（树木、加载、阴影调优、建筑悬停识别、小屏响应式）
- [x] M6 测试、构建与部署（25 项验收 + 5 套自检脚本 + three 分包 + GitHub Pages 上线）
- [x] V2-1 全校 22 栋楼宇信息卡片（verify 扩到 30 项）
- [x] V2-3 移动端第一人称触控虚拟摇杆与手势优化（mobile-walk-check 19 项）
- [x] V2-4 直达分享链接 + 外围方位路牌 + 触控细节打磨（verify 38 项 / mobile-walk 23 项，含出生帧误弹卡修复）
- [x] V2-5 去毛胚软装精修（天空穹顶/程序化贴图/水波/路灯/校门，零外部资源，验收基线全保持）
- [x] V2-2 图书馆 Blender 精模接入（`public/models/library.glb`，脚本 `scripts/blender/build_library.py`，朝西对博物馆广场）
- [x] V2-2 广东中医药博物馆 Blender 精模接入（`public/models/museum.glb`，脚本 `scripts/blender/build_museum.py`，`rotation: 200°` 朝北对中心广场，左侧图书馆、右侧药王山）
- [x] 实景纠偏：原“大会堂”（`b-dahuitang`）更名为“学生活动中心”（`confidence: "verified"`），第一人称避开药王山抬升台地

## 已知事项

- 校训石/同心园位置为估算（`estimated`），待实地核对；其余坐标为正射图读数（精度约 ±8 m）。
- 第一人称碰撞用造型 AABB 近似，概览级漫游够用。
- three 引擎包 ~670kB（gzip ~169kB）为引擎本体，已与业务代码（~89kB）分离缓存；软装纹理全部运行时 Canvas 生成，零网络请求。

## 部署

push 到 `main` 后 GitHub Actions 自动构建部署 Pages（约 1 分钟生效）。构建产物 `base: './'`，可部署任意子路径。
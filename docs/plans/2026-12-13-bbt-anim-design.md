# P5 设计:游戏原版贴图提取 + 循环动画(dev 分支)

日期:2026-12-13 · 分支:`dev`(master v1.0 冻结为部署版)

## 背景与目标

现有贴图来自 JoshuaBragg 素材包(MIT),全部为静态 PNG(00–E5,E6–FF 为占位)。
游戏本体 `GameData\AnimFiles\*.baf` 含全部原版动画资源。目标:**离线提取 → 打包进仓库 →
网页内常驻循环播放**,覆盖全量动态方块,并提供动画开关。

已确认的用户决策:
1. 动态语义 = 常驻循环动画(无游戏状态,纯视觉);
2. 范围 = 全量动态方块(对不上的保留静态贴图兜底);
3. 来源 = 离线提取打包进仓库(保持纯静态网页,不依赖游戏目录运行时)。

## 已验证的 .baf 格式(ZenHAX puggsoy/MerlinSVK + 本机实测)

```
文件 = u32(解压后长度) + zlib 流
解压后:
  0x00  u16  DDS(帧)数量
  0x04  u16  未知(疑似动画相关计数)
  0x08  u32  (FanBlock=0x610, Cube=0xE0 ...) 疑似表/数据区偏移
  0x0C  u32  同上
  0x50  起:每帧表项,步长 0x30:u32 长度 + u32 偏移(+0x28 未破解字段)
  帧数据 = 标准 DDS 头(128 字节)+ DXT5(128x128)像素
```

实测样本:FanBlock=27 帧、Cube=17、CloudBlock=6、spiketrap=3、Square=1。
伴随 `.txt` 列出各 clip 名(如 FanBlock 的 kUpLoopClip/kSwooshClip 等 6 个、
CloudBlock 的 kCloudClip),但"帧→clip"分组规则未破解。

## 方案

### 1. 提取管线 `tools/extract_baf.js`(Node,一次性离线)

- zlib 解压 + 帧表解析(u32 长度/偏移对,步长 0x30);
- DXT5 → RGBA 纯 JS 解码器;
- 裁剪透明边、对齐锚点与现有 50×40 贴图一致;
- 输出 `web/res/animSprites/<ClipName>.png`(每 clip 一张横条 sprite sheet)
  \+ `web/res/animSprites/manifest.json`;
- 只提取地图常用 .baf(约 30–40 个),不全量 230 个。

### 2. 方块 ID → 动画映射

- 自动识别:提取帧与现有 230 张静态 PNG 像素比对,生成映射草案;
- 人工核对(结合 .txt clip 名与目检),固化为 manifest:
  `{ id, sheet, frameCount, fps, ox, oy, loop }`;
- 对不上的保留静态 PNG 兜底;E6–FF 占位换真贴图。

### 3. 渲染(app.js / editor.js)

- 贴图缓存扩展:动画 ID → sheet + manifest 帧率;
- 性能:静态层离屏缓存保留(P2.2),非动画方块仍在缓存层;
  每帧只重绘动画格子;视口外不播;`visibilitychange` 暂停;
- 顶栏动画开关按钮,localStorage 记忆;关闭 = 显示静态首帧;
- 编辑器调色板同步显示动画图标。

### 4. 测试与验收

- Node 单测:BAF 解析样本帧数(27/17/6/3/1)、DXT5 解码抽样、
  manifest 完整性(引用存在、ID 不越界);
- 无头截图:动画开/关两态渲染正常,零 console 报错;
- 用户游戏内对照风扇/隐藏方块观感。

### 5. 风险与兜底

- clip 帧分组未破解 → 先整段循环,再按 .txt + 目检手工分段(涉及方块几十个,可控);
- 版权:Valve/Team Meat 美术,本地个人使用,README 注明来源。

## 阶段划分(dev 分支提交)

| 阶段 | 内容 | 验收 |
|---|---|---|
| P5.1 | baf 解析器 + DXT5 解码器 + 提取脚本 | 样本帧数测试通过,解出可见 PNG |
| P5.2 | 映射识别 + 人工核对 + manifest | 动态方块映射表 ≥20 项,兜底完整 |
| P5.3 | 渲染改造 + 动画开关 + 调色板 | 无头截图两态正常,性能不回退 |
| P5.4 | 全套测试 + 文档 + 合回建议 | 四套既有测试 + 新增测试全绿 |
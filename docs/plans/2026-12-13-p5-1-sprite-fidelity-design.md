# P5.1 贴图保真修正 设计

日期:2026-12-13 · 分支:`dev` · 前置:P5 横条图布局修复(`861eccf`)

## 背景

P5 首版动画映射(云/激光/风扇/尖刺)上线后用户对照游戏反馈四类失真:

1. **尖刺 47-54**:spiketrap 帧只含刺的叠层(透明底),整格替换后"方块体没了,只剩刺"。
   原静态贴图(2F/30/32/36…)本身就是"方块体+外层刺",且刺在游戏内无动画需求。
2. **激光 35-38**:laserblock 三帧(待机/发光/发射)替换整格后发射器外观丢失;原静态贴图完整。
3. **风扇 39-46**:FanBlock.baf 27 帧为多元素混剪(立方体/面板/风扇面/叶片/风点交替),
   顺序播放必乱;帧 3 才是完整风扇面(安装座+格栅+叶 hub,朝右的 3/4 视角)。
4. **检查点 106/107**:原静态贴图 6A/6B 只含旗帜组件(笑脸杆+旗面),方块底座缺失。
   游戏内为"本格方块底座 + 上一格旗帜"的双格实体,旗帜格不可放置其他方块。
5. **水 11/12**:用户要求动态。watercube.baf 34 帧 = 18 帧浪花/泡沫 + 16 帧(18-33)波浪水面+气泡。
6. **隐藏砖块 29-32**:游戏内砖块内藏宝石/草莓;用户要求 2 秒交替显示
   "裸内容物样式 ↔ 带内容物砖块样式",便于制图时看见隐藏内容。

用户已确认:风扇改静态风扇面;隐藏砖块范围 29-32;检查点底座复用实心块贴图(07);整体设计批准。

## 决策

### D1 动画映射收缩(anim_map.json)
- 移除 35-38、39-46、47-54 → 回静态原贴图。
- 保留 20 云。
- 新增 11/12:`watercube.baf` start=18 count=16 loop=true fps=12 **over=true**(overlay 模式)。
- 新增 `blinks` 段:`[{id:29,a:129},{id:30,a:129},{id:31,a:131},{id:32,a:131}]`
  (a = 裸内容物静态贴图 id:宝石 129 / 草莓 131;B 态 = 现有带内容物砖块贴图)。
- manifest.json 增加 `blinks` 数组,entries 透传 `over` 字段。
- 删除孤儿横条图:spiketrap{,_r90,_r180,_r270}.png、laserblock{,_r90,_r180,_r270}.png、FanBlock.png。

### D2 风扇静态风扇面(extract_baf.js 新命令 `statics`)
- 取 FanBlock.baf 帧 3,128×128 → 按方向顺时针旋转 → 缩小 50×40,
  覆写 `blockSprites/27.png…2E.png`(hex of 39-46)。
- 旋转约定与尖刺一致(源帧朝右):right=0°、down=90°、left=180°、up=270°;
  方向族见 blocks.js FAMILIES.fan(dirBase up=43,right=39,down=45,left=41)。
- 激活变体(40/42/44/46)共用同向贴图。

### D3 检查点双格实体(app.js)
- 渲染:106/107 本格画底座 `07.png`(浅灰实心块,常量 `CP_BASE` 一行可换 08);
  上一格画旗帜 `6A/6B.png`。buildMapCache 内主循环画底座 + 第二个小循环画旗帜
  (旗帜行比底座行高 1,需独立遍历以免视口顶裁剪丢失)。
- 放置规则(editor.js paint()):
  - 非检查点放置到"旗帜格"(grid=0 且上一格为 106/107)→ 拒绝,返回提示。
  - 放置 106/107 于 (c,r):要求 r=0 或 (上一格为空 且 上一格未被旗帜占)→ 否则拒绝。
  - 擦除/复制/存档不变:旗帜为派生显示,grid 只存 106/107,最小差分写回不受影响。
  - 粘贴:旗帜格计入重叠确认(覆盖后旗帜仍由派生绘制,边缘情形接受)。

### D4 隐藏砖块 2 秒交替(blink,非 baf 驱动)
- 相位由 ANIM 全局时钟推导:`phase = enabled ? floor((t - t0)/2000) % 2 : 0`,无额外定时器。
- anim.js:加载 manifest.blinks → `blinkFor(id)`、`blinkPhase()`;fingerprint/订阅复用。
- 渲染:blink 为**整格替换**而非叠层 → cacheKey 加入 blinkPhase,静态缓存每 2s 重建一次;
  buildMapCache 格循环内按相位选 A/B 贴图。
- 调色板芯片:同步闪烁(editor.js subscribe 回调内按相位换 img.src,按相位去抖)。
- 动画开关关 = 恒 B 态(带内容物砖块)。

### D5 水面 overlay 渲染模式
- `over:true` 条目:静态缓存**不**跳过该格(画静态水体贴图),render() 每帧把波浪帧
  叠在其上;`over` 缺省 = 现有整格替换语义。
- buildMapCache 跳过条件加 `&& !ae.over`;render() 叠帧循环不变(天然兼容)。
- 动画关 → 静态水体贴图。

## 改动文件
- `tools/anim_map.json`:收缩 entries + blinks 段 + 决策注释更新。
- `tools/extract_baf.js`:manifest 写 blinks/over;新命令 `statics`(风扇面)。
- `web/res/animSprites/`:重生成 manifest + WaterCube 横条;删 9 张孤儿横条。
- `web/res/blockSprites/27-2E.png`:风扇面覆写。
- `web/js/anim.js`:blinks 加载、blinkFor/blinkPhase、fingerprint 含相位。
- `web/app.js`:cacheKey 含相位;buildMapCache blink 选贴图 + 检查点底座/旗帜;
  buildMapCache 跳过条件 `!ae.over`;drawCellSprite blink 感知。
- `web/js/editor.js`:paint() 旗帜格/检查点放置规则;调色板 blink 芯片同步。

## 验证
1. `node --check` 全部改动 js;`node tools/extract_baf.js statics && extract` 自检绿。
2. 横条图目视:WaterCube 16 帧波浪连贯、与 0B/0C 静态水面顶沿对齐。
3. CDP 实机:
   - 刺格 = 方块体+外层刺且无逐帧变化;风扇格 = 风扇面;激光格 = 完整发射器。
   - 检查点:本格方块+上一格旗帜;程序化探针:向旗帜格 paint 被拒、向上一格已占处放 106 被拒。
   - 水格 on/off 自比 diff > 0(波动);blink:相隔 2s 两截图 29-32 格差异 > 0。
   - `anim=0`:全静态、blink 恒 B 态;控制台零报错。
4. 提交 `dev`。

## 非目标
- 不模拟游戏内状态(激活风扇吹动、检查点激活变色、水物理)。
- 旗帜不做动画(checkpoint_cube 10 帧暂不启用)。
- 粘贴/选择/撤销语义不变。
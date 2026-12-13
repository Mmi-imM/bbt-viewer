# BBT 自制地图编辑器(网页版)— 设计文档 v2

日期: 2026-12-13
状态: 已确认(用户选定:纯静态网页 / 覆盖原文件+自动备份 / 游戏内随叫随到验证)
前作: `2026-12-13-bbt-viewer-design.md`(MVP 查看器,已完成)

## 目标

在已完成的查看器基础上,扩展为**完整的地图编辑器**:
1. 浏览器内直接接入 Steam 存档文件夹(扫描/选择/拖入)
2. 查看游戏内真实关卡名、只读模式
3. 按游戏内方式编辑方块(分类、方向、变体、吸管)
4. 保存回游戏可用的地图文件(覆盖原文件 + 自动备份),支持新建/删除关卡
5. 可分发给其他玩家使用(纯静态网页)

## 已确认决策

| 决策点 | 结论 |
|---|---|
| 部署形式 | **纯静态网页**(Edge/Chrome File System Access API;拖拽+下载兜底)。后期可选 Tauri 套壳成 EXE,前端代码复用 |
| 保存方式 | **覆盖原文件,保存前自动 `.bak` 备份**;另存为作为附加功能 |
| 游戏内验证 | 用户随叫随到;P0 与 P3 各安排一轮游戏内回归 |

## 文件格式规范(完整逆向结论)

### 地图文件(无扩展名,35600 字节 = 0x8B10)

| 偏移 | 内容 | 回写策略 |
|---|---|---|
| 0x00 | 标志字节(bit0=1,bit1 疑似组合标志,含义未明) | 原样保留 |
| 0x01 | 同上 | 原样保留 |
| 0x03 | **关卡数量**(1–15,与有效槽位数一致) | 增删关卡时更新 |
| 0x08–0x0B | 未知校验(非 CRC32,已排除 5 种范围;部分文件全零) | 原样保留 |
| 0x10–0x13 | 魔数 `8B AF B9 0D`(个别文件已损坏,如 momentummonster,游戏仍可存在) | 原样保留 |
| 0x18–0x217 | **16 个名字槽 × 32 字节**,UTF-16LE,每槽 15 字符 + 终止符。槽 0 = 文件/组合名,槽 1–15 = 关卡名(游戏内显示名) | 编辑关卡名时更新 |
| 0x218 + n×0x7D4 | 第 n 个关卡槽位(共 15 槽,每槽 2004 字节) | 见下 |
| 0x7784–0x8B10 | 全零尾部(无播放列表索引 → 游戏直接扫目录) | 原样保留 |

### 关卡槽位(每槽 2004 字节)

| 相对偏移 | 内容 |
|---|---|
| +0 | uint32 大小 = 16 + 宽×高 |
| +4 | 00 |
| +5 | 宽 W(15–40) |
| +6 | 高 H(10–30) |
| +7–+19 | 参数 13 字节(见下) |
| +20– | 方块网格 W×H 字节,行主序,每字节 = 方块 ID |
| 网格之后至槽尾 | 附加数据/填充。**个别关卡有非零数据**(如 new world 槽 8 网格后 73 字节,疑似实体/装饰层)→ 一律按"相对网格末尾"原样保留 |

### 参数 13 字节(+7–+19,已对照 JoshuaBragg Window.cs 修正)

JoshuaBragg 每关头部 16 字节为 `[?] [w] [h] [gameMode] [blockStyle] [sky] [bgStyle] [specFG] [specBG] [blk1] [blk2] [water] [plant] [?] [timeLimit] [?]`,网格从 0x10 开始。对齐到本格式(w/h 在 +5/+6)后:

| 偏移 | 字段 | 范围(其校验代码) | 备注 |
|---|---|---|---|
| +7 | gameMode | 0–8 | **已证实含义**(JoshuaBragg table.html GAME MODE 表):0=Normal/Gem、1=Colour the World、2=Grab the Gold、3=Soul Snatcher、4=King of the Hill、5=Muckle、6=Capture the Horse、**7=Time Challenge(限时挑战)**、8=Ball Game。存档中 easy/momentummonster/new world 的第 10–14 关均为 7 = 游戏标记的限时挑战关 ✓ |
| +8 | blockStyle | 0–16 | |
| +9 | skyColour | 0–29 | 查看器已按此渲染天空色 ✓ |
| +10 | bgStyle | 0–22 | |
| +11 | specialFG | 0–44 | |
| +12 | specialBG | 0–43 | |
| +13 | block1Colour | 0–33 | |
| +14 | block2Colour | 0–33 | |
| +15 | waterColour | 0–33 | |
| +16 | plantColour | 0–33 | |
| +17 | reserved | — | 存档中恒 0 |
| +18 | **timeLimit** | 0–255 | **已证实**:60 为最常见默认值(64/102 关),另有 15/45/75/254 等;254/255 疑为"无限制" |
| +19 | reserved | — | 存档中恒 0 |

— gameMode(+7)与 timeLimit(+18)均已由 JoshuaBragg 资源表/数据分布证实;仅需 P0 游戏内顺带核对倒计时与模式表现一致。

### 方块 ID(0x00–0xE5 共 230 个,名称表已提取)

- **方向 = 不同 ID**:Conveyor 左/右(10/11)、Laser 四向(23–26)、Fan 四向(27/29/2B/2D)、Spike/Rail/Teleporter/Transition 各 ×2 变体
- **状态变体**:Fan "Activated" 双态(28/2A/2C/2E)等 → 编辑器"EQ 切换"= ID 家族内切换
- **E6–FF(26 个)**:有贴图文件无名称。已核实 JoshuaBragg 仓库中这 26 张 PNG **全为透明占位图**(非真实美术),真实外观在游戏本体 `GameData\AnimFiles\*.baf`(zlib+DDS)内 → 编辑器暂以"隐藏方块 0xE6–0xFF"占位呈现,真实贴图/语义留待从游戏 .baf 提取或游戏内 CE 比对
- 全部存档实际使用到的最大 ID = 0xCE;E6+ 未出现过

### 游戏内规则(校验依据)

- 尺寸:宽 15–40,高 10–30(IGN 攻略确认)
- 方块数量上限(Wiki,含组合上限):尖刺≤64、风扇≤32、云≤128、检查点组合≤15、球生成器≤2、UFO≤4、Turret≤48 等;未列出者无限制
- 用户规则:草莓≤7、起点(出生笼)唯一
- 关卡结构:每文件 ≤15 关;第 10–11 关 Boss(限时)、12–14 限时、第 15 关隐藏。限时值已定位到 +18(timeLimit);gameMode(+7)含义待 P0 游戏内确认

### 异常文件

- `normal map_`:以**空格分隔十六进制文本**存储(89000 ASCII → 35600 二进制)。解析时自动解码;**回写保持原编码**(该文件写回 hex-text)
- `momentummonster`:魔数损坏(49 A7 2A 08)但结构完整 → 证明校验字段非强校验;最小差异回写可安全绕过

## 架构

```
bbt-viewer/
├── extract.py              # (保留)离线提取器,生成演示用 levels.js
├── tests/
│   └── roundtrip.mjs       # Node 字节级往返测试(解析→序列化→逐字节对比)
└── web/
    ├── index.html          # 双击即用入口
    ├── js/
    │   ├── format.js       # ★ 唯一格式真相源:parse/serialize(UMD,Node+浏览器通用)
    │   ├── blocks.js       # 方块分类/名称/方向家族/变体家族/校验规则表
    │   ├── store.js        # 文件夹访问层:File System Access API + 拖拽兜底 + .bak 备份
    │   └── app.js          # UI:查看/编辑/渲染器
    ├── style.css
    └── res/                # 贴图(已有)
```

### 数据流

1. 用户打开 index.html → 选择/拖入 Steam remote 文件夹(File System Access API;记住句柄于 IndexedDB)
2. 扫描目录中无扩展名文件 → `format.js parse` → 列出文件/关卡(显示游戏内关卡名)
3. 只读模式:Canvas 渲染(已实现)
4. 编辑模式:分类方块栏 + 放置/擦除/吸管/方向/变体,全部改动只改内存模型
5. 保存:`format.js serialize`(最小差异)→ 写 `.bak` → 写回原文件;或另存为新文件;或新建空白地图文件
6. 游戏内打开验证(P0/P3 回归)

### 编辑器交互(对齐游戏内)

- 顶部方块分类栏(对齐游戏内 RT 菜单的 7 大类)+ "特殊"(E6–FF 隐藏状态)
- 方向键:在当前方块的方向家族内切换(Laser/Fan/Spike 等仅游戏内支持的才响应)
- E/Q:在变体家族内切换(如 Spike 1/2、Fan 普通/Activated)
- TAB:吸管(取悬停格子的方块及其方向/变体状态)
- 悬停选择框仅编辑模式显示;只读模式无
- 撤销/重做(Ctrl+Z/Y)、未保存改动提示、覆盖前确认

### 校验规则(P2 内置,保存时强校验 + 编辑时即时提示)

- 尺寸 15×10 – 40×30;关卡 1–15
- 出生笼(01/02)恰好 1 个;关卡名 ≤15 字符
- 方块数量上限表(Wiki 全表录入)
- 草莓 ≤7(以游戏内实测为准,可配置)
- 未知 ID(E6+)仅在"特殊"分类中允许

## 阶段计划与退出标准

| 阶段 | 内容 | 退出标准 |
|---|---|---|
| **P0 格式补完** | ~~format.js(parse+serialize)~~ ✅;~~Node 往返测试~~ ✅ 30/30 全绿(17 文件逐字节一致);~~meta 修正为 13 字节参数~~ ✅ timeLimit(+18)已证实;gameMode(+7)游戏内核对;E6–FF 贴图比对;~~normal map_ 编码策略~~ ✅ hex-text 往返通过 | 往返测试全绿(已达成);游戏内打开回写文件无异常 |
| **P1 查看器升级** | ~~文件夹接入(扫描/选择/拖入);游戏内关卡名;只读模式~~ ✅ 2026-12-13 | 浏览器内完成 打开→浏览→缩放 全流程 |
| **P2 编辑器** | 分类栏/放置/擦除/吸管/方向/变体/选择框/撤销/校验规则 | 能改图并保存,游戏内表现一致 |
| **P3 保存与新建** | 15 关管理(命名/增删/Boss/限时/隐藏标记);.bak 备份;新建空白文件;游戏内回归 | 新建文件被游戏识别;备份可恢复 |
| **P4 分发** | 静态托管 + 使用说明(含 Steam 云同步注意事项);可选 Tauri EXE | 他人按说明独立使用成功 |

## P1 实现记录(2026-12-13)

- `web/js/store.js` 文件夹访问层:`showDirectoryPicker`(readwrite)+ IndexedDB 句柄持久化 +
  启动恢复(queryPermission/requestPermission,需授权时顶栏显示「重新授权」);
  拖放优先 `getAsFileSystemHandle()`(目录→可读写),降级 `webkitGetAsEntry` 递归遍历(只读);
  `scanDirectory` 逐文件 `BBTFormat.parse`,自动跳过子目录、`BattleBlockTheaterConfig/Save`、`.bak`;
  `saveFile`(P3 用):先备份再 `createWritable` 覆盖。
- **备份策略调整**:`.bak` 存 `<目录>/bbt-backups/` 子目录,而非原文件旁——游戏直接扫描目录,
  同级 `.bak` 是否会被当作关卡未验证;子目录已有 `save/` 先例,安全。
- `web/app.js` 重写:接 format.js + assets.js。侧栏 = 文件组(details)+ 游戏内关卡名
  (名字槽 index+1,槽 0 为文件/组合名作组标题);信息栏显示 文件名/关卡名/序号/尺寸/模式名/限时/魔数警告;
  渲染映射与 extract.py 一致:天空 = ASSETS.sky[skyColour(+2 参数位)],bg = ASSETS.bg[bgStyle](images 0x110+),
  sbg = ASSETS.sbg[specialBG](images 0x130+,与默认 bg.png 相同时跳过)。
- `web/js/assets.js`(由 `tools/assets_gen.py` 生成):天空色表(skyColours/*.png 平均色)+ bg/sbg 映射 +
  gameMode 中文名表(JoshuaBragg table.html)。
- `tools/make_demo.mjs` → `web/demo/`:存档目录离线快照(17 文件)+ index.json;`?demo=1` 自动加载,
  用于无头截图与离线预览(fetch 在 file:// 下不可用,故空状态引导用户选文件夹或起本地服务器)。
- 删除 `web/levels.js`(168KB 生成物,被 format.js 运行时解析取代);`extract.py` 保留作遗留参考。
- 验证:无头 Edge 截图(demo 态/空状态)渲染正确;round-trip 30 过 0 败。
  文件夹选择/拖放/恢复/授权流需手动实测。

## 风险与缓解

1. **校验字段未知**(0x08–0x0B、魔数)→ 最小差异回写,不重算校验;momentummonster 证明宽容度
2. **Steam 云同步冲突** → 使用说明:编辑期间关闭云同步;冲突时以本地为准恢复
3. **新建文件是否被游戏自动识别** → P0 末段游戏内验证(用户配合);若需注册表(user1.dat?)单独处理
4. **槽尾附加数据语义未明** → 一律原样保留;编辑 UI 暂不暴露该层
5. **回写损坏** → .bak 自动备份 + 往返测试 + 游戏内回归三重保障
6. **方块名英文** → 中文对照表列为 P2 后续任务
7. **Firefox/Safari 不支持写回** → 拖拽读取 + 下载保存兜底

## 测试策略

- **字节级**:tests/roundtrip.mjs(Node)— 17 个存档文件 解析→序列化→逐字节一致;编辑操作(改名/改格/增删关)后结构断言
- **渲染级**:headless Edge 截图 + 人工比对(已有流程)
- **游戏内**:P0/P3 两轮回归(用户随叫随到)

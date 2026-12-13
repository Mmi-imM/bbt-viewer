# BBT 自制地图查看器 / 编辑器

BattleBlock Theater 自制地图(Steam 存档文件夹内的无扩展名地图文件)的浏览器查看器与编辑器。
纯静态网页应用,无需安装——用 Chrome / Edge 打开即可。

## 快速开始

### 本地使用

1. 需要一个本地 HTTP 服务(浏览器安全限制,`file://` 直接打开无法读取地图文件)。任选其一:
   - 有 Node.js:在项目目录运行 `npx serve web` 或 `python -m http.server 8765 --directory web`,
     然后浏览器访问 `http://127.0.0.1:8765/index.html`;
   - 或把 `web/` 目录部署到任意静态托管(GitHub Pages / Netlify 等)。
2. 点击顶栏「📁 选择存档文件夹」,选择 BattleBlock Theater 的 Steam 存档文件夹:
   **Steam 库 → 右键《BattleBlock Theater》→ 管理 → 浏览本地文件**,
   存档一般在其中的 `userdata\<你的ID>\238460\remote\` 子目录(与 `BattleBlockTheaterSave` 等文件同级)。
3. 授权后可直接浏览;点「✏️ 编辑」进入编辑模式;改完点「💾 保存」写回原文件。

### 离线演示

`index.html?demo=1&edit=1` 自动加载内置演示快照(17 个真实存档文件),
用于预览效果,不写盘。

## 功能

- **浏览**:扫描文件夹内全部地图文件,显示游戏内真实关卡名;缩放/平移;悬停查看方块名。
- **编辑**(8 类调色板):左键放置、右键擦除、中键平移;方向键换方向、E/Q 换变体、TAB 吸管;
  Delete 擦除悬停格;Ctrl+Z / Ctrl+Y 撤销重做。
- **选择模式**(按 `T` 或点「⬚ 选择」):单击选择、拖拽框选、Ctrl+点击加/减选;
  Ctrl+C 复制 / Ctrl+X 剪切 / Ctrl+V 粘贴。
- **关卡管理**:每个文件最多 15 关;条目悬停 ✏ 重命名 / 🗑 删除;「＋ 加关」;
  属性栏可改关卡名称、游戏模式、限时。
- **新建文件**:「＋ 新建文件」直接向存档文件夹写入一个空白地图。
- **保存**:写回原文件(最小差异,只改名字槽/关卡槽/数量字节),并在 `bbt-backups\`
  子目录自动存一份改动前的 `.bak`。

## 注意事项

- **Steam 云同步**:编辑期间建议暂停云同步(Steam → 游戏属性 → 更新),
  避免云端旧文件覆盖本地;冲突时以本地为准,或用 `bbt-backups\` 里的备份恢复。
- **写回需要 Chromium 系浏览器**(Chrome / Edge,File System Access API);
  Firefox / Safari 只能只读浏览。
- 保存后的文件放回原文件夹,游戏内「关卡 → 自制关卡」即可看到/游玩。
  个别文件是十六进制文本编码,保存时会保持原编码,游戏照常识别。
- 地图尺寸限制 15×10 – 40×30;草莓 ≤7、出生笼 1、尖刺 ≤64 等游戏内规则在放置时校验。

## 开发

```
node tests/roundtrip.mjs   # 格式往返(17 文件逐字节)
node tests/editor.mjs      # 编辑器逻辑
node tests/selection.mjs   # 选择模式事件流(无头 DOM)
node tests/levels.mjs      # 关卡管理 / 新建文件
```

设计文档:`docs/plans/2026-12-13-bbt-editor-design.md`(格式逆向细节与各阶段记录)。

方块贴图素材来自 JoshuaBragg 的素材包(MIT)。

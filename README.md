# BBT 自制地图查看器 / 编辑器

BattleBlock Theater 自制地图(Steam 存档文件夹内的无扩展名地图文件)的浏览器查看器与编辑器。
纯静态网页应用,无需安装——用 Chrome / Edge 打开即可。

**在线版(GitHub Pages)**:<https://mmi-imm.github.io/bbt-viewer/>

## 快速开始

### 本地使用

1. 需要一个本地 HTTP 服务(浏览器安全限制,`file://` 直接打开无法读取地图文件)。任选其一:
   - 有 Node.js:在项目目录运行 `npx serve web`,或 `python tools\serve.py 8765`
     (自带 no-store 缓存头,改代码后刷新即生效),
     然后浏览器访问 `http://127.0.0.1:8765/index.html`;
   - 或把 `web/` 目录部署到任意静态托管(GitHub Pages / Netlify 等)。
2. 点击顶栏「📁 选择存档文件夹」,选择 BattleBlock Theater 的 Steam 存档文件夹:
   存档在 **`<Steam 安装目录>\userdata\<账户数字ID>\238460\remote\`**
   (Steam 安装目录 = 含 `Steam.exe` 的文件夹,常见为 `C:\Program Files (x86)\Steam` 或 `D:\Steam`;
   **不是**游戏库里的 `steamapps\common\BattleBlock Theater`)。
   Chrome/Edge 会拒绝选择 `C:\`、`C:\Windows`、`C:\Program Files*`、`AppData` 等位置(提示「包含系统文件」),
   这时**直接选中 `remote` 文件夹本身**(不要先点上一级),或把 `remote` 拖进页面(拖放不受该限制),
   或把 `remote` 复制到「文档」等普通位置、改完再复制回去。
3. 授权后可直接浏览;点「✏️ 编辑」进入编辑模式;改完点「💾 保存」写回原文件。

### 离线演示

`index.html?demo=1&edit=1` 自动加载内置演示快照(示例关卡 cat's world),
用于预览效果,不写盘。加 `&anim=0` 可强制关闭方块动画(全静态贴图)。

## 功能

- **浏览**:扫描文件夹内全部地图文件,显示游戏内真实关卡名;缩放/平移;悬停查看方块名。
- **编辑**(8 类调色板):左键放置、右键擦除、中键平移;`Z`/`C` 换方块变体、`Q`/`E` 切换调色板分类、
  `A`/`D` 在当前分类内循环方块(自动跳过同贴图方块)、TAB 吸管;
  `Del` 擦除悬停格;Ctrl+Z / Ctrl+Y 撤销重做。顶栏「❓ 说明」随时可查完整快捷键表。
- **选择模式**(按 `T` 或点「⬚ 选择」):单击选择、拖拽框选、Ctrl+点击加/减选;
  Ctrl+C 复制 / Ctrl+X 剪切 / Ctrl+V 粘贴。
- **动画**:动态方块自动播放游戏帧循环动画(偏好记在浏览器里);未映射的方块回退静态贴图。
- **特殊方块表现**:弹簧绘制时压在下方半格(与游戏一致);假砖/隐藏砖/草莓砖闪烁;检查点在上格显示旗帜。
- **主题渲染**:方块样式(17 种)、方块配色、天空渐变与背景都按关卡文件参数还原(素材取自游戏 `Cube.baf` /
  `skyColours`)。注意:游戏编辑器的「试玩」沿用编辑器当前主题,**不会读取文件里保存的主题**;想核对真实主题,
  请重启游戏后从「我的播放列表」进入,或直接以本页面为准。
- **主题设置**:编辑模式下点右下「🎨 主题」,可下拉修改方块样式、Block 1/2 配色、天空、背景与特殊背景;
  改动立即预览,点「💾 保存」写回关卡文件(带 `.bak` 备份)。
- **关卡管理**:每个文件最多 15 关;条目悬停 ✏ 重命名 / 🗑 删除;「＋ 加关」;
  属性栏可改关卡名称、游戏模式、限时。
- **新建文件**:「＋ 新建文件」直接向存档文件夹写入一个空白地图(自动补边框环)。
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

`tools/` 只保留数据管线:

- `gen_blocks.mjs` — 生成 `web/js/blocks.js`(方块元数据;素材表来自 JoshuaBragg table.html,MIT)
- `assets_gen.py` — 生成 `web/js/assets.js`(色板 + 关卡/主题背景映射)
- `baf.js` — Node 侧 BAF 容器解析(zlib + DDS/DXT5 → PNG),离线出图用
- `gen_cube_styles.cjs` — 从游戏 `Cube.baf` 导出 17 种方块样式到 `web/res/cubeStyles/`
- `anim_map.json` — 人工固化的方块动画帧段映射
- `make_demo.mjs` — 从 Steam 存档目录复制地图到 `web/demo/`
- `serve.py` — 本地 no-store 静态服务器(`python tools\serve.py 8765`)

方块贴图素材来自 JoshuaBragg 的素材包(MIT)。

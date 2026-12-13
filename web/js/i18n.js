/*
 * bbt-i18n.js — 界面多语言(中文 / English)
 *
 * 约定:
 *   - 中文原文就是 key(默认语言),英文词典 EN 做「中文原文 → English」映射;
 *   - 变量用 {name} 占位(t("已保存 {n} 个文件", {n})),数组变量用 {0} {1};
 *   - 静态标记:data-i18n / data-i18n-title / data-i18n-html(值为 key,留空则用首次文本);
 *   - 语言存 localStorage["bbt.lang"],默认 zh。
 */
window.BBTI18N = (() => {
  "use strict";

  const LANGS = [
    { id: "zh", zh: "中文", en: "Chinese" },
    { id: "en", zh: "英文", en: "English" },
  ];
  const LS_KEY = "bbt.lang";

  // ---------- 英文词典 ----------
  const EN = {
    // 顶栏 / 通用
    "(未命名)": "(unnamed)",
    "(无)": "(none)",
    "取消选择": "Deselect",
    "取消": "Cancel",
    "选中": "Select",
    "覆盖": "Overwrite",
    "创建": "Create",
    "名称": "Name",
    "模式": "Mode",
    "限时": "Time",
    "秒": "s",
    "BBT 自制地图查看器": "BBT Custom Map Viewer",
    "🎭 BBT 自制地图": "🎭 BBT Custom Maps",
    "📁 选择存档文件夹": "📁 Select save folder",
    "🔑 重新授权": "🔑 Re-authorize",
    "未连接文件夹": "No folder connected",
    "只读": "Read-only",
    "❓ 说明": "❓ Help",
    "⚙ 设置": "⚙ Settings",
    "📊 统计": "📊 Stats",
    "＋ 新建文件": "＋ New file",
    "格式解析:": "Format parser: ",
    "文件夹访问:": "Folder access: ",
    "🎨 主题": "🎨 Theme",
    "样式 {x}": "Style {x}",
    "选择 BattleBlock Theater 的 Steam 存档文件夹": "Select BattleBlock Theater's Steam save folder",
    "切换编辑模式(可写文件夹或演示快照可用)": "Toggle edit mode (needs a writable folder or the demo snapshot)",
    "统计当前关卡每种方块的使用次数": "Count how many of each block the current level uses",
    "🎭 功能与快捷键说明": "🎭 Features & shortcuts",
    "功能清单与快捷键说明": "Feature list and keyboard shortcuts",
    "语言、调色板等设置": "Language, palette and other settings",
    "当前前端版本(排缓存问题用)": "Current front-end version (for cache issues)",
    "新建一个空白地图文件(写入存档文件夹)": "Create a blank map file (written into the save folder)",
    "编辑方块样式/配色/天空/背景": "Edit block style / colours / sky / background",
    "收起(不保存时只是预览)": "Collapse (preview only until you save)",
    "关闭(ESC)": "Close (ESC)",
    "写入存档文件夹的文件名": "File name to write into the save folder",
    "(可留空,游戏内显示为 1)": "(optional; the game shows 1 when empty)",
    "🎨 关卡主题": "🎨 Level theme",
    "方块样式": "Block style",
    "天空": "Sky",
    "Block 1 配色": "Block 1 colour",
    "Block 2 配色": "Block 2 colour",
    "背景": "Background",
    "特殊背景": "Special background",
    "改动立即预览,点「💾 保存」写回文件": "Changes preview instantly; click \"💾 Save\" to write them into the file",
    "滚轮缩放 · 拖拽平移 · [ / ] 切换关卡 · PageUp/PageDown 切换文件": "Wheel zoom · drag pan · [ / ] switch level · PageUp/PageDown switch file",
    "左键放置 · 右键擦除 · 方向键换方向 · Z/C 换变体 · Q/E 换分类 · A/D 选方块 · TAB 吸管 · B 橡皮 · T 选择模式 · Ctrl+C/X/V 复制剪切粘贴 · Ctrl+Z/Y 撤销重做 · 中键平移": "Left click place · right click erase · arrows change direction · Z/C change variant · Q/E change category · A/D pick block · TAB picker · B eraser · T select mode · Ctrl+C/X/V copy-cut-paste · Ctrl+Z/Y undo-redo · middle drag pan",
    "新建关卡": "New level",
    "文件名称": "File name",
    "关卡名称": "Level name",
    "宽度": "Width",
    "高度": "Height",
    "释放以载入地图文件夹": "Drop to load the map folder",
    "语言": "Language",
    "调色板:点击才选中方块": "Palette: select blocks by clicking",
    "默认滑过就选中;勾选后分类页签和方块都要点击才生效(适合方块较多、格子换行时)。": "By default hovering selects. When checked, category tabs and blocks only react to clicks (helpful when the grid wraps).",
    "设置会自动记住,存在本机浏览器里。": "Settings are remembered in this browser.",
    "选择语言": "Choose language",
    "选择你的语言,之后可在「⚙ 设置」里修改。": "Choose your language. You can change it later in ⚙ Settings.",
    "本关 {total} 格 · {types} 种方块": "{total} cells · {types} block types",
    "✏️ 编辑中": "✏️ Editing",
    "✏️ 编辑": "✏️ Edit",
    "✏️ 可编辑": "✏️ Editable",
    "🔒 只读": "🔒 Read-only",
    "  ⚠ 魔数损坏": "  ⚠ bad magic",
    " 关": " lv",

    // 侧栏 / 文件
    "{files} 个文件 · {levels} 个关卡{folder}": "{files} file(s) · {levels} level(s){folder}",
    "文件:{name}": "File: {name}",
    "{n}. (未命名) {w}×{h}": "{n}. (unnamed) {w}×{h}",
    "关卡槽 {slot} · {w}×{h} · 模式:{mode}": "Slot {slot} · {w}×{h} · Mode: {mode}",
    "重命名关卡": "Rename level",
    "删除关卡": "Delete level",
    "＋ 加关": "＋ Add level",
    "已达 15 关上限": "15-level limit reached",
    "新增一个空白关卡": "Add a blank level",
    "未找到地图文件": "No map files found",
    "扫描中…": "Scanning…",
    "扫描失败": "Scan failed",
    "扫描文件夹失败:": "Failed to scan folder: ",
    "📁 {name}({n} 个文件)": "📁 {name} ({n} file(s))",
    "演示快照": "Demo snapshot",
    "演示快照({n} 个文件)": "Demo snapshot ({n} file(s))",
    "加载演示快照…": "Loading demo snapshot…",
    "演示快照加载失败": "Failed to load demo snapshot",
    "演示快照加载失败(需通过本地服务器打开,或改选文件夹):\n": "Failed to load the demo snapshot (open via a local server, or pick another folder):\n",
    "拖放的文件": "Dropped files",
    "拖放的文件({n} 个,只读)": "Dropped files ({n}, read-only)",

    // 保存
    "💾 保存": "💾 Save",
    "💾 保存({n})": "💾 Save ({n})",
    "写回 {n} 个改动文件(原文件自动备份到 bbt-backups/)": "Write back {n} changed file(s) (originals are backed up to bbt-backups/)",
    "没有未保存的改动": "No unsaved changes",
    "已保存 {ok}/{total} 个文件": "Saved {ok}/{total} files",
    "已保存 {ok} 个文件(备份在 bbt-backups/)": "Saved {ok} file(s) (backups in bbt-backups/)",
    "部分文件保存失败:\n": "Some files failed to save:\n",
    "备份失败:": "Backup failed: ",
    "新建文件失败:": "Failed to create file: ",
    "文件名不能为空": "File name cannot be empty",
    "新建地图文件": "New map file",
    "已新建「{name}」({w}×{h}{level})": "Created \"{name}\" ({w}×{h}{level})",
    ",关卡名 {name}": ", level name {name}",
    "已创建「{name}」(未重扫,改动保留)": "Created \"{name}\" (not rescanned, changes kept)",
    "有 {n} 个文件未保存,重扫目录会丢弃这些改动。继续?": "{n} file(s) have unsaved changes; rescanning the folder discards them. Continue?",

    // 关卡属性 / 新建关卡
    "槽 {n}{role}": "Slot {n}{role}",
    "关卡名 → \"{name}\"": "Level name → \"{name}\"",
    "关卡名(≤15 字符):": "Level name (≤15 chars):",
    "删除关卡「{name}」?(槽 {slot},可保存前用文件级备份恢复)": "Delete level \"{name}\"? (slot {slot}; the file backup can restore it before saving)",
    "新建关卡": "New level",
    "新建关卡(加入当前文件)": "New level (add to current file)",
    "该文件已达 15 关上限": "This file already has 15 levels",
    "已加关「{name}」(槽 {slot},{w}×{h})": "Added \"{name}\" (slot {slot}, {w}×{h})",

    // 选择 / 复制 / 粘贴
    "选择模式:点击单选 · 拖拽框选 · Ctrl+点击 加/减选 · Ctrl+C 复制 · Ctrl+X 剪切 · Ctrl+V 在鼠标处粘贴 · T 返回画笔": "Select mode: click to select · drag to box-select · Ctrl+click to add/remove · Ctrl+C copy · Ctrl+X cut · Ctrl+V paste at cursor · T back to brush",
    "左键放置 · 右键擦除 · 方向键换方向 · E/Q 换变体 · TAB 吸管 · B 橡皮 · T 选择模式 · Ctrl+C/X/V 复制剪切粘贴 · Ctrl+Z/Y 撤销重做 · 中键平移": "Left click place · right click erase · arrows change direction · E/Q change variant · TAB picker · B eraser · T select mode · Ctrl+C/X/V copy-cut-paste · Ctrl+Z/Y undo-redo · middle drag pan",
    "框选新增 {added} 格,共选 {n} 格(Ctrl+C 复制)": "Box added {added} cell(s), {n} selected (Ctrl+C to copy)",
    "选区未变化(共 {n} 格)": "Selection unchanged ({n} cells)",
    "{action} ({c}, {r}),当前共选 {n} 格": "{action} ({c}, {r}), {n} cells selected",
    "取消": "Deselect",
    "选中": "Select",
    "先用选择模式选中方块(按 T)": "Select blocks first in select mode (press T)",
    "选区内没有方块": "No blocks in the selection",
    "{action} {n} 格,到空地 Ctrl+V 粘贴": "{action} {n} cell(s) — Ctrl+V on empty space to paste",
    "剪切": "Cut",
    "复制": "Copied",
    "剪贴板是空的(先框选并 Ctrl+C)": "Clipboard is empty (box-select and Ctrl+C first)",
    "把鼠标移到地图上再粘贴": "Move the mouse over the map, then paste",
    "粘贴位置超出地图": "Paste position is outside the map",
    "已粘贴 {n} 格": "Pasted {n} cell(s)",
    "粘贴区域与地图已有方块重叠 {n} 格": "Paste area overlaps {n} existing block(s)",
    "(另有 {n} 格超出地图边界,将被忽略)": "({n} more cell(s) outside the map will be ignored)",
    ",是否覆盖?": ", overwrite?",
    "已取消粘贴": "Paste cancelled",

    // 信息栏 / 提示
    "{file} — {name}({index}/{total}) — {w}×{h} — 模式:{mode}": "{file} — {name} ({index}/{total}) — {w}×{h} — Mode: {mode}",
    " — 限时 {n}s": " — time limit {n}s",
    "未知方块 ({id})": "Unknown block ({id})",
    " · 方向族 {fam}": " · family {fam}",
    "此格是上方检查点的旗帜位,不能放置": "This cell holds the flag of the checkpoint above; nothing can be placed here",
    "检查点上一格(旗帜位)被占用": "The cell above the checkpoint (flag cell) is occupied",
    "{rule} 已达上限 {max}(当前 {n})": "{rule} limit reached: {max} (currently {n})",
    "已吸取:{name}(0x{hex})": "Picked: {name} (0x{hex})",

    // 调色板
    "🖌 画笔": "🖌 Brush",
    "左键放置选中方块(快捷键 B 切换橡皮)": "Left click places the selected block (B toggles the eraser)",
    "🧽 橡皮": "🧽 Eraser",
    "左键擦除(快捷键 B 切换;右键随时擦除)": "Left click erases (B toggles; right click always erases)",
    "⬚ 选择": "⬚ Select",
    "选择模式(快捷键 T):点击单选 / 拖拽框选,Ctrl+C 复制,Ctrl+X 剪切,Ctrl+V 粘贴": "Select mode (T): click to select / drag to box-select, Ctrl+C copy, Ctrl+X cut, Ctrl+V paste",
    "↩ 撤销": "↩ Undo",
    "↪ 重做": "↪ Redo",
    "特殊 E6–FF": "Special E6–FF",
    " (与{name}每 2 秒交替显示)": " (alternates with {name} every 2 s)",
    "选中:{name}{extra}": "Selected: {name}{extra}",
    " · E/Q 换变体": " · E/Q change variant",
    "尖刺": "Spikes",
    "风扇": "Fan",
    "轨道": "Rail",
    "传送门": "Teleporter",
    "激光源": "Laser source",
    "激光段": "Laser segment",
    "木质过渡块": "Wood transition",
    "指示牌": "Sign",
    "传送带": "Conveyor",
    "蓝光板": "Light platform",
    "锯": "Saw",
    "弹射板": "Spring",

    // 分类
    "基础地形": "Basics",
    "运动机关": "Movement",
    "危险陷阱": "Hazards",
    "出入口目标": "Objectives",
    "生物NPC": "NPCs",
    "物品拾取": "Pickups",
    "传送触发": "Triggers",
    "装饰标识": "Decorations",
    "上": "Up",
    "右": "Right",
    "下": "Down",
    "左": "Left",

    // 方块数量限制(游戏编辑器规则)
    "章节钥匙/珀勒姆之帽": "Chapter key / Pelum's hat",
    "炮台": "Cannon",
    "Ferdinand": "Ferdinand",
    "Raccalope": "Raccalope",
    "巨石": "Boulder",
    "猫卫/机器人/面包机/蛋/锯 组合": "Cat guard / robot / toaster / egg / saw (combined)",
    "球网 队2": "Ball net, team 2",
    "球网 队1": "Ball net, team 1",
    "马厩/猪圈": "Pig pen",
    "球发射器": "Ball dispenser",
    "检查点": "Checkpoint",
    "光桥源": "Light bridge source",
    "火箭板 组合": "Rocket platform (combined)",
    "翅膀/喷气包/直升机 组合": "Wings / jetpack / helicopter (combined)",
    "云": "Clouds",
    "金帽出生点": "Golden hat spawn",
    "出口/秘密入口 组合": "Exit / secret entrance (combined)",
    "毛线/南瓜派(二选一)": "Yarn / pumpkin pie (either one)",
    "宝石/草莓 组合": "Gems / strawberries (combined)",
    "出生笼(编辑器限1)": "Spawn cage (editor limit 1)",
    "Wonderwuzzle": "Wonderwuzzle",

    // 文件格式警告
    "文件以十六进制文本存储,回写将保持该编码": "File is stored as hex text; writes keep that encoding",
    "文件过小({n} 字节),不是地图文件": "File too small ({n} bytes) — not a map file",
    "关卡数量字节异常({byte}),按槽位结构推断为 {n}": "Bad level-count byte ({byte}); inferred {n} from the slot structure",
    "关卡数量字节({byte})与有效槽位({n})不一致": "Level-count byte ({byte}) does not match valid slots ({n})",
    "尺寸越界:{w}x{h}(范围 {minW}x{minH}-{maxW}x{maxH})": "Size out of range: {w}x{h} (allowed {minW}x{minH}-{maxW}x{maxH})",
    "新建文件模板解析失败": "Failed to parse the new-file template",
    "Boss(限时)": "Boss (timed)",
    "限时": "Timed",
    "隐藏": "Secret",
    "宽度 {w} 越界({minW}-{maxW})": "Width {w} out of range ({minW}-{maxW})",
    "高度 {h} 越界({minH}-{maxH})": "Height {h} out of range ({minH}-{maxH})",
    "网格长度不匹配": "Grid length mismatch",
    "{field}={value} 越界(0-{max})": "{field}={value} out of range (0-{max})",

    // 游戏模式
    "普通/宝石": "Normal / Gems",
    "涂色世界": "Paint World",
    "抢黄金": "Golden Goal",
    "灵魂捕获": "Soul Snatcher",
    "山头争夺": "King of the Hill",
    "抢马": "Horse Race",
    "限时挑战": "Timed Challenge",
    "球赛": "Ball Game",

    // 存档文件夹 / 浏览器限制
    "此浏览器不支持 File System Access API。\n请使用 Edge/Chrome 打开,或加载演示快照。": "This browser does not support the File System Access API.\nUse Edge/Chrome, or load the demo snapshot.",
    "浏览器不允许访问这个位置(它被视为系统文件夹)。请这样做:\n": "The browser will not allow this location (it is treated as a system folder). Try this:\n",
    "1) 别选 remote 的上一级,直接选中 remote 文件夹本身;\n": "1) Do not pick the parent of remote — select the remote folder itself;\n",
    "2) 或把 remote 文件夹拖进本页面(拖放不受此限制);\n": "2) Or drag the remote folder onto this page (drag-and-drop is not restricted);\n",
    "3) 或把 remote 复制到「文档」等普通位置,改完再复制回去。\n": "3) Or copy remote to a normal folder (e.g. Documents), edit, then copy it back.\n",
    "详见右上角「❓ 说明」→ 找不到存档文件夹。": "See “❓ Help” (top right) → Cannot find the save folder.",
    "打开文件夹失败:": "Failed to open folder: ",
    "授权被拒绝": "Permission denied",
    "上次使用的文件夹需要重新授权": "The last folder needs permission again",
    "这个文件夹被浏览器拦下了(它位于系统目录,如 Program Files / AppData)。\n": "The browser blocked this folder (it lives in a system directory such as Program Files / AppData).\n",
    "请把 remote 复制到「文档」等普通位置再拖入,或先复制出来改完再复制回去。\n": "Copy remote to a normal folder (e.g. Documents) and drag it in, or copy it out, edit, then copy it back.\n",
    "拖放处理失败:": "Failed to handle drop: ",

    // 动画(控制台)
    "[anim] manifest 加载失败(回退静态贴图):": "[anim] failed to load manifest (falling back to static sprites):",
  };

  // ---------- 需要整段 HTML 的块(中/英各自一份) ----------
  const HTML = {
    zh: {
      empty: `
        <p>连接 Steam 存档文件夹后,这里会列出全部自制地图。</p>
        <p class="sub">存档位置(<b>不是</b>游戏安装目录):<br><code>&lt;Steam 目录&gt;\\userdata\\&lt;ID&gt;\\238460\\remote</code></p>
        <p class="sub">「Steam 目录」= 含 <b>Steam.exe</b> 的文件夹,<br>常见为 <code>C:\\Program Files (x86)\\Steam</code>。</p>
        <p class="sub">提示「包含系统文件」或想换方式打开, <button id="btn-folder-help" class="link">点这里</button></p>
        <p class="sub">也可以直接把 <code>remote</code> 文件夹拖进窗口。</p>
        <button id="btn-demo" class="link">加载演示快照(离线)</button>`,
      welcome: `
        <h2>连接存档文件夹</h2>
        <p>点击上方「选择存档文件夹」,或直接拖放 <code>remote</code> 文件夹到此处。</p>
        <p class="sub">存档在 <code>&lt;Steam 安装目录&gt;\\userdata\\&lt;账户数字ID&gt;\\238460\\remote</code>,
          选这个 <code>remote</code> 文件夹即可(不是游戏安装目录)。</p>
        <p class="sub">本工具为纯静态网页,文件不会上传到任何服务器。</p>`,
      help: `
          <h4>功能清单</h4>
          <ul>
            <li><b>浏览</b>:点击「选择存档文件夹」或直接拖入 Steam 的 <code>remote</code> 文件夹,左侧列出全部自制地图,点击即可只读查看。</li>
            <li><b>编辑</b>:点「✏️ 编辑」进入——左键放置、右键擦除、B 切换橡皮、TAB 吸管吸取方块、T 进入框选模式(可复制/剪切/粘贴)。</li>
            <li><b>关卡属性</b>:可写文件夹中可修改关卡名称、游戏模式、限时。</li>
            <li><b>文件</b>:「＋ 新建文件」建地图文件,编辑模式可新建关卡;「💾 保存」写回文件并自动备份 .bak 到 bbt-backups/。</li>
            <li><b>动画</b>:动态方块自动播放游戏帧循环动画(偏好记在浏览器里;地址栏加 <code>?anim=0</code> 可强制全静态贴图,适合大地图)。</li>
            <li><b>特殊方块表现</b>:弹簧绘制时压在下方半格(与游戏一致);假砖/隐藏砖/草莓砖等每 2 秒闪烁;检查点在上格显示旗帜。</li>
            <li><b>主题渲染</b>:方块样式、方块配色、天空与背景都按关卡文件里的参数绘制(使用游戏 <code>Cube.baf</code> 色板与 <code>skyColours</code>)。注意:游戏编辑器的「试玩」会沿用编辑器当前主题,<b>不读取文件里保存的主题</b>;想看真实主题请重启游戏后从「我的播放列表」进入,或直接以本页为准。</li>
            <li><b>主题设置</b>:编辑模式下点右下「🎨 主题」可改方块样式、Block 1/2 配色、天空、背景与特殊背景,改动立即预览,点「💾 保存」写回关卡文件。</li>
            <li><b>统计</b>:点「📊 统计」浮出当前关卡每种方块的使用次数,面板不挡编辑。</li>
            <li><b>改完进游戏看不到?</b>BattleBlock Theater <b>只在启动时读取存档</b>,运行中还会把内存里的旧数据写回文件。请<b>先完全退出游戏 → 在网页里改并保存 → 再启动游戏</b>。</li>
          </ul>
          <h4>快捷键 — 导航(随时可用)</h4>
          <table class="help-keys">
            <tr><td><kbd>滚轮</kbd></td><td>缩放</td></tr>
            <tr><td><kbd>拖拽</kbd> / <kbd>中键</kbd></td><td>平移画布</td></tr>
            <tr><td><kbd>[</kbd> <kbd>]</kbd> 或 <kbd>←</kbd> <kbd>→</kbd></td><td>切换关卡</td></tr>
            <tr><td><kbd>PgUp</kbd> <kbd>PgDn</kbd></td><td>切换文件</td></tr>
          </table>
          <h4>快捷键 — 编辑模式</h4>
          <table class="help-keys">
            <tr><td><kbd>Z</kbd> <kbd>C</kbd></td><td>换方块变体(方向)</td></tr>
            <tr><td><kbd>Q</kbd> <kbd>E</kbd></td><td>切换调色板分类页签</td></tr>
            <tr><td><kbd>A</kbd> <kbd>D</kbd></td><td>当前分类内循环方块(跳过同贴图方块)</td></tr>
            <tr><td><kbd>方向键</kbd></td><td>直接设置方块方向(有方向家族的方块)</td></tr>
            <tr><td><kbd>B</kbd></td><td>切换橡皮</td></tr>
            <tr><td><kbd>TAB</kbd></td><td>吸管(吸取悬停格方块)</td></tr>
            <tr><td><kbd>T</kbd></td><td>切换选择(框选)模式</td></tr>
            <tr><td><kbd>Del</kbd> / <kbd>Backspace</kbd></td><td>擦除悬停格</td></tr>
            <tr><td><kbd>Ctrl</kbd>+<kbd>C</kbd> <kbd>X</kbd> <kbd>V</kbd></td><td>复制 / 剪切 / 粘贴</td></tr>
            <tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd></td><td>撤销 / 重做</td></tr>
          </table>
          <p class="help-sub">选择模式下:左键拖拽框选,Ctrl+点击 加选/反选。</p>
          <h4 id="help-folder">找不到存档文件夹 / 提示「包含系统文件」</h4>
          <ul>
            <li>自制地图在 <code>&lt;Steam 安装目录&gt;\\userdata\\&lt;账户数字ID&gt;\\238460\\remote</code>。
              <b>不是</b>游戏库里的 <code>steamapps\\common\\BattleBlock Theater</code>。</li>
            <li>「Steam 安装目录」= 含 <code>Steam.exe</code> 的文件夹,一般在
              <code>C:\\Program Files (x86)\\Steam</code> 或 <code>D:\\Steam</code>。
              不确定在哪?Steam 运行时在任务管理器里找到 Steam 进程 → 右键「打开文件所在位置」。</li>
            <li><b>Chrome/Edge 会拒绝</b> <code>C:\\</code>、<code>C:\\Windows</code>、
              <code>C:\\Program Files*</code>、<code>AppData</code> 这些位置(安全限制,任何网页都一样)。
              这时请<b>直接选择很深的 <code>remote</code> 文件夹本身</b>,不要先点上一级;
              Chrome 只拦截<b>被选中的文件夹</b>及更上层,<code>remote</code> 本身不会被拦。</li>
            <li>还是不行就两个替代办法:① 把 <code>remote</code> 文件夹<b>拖进本页面</b>(拖放不受该限制);
              ② 把 <code>remote</code> 复制到「文档」等普通位置,改完再复制回去。</li>
            <li>只读查看不需要权限;要保存才需要「允许编辑」。</li>
          </ul>`,
    },
    en: {
      empty: `
        <p>Connect the Steam save folder to list your custom maps here.</p>
        <p class="sub">Save location (<b>not</b> the game install folder):<br><code>&lt;Steam dir&gt;\\userdata\\&lt;ID&gt;\\238460\\remote</code></p>
        <p class="sub">"Steam dir" = the folder containing <b>Steam.exe</b>,<br>usually <code>C:\\Program Files (x86)\\Steam</code>.</p>
        <p class="sub">Seeing "contains system files" or want another way? <button id="btn-folder-help" class="link">Click here</button></p>
        <p class="sub">You can also drag the <code>remote</code> folder into the window.</p>
        <button id="btn-demo" class="link">Load demo snapshot (offline)</button>`,
      welcome: `
        <h2>Connect the save folder</h2>
        <p>Click "Select save folder" above, or drag the <code>remote</code> folder here.</p>
        <p class="sub">Saves live in <code>&lt;Steam install dir&gt;\\userdata\\&lt;account ID&gt;\\238460\\remote</code> —
          pick that <code>remote</code> folder (not the game install folder).</p>
        <p class="sub">This is a static web app; your files are never uploaded anywhere.</p>`,
      help: `
          <h4>What it does</h4>
          <ul>
            <li><b>Browse</b>: click "Select save folder" or drop Steam's <code>remote</code> folder. All custom maps are listed on the left; click one to view it read-only.</li>
            <li><b>Edit</b>: click "✏️ Edit" — left click places, right click erases, B toggles the eraser, TAB picks a block, T enters box-select mode (copy / cut / paste).</li>
            <li><b>Level properties</b>: with a writable folder you can change the level name, game mode and time limit.</li>
            <li><b>Files</b>: "＋ New file" creates a map file; in edit mode you can add levels. "💾 Save" writes back and keeps a .bak copy in bbt-backups/.</li>
            <li><b>Animation</b>: animated blocks loop the game's frames (the preference is stored in your browser; add <code>?anim=0</code> to the URL to force static sprites on huge maps).</li>
            <li><b>Special blocks</b>: springs are drawn half a cell lower (as in game); fake/hidden/strawberry blocks blink every 2 s; checkpoints draw their flag in the cell above.</li>
            <li><b>Theme rendering</b>: block style, block colours, sky and background all come from the level file (using the game's <code>Cube.baf</code> palette and <code>skyColours</code>). Note: the in-game editor's "playtest" keeps the editor's current theme and <b>does not read the theme stored in the file</b>; to see the real theme restart the game and open the level from "My Playlists", or trust this page.</li>
            <li><b>Theme settings</b>: in edit mode click "🎨 Theme" (bottom right) to change block style, Block 1/2 colours, sky, background and special background. Changes preview instantly; click "💾 Save" to write them into the level file.</li>
            <li><b>Statistics</b>: click "📊 Stats" to float a per-block usage count for the current level; the panel never blocks editing.</li>
            <li><b>Changes not showing in game?</b> BattleBlock Theater <b>reads the save only on launch</b> and writes its in-memory copy back while running. So <b>quit the game completely → edit and save here → launch the game again</b>.</li>
          </ul>
          <h4>Shortcuts — navigation (always available)</h4>
          <table class="help-keys">
            <tr><td><kbd>Wheel</kbd></td><td>Zoom</td></tr>
            <tr><td><kbd>Drag</kbd> / <kbd>Middle</kbd></td><td>Pan the canvas</td></tr>
            <tr><td><kbd>[</kbd> <kbd>]</kbd> or <kbd>←</kbd> <kbd>→</kbd></td><td>Switch level</td></tr>
            <tr><td><kbd>PgUp</kbd> <kbd>PgDn</kbd></td><td>Switch file</td></tr>
          </table>
          <h4>Shortcuts — edit mode</h4>
          <table class="help-keys">
            <tr><td><kbd>Z</kbd> <kbd>C</kbd></td><td>Change block variant (direction)</td></tr>
            <tr><td><kbd>Q</kbd> <kbd>E</kbd></td><td>Switch palette category tab</td></tr>
            <tr><td><kbd>A</kbd> <kbd>D</kbd></td><td>Cycle blocks in the current category (skips identical sprites)</td></tr>
            <tr><td><kbd>Arrows</kbd></td><td>Set block direction directly (blocks with direction families)</td></tr>
            <tr><td><kbd>B</kbd></td><td>Toggle eraser</td></tr>
            <tr><td><kbd>TAB</kbd></td><td>Picker (picks the block under the cursor)</td></tr>
            <tr><td><kbd>T</kbd></td><td>Toggle select (box) mode</td></tr>
            <tr><td><kbd>Del</kbd> / <kbd>Backspace</kbd></td><td>Erase the cell under the cursor</td></tr>
            <tr><td><kbd>Ctrl</kbd>+<kbd>C</kbd> <kbd>X</kbd> <kbd>V</kbd></td><td>Copy / cut / paste</td></tr>
            <tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd></td><td>Undo / redo</td></tr>
          </table>
          <p class="help-sub">In select mode: drag with the left button to box-select, Ctrl+click to add/remove.</p>
          <h4 id="help-folder">Cannot find the save folder / "contains system files"</h4>
          <ul>
            <li>Custom maps are in <code>&lt;Steam install dir&gt;\\userdata\\&lt;account ID&gt;\\238460\\remote</code>.
              <b>Not</b> <code>steamapps\\common\\BattleBlock Theater</code> in your game library.</li>
            <li>"Steam install dir" = the folder containing <code>Steam.exe</code>, usually
              <code>C:\\Program Files (x86)\\Steam</code> or <code>D:\\Steam</code>.
              Not sure? With Steam running, find the Steam process in Task Manager → right click → "Open file location".</li>
            <li><b>Chrome/Edge refuse</b> <code>C:\\</code>, <code>C:\\Windows</code>,
              <code>C:\\Program Files*</code> and <code>AppData</code> (a security rule that applies to every web page).
              In that case <b>select the deep <code>remote</code> folder itself</b> — don't click its parent first.
              Chrome only blocks <b>the folder you selected</b> and its ancestors; <code>remote</code> itself is fine.</li>
            <li>Still stuck? Two alternatives: ① <b>drag the <code>remote</code> folder onto this page</b> (drag-and-drop is not restricted);
              ② copy <code>remote</code> to a normal folder (e.g. Documents), edit, then copy it back.</li>
            <li>Read-only browsing needs no permission; saving asks for "Allow editing".</li>
          </ul>`,
    },
  };

  let lang = "zh";
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (LANGS.some((l) => l.id === saved)) lang = saved;
  } catch { /* 隐私模式 */ }

  function t(s, vars) {
    if (s == null) return s;
    let out = s;
    if (lang === "en" && Object.prototype.hasOwnProperty.call(EN, s)) out = EN[s];
    if (vars != null) {
      out = out.replace(/\{(\w+)\}/g, (m, k) => {
        const v = vars[k];
        return v == null ? m : String(v);
      });
    }
    return out;
  }

  function tHtml(key) {
    const pack = HTML[lang] || HTML.zh;
    return pack[key] != null ? pack[key] : (HTML.zh[key] || "");
  }

  // 语言名称:用当前界面语言显示(英文界面不出现中文)
  function langLabel(l) {
    return l[lang] || l.en || l.id;
  }

  function applyStatic(root) {
    const doc = root || document;
    doc.querySelectorAll("[data-i18n]").forEach((el) => {
      if (el.__i18nKey == null) el.__i18nKey = el.getAttribute("data-i18n") || el.textContent.trim();
      el.textContent = t(el.__i18nKey);
    });
    doc.querySelectorAll("[data-i18n-html]").forEach((el) => {
      const key = el.getAttribute("data-i18n-html");
      if (key) el.innerHTML = tHtml(key);
    });
    doc.querySelectorAll("[data-i18n-title]").forEach((el) => {
      if (el.__i18nTitle == null) el.__i18nTitle = el.getAttribute("data-i18n-title") || el.title;
      el.title = t(el.__i18nTitle);
    });
    doc.querySelectorAll("[data-i18n-ph]").forEach((el) => {
      if (el.__i18nPh == null) el.__i18nPh = el.getAttribute("data-i18n-ph") || el.placeholder;
      el.placeholder = t(el.__i18nPh);
    });
    if (document.documentElement) document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  }

  const listeners = [];
  function onChange(cb) { if (typeof cb === "function") listeners.push(cb); }

  function setLang(next) {
    if (!LANGS.some((l) => l.id === next)) next = "zh";
    lang = next;
    try { localStorage.setItem(LS_KEY, lang); } catch { /* ignore */ }
    applyStatic();
    listeners.forEach((cb) => { try { cb(lang); } catch (e) { console.error(e); } });
  }

  return {
    LANGS,
    LS_KEY,
    t,
    tHtml,
    langLabel,
    applyStatic,
    setLang,
    onChange,
    get lang() { return lang; },
    hasStoredLang() {
      try { return !!localStorage.getItem(LS_KEY); } catch { return false; }
    },
  };
})();

window.t = window.BBTI18N.t;

// 首次套用静态文案(脚本在 </body> 前加载,DOM 已就绪)
if (typeof document !== "undefined") {
  try { window.BBTI18N.applyStatic(); } catch (e) { console.error(e); }
}

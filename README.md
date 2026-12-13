# bbt-viewer

BattleBlock Theater 自定义关卡查看器 + 浏览器内编辑器(纯 Web,无需安装)。

A viewer and in-browser editor for **BattleBlock Theater** custom levels — pure web app, no install required.

## 功能 / Features

- **查看关卡**:读取游戏导出的 `.baf` 关卡文件,按真实贴图渲染(含动画方块帧循环)。
- **浏览器内编辑**:画笔/橡皮/取色、8 类方块面板、Z/C 切换方块变体、Q/E 切换面板分类。
- **快捷键**:方向键移动光标、空格填充、Ctrl+Z/Y 撤销重做、ESC 关闭弹窗(完整列表见应用内「❓ 说明」)。
- **保存**:`Save` 按钮写回 `.baf`(最小差异写回,自动 `.bak` 备份);基于 File System Access API(Chrome/Edge)。
- **演示关卡**:URL 加 `?demo=1&edit=1&fn=easy` 可直接试玩内置示例。

## 在线使用 / Live

**https://mmi-imm.github.io/bbt-viewer/**

打开即可用;点右上角文件夹图标选择本地关卡文件,或直接进编辑器。

## 本地运行 / Local

任意静态服务器即可(需要 Node ≥ 18 跑内置工具脚本):

```bash
python tools/serve.py 8765
# 打开 http://localhost:8765/
```

## 技术说明 / Technical

- 贴图与动画数据解析自游戏资源(`AnimFiles/*.baf`,zlib + DDS 容器),见 `tools/` 下的探针脚本。
- 关卡文件格式逆向资料见 `docs/`。
- 编辑器状态机与测试:`tests/selection.mjs`(DOM stub 回归)。

## License

MIT

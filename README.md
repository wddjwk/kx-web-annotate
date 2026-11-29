# KX-网页批注（kx-web-annotate）

在任意网页上用数位笔或鼠标直接批注：压感笔画、四种橡皮、颜色、粗细、撤销/重做、按页持久化、导出 PNG。墨迹按页面坐标存储，**随页面滚动移动**，不会固定在屏幕上。

同一份核心代码提供两种形态：

| 形态 | 产物 | 用途 |
| --- | --- | --- |
| Chrome / Edge 扩展（MV3） | `kx-web-annotate-extension-<version>.zip` | 安装后在匹配的网页自动出现批注工具（默认收起为右上角钢笔按钮） |
| JS 库（单文件） | `kx-web-annotate-lib-<version>.zip`（`kx-annotate.js`） | 在自己的页面里一行 `<script>` 引入，可选加载 `kx-annotate.css` 自定义样式 |

## 特性

- 纯浮层：所有 UI 都是 `position: fixed`，不占宿主页面布局
- 墨迹锚定页面坐标：滚动、翻页后笔迹仍贴在原内容上（画布是视口大小的浮层，渲染时按滚动偏移平移）
- 数位笔压感（Pointer Events / Windows Ink），perfect-freehand 生成变宽度笔画
- 橡皮四种模式：选区像素擦除、选区笔记擦除、像素擦除、笔记擦除
- 颜色（预设 + 自定义）、粗细（1–50 刻度）、撤销/重做/清空、显隐墨迹
- 按页面路径持久化（localStorage），刷新恢复；导出批注 PNG
- 快捷键可重绑，设置面板深浅主题、工具条位置、收起图标角落
- 批注模式接管指针事件，阅读模式完全放行；打印时自动隐藏、展开解析
- 扩展支持按正则表达式配置展示/排除页面，配置保存在 `chrome.storage.sync`

## 目录结构

```
kx-web-annotate/
├─ src/annotate.js          # 核心（经典 IIFE，自动注入样式与依赖）
├─ src/annotate.css
├─ vendor/perfect-freehand.js
├─ extension/               # MV3 扩展源码（manifest / background / popup / options）
├─ scripts/
│  ├─ build.mjs             # 生成 JS 库、扩展目录与两个 zip
│  ├─ make-icons.mjs        # 零依赖生成钢笔图标 PNG（16/32/48/128）
│  └─ zip.mjs               # 零依赖 ZIP 写入
├─ demo/index.html          # 直接引用 src 的演示页
├─ tests/config.test.mjs    # 页面规则单测（node:test）
└─ .github/workflows/build.yml
```

## 作为 JS 库使用

```bash
npm run build
```

产物在 `dist/lib/`：

```html
<script src="kx-annotate.js"></script>
```

单文件已内联核心、perfect-freehand 和 CSS，无需其他文件；如果需要覆盖样式，可另引 `kx-annotate.css` 并自行调整。`window.Annotate` 暴露运行时接口：

```js
Annotate.version                 // '0.1.0'
Annotate.setLive(true)           // 进入/退出批注模式
Annotate.setTool('pen' | 'eraser')
Annotate.setEraserMode('lassoPixel' | 'lassoStroke' | 'pixel' | 'stroke')
Annotate.setColor('#e5484d')
Annotate.setSize(7)
Annotate.undo(); Annotate.redo(); Annotate.clear()
Annotate.exportPNG()
Annotate.destroy()               // 移除 UI 与全部全局监听，可再次注入
```

可选配置（在引入脚本前设置）：

```html
<script>
  window.ANNOTATE_CONFIG = {
    storageKey: 'my-page:notes',  // 默认 location.pathname
    collapsed: false,             // true = 初始收起成钢笔悬浮球
    theme: 'light',               // light | dark
    color: '#e5484d',
    size: 7,
    pressure: true,
    barPos: 'top',                // top | bottom | left | right
    fabCorner: 'top-right',
    iconsOnly: false
  };
</script>
```

扩展场景额外支持 `skipStyle`（样式由扩展注入）、`cssUrl` / `baseUrl`（自定义资源位置）。

## 浏览器扩展

### 构建与安装

```bash
npm run build
```

- Chrome：打开 `chrome://extensions`，开启「开发者模式」，「加载已解压的扩展程序」，选择 `dist/extension`；或解压 `dist/kx-web-annotate-extension-<version>.zip` 后加载。
- Edge：`edge://extensions`，同样开启开发者模式后加载。

安装后打开任意网页（默认规则为全部页面），页面右上角出现钢笔悬浮球，点开即为完整工具条。插件弹窗可全局启停、查看当前页匹配状态、把批注立即加载到当前页。

### 页面规则

在扩展的「设置」页配置两个正则列表（保存于 `chrome.storage.sync`）：

- **展示页面（包含）**：为空表示全部页面；非空时 URL 必须匹配其中至少一条。
- **不展示页面（排除）**：优先级高于包含列表；匹配则一定不展示。

规则针对**完整 URL**（含协议与路径）匹配，不区分大小写，每行一条。示例：

```
^https://example\.com/
^https://.*\.wikidot\.com/
```

行为说明：

- 页面加载完成时按规则注入；保存配置后，已打开的页面会立即按新规则注入或移除浮层。
- 浏览器内部页面（`chrome://`、`edge://`）、扩展商店、内置 PDF 查看器不允许注入；`file://` 页面需要在扩展详情里开启「允许访问文件网址」。
- 正则写错时设置页会提示并禁止保存；如果手工写入非法正则，包含列表全部无效时按「不展示」处理。

### 扩展的默认行为

- 注入时工具条初始为收起状态（右上角钢笔按钮），避免遮挡页面；展开后与库版一致。
- 批注仍存于各站点自己的 localStorage（按路径），不跨站点共享。
- 只注入顶层页面，不处理 iframe 内部。

## 开发与构建

无第三方运行时 / 构建依赖，Node.js ≥ 18：

```bash
npm test        # node:test：页面规则匹配
npm run check   # node --check 语法检查
npm run build   # 生成 dist/lib + dist/extension + 两个 zip
```

CI（GitHub Actions）在 push / PR / 手动触发时执行检查、单测、构建，并上传两类制品；推送 `v*` 标签时自动创建 GitHub Release 并附上两个 zip。

发布新版本：修改 `package.json` 的 `version`（扩展 manifest 由构建脚本自动同步），提交后打同号 tag：

```bash
git tag v0.1.0
git push origin v0.1.0
```

## 已知限制

- **坐标锚定**：墨迹以页面坐标保存，不绑定 DOM。响应式重排、懒加载图片、动态插入内容会让笔迹与内容错位；页面内部滚动容器（`overflow: auto` 区域滚动而非窗口滚动）中的内容，墨迹不会跟随容器滚动。这是当前锚定模型的边界，也是所有“整页批注”类工具的常见取舍。
- 页面若对 `body`/`html` 使用 `transform` 等属性，会改变 `position: fixed` 的参照系，浮层位置可能异常。
- 全屏 API 的顶层元素（如全屏视频）会盖住浮层。
- 扩展无法注入浏览器内部页面、扩展商店和内置 PDF 查看器。
- 批注保存于 localStorage，清理站点数据会一并删除。

## License

MIT。见 [LICENSE](LICENSE)。

笔画轮廓算法来自 [perfect-freehand](https://github.com/steveruizok/perfect-freehand) v1.2.2（MIT，Copyright (c) Steve Ruiz & contributors），已按 MIT 许可 vendored 在 `vendor/perfect-freehand.js`，并保留原始版权声明。
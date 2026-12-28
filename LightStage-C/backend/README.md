# 可选的 Blender 离线出图

浏览器工作台可独立使用。要生成可编辑的 Blender 工程或用 Cycles 渲染，请另备 Blender 4.x。此工具在本机读取场景文件，无需启动服务器。网页暂时不自动调用 Blender。

## 先试一张

在项目根目录打开 PowerShell。把工作台导出的场景文件放在根目录并命名为 `scene.json`，或把下方命令中的 `scene.json` 换成 `backend/example.scene.json` 试用附带配置。

```powershell
blender -b --python-exit-code 1 -P backend/render.py -- scene.json --out renders --samples 16 --glb
```

若找不到 `blender` 命令，请把开头的 `blender` 换成实际安装路径，例如 `& "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe"`。保留后面的 `-b` 和 `--`。命令在独立的后台进程内创建场景，不读取已有工程。

| 结果文件 | 用途 |
| --- | --- |
| `renders/master.blend` | 分件模型、可编辑文字、灯光、相机和背景 |
| `renders/product.png` | 按场景宽高生成的 16 位 PNG |
| `renders/product.glb` | 仅在加上 `--glb` 且启用了 Blender 自带的 glTF 导出器时生成。只导出可见产品部件，文字转为网格。 |

输出目录已有同名文件时，后一次输出放在 `take-002` 等新子目录。试拍建议 16 个采样，默认值为 64，提高采样会增加渲染时间。可用 `--samples 128` 提高采样。

## 单独检查参数

有 Python 3.10 或更高版本时，可以先运行以下命令。检查只需标准库，输出尺寸、灯数、闭合网格数量和相机距离。它不调用 Blender，也不会生成成片。

```powershell
python backend/render.py backend/example.scene.json --check
```

## 适用范围

- 接受 `lightstage.studio/1` 场景。脚本按参数生成 AMBRE 样瓶，含厚壁玻璃、香水、金属颈圈、带竖棱的黑盖和字标。未接入第三方重建模型。
- 摄影棚采用 Y 轴向上、正面朝 +Z，映射到 Blender 时坐标变换为 `(x, -z, y)`。一个场景单位对应 0.03 米，含盖高约 106.5 毫米。GLB 以米为单位，Y 轴向上，部件标识保存在 `extras.part_id`。
- 相机按构图比例换算拍摄距离。灯光强度按样瓶和柔光箱距离换算，亮度、阴影、折射、字形和反射会与实时预览有差异。透明输出时移除背景与地面。相机低于瓶底时也会隐藏摄影棚地面。
- 此版本已检查场景解析和网格连接。交付环境未安装 Blender，实际渲染、GLB 输出及与预览的视觉一致性仍待装有 Blender 的电脑验证。

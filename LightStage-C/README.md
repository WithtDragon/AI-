# LightStage 3D · C 端虚拟商品摄影棚

**0.15.0 · Windows x64**　[下载整合版或查看图文指南](https://github.com/WithtDragon/AI-/releases) · [桌面开发说明](desktop/README.md) · [B 与 C 的联调记录](docs/B-TO-C.md)

LightStage 把商品照片采集、三维预览、布光、选片和导出放进同一个桌面程序。没有照片也可以先用 AMBRE 样瓶试拍，或者旋转查看 B 已完成的花露水实拍样品。

## 这次提交了什么

| 位置 | 内容 | 适合谁 |
| --- | --- | --- |
| 仓库 `LightStage-C/` | C 端桌面程序源码、双视图摄影棚、小光、成片工具、A/B 接口、测试、说明和截图 | 阅读代码、继续开发的同学 |
| Releases 里的 `LightStage-ABC-0.15.0-win-x64.zip` | 可运行的程序、A 的采集、B 的样品与重建接口、C 的工作台、配套源码及使用指南 | 直接体验整套软件的同学 |
| Releases 里的 `LightStage-C-0.15.0-source.zip` | 与本次整合包内 C 目录一致的源码快照，不含 A、B 和 EXE | 只需要 C 源码的同学 |
| `LightStage-0.15.0-使用指南.pdf` 和 `SHA256SUMS.txt` | 六页图文步骤和附件校验值。整合包内也有这份 PDF | 第一次使用或核对下载文件的同学 |

本次源码提交只涉及 C。整合包中的 A、B 来自团队 [b9fe369 快照](https://github.com/WithtDragon/AI-/commit/b9fe369197a7595bbcc33d8ac783fd1c4f159b17)。

## 下载后怎样打开

1. 前往 [Releases](https://github.com/WithtDragon/AI-/releases)，选择 0.15.0 下名称带 **ABC** 和 **win-x64** 的 ZIP。GitHub 自动生成的 Source code 只包含源码。
2. Windows 里右键「全部提取」，打开解压后的文件夹，双击 **`LightStage.exe`**。保留同层的三个 DLL 与 A、B、C 文件夹。体验示例无需先运行 Setup.cmd。
3. 使用 Windows 10/11 x64、.NET Framework 4.8 和 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。GLB 和实拍样品还需要 WebGL 2 图形加速。程序未做发行者签名，请核对来源和校验值。

![样瓶工作台。左侧是摄影棚，右侧是相机预览，属性区可调整灯位](docs/images/studio.png)

## 第一次试拍

### 1. 内置样瓶，先拍一张图

- 点「样瓶工作台」进入双视图，选主光灯，调节强度和方位，观察相机画面里瓶肩反光的变化。点「背景」换场景，点「相机」微调角度。
- 商品贴边时点「商品居中」。按 `L` 锁定机位，按 `Shift + L` 锁定灯光，再按一次解锁。想沿用上次的布光，回首页后点「继续样瓶」。
- 点「导出成片」保存 PNG，点「保存场景」另存可重开的 `.scene.json`。「一键套图」会为每张 PNG 附上场景参数。

### 2. 从自己的照片或模型进入影棚

1. 点「从照片开始」。没有素材时选「试用示例 → 模拟补拍侧面 → 送入建模」。有自己的照片时选「我的照片」，从清晰正面开始，根据合格提示与缺少的视角补拍。需要留存素材时点「保存 A 包」。
2. 确认侧面方向。SOIR 07 示例选「右侧」，再点「轮廓草模 → 生成草模并进入影棚」。草模按轮廓和照片估算厚度与颜色，适合干净背景下的直立商品，未拍到的部分会有误差。
3. 在影棚切换「智能」或「专业」模式，调整背景、灯位和机位。点「保存 GLB」另存模型。已有 GLB 可从启动中心直接「导入模型」，支持 128 MiB 以内的单网格、单图元静态 GLB 2.0，贴图请内嵌。

### 3. 看 B 的花露水实拍样品

在「样瓶与案例 → 花露水样品」打开封装好的实拍 3DGS，拖动旋转、滚轮缩放。切到「光学模型」比较左右白光和暖光，或点「四视角套图」保存正面、斜侧、侧面和背面的 PNG 与对应参数。

**能力范围**　以上三条体验路线无需另装 Python、Node.js 或模型权重。花露水是预先完成的高斯泼溅样品。对新照片使用「混元三维重建」需按整合包内 `LightStage-B/README.md` 单独配置 B 的 Python 环境、NVIDIA CUDA 与模型权重。普通电脑可选轮廓草模。

## 小光能帮你做什么

打开样瓶或 GLB 影棚里的「摄影助理」，核对建议品类，必要时手动改选。小光结合名称、轮廓、可用的 Windows 文字识别和试片测量，在本机推荐摄影方案。支持黑金奢华、冰川冷调、自然晨曦、极简高级和深海秘境五种风格。

| 可以直接输入 | 如何看结果 |
| --- | --- |
| 冷调竖版海报，瓶标清楚 | 看推荐的画幅、灯位和角度，选择试片 |
| 机位不动，补光弱一点 | 比较连续调整前后的效果。确认后点「应用到样瓶」或「应用到工作台」 |
| 帮我挑一张电商主图 | 打开「小光选片」，比较留白、商品占比、反光和轮廓，也可以手选 |
| 瓶标清楚吗 | 在「成片点评」检查局部纹理与反光，仍需人工核对实际文字 |

![小光选片。对比两张试片，右侧展示拍摄用途和推荐依据](docs/images/selection.png)

## 成片中心怎样批量导出

从照片建模或导入 GLB 后打开「成片中心」。内置 AMBRE 样瓶和花露水样品分别使用各自工作台的导出按钮。

1. **对比**　拖动分隔线比较原图与成片。没有关联原图的 GLB 会显示同一机位的「雾白基准」。点「并排选片」比较当前方案和最多五张试片。
2. **单图**　点「小光选片 → 查看所选成片」或手动选择预览，再点「导出当前 PNG」。选片会保留已有的批量勾选。
3. **套图**　勾选摄影方案和画幅，核对队列张数，再点「批量导出 ZIP」。例如两套方案各选方形主图和竖版海报，得到四张 PNG 和一份 `shots.json`。当前版本输出静态图片。
4. **下次继续**　回影棚点「保存项目」，从启动中心的「最近项目」重开。本机最多保留 8 份快照，重要的原照片、A 包、GLB 与成片请分别备份。

## 遇到问题

- **找不到 EXE 或提示缺 DLL**　确认下载了 ABC 整合 ZIP，重新完整解压，保留目录结构。缺 WebView2 时安装微软 Evergreen x64 运行时。
- **找不到花露水**　手动选择整合目录中的 `LightStage-B/demo/index.html`，不要移动旁边的 `assets/`。首次加载需校验文件并初始化图形设备。
- **成片中心暂时无法打开**　先「确认试调」或「取消」当前调整。显存紧张时把输出长边改为 960 像素，或分批导出。

## 从源码构建桌面版

请从团队仓库根目录开始。保留同级的 `LightStage-A/` 和 `LightStage-C/`。构建脚本读取 A 的采集页面、样式和脚本，不会改写 A。编译及样瓶试拍可独立于 B 进行。

- Windows x64，.NET Framework 4.8 及其 64 位 C# 编译器，Node.js（已用 24.16.0 验证）。
- 下载并解压 [Microsoft.Web.WebView2 1.0.3485.44](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.3485.44) 的 NuGet 包，以下示例假设解压后的目录位于 `C:\SDK\WebView2`，其中应有 `lib` 和 `runtimes`。运行时与开发用 SDK 需分别准备。
- 从 PowerShell 执行以下命令，按实际位置替换 SDK 路径。

```powershell
Set-Location .\LightStage-C
$env:LIGHTSTAGE_WEBVIEW2_SDK = 'C:\SDK\WebView2'
node desktop/build.cjs
.\dist\win-x64\LightStage.exe
```

也可在配置好 SDK 的环境中用 VS Code 打开 [LightStage-C.code-workspace](LightStage-C.code-workspace)。`node build.cjs` 仅生成兼容预览页，桌面功能以 `desktop/build.cjs` 为准。

## 验证与维护

在 `LightStage-C/` 内运行以下命令，无需模型权重。

```powershell
node --test "tests/*.test.cjs" tests/framing.cjs tests/archive.cjs tests/mesh-framing.cjs tests/quick.cjs tests/scene.cjs
```

| 目录 | 内容 |
| --- | --- |
| [desktop](desktop/) | Windows 宿主、采集对接、重建任务桥接、双视图、小光、成片中心 |
| [src](src/) | 样瓶与场景、构图保护、渲染、导出和内置素材 |
| [tests](tests/) | 助理、构图、套图及联调协议回归 |
| [backend](backend/) | 可选 Blender 离线渲染示例 |
| [docs](docs/) | [B 与 C 的联调记录](docs/B-TO-C.md)及界面截图 |

[桌面操作、SDK 配置与测试](desktop/README.md) · [图标许可](LICENSE-lucide.txt)

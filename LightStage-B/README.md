# LightStage B · 从照片或视频选帧生成三维模型

这是面向团队内部的 Windows 原型。第一次体验用标准档。只需正面一张就可尝试生成初模，建议拍正、左、背、右四个方向。透明瓶的真实内腔、折射率和液体成分无法仅凭几张普通照片可靠确定。

**只想查看花露水**时，去 [demo 目录](demo/) 打开 index.html 即可。演示和新物品建模可以独立使用。

**第一次用自己的物品建模**时，先看[队友首次安装](#队友首次安装)和[团队使用边界](#团队使用边界)。本模块在本机运行预训练网络，使用者无需训练权重。生成的新网格可以在浏览器旋转、在 Blender 编辑。

## 已配置电脑

1. 双击 **Start.cmd**，等浏览器显示本机模型已就绪。保留命令窗口，任务结束后再关闭。无需给任何人发送照片。
2. 添加同一件物品的照片，或用「视频取帧」选择视图。镜头尽量和瓶身中部等高，手机 1×，曝光、白平衡、对焦保持一致。瓶子和灯不动，人绕着走。主体上下留空，浅灰背景，避免镜面爆白。左侧指人从拍正面的位置向自己左手边移动。视频可暂停后逐张指定角度。
3. 同类直身、椭圆截面的透明喷雾选 **直身透明喷雾瓶**，其他形状选 **通用物品**。先看主体轮廓，喷口、瓶底和透明边缘不能被切掉。混入背景先裁剪或重拍。也可使用预先准备好的 RGBA 透明图。
4. 首次建议手动确认。熟悉后可勾选 **主体检查通过后自动建模**。触边、太小、重复或无效的角度可能被排除或需要复核。方向仍要自己确认。
5. 结束后在 **outputs/GS7/builds/时间_编号/** 找到本次结果。每次新建目录。原照片留在本机，任务目录会保存分割图、日志、模型和材质，分享前检查图片与路径。

## 从 A 模块接收素材

1. 将 LightStage-A 和 LightStage-B 保存在同一目录。点「导入 A 包」，选择 A 直接导出的 ZIP。可用 [SOIR 07 合成样例](../exports/LightStage-soir07-73afddbfbb-v2.zip) 试跑，选择「通用物品」和标准档。已有照片时先清空，避免混入其他物品。
2. A 中的正面和背面直接进入对应栏位。合成样例的侧面有已知相机方向，会放入右侧。实拍侧面需要你确认拍摄方向，也可跳过。当前混元输入只接受正、左、背、右，斜侧面和顶部不会强行套入，缺少正面时会提示补拍。
3. 先「检测主体」，检查轮廓后点「开始建模」。完成后用「旋转检查模型」看原始网格和照片投色。A 的 ZIP 及所含文件解压后各自合计上限为 48 MiB，较大图片可解压后单独添加。程序只在内存中读取 ZIP，运行建模后会在本机任务目录保存输入与中间文件。

无需安装权重就能在本目录运行 `python check_team.py`，用 Python 3.10 以上版本检查合成 ZIP、导入规则、演示文件和灯光参数。该检查只核对交接完整性。安装后用 `.\Setup.cmd --check` 检查 GPU 环境。

## 如何辨认每一类结果

| 文件 | 可以检查什么 | 已知边界 |
| --- | --- | --- |
| Hunyuan_raw.glb | 预训练混元的原始输出，浏览器里用 Preview.html 检查 | 主要提供外形。透明、泵头细节和背面都可能判断错误 |
| Photo_color.glb | 支持时先约束轮廓，再从实拍投色，支持常用 3D 查看器 | 照片色里含拍摄时的反光，移动灯光时不能据此推断透射材质 |
| Optical.html | 适配瓶型的可交互预览，调相机、灯、液位、吸管和喷头 | WebGL2 近似光学。与 Cycles 使用不同渲染器，灯光、纹理与焦散有差异 |
| LightStage_Auto.blend | 自动拟合产生的分件模型，按 F12 查看 Cycles 成图 | 轮廓与印刷来自输入，内部按模板估计。第 08 组单独保留了隐藏的混元初模，避免双层叠加 |
| geometry.json、finish.json、run.json | 权重版本、输入视角、网格统计、采用的处理、耗时与输出状态 | 看 optical、blend、uv 字段和错误记录。通用物品或不符合瓶型时只承诺网格流程 |

有 Blender 时，先在本任务的 **Optical.html** 保存参数，再把下载的 JSON 拖到同目录 **Render_Auto.cmd**。它会调用 Cycles，在本任务的 renders 目录另存新场景和图片。直接双击使用默认设置。单独发 .blend 也能查看内嵌的贴图和渲染。若要继续用命令出图，保留整个项目目录层级，特别是 outputs/GS7/Cycles、任务的 materials 和 geometry.npz。

本仓库另有 [花露水薄壁塑料场景](demo/LightStage_Plastic.blend)，与新任务的 LightStage_Auto.blend 分开。演示网页的 JSON 请在 demo/index.html 载入。浏览器近似渲染与 Blender Cycles 的光路和颜色存在差异。

## 队友首次安装

- 下载并解压整个分支到较短且可写的路径，例如 D:/LS。进入 LightStage-B。请保留 work 和 outputs 的相对位置。安装程序会在本目录下载第三方推理源码及模型，不会上传你的照片或视频。
- 建议 Windows 11 x64、支持本项目 CUDA 12.8 PyTorch 包的 NVIDIA 显卡和驱动、较新的 Edge 或 Chrome。已测试 RTX 5060 Laptop 8 GB。模型文件合计约 5.15 GB，另有运行环境和下载缓存，建议预留 20 GB 以上。其他显卡请先试标准档。当前混元推理依赖 CUDA。
- 先安装 [uv](https://docs.astral.sh/uv/getting-started/installation/)，需要分件和物理渲染时安装 [Blender](https://www.blender.org/download/) 。本机验证版本为 5.3。优先使用系统常规安装路径。便携版可加入 PATH，或设置环境变量 LIGHTSTAGE_BLENDER 指向完整的 blender.exe。
- 阅读下方许可，再双击 Setup.cmd。它将准备独立的 Python 3.11 环境、PyTorch 2.7.1 与 torchvision 0.22.1、分割网络和混元模型。安装阶段联网。脚本读取固定清单校验官方源码和权重。安装成功再运行 Start.cmd。后续只检查本地文件可在项目根目录用 PowerShell 运行下列命令。

~~~powershell
.\Setup.cmd --check
~~~

下载受限时检查到 GitHub、PyTorch、PyPI 及 ModelScope 或 Hugging Face 的连接。网络恢复后重新运行 Setup.cmd。若文件校验不符，先核对来源，在新目录重试，保留原文件。显存不足时关闭占用显卡的软件，先试标准档。只有 GLB 时先检查 finish.json 里的瓶型与 Blender 状态，查看本任务的 blender.txt。网页启动失败时留意命令窗口里的报错，本地页面使用 127.0.0.1 随机端口，只用于本机。

## 三人可以同时推进

| 模块 | 主要入口 | 联调时交付的内容 |
| --- | --- | --- |
| 采集与界面 | work/auto3d 下的 index.html、app.js、app.css、service.py、cut.py | 分视角 RGBA、mask-info.json、rejected.json，截图记录哪些边缘容易漏 |
| 建模与质量 | make_shape.py、refine_grid.py、reconstruct.py、wrap.py | 原始 GLB、投色 GLB、geometry.npz 与质量记录。固定输入、种子和视角后比较 |
| 光学与交付 | optical_fit.py、auto_blend.py 和 work/gs7 中的 form.py、physical.py、render_rig.py、studio 文件及着色器 | 分件场景、实时预览、同一机位两种灯光、至少一个侧面和一个背面 |

分工时可先共用一次任务的 input 和成品几何。界面用本机服务，命令行可在项目根目录独立运行。下面的图片路径仅供示例。

~~~powershell
.\work\tgs\Scripts\python.exe -B -X utf8 .\work\auto3d\batch_build.py --front .\photos\front.jpg --left .\photos\left.jpg --back .\photos\back.jpg --right .\photos\right.jpg --mode bottle --quality normal --json
~~~

命令行的通用模式是 --mode auto。--masks-only 只分割。已有确认过的 RGBA 输入时，传入相应 PNG 并加 --from-masks。批处理末行写结果 JSON，另存 result.json。用相同照片重复测试时对比 run.json 中的输入摘要和 geometry.json 中的网格摘要。机器、驱动、软件版本变化可能影响推理输出。

## 实现和验证范围

建模入口使用 [BiRefNet Lite ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX) 分割，调用 [腾讯 Hunyuan3D-2mv](https://huggingface.co/tencent/Hunyuan3D-2mv) 标准 FP16 预训练权重。按阶段装载、逐视角提取特征、分块计算表面，避免全部组件同时占用显存。没有训练通用大模型。照片进入光学流程后，程序结合轮廓与结构模板建立编辑件，不能把 13 个零件或折射率归为混元直接输出。

本次联调使用仓库已有的 SOIR 07 正面和右侧两张透明合成图，通用模式、32 步、分辨率 320、种子 426。RTX 5060 Laptop 8 GB 上的命令行和网页流程分别得到 227,544 个顶点、455,084 个三角面，原始 GLB 的 SHA-256 一致。模型闭合，但照片直接投色的顶点比例只有 42.55%，其他颜色依靠估计。该样例没有验证透明实物的精确材质、背面文字或新电脑性能。

本模块的喷雾模板使用尺寸和介质初值。内壁、泵芯、吸管弯曲、液体成分和粗糙度仍需实测，网页没有模拟晃动流体。独立花露水样品另作过薄壁塑料校准，细节见 [演示说明](demo/)。

## 团队使用边界

本包用于本地研发。依赖与权重按各自的许可使用。腾讯与本项目无隶属、合作、赞助或背书关系。

- [腾讯社区协议](https://huggingface.co/tencent/Hunyuan3D-2mv/blob/main/LICENSE) 的许可地域排除欧盟、英国和韩国，范围涉及输出和展示。不能用其产物改进协议允许范围以外的其他 AI 模型。外发、公开参赛或上线前，团队应核查展示地域、用途、分发条款、所需声明及实际服务提供方全称等要求。协议全文、第三方声明和 Notice.txt 随源码附带。
- 另一路独立的实拍 3DGS 研究代码说明见 RESEARCH.md。它使用有非商业研究限制的 [INRIA 光栅化依赖](https://raw.githubusercontent.com/graphdeco-inria/diff-gaussian-rasterization/main/LICENSE.md)。自动建模入口不依赖这套扩展。
- 只使用有权处理的实拍与标识。队友可以自行拍新样品验证，无需上传训练数据或公开私人物品的视频。

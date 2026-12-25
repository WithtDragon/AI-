# LightStage 3D · 产品拍摄与三维建模

拍摄助手检查角度与画质，建模工作台从照片或视频选帧生成可旋转的网格。另附一个用多帧实拍单独拟合的花露水样品，可以离线旋转、切换到光学模型打灯。

| 目录 | 用途 |
| --- | --- |
| [LightStage-A](LightStage-A/) | A 模块源码、离线页面、拍摄规则、测试和训练脚本 |
| [LightStage-B](LightStage-B/) | B 模块的安装、照片建模、视频选帧、A 包导入和模型导出 |
| [花露水离线演示](LightStage-B/demo/) | 360° 实拍 3DGS、光学对照、三组灯光参数与可编辑的 Blender 场景 |
| [exports](exports/) | 仓库原有的 Blender 合成样例，供 A 和 B 联调 |

## 第一次打开

请下载当前分支的完整 ZIP 并解压，或用 Git 克隆当前分支。GitHub 的文件页面只显示源码。**只看花露水**时直接用 Edge 或 Chrome 打开 `LightStage-B/demo/index.html`，保留旁边的 `assets` 目录。无需下载模型权重。点击「对照光学模型」后可以移动主灯，点击「载入参数」可选择 `demo/lighting` 下的 JSON。

**换成新物品**时先读 [B 的安装和许可说明](LightStage-B/README.md)，在支持 CUDA 的 Windows 电脑上安装 uv，运行 `LightStage-B/Setup.cmd`，以后双击 `LightStage-B/Start.cmd`。可直接添加正面等照片，或暂停视频指定视角。也可点「导入 A 包」，打开下方的合成 ZIP，选「通用物品」，依次点「检测主体」「开始建模」「旋转检查模型」。

预训练模型负责新物品的网格初模。当前的 3DGS 展示只对应花露水这个样品。另一件物品需重新采集和拟合高斯。请把自己的实拍素材、交接 ZIP、权重和任务输出留在本机。

![固定相机，依次调整主灯方向和颜色的网页光学对照](LightStage-B/demo/lighting/OpticalLights.png)

## 在电脑上试用拍摄助手

1. 下载并解压完整仓库，打开 [LightStage-A/index.html](LightStage-A/index.html)。请保留旁边的 `capture` 文件夹。
2. 在示例中查看正面照片，再点击「模拟补拍侧面」。看到「可以开始试建模」后即可导出。
3. 使用自己的照片时，从「导入照片」开始。若方向判断有误，可以手动修改。

常规瓶身默认使用正面和一张能看出厚度的侧面或斜侧面。背面和顶部按需补拍。实际需要的视图由 B 的模型决定。详见[使用说明](LightStage-A/先读我.txt)。

## 给 B 模块的交接包

本次导出为 SOIR 07 第 2 版。一个 [capture.json](exports/soir07-73afddbfbb-v2/capture.json) 的 `images` 数组同时记录[正面](exports/soir07-73afddbfbb-v2/images/view_01_front.png)和[侧面](exports/soir07-73afddbfbb-v2/images/view_02_side.png)两张图。可直接下载[原始 ZIP](exports/LightStage-soir07-73afddbfbb-v2.zip)，或在对应目录查看解压后的文件。

在仓库根目录执行以下命令，分别验证拍摄规则和交接包。两项检查各自需要 Node.js 和 Python 3.10 或以上版本。

```powershell
node LightStage-A/check.mjs
python LightStage-A/receive_capture.py exports/LightStage-soir07-73afddbfbb-v2.zip
```

这两张图片是 Blender 合成样例，`sample_only` 为 `true`，仅用于接口联调。A 模块负责拍摄引导和素材交接，三维生成由 B 模块提供。实拍照片的视角识别准确率和最终建模质量仍需实测。详见 [A 与 B 的接口约定](LightStage-A/B-INPUT.md)。

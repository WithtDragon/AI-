# LightStage 3D · A 拍摄助手

先上传一两张同一件产品的照片，助手会检查画质和角度，提示最值得补拍的视图。满足当前建模输入要求后即可停止拍摄，把选中的照片交给 B 模块试建模。

| 目录 | 用途 |
| --- | --- |
| [LightStage-A](LightStage-A/) | A 模块源码、离线页面、拍摄规则、测试和训练脚本 |
| [exports](exports/) | 本次导出的交接包、照片和清单，供 B 模块联调 |

## 在电脑上试用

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

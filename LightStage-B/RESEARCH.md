# 专项视频实验与交接

## 明确区分三类输出

1. **照片入口**在 work/auto3d。启动后每次调用已有的 [Hunyuan3D-2mv](https://huggingface.co/tencent/Hunyuan3D-2mv) 生成初始网格，再对符合条件的直身喷雾瓶拟合轮廓、印刷与分件。模型的通用权重没有更新。如何运行见 README.md。
2. **多帧专项模型**使用两段视频中的外轮廓、喷头颜色、正背面印刷和一组结构假设。可编辑网格和介质供 Cycles 重新打光。用户看到的实时摄影棚为 WebGL2 近似，浏览器导出的是参数。灯光和相机随操作改变，液位和喷头结构按模型约束重建。
3. **3DGS 实验**单独学习该物品的外观。保留拍摄光线，适合转动检查，不支持准确地加入新灯。它使用原视频观测及项目自己的拟合数据，与混元输出分离。只使用 TransparentGS 所含的栅格化子模块，没有复现整个 TransparentGS 或其他透明重建论文。

## 输入与标定

以下均针对 190 mL 青蓝色实物。这里记录的是早期研究过程，列出的输入、原片对比页、专项中间文件和已编译 CUDA 扩展没有随仓库发布。缺少对应素材时，请参照 [照片入口](README.md) 构建新资产。[已拟合的花露水演示](demo/) 可独立使用，后续外观校正以演示说明为准。

| 目录 | 记录 | 约定 |
| --- | --- | --- |
| work/gs7/chair | 转椅视频，1239 帧 | 从 0000.png 起，照片不翻转、不改尺寸 |
| work/gs7/frames | 第二组拍摄，1055 帧 | 从 0000.png 起，内部 ID 另加 2000 |
| work/gs7/fit5.json | 本例轮廓和相机参数 | 334 个姿态，留出 26 个视角。新拍摄必须重新标定 |
| work/gs7/bottle.json | 初始形体和介质参数 | 包含人工结构假设。不能据此声称量得真实尺寸 |

正面检查用转椅第 1227 帧，侧面第 1041 帧，背面第 512 帧，均从零编号。侧背参照图保留原视频，近似设置对应的产品朝向和相机俯角。复核场景使用固定影棚灯位，对应 angles_test.py。正常交互和主渲染侧背预设采用相机绕物体，光源相对物体保持不动。两组实验服务于不同问题。

## 复现实验的入口

安装脚本只负责自动建模依赖。3DGS 需要另行准备兼容本机 PyTorch、CUDA 和 C++ 工具链的 diff_gaussian_rasterization，实验使用的来源为 TransparentGS 检出 14df1bf26a1e07429fc1d6b289eac22a96bfd647 下的对应子模块。请先阅读随包 INRIA 许可和[上游条款](https://raw.githubusercontent.com/graphdeco-inria/diff-gaussian-rasterization/main/LICENSE.md)。重新估计位姿的部分实验还用过 pycolmap 4.2.1。先在新工作副本中操作，保留原版结果和校验记录。

以下为原样品的训练配置记录。在项目根目录，环境与上述数据齐备时可按需运行。无需为照片建模执行这些步骤。

~~~powershell
.\work\tgs\Scripts\python.exe -B work\gs7\strata.py --run strata --fit fit5.json --reg 0.11 --inside 64000 --pitch 0.0122 --step 2.39 --steps 12800 --every 1600
.\work\tgs\Scripts\python.exe -B work\gs7\volume.py --fit fit5.json --run inner --inside 86000 --pitch 0.0129 --steps 17200 --every 2150
.\work\tgs\Scripts\python.exe -B work\gs7\guide_sh.py --steps 10200 --every 1700 --prior 0.49 --student inner --teacher strata --run guided
.\work\tgs\Scripts\python.exe -B work\gs7\finish.py strata
.\work\tgs\Scripts\python.exe -B work\gs7\audit.py inner guided
.\work\tgs\Scripts\python.exe -B work\gs7\package_web.py --run strata --assets --build
~~~

本机样例的 LightStage_360.html 使用带方向颜色的 strata 数据，展示 449,174 个高斯。验证记录在 validation/gs.json。26 个同源留出视角的前景平均 PSNR 为 28.97 dB，评估时边缘向内收 6 像素。相邻帧相似度较高，不能由此推断新物品质量、边缘精度或新光源下的表现。

- Spray_field.npz 保留网页专用数据，常规 PLY 查看器无法直接呈现其全部外观。
- Spray_GS_measured.ply 对应 308 个实拍训练视角。Spray_GS.ply 的后续训练还用到专项外观模型提供的辅助视角，不能标注为完全来自独立实拍。
- 色彩校准调整了分件材质及影棚光。保留了原始高斯外观，未把静态色彩校正伪装成高斯重打光。

专项印刷与尺寸拟合从 material_capture.py、scan_surface.py 进入。它们依赖此样品的相机参数、采集角度和分帧。在素材齐备的工作副本中，用 studio_pack.py --final 导出实时摄影棚，用 package_rig.py 同步渲染文件和预设。渲染入口为对应的 Render_Cycles.cmd。form.py、physical.py、rig_values.py 或 render_rig.py 改动后，还要同步到 outputs/GS7/Cycles，否则网页参数导出的新场景会使用另一套实现。

## 验收时如何解释

- 对比原始 GLB 和投色 GLB，明确网络给出了哪部分。查看分件层级，避免把内部模板标为测量数据。
- 把灯从左移到右，保持相机不变，比较反光、投影和亮度。再固定灯位转相机，检查液面、边缘、高光和文字是否连续。透射条纹可在折射测试环境中切换液体观察。
- 颜色用 tone_probe.py 从正面同帧取十个区域的中位数，计算 CIEDE2000 后取平均值。ColorCheck.html 展示每项和原图。该参考帧参与调整，不能当成独立测试或色卡标定。建议团队下一步另拍同一物品的灰卡、标尺、无反光正背近照，固定曝光后以另一种灯位做盲测。
- 真实透射、反射、印刷色和室内照明会相互影响。编辑版仍有高光偏亮、背面字迹模糊、吸管和底厚估计偏差。制作精确包装应另取得有权使用的印刷原稿。

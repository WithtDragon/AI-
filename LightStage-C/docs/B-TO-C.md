> 以下为早期版本的联调记录。0.15.0 的运行范围、依赖与构建步骤见 [C 端说明](../README.md)。

# 0.7 联调记录 · 2026-12-26

Windows 入口为整合包顶层 LightStage.exe。源码运行时，程序从 LightStage-C/dist/win-x64 回到三组工程的共同上级目录定位资源。只需修改 C 的适配层，保留 A 和 B 的源码。当时对接的团队提交为 b9fe369。

1. desktop/capture/build.cjs 读取原版 LightStage-A，嵌入拍摄助手与方向模型。A 用 CapturePack.bundle 生成标准 ZIP，消息通过本地窗口传递。
2. Workflow.cs 检查 ZIP 中的固定路径、条目数量以及压缩和解压体积。pipeline.py 从标准输入读取长度和文件内容，调用 B 的 capture_bridge.load_capture 与 A 的 read_capture。没有 Python 时保留桌面内置格式校验及草模。界面中会显示实际使用的校验路径。
3. B 的 GPU 分支使用原始 service.init、prepare 和 generate，不启动网页服务。方向由 B 的已知相机决定或由用户选择。分割完成后仅确认保留的角度进入推理。通过标准输入确认或取消，按任务编号从 B 的 builds 目录读取结果。B 内部会记录任务输入与中间图。
4. CPU 分支走 C 的 quick.js。沿商品高度对齐轮廓，通过截面生成封闭三角网格，并将照片颜色写入顶点。没有物理尺度、透明内腔、精确遮挡或材质估计。缺少侧面时按宽度的 78% 估计厚度。
5. GLB 出片使用 mesh.js、C 的四种构图规格和 ZIP 写入器。只支持已应用变换的单个静态索引三角网格，允许内嵌 PNG/JPEG 贴图或顶点颜色。不读取外部资源。打光和接触阴影为实时近似。输出的 shots.json 是构图记录，不能作为 AMBRE 场景导入。

## 实测范围

在 Intel Arc 上，使用 A 的 SOIR 07 合成示例模拟补拍右侧。B 校验两张图，C 以它们的轮廓生成 250,882 个顶点和 501,760 个三角面。已验证保存 GLB、重新打开、导出单图、四种构图、返回保留状态、重新导入 A 包与拒绝损坏 ZIP。缺少外部读取器的桌面测试也通过。旧 AMBRE 与花露水回归通过。

tests/pipeline_test.py 在临时副本中使用真实交接读取和 B 调度逻辑，以测试替身验证分割确认、取消、质量档与回执。没有运行新商品的 CUDA 推理和 Blender。仍需在受支持的 NVIDIA 电脑上，用同一 A 包验证真实分割、混元生成、投色 GLB 的方向和颜色，并比对 B 自带 Preview.html。请保留任务的 run.json、geometry.json、finish.json 和参考图片。

## 版本管理

将 LightStage-C 放到已有 A、B 的同级目录。请勿覆盖其他成员的新修改。查看 git status 和 git diff 后再决定提交内容，运行产物、个人素材、模型权重、测试配置和 SDK 不随源代码提交。

---

# LightStage 3D · B 与 C 联调记录

**2026 年 12 月 25 日 · Windows 0.6**　已接入 [B 分支](https://github.com/WithtDragon/AI-/tree/lightstage/b-modeling-3dgs/LightStage-B) 的 [b9fe369](https://github.com/WithtDragon/AI-/commit/b9fe369197a7595bbcc33d8ac783fd1c4f159b17) 花露水样品。B 保留实拍高斯和对照光学模型的渲染实现，C 负责桌面交互、构图、文件保存和批量出片。未修改 B 源文件，完整整合包将 A、B 和 C 保留在同级目录。

## 本次验证

| 项目 | Intel Arc 实测结果 |
| --- | --- |
| B 交接包 | 在 `LightStage-B` 运行 `python check_team.py`，5 项全部通过。检查范围为交接与资源完整性。 |
| B 独立出图 | 直接导出 7 张 800 × 960 图片。 |
| C 实物影棚 | 以 5:6、长边 960 输出正面实拍、右侧暖光两张图，与 B 对应图片逐像素一致。该结论限定本机这两组参数。 |
| 两种加载方式 | 从下载目录自动找到原始分支 ZIP，另一次测试从解压目录读取入口，均成功出片。 |
| 竖版构图 | 载入 B 的 `demo/lighting/Left.json`，灯位为 −56.5°，改为 9:16，输出 1080 × 1920 PNG 并保存参数。 |
| 工作流 | B 参数保存与回读、四视角套图、返回启动中心和 C 原有 AMBRE 工作台回归均通过。 |

本次没有运行 CUDA 新商品推理、重新拟合高斯或运行 Blender。190 mL 样品的 449,174 个高斯点来自 B 已完成的单独拟合。实拍模式保留原始反光，补光为近似。三种布光对照会切换到光学模型，透明结构和介质参数来自估算。

## 画面观察

实拍正面能读出「驱蚊花露水」，38° 仍保留标签与花纹，适合展示商品。90° 侧面喷头和瓶壁明显变糊，背面能看到条码，细字难辨。演示时建议从正面转到斜侧，再切回正面对照左右两盏白光。光学模式下投影会换边，暖光会改变瓶身高光和桌面颜色。喷头棱角和内部结构仍有明显建模感。

## 当前接口与资源

- **加载**。桌面版从本机原始分支 ZIP 或 [demo/index.html 及其 assets 目录](https://github.com/WithtDragon/AI-/tree/lightstage/b-modeling-3dgs/LightStage-B/demo) 读取文件。见 [运行与测试](../desktop/README.md)。`desktop/SampleAssets.cs` 按固定清单核对入口和 12 个数据脚本的长度与 SHA-256，校验后由独立本地域提供给 WebView2。版本变化需要复核文件、更新清单并重测适配层。
- **渲染**。`desktop/sample.js` 转发相机、灯光、画幅和材质设置。`desktop/bridge.js` 调用 B 渲染器按指定尺寸绘制 PNG 并恢复预览。C 用 `LSArchive` 打包正面、斜侧、侧面、背面四组 PNG 与参数。
- **参数**。实物影棚通过 `LightStage.Capture190/1` 或 `/2` 标识识别 B 参数，默认另存为 `.b.json`。AMBRE 工作台沿用 `LSScene.read` 和 `lightstage.studio/1`，保存为 `.scene.json`。两种参数文件均不含商品模型，不能互换。
- **范围**。A 的照片与 `capture.json` 交给 B 建模。C 的开场海报、内置 AMBRE 工作台和 [可选 Blender 脚本](../backend/README.md) 仍是独立样例。兼容预览版 `index.html` 不提供实物影棚。

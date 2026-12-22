# LightStage A → B 少量照片接口

这个原型只负责给建模端选择照片。默认要求是一张正面加一张能看出深度的侧面或斜侧面，也可以切换成单图草模或标准正侧面。背标和盖顶可选。最终规则应由 B 用生成结果验证。

## 先读一个交接包

在 LightStage-A 目录执行下列命令。需要 Python 3.10 或以上，无需安装第三方库。

```powershell
python receive_capture.py ../exports/LightStage-soir07-73afddbfbb-v2.zip
```

交接包直接包含 `capture.json` 和 `images/`，不需要绕一层工程目录。B 可将图片按自己的模型要求转成图像张量。

```python
from receive_capture import read_capture

meta, images = read_capture("../exports/LightStage-soir07-73afddbfbb-v2.zip")
print(meta["asset_id"], meta["version"])
for view, image_bytes in images.items():
    print(view, len(image_bytes))
```

`images` 字典按大致视图方向索引，值是 PNG 或 JPEG 的文件字节。示例交接包属于合成数据，只用来调试。

## 接入同一工作台

A 在用户导入的素材满足当前要求时，派发浏览器事件 `lightstage:capture-ready`。示例页和识别出的原始合成样片不会自动触发。可在工作台加载时注册监听函数。下面的 `generate3D` 由 B 实现，本包没有连接任何服务器。

```js
function connectCaptureToModel(generate3D) {
  const onReady = ({ detail }) => {
    const { capture, files } = detail
    const images = new Map(files.map(file => [file.path, file.blob]))
    const views = capture.images.map(item => ({
      view: item.view,
      image: images.get(item.image_path),
      pose: item.camera_to_world
    }))
    generate3D({ capture, views })
  }
  window.addEventListener('lightstage:capture-ready', onReady)
  return () => window.removeEventListener('lightstage:capture-ready', onReady)
}
```

- 手动联调用 `window.LightStageA.getHandoff()` 读取当前已满足要求的输入。尚未满足时返回 `null`。返回值包含 `capture`、`files` 和异步函数 `asZip()`。
- `getManifest()` 可读取当前选择，`getNext()` 返回本次建议。每次导入、删除、修改方向或需求变动时都有 `lightstage:capture-change`，详情含版本号和状态。
- 同一组选用照片重复切换页面不会重复触发自动建模。照片、方向或需求改变时应按资产编号和版本检查新任务，避免用旧结果覆盖新结果。
- 页面按本地文件方式工作。团队若改为上传照片，应在界面明确告知用户和管理授权。应由正式工作台决定上传、进度与重试。

## 数据约定

| 字段 | 读取方式 |
| --- | --- |
| schema | lightstage.capture/2。旧版全环绕示例应单独适配 |
| status | ready_for_trial 表示当前输入约定满足。needs_review 表示继续检查 |
| mode | draft 取正面或斜侧面。shape 取正面和厚度参考。strict 取正面和标准侧面 |
| requested_details | back 和 top 是按需选项 |
| images | 只含选用照片。每项可用 image_path 匹配相应的 Blob |
| view | front 正面，side 任一侧面，oblique 斜侧，back 背面，top 俯拍 |
| view_source | sample_known 为示例已知，appearance_estimate 为图像初判，paired_estimate 为两图对比，user 为手动确认 |
| pose_source | known 提供已知样例矩阵。known_direction 仅提供样例方向。not_solved 表示未求解。manual_conflict 代表手动标签与参考机位冲突，矩阵留空 |
| sample_only | 合成样例或检测到直接使用样图时为 true。false 只表示从照片入口导入，不能据此认证为实拍 |

真实照片的相机内参、相机到世界矩阵和精确角度都留空。请勿用单位矩阵或示例坐标填补空值。
右手坐标、Y 向上，长度单位米。原点约定为瓶底中心。提供相机矩阵的合成图以右、下、前为相机轴，矩阵按行存，乘列向量。
当前只判断侧面类别，不能保证左右顺序。如果 B 要求明确的左、右、背等固定视图，应按 B 的模型接口再调整方向选项和拍摄计划。
真实尺度、掩膜、精确位姿均不属于本版少量照片推断的承诺。应先确认 B 能消费无相机参数的照片，再把双方接到一起。

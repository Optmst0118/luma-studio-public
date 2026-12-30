# Luma Studio · 摄影工坊

**Windows 1.4** · [更新记录](CHANGELOG.md) · [操作说明](docs/WORKFLOW.md)

[下载 Windows x64 更新包](https://github.com/Optmst0118/luma-studio-public/releases/tag/v1.4.0) · 需要已有运行环境。在线创作仅在主动提交时向选定服务发送图像。

面向 Windows 的本地照片工作台。从相机卡或文件夹选片，到非破坏性调色、局部增强、HDR 导出和冲印排版，尽量在同一个界面完成。它不是 Lightroom/RapidRAW 的完整替代，也不是即装即用的安装包。

## 做到了什么

| 工作流 | 目前实现 |
|---|---|
| 导入与选片 | 浏览本地目录和相机卡（DCIM）、缩略图、选入和星标。编辑记录与原片分开保存。 |
| 编辑与调色 | 基础曝光和颜色混合、RGB/单通道曲线、裁切旋转、直方图与高光检查、蒙版、撤销与快照。 |
| 专业显影 | 通过独立安装的 RapidRAW 走 RAW 显影及 TIFF 回传；也有 rawpy 解码路径。 |
| AI 修复 | 接入外部模型做降噪、运动去模糊、失焦修复和超分。另有实验性的生成式局部／整图重建和对比混合。 |
| HDR 与交付 | 使用 Display P3 工作色域，支持按条件读取兼容增益图，提供 SDR 分享预设、Ultra HDR JPEG、PQ HEIC 和线性浮点 TIFF 等导出路径。支持批量导出及可选本地场景命名。 |
| 冲印 | Mini / SQ / WIDE 相纸构图、白边、题字、接触印样和 sRGB JPEG 输出，可调用 Windows 打印。 |

## 怎么实现

- **桌面层**：Rust、Tao、Wry 与 WebView2；原生文件对话框用 RFD。前端是本地 HTML/CSS/JavaScript，使用 WebGPU 做兼容条件下的预览。
- **处理层**：Rust 通过 JSON 行协议调用 Python。Python 调度解码、ICC 转换、编辑、导出和 AI；部分运算由 `grade.rs` 编译出的本地 DLL 执行。Ultra HDR JPEG 容器由独立的 `packhdr.rs` 组装。
- **外部引擎**：RapidRAW、传统 AI 权重、ScaleResfusion、Ollama 等不是本项目训练或实现的底层引擎。原始资源和许可证分开列在 [THIRD_PARTY.md](THIRD_PARTY.md)。

## 还没做到什么

- **没有安装器，也没有验证全新 Windows 机器的完整部署**。WebView2、Python、原生构建工具和可选引擎需要自行准备。没有 macOS / Linux 版本。
- **不是所有输入都能完整编辑**：RAW 机型覆盖取决于底层解码器；透明图和特殊 HDR 输入可能只适合原件复制或交给外部工具。原件复制会保留原始元数据，包括可能存在的 GPS。
- **HDR 导出存在路径，不等于显示效果已验证**。没有验证真实 HDR 屏幕亮度，也没有验证 iPhone 相册对所有输出的显示效果；Windows HDR、显卡、驱动与 WebView2 能力决定预览是否回退。
- **生成式重建会猜细节**，不适合证件、档案、文字和要求忠实的脸部特写；大图分块耗时、吃显存，可能产生块间差异。ScaleResfusion 的非商业条款适用于该外部引擎，不随本仓库源码许可改变。
- 相纸预设只模拟尺寸和构图，不包含专用拍立得打印机协议。没有以真实纸张、打印机和 ICC 做完整色彩校准。

## 构建、使用与来源

- [构建和可选依赖](BUILD.md) · [详细使用说明](docs/USER_GUIDE.md) · [第三方声明与来源](THIRD_PARTY.md)
- [GNU AGPL v3 许可正文](LICENSE)；第三方素材和工具按各自条款。源码树仅含代码、文档与配套素材，不含个人照片、编辑记录、缓存、安装包、外部引擎或模型权重。

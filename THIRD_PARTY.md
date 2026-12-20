# 第三方资源与致谢

源码、构建依赖、外部模型和参考资料分开列出。下表的许可不改变第三方作品的条款，也不把作者的本地模型或素材默认为可再分发。

## 本仓库携带或打包进界面的内容

| 资源 | 用途与修改 | 来源和许可 |
|---|---|---|
| RapidRAW v1.7.4 · CyberTimon 与贡献者 | `packhdr.rs` 改编自 `src-tauri/src/export/gain_map.rs`，保留 JPEG 增益图容器装配逻辑，改成独立文件输入／输出辅助程序。 | [上游源码](https://github.com/CyberTimon/RapidRAW/blob/v1.7.4/src-tauri/src/export/gain_map.rs) · AGPL v3，见 [LICENSE](LICENSE)。 |
| Lucide Icons / Feather | 图标由 `pack.cjs` 从锁定的 `lucide-static` 1.94.0 写入本地 HTML。 | [Lucide](https://github.com/lucide-icons/lucide) · ISC，Feather 衍生图标另保留 MIT 声明。见 [LUCIDE-LICENSE](LUCIDE-LICENSE)。 |
| Compact ICC Profiles · saucecontrol | 随包的 `DisplayP3.icc` 是 DisplayP3-v4 的原样副本（文件重命名）；运行时另派生线性工作配置。原开发机照片中提取的 ICC 不在仓库里。 | [DisplayP3-v4.icc](https://github.com/saucecontrol/Compact-ICC-Profiles/blob/bdd84663061bc4ae95ca70decff54f581e27f702/profiles/DisplayP3-v4.icc) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。 |

## 构建与运行依赖

- Rust： [Tao](https://crates.io/crates/tao)、[Wry](https://crates.io/crates/wry)、[RFD](https://crates.io/crates/rfd)、[serde_json](https://crates.io/crates/serde_json)。发布快照另附 [Rust 依赖及许可证清单](docs/RUST_DEPENDENCIES.md)。准确版本和传递依赖见 `Cargo.lock`；`cargo metadata --locked --format-version 1` 可查看每个 crate 的 SPDX 和仓库元数据。
- Node： [lucide-static](https://www.npmjs.com/package/lucide-static) 锁定在 `package-lock.json`。[sharp](https://github.com/lovell/sharp) 仅供旧的对照图维护脚本使用。
- Python： [NumPy](https://github.com/numpy/numpy)、[OpenCV Python](https://github.com/opencv/opencv-python)、[Pillow](https://github.com/python-pillow/Pillow)、[pillow-heif](https://github.com/bigcat88/pillow_heif)、[pillow-avif-plugin](https://github.com/fdintino/pillow-avif-plugin)、[tifffile](https://github.com/cgohlke/tifffile)、[imagecodecs](https://github.com/cgohlke/imagecodecs)、[rawpy](https://github.com/letmaik/rawpy)、[pyvips](https://github.com/libvips/pyvips) / [libvips](https://github.com/libvips/libvips)、[Piexif](https://github.com/hMatoba/Piexif)。版本记录见 `requirements.txt`，wheel 附带的原生库及相应许可请以各安装包所带声明为准。
- 原生编解码与色彩库由对应 Python wheel 提供或自行安装：[LibRaw](https://github.com/LibRaw/LibRaw)、[libheif](https://github.com/strukturag/libheif)、[libde265](https://github.com/strukturag/libde265)、[x265](https://bitbucket.org/multicoreware/x265_git/wiki/Home)、[Little CMS](https://github.com/mm2/Little-CMS)。原环境还安装了 [cffi](https://github.com/python-cffi/cffi) 和 [pycparser](https://github.com/eliben/pycparser)。这里没有分发这些原生二进制。
- 微软 [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) 和 Windows / .NET API 是外部平台组件，按微软条款取得；不把它们列为开源项目。

## 可选外部项目与模型（不随仓库分发）

| 项目或权重 | 用途与来源 |
|---|---|
| RapidRAW 独立应用 | [RapidRAW v1.7.4](https://github.com/CyberTimon/RapidRAW/releases/tag/v1.7.4)，AGPL v3，用于 RAW 显影和回传。 |
| spektrafilm · Andrea Volpato | 经 RapidRAW 资源目录加载胶片／相纸 LUT。[上游](https://github.com/andreavolpato/spektrafilm) 的 LUT 为 CC BY-SA 4.0；其 Python 代码另有许可，没有随仓库分发。参见上游仓库的 LUT 许可说明。 |
| chaiNNer、Spandrel、CUDA | [chaiNNer](https://github.com/chaiNNer-org/chaiNNer) 原环境用于组织模型；应用实际通过 [Spandrel 与 extras](https://github.com/chaiNNer-org/spandrel)、[PyTorch](https://github.com/pytorch/pytorch)、[safetensors](https://github.com/huggingface/safetensors) 加载。Spandrel 当前上游为 MIT，具体分发版本以各自声明为准。CUDA 为 NVIDIA 的独立组件。 |
| Restormer / Real-ESRGAN / HAT | [Restormer](https://github.com/swz30/Restormer) 三类恢复，[Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) 2×，[HAT](https://github.com/XPixelGroup/HAT) 4×。上述上游**代码**分别为 MIT、BSD-3-Clause、Apache-2.0；本机 safetensors 无附带的逐文件授权记录，不能把代码许可证当成本地模型文件的再分发许可。 |
| ScaleResfusion / FLUX.2 | [ScaleResfusion](https://github.com/YukinoshitaLove/ScaleResfusion) 作为独立进程，适用其上游非商业许可及原始第三方声明，均从官方仓库查阅。外部基础权重为 [FLUX.2-klein-base-4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-base-4B)，其基础模型条款与 ScaleResfusion、LoRA 许可分开。 |
| 本地命名 | [torchvision MobileNet V3 Small](https://docs.pytorch.org/vision/stable/models/generated/torchvision.models.mobilenet_v3_small.html)（ImageNet-1K 权重，有独立的数据及权重注意事项）；[Ollama](https://github.com/ollama/ollama) 与[开发机使用的 Qwen 衍生模型](https://ollama.com/orcarouter/Qwen3.8-27B-Uncensored:q3_K_M) 按各自官方或模型发布者条款使用。 |

## 参考与验证（不是作为整套代码复制进仓库）

[darktable 缩略图缓存](https://github.com/darktable-org/darktable/blob/master/src/common/mipmap_cache.c)、[RawTherapee 批处理](https://github.com/RawTherapee/RawTherapee/blob/dev/rtgui/batchqueue.cc)、[Adobe Lightroom Classic 工作流](https://helpx.adobe.com/lightroom-classic/desktop/process-and-develop-photos/develop-module-tools.html)；原项目使用 [Google libultrahdr](https://github.com/google/libultrahdr) 验证相关容器。协议与色彩标准与其实现代码分开看待。

原始快照的来源声明已保留在 [NOTICE.md](NOTICE.md)，以此页标明**本仓库实际随附的内容**。

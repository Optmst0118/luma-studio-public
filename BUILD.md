# 1.4 Windows x64 更新包

关闭 Luma，备份程序目录，在副本中解压并合并文件。保留原有 WebView2Loader.dll、WebView2 Runtime、Python 3.12 环境、deps、heif 和可选模型。更新包不包含这些组件。启动器优先读取 LUMA_PYTHON，其次使用原开发环境解释器，最后尝试 PATH 中的 python.exe。

从源码构建时，下面的 cargo 命令加 --release，并改从 target/release 复制 Luma.exe。另运行 rustc --edition 2021 --crate-type cdylib -O rawdev.rs -o rawdev.dll。本地识别请参阅 [模型说明](local_vision/README.md)。运行 python validation/vault_test.py 验证预览库。

# Windows 构建与验证

这是基于 Studio3 的源码快照。下面的步骤不是安装器。命令在仓库根目录运行。

## 构建桌面程序和两个 Rust 辅助件

准备 Windows x64、WebView2 Runtime、Node.js/npm、Rust GNU 工具链，以及 PATH 上匹配的 MinGW-w64（含 windres 和原生链接器）。不要从不明来源下载 DLL。

```powershell
npm ci --ignore-scripts
node pack.cjs
cargo build --locked
rustc -O --crate-type cdylib grade.rs -o grade.dll
rustc -O packhdr.rs -o packhdr.exe
Copy-Item .\target\debug\Luma.exe .\Luma.exe
```

应用从可执行文件所在目录读取 Python 模块、`grade.dll`、可选的 `packhdr.exe` 和配置。将从上游合法获得的 WebView2 Runtime / 加载器按其官方文档搭建，不从本仓库分发。冲印打印按钮另需编译 `PhotoPrint.cs` 为 `PhotoPrint.exe`（Windows .NET Framework C# 编译器，引用 System.Drawing.dll 和 System.Windows.Forms.dll）；JPEG 冲印排版不需要打印辅助程序。

## Python 与运行路径

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:LUMA_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
.\Luma.exe
```

建议显式设置 Python 解释器；未设置时尝试 PATH 中的 python.exe。系统级原生解码能力取决于安装的 wheel 和运行库：libvips、LibRaw、libheif 与可用编解码器。HEIF 解码／编码还会受 libheif wheel 的编解码能力影响。若视觉预览正常但某个格式不能导出，先检查对应功能依赖。

## 可选组件

| 功能 | 需要什么 |
|---|---|
| RapidRAW 显影和胶片 LUT | 从官方取得 v1.7.4 单独安装，保持 `RapidRAW/RapidRAW.exe` 与 `RapidRAW/resources/film_luts` 布局。RAW 也有 rawpy 路径。 |
| 传统 AI | 与显卡匹配的 PyTorch/CUDA、Spandrel 及 extras；自行合法获得相应权重，设置 `LUMA_MODELS_DIR`。所需本地文件名见 `neural.py` 中的 `KEYS`。 |
| 生成式重建 | 额外、独立的 ScaleResfusion 环境，及本机的 `luma_gen.py` 适配层和它引用的 FLUX.2 4B、LoRA 权重。代码里保留客户端接口；该独立适配层未随这次发布分发，因此**本仓库无法单独复现该功能**。可设 `LUMA_SCALE_DIR` 与 `LUMA_SCALE_PYTHON` 指向已有环境。 |
| 场景命名 | 快速档使用 torchvision MobileNet V3 Small，按 `naming.py` 配置权重和哈希；精细档依赖仅在本机运行的 Ollama 和兼容视觉模型，可设置 `LUMA_OLLAMA_MODEL`。模型权重不在仓库内。 |

`compare3.cjs` 是原机对照图维护脚本，另依赖 sharp 和本地样本，非构建前置条件。旧验证脚本部分也依赖安装目录、GPU 或本地样片，不能当作现成的通用测试。发布验证范围见 [验证记录](docs/VERIFICATION.md)。

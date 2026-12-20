> Historical notes from the Studio3 source archive. See [THIRD_PARTY.md](THIRD_PARTY.md) for what this repository actually distributes. The external RapidRAW archive/installer and models are not bundled.

# Source and references

Luma includes a modified JPEG packaging implementation from CyberTimon/RapidRAW v1.7.4, src-tauri/src/export/gain_map.rs. packhdr.rs exposes the container writer as a file-based helper. See LICENSE for GNU AGPL v3. The full RapidRAW release source is preserved separately in RapidRAW-source-v1.7.4.tar.gz. The installed RapidRAW executable is an independent unmodified distribution.
https://github.com/CyberTimon/RapidRAW/tree/v1.7.4

Unmodified film LUTs in RapidRAW/resources/film_luts
spektrafilm by Andrea Volpato
https://github.com/andreavolpato/spektrafilm
Licensed CC BY-SA 4.0. See upstream license notices.

Lucide icons come from https://github.com/lucide-icons/lucide under LUCIDE-LICENSE.

The optional external ScaleResfusion engine depends on a separate local installation and is subject to its own noncommercial terms. See the upstream repository for the full license and third-party notices; no upstream engine or weights are included.
https://github.com/YukinoshitaLove/ScaleResfusion

Additional workflow references
https://github.com/darktable-org/darktable/blob/master/src/common/mipmap_cache.c
https://github.com/RawTherapee/RawTherapee/blob/dev/rtgui/batchqueue.cc
https://helpx.adobe.com/lightroom-classic/desktop/process-and-develop-photos/develop-module-tools.html

Validation used Google libultrahdr https://github.com/google/libultrahdr
Neural models are loaded externally from the user-configured model directory. Their code and model weights have separate licenses.
https://github.com/swz30/Restormer
https://github.com/XPixelGroup/HAT
https://github.com/xinntao/Real-ESRGAN

## Rebuild on this PC

Use the Windows GNU Rust toolchain with windres on PATH. Run npm ci, node pack.cjs, cargo build --locked, rustc -O --crate-type cdylib grade.rs, rustc -O packhdr.rs. The application runs from the selected application directory alongside grade.dll, packhdr.exe, WebView2Loader.dll and the Python files. Copy the built Luma.exe as Luma P3.exe after closing the relevant instance. It uses a user-configured Python environment and the existing deps, heif and RapidRAW directories. The optional generator uses a separately configured ScaleResfusion Python environment with its existing offline weights. No model weights, external runtimes, photos or library data are in this source archive.

DisplayP3.icc is the working profile from the HEIC source. Runtime directories are shared with Studio2. The comparison sheet scripts use Node sharp. Verification scripts are local integration fixtures for this installation and read local sample photos. Review sample paths before running on a different installation.

快速命名使用 torchvision MobileNet V3 Small IMAGENET1K_V1。权重单独放在应用目录，不包含在源码包中。
https://download.pytorch.org/models/mobilenet_v3_small-047dcff4.pth
保存为 mobilenet_v3_small.pth。SHA256 见 naming.py。精细命名使用已有的本机 Ollama 服务与模型。

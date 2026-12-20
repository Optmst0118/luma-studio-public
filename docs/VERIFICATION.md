# 发布验证

下表记录私有发布基线的 Windows 验证；公开草稿调整了默认路径和所附文档，不代表该草稿的桌面程序已经重新构建。

| 检查 | 结果 |
|---|---|
| 前端 | Node 24：`npm ci --ignore-scripts` 与 `node pack.cjs` 通过。 |
| Python | Python 3.12：语法编译与合成图 `tests/smoke.py` 通过。测试包含 ICC 可读、合成 JPEG 解码到 RGB16 P3、PQ 往返、增益图 JPEG 容器标记与底图解码。 |
| Rust 辅助件 | `grade.rs`、`packhdr.rs` 各自编译通过。 |
| Windows 主程序 | `cargo metadata --locked` 通过；完整 `cargo build --locked` 未通过：当前会话缺少可运行的 MinGW 资源编译和汇编工具，未完成 Windows 导入库步骤。 |
| 未验证 | 全新机器部署、重新构建后的桌面 GUI、所有 GPU 模型、HDR 实体显示／iPhone 相册、实际打印机。 |

准备好 [构建依赖](../BUILD.md) 和两个辅助件后，可运行 `python tests/smoke.py`。测试用合成图，不需要真实照片、网络服务或模型权重；容器结构检查不能代替 HDR 显示验证。

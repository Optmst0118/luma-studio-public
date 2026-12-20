fn main() {
    println!("cargo:rerun-if-changed=src/Luma.ico");
    println!("cargo:rerun-if-changed=icon.rc");
    let obj = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("icon.o");
    assert!(std::process::Command::new("windres")
        .args(["--preprocessor=type", "icon.rc", "-O", "coff", "-o"])
        .arg(&obj)
        .status()
        .unwrap()
        .success());
    println!("cargo:rustc-link-arg={}", obj.display());
}

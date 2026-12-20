#![windows_subsystem = "windows"]
use serde_json::{json, Value};
use std::{
    fs,
    io::{BufRead, BufReader, Write},
    os::windows::process::CommandExt,
    process::{Command, Stdio},
    sync::{Arc, Mutex},
    thread,
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::WindowBuilder,
};
use wry::WebViewBuilderExtWindows;
use wry::{http::Response, WebViewBuilder};
fn main() {
    let base = std::env::current_exe()
        .unwrap()
        .parent()
        .unwrap()
        .to_path_buf();
    std::env::set_current_dir(&base).unwrap();
    let tmp = base.join("cache");
    fs::create_dir_all(&tmp).unwrap();
    let ev = EventLoopBuilder::<Value>::with_user_event().build();
    let win = WindowBuilder::new()
        .with_title("Luma   /   摄影工坊   ·   P3   /   暗房 2")
        .with_window_icon(
            tao::window::Icon::from_rgba(include_bytes!("icon.rgba").to_vec(), 64, 64).ok(),
        )
        .with_inner_size(LogicalSize::new(1420., 900.))
        .with_min_inner_size(LogicalSize::new(1020., 670.))
        .build(&ev)
        .unwrap();
    let python = std::env::var_os("LUMA_PYTHON").unwrap_or_else(|| "python.exe".into());
    let mut child = Command::new(python)
        .args(["-X", "utf8", "-u", "studio.py"])
        .args(std::env::args_os().skip(1))
        .creation_flags(0x08000000)
        .stdout(Stdio::piped())
        .stdin(Stdio::piped())
        .stderr(Stdio::from(
            fs::File::create(tmp.join(format!("log-{}.txt", std::process::id()))).unwrap(),
        ))
        .spawn()
        .unwrap();
    let input = Arc::new(Mutex::new(child.stdin.take().unwrap()));
    let out = child.stdout.take().unwrap();
    let p = ev.create_proxy();
    thread::spawn(move || {
        for line in BufReader::new(out).lines().map_while(Result::ok) {
            if let Ok(v) = serde_json::from_str(&line) {
                let _ = p.send_event(v);
            }
        }
        let _ = p.send_event(json!({"error":"处理引擎已退出，请重启 Luma"}));
    });
    let q = ev.create_proxy();
    let view=WebViewBuilder::new().with_https_scheme(true).with_custom_protocol("luma".into(),move|_,req|{
 let k=req.uri().path().trim_start_matches('/');
 let (ty,b)=if k.is_empty(){("text/html; charset=utf-8",include_bytes!("index.html").to_vec())}else if (k.ends_with(".pix")||k.ends_with(".jpg"))&&k.bytes().all(|v|v.is_ascii_alphanumeric()||v==b'-'||v==b'.'){(if k.ends_with(".pix"){"application/octet-stream"}else{"image/jpeg"},fs::read(tmp.join(k)).unwrap_or_default())}else{("text/plain",vec![])};
 Response::builder().header("Content-Type",ty).header("Cache-Control","no-store").header("Content-Security-Policy","default-src 'self'; img-src 'self' data: blob:; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; object-src 'none'").body(b.into()).unwrap()
 }).with_url("luma://localhost").with_navigation_handler(|u|u=="https://luma.localhost/"||u=="http://luma.localhost/"||u=="luma://localhost/"||u=="luma://localhost"||u=="about:blank").with_ipc_handler(move|r|{
 let Ok(mut a)=serde_json::from_str::<Value>(r.body()) else{return};
 let op=a["op"].as_str().unwrap_or("").to_owned();
 let inp=input.clone();let qq=q.clone();
 let post=move|v:Value|{if writeln!(inp.lock().unwrap(),"{v}").is_err(){let _=qq.send_event(json!({"error":"无法连接处理引擎"}));}};
 if matches!(op.as_str(),"folder"|"files"|"destination"|"reference"){
 thread::spawn(move||{
 let d=rfd::FileDialog::new();
 let files=if op=="folder"||op=="destination"{d.pick_folder().map(|p|vec![p])}else{
 let d=d.add_filter("照片",&["jpg","jpeg","heic","heif","tif","tiff","png","webp","avif","arw","dng","nef","cr2","cr3","raf","orf","rw2","pef","srw","bmp","jxl"]);
 if op=="reference"{d.pick_file().map(|p|vec![p])}else{d.pick_files()}};
 if let Some(paths)=files{a["paths"]=json!(paths);post(a)}
 });
 }else{post(a)}
 }).build(&win).unwrap();
    ev.run(move |e, _, flow| {
        *flow = ControlFlow::Wait;
        match e {
            Event::UserEvent(v) if v["quit"] == true => {
                let _ = child.kill();
                let _ = child.wait();
                *flow = ControlFlow::Exit;
            }
            Event::UserEvent(v) => {
                let _ = view.evaluate_script(&format!("receive({v})"));
            }
            Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if child.try_wait().ok().flatten().is_some() {
                    *flow = ControlFlow::Exit
                } else {
                    let _ = view.evaluate_script("receive({exitRequest:true})");
                }
            }
            _ => (),
        }
    })
}

#![windows_subsystem = "windows"]
use serde_json::{json, Value};
use std::{
    fs,
    io::{BufRead, BufReader, Write},
    os::windows::process::CommandExt,
    process::{Command, Stdio},
    sync::mpsc,
    thread,
};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder},
    window::WindowBuilder,
};
use wry::{WebViewBuilderExtWindows, WebViewExtWindows};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Environment12, ICoreWebView2_17, COREWEBVIEW2_SHARED_BUFFER_ACCESS_READ_ONLY,
};
use windows_core::{Interface, HSTRING};
use wry::{http::Response, WebViewBuilder};
// Python publishes a new immutable Local mapping per rendered image. Map only
// the requested chunk, copy directly into WebView's read-only outbound buffer,
// and release our handle. File-backed previews are still accepted.
fn ram_size(name: &str) -> Option<usize> {
    let (prefix, rest) = name.strip_suffix(".pix")?.split_once("-ram-")?;
    let (pid, frame) = prefix.split_once("-after").or_else(||prefix.split_once("-before")).or_else(||prefix.split_once("-proof")).or_else(||prefix.split_once("-plain"))?;
    pid.parse::<u32>().ok()?;
    let (token, size) = rest.split_once('-')?;
    if frame.len()>12 || token.len()!=20 || !token.bytes().all(|c|c.is_ascii_hexdigit()) {return None;}
    size.parse().ok().filter(|n| (8..=128*1024*1024).contains(n))
}
fn read_ram(name: &str, offset: usize, target: &mut [u8]) -> Option<()> {
    use std::ffi::c_void;
    #[link(name="kernel32")]
    extern "system" {
        fn OpenFileMappingW(access:u32, inherit:i32, name:*const u16) -> *mut c_void;
        fn MapViewOfFile(h:*mut c_void, access:u32, high:u32, low:u32, size:usize) -> *const u8;
        fn UnmapViewOfFile(view:*const u8) -> i32;
        fn CloseHandle(h:*mut c_void) -> i32;
    }
    if target.is_empty() || offset.checked_add(target.len())?>ram_size(name)? {return None;}
    let tag:Vec<u16>=format!(r"Local\Luma-{name}").encode_utf16().chain([0]).collect();
    unsafe {
        let map=OpenFileMappingW(4,0,tag.as_ptr());
        if map.is_null(){return None;}
        let data=MapViewOfFile(map,4,0,offset as u32,target.len());
        CloseHandle(map);
        if data.is_null(){return None;}
        std::ptr::copy_nonoverlapping(data,target.as_mut_ptr(),target.len());
        UnmapViewOfFile(data);
    }
    Some(())
}
// Bound individual WebView2 responses when transferring 16-bit RGBA surfaces.
fn surface_bytes(path: &std::path::Path, query: Option<&str>) -> std::io::Result<Vec<u8>> {
    use std::io::{Read, Seek, SeekFrom};
    const PART: u64 = 8 * 1024 * 1024;
    let part = query.and_then(|q| q.split('&').find_map(|s| s.strip_prefix("part=")))
        .and_then(|n| n.parse::<u32>().ok());
    if let Some(name)=path.file_name().and_then(|n|n.to_str()) {
        if let Some(size)=ram_size(name){
            let offset=part.unwrap_or(0) as usize * PART as usize;
            let mut data=vec![0;size.saturating_sub(offset).min(PART as usize)];
            read_ram(name,offset,&mut data).ok_or(std::io::ErrorKind::NotFound)?;
            return Ok(data);
        }
    }
    if let Some(index) = part {
        let mut f = fs::File::open(path)?;
        f.seek(SeekFrom::Start(u64::from(index) * PART))?;
        let mut bytes = Vec::with_capacity(PART as usize);
        f.take(PART).read_to_end(&mut bytes)?;
        Ok(bytes)
    } else {
        fs::read(path)
    }
}
// Bounded worker count. Foreground frames never queue behind thumbnail or
// proof reads. RequestAsyncResponders are completed off the WebView thread.
type ReadJob = Box<dyn FnOnce() + Send + 'static>;
fn readers(count: usize) -> impl Fn(ReadJob) + Send + Sync {
    let mut pool = Vec::new();
    for _ in 0..count {
        let (tx, rx) = mpsc::channel::<ReadJob>();
        thread::spawn(move || {
            for job in rx { job(); }
        });
        pool.push(tx);
    }
    use std::sync::atomic::{AtomicUsize, Ordering};
    let position = AtomicUsize::new(0);
    move |job| {
        let i = position.fetch_add(1, Ordering::Relaxed) % pool.len();
        if let Err(e) = pool[i].send(job) { (e.0)(); }
    }
}
// Transfer a single immutable 16-bit pixel chunk without routing it through
// the browser HTTP stack. Only numeric process-prefixed cache frames are eligible.
struct FrameBridge {
    env: ICoreWebView2Environment12,
    web: ICoreWebView2_17,
}
impl FrameBridge {
    fn new(view: &wry::WebView) -> Option<Self> {
        let env = view.environment().cast().ok()?;
        let web = unsafe { view.controller().CoreWebView2().ok()? }.cast().ok()?;
        Some(Self { env, web })
    }
    fn post(&self, cache: &std::path::Path, q: &Value, id: u64) -> Option<()> {
        use std::io::{Read, Seek, SeekFrom};
        const MAX: u64 = 8 * 1024 * 1024;
        let name = q["file"].as_str()?;
        let part = q["part"].as_u64()?;
        // A venv launcher and its Python interpreter have different PIDs.
        let (pid, frame) = name.split_once('-')?;
        pid.parse::<u32>().ok()?;
        if !["after","before","tile-a","tile-b","proof","plain"].iter().any(|key| frame.starts_with(key))
            || !name.ends_with(".pix") || name.len() > 84
            || !name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.')
            || part > 512 { return None; }
        let offset = part * MAX;
        let mut src=None;
        let length=if let Some(len)=ram_size(name) {len as u64} else {
            let mut file=fs::File::open(cache.join(name)).ok()?;
            let len=file.metadata().ok()?.len();
            if offset!=0 {file.seek(SeekFrom::Start(offset)).ok()?;}
            src=Some(file);
            len
        };
        // An already-developed disk hit is one immutable display surface.
        // Post it atomically, retaining 8 MiB slices for other transfers.
        let cap = if id==0 && part==0 && q["push"]["diskHit"]==true && q["push"]["same"]==true {64*1024*1024} else {MAX};
        let count = length.checked_sub(offset)?.min(cap);
        if count == 0 { return None; }
        let info = if let Some(frame)=q.get("push") {
            HSTRING::from(json!({"preview":frame}).to_string())
        } else { HSTRING::from(format!(r#"{{"luma":{id}}}"#)) };
        // WebView2 owns a fresh mapping of exactly count bytes. No other
        // process can access it until read_exact succeeds and we publish it.
        unsafe {
            let buffer = self.env.CreateSharedBuffer(count).ok()?;
            let mut addr = std::ptr::null_mut();
            buffer.Buffer(&mut addr).ok()?;
            if addr.is_null() { return None; }
            let bytes = std::slice::from_raw_parts_mut(addr, count as usize);
            if let Some(mut f)=src {f.read_exact(bytes).ok()?;} else {read_ram(name,offset as usize,bytes)?;}
            self.web.PostSharedBufferToScript(&buffer, COREWEBVIEW2_SHARED_BUFFER_ACCESS_READ_ONLY, &info).ok()?;
        }
        Some(())
    }
}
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
        .with_title(format!("Luma {}", env!("CARGO_PKG_VERSION").strip_suffix(".0").unwrap_or(env!("CARGO_PKG_VERSION"))))
        .with_window_icon(
            tao::window::Icon::from_rgba(include_bytes!("icon.rgba").to_vec(), 64, 64).ok(),
        )
        .with_inner_size(LogicalSize::new(1420., 900.))
        .with_min_inner_size(LogicalSize::new(1020., 670.))
        .build(&ev)
        .unwrap();
    let mut child = Command::new(std::env::var_os("LUMA_PYTHON").unwrap_or_else(|| { let local = r"D:\chaiNNer-Photo\runtime\Scripts\python.exe"; if std::path::Path::new(local).is_file() { local.into() } else { "python.exe".into() } }))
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
    let mut pipe = child.stdin.take().unwrap();
    let (input, commands) = mpsc::channel::<Value>();
    let write_events = ev.create_proxy();
    thread::spawn(move || {
        for command in commands {
            if writeln!(pipe, "{command}").is_err() {
                let _ = write_events.send_event(json!({"error":"无法连接处理引擎"}));
                break;
            }
        }
    });
    let count = thread::available_parallelism().map_or(8, |n| n.get());
    let foreground = readers((count / 4).clamp(2, 4));
    let background = readers((count / 4).clamp(2, 4));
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
    let view=WebViewBuilder::new()
    .with_default_context_menus(false)
    .with_browser_accelerator_keys(false)
    .with_back_forward_navigation_gestures(false)
    .with_devtools(false)
    .with_https_scheme(true)
    .with_asynchronous_custom_protocol("luma".into(),move|_,req,responder|{
 let uri=req.uri().path();
 let priority=uri.ends_with(".pix")&&!uri.contains("-proof")&&!uri.contains("-plain");
 let tmp=tmp.clone();
 let respond=move||{
 let k=req.uri().path().trim_start_matches('/');
 let caching=if k.ends_with("-hd.jpg")||k.starts_with("look-")||k.starts_with("grade-"){"private,max-age=604800,immutable"}else{"no-store"};
 let (ty,b)=if k.is_empty(){("text/html; charset=utf-8",include_bytes!("index.html").to_vec())}else if (k.ends_with(".pix")||k.ends_with(".jpg"))&&k.bytes().all(|v|v.is_ascii_alphanumeric()||v==b'-'||v==b'.'){(if k.ends_with(".pix"){"application/octet-stream"}else{"image/jpeg"},surface_bytes(&tmp.join(k), req.uri().query()).unwrap_or_default())}else{("text/plain",vec![])};
 responder.respond(Response::builder().header("Content-Type",ty).header("Cache-Control",caching).header("Content-Security-Policy","default-src 'self'; img-src 'self' data: blob:; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; object-src 'none'").body(b).unwrap());
 };
 if priority {foreground(Box::new(respond))} else {background(Box::new(respond))}
 }).with_url("luma://localhost").with_navigation_handler(|u|u=="https://luma.localhost/"||u=="http://luma.localhost/"||u=="luma://localhost/"||u=="luma://localhost"||u=="about:blank").with_ipc_handler(move|r|{
 let Ok(mut a)=serde_json::from_str::<Value>(r.body()) else{return};
 let op=a["op"].as_str().unwrap_or("").to_owned();
 let inp=input.clone();let qq=q.clone();
 if op=="frameBuffer" {
     let _ = qq.send_event(a);
     return
 }
 if op=="windowCommand" {
     if let Some(action @ ("minimize" | "maximize" | "fullscreen"))=a["action"].as_str() {
         let _=qq.send_event(json!({"nativeWindow":action}));
     }
     return
 }
 let post=move|v:Value|{if inp.send(v).is_err(){let _=qq.send_event(json!({"error":"无法连接处理引擎"}));}};
 if matches!(op.as_str(),"folder"|"files"|"vaultFolder"|"destination"|"reference"|"pickRollFiles"|"pickRollFolder"|"pickCube"){
 thread::spawn(move||{
 let d=rfd::FileDialog::new();
 let files=if op=="folder"||op=="vaultFolder"||op=="destination"||op=="pickRollFolder"{d.pick_folder().map(|p|vec![p])}else if op=="pickCube"{
 d.add_filter("3D LUT · sRGB",&["cube"]).pick_files()
 }else{
 let d=d.add_filter("照片",&["jpg","jpeg","heic","heif","tif","tiff","png","webp","avif","arw","dng","nef","cr2","cr3","raf","orf","rw2","pef","srw","bmp","jxl","jfif","jpe","nrw","crw","srf","sr2","rwl","3fr","fff","iiq","mos","mrw","x3f","erf","kdc","dcr","mef"]);
 if op=="reference"{d.pick_file().map(|p|vec![p])}else{d.pick_files()}};
 if let Some(paths)=files{a["paths"]=json!(paths);post(a)}
 });
 }else{post(a)}
 }).build(&win).unwrap();
    let bridge = FrameBridge::new(&view);
    let cache = base.join("cache");
    ev.run(move |e, _, flow| {
        *flow = ControlFlow::Wait;
        match e {
            Event::UserEvent(v) if v["op"] == "frameBuffer" => {
                if let Some(id) = v["serial"].as_u64() {
                    if bridge.as_ref().and_then(|b| b.post(&cache, &v, id)).is_none() {
                        let _ = view.evaluate_script(&format!("frameUnavailable({id})"));
                    }
                }
            }
            Event::UserEvent(v) if v["nativeWindow"].is_string() => {
                match v["nativeWindow"].as_str() {
                    Some("minimize") => win.set_minimized(true),
                    Some("maximize") => {
                        if win.fullscreen().is_some() { win.set_fullscreen(None); }
                        win.set_maximized(!win.is_maximized());
                    }
                    Some("fullscreen") => {
                        let mode = if win.fullscreen().is_some() { None } else {
                            Some(tao::window::Fullscreen::Borderless(win.current_monitor()))
                        };
                        win.set_fullscreen(mode);
                    }
                    _ => {}
                }
                let _ = view.evaluate_script(&format!("receive({{fullWindow:{}}})",win.fullscreen().is_some()));
            }
            Event::UserEvent(v) if v["quit"] == true => {
                let _ = child.kill();
                let _ = child.wait();
                *flow = ControlFlow::Exit;
            }
            Event::UserEvent(v) => {
                // A fast preview fits a single mapping. Deliver pixels and
                // ticket together, bypassing a script round trip per movement.
                let disk = v["diskHit"]==true && v["same"]==true;
                let max_size = if disk {64*1024*1024} else {8*1024*1024};
                if (disk || v["fast"]==true) && v["render"].is_number() &&
                   v["after"].as_str().and_then(ram_size).is_some_and(|s| s<=max_size) {
                    if let Some(b)=bridge.as_ref() {
                        let push=json!({"file":v["after"],"part":0,"push":v});
                        if b.post(&cache,&push,0).is_some(){ return; }
                    }
                }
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

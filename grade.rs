use std::slice;
#[no_mangle]
pub unsafe extern "C" fn grade(data: *mut u16, pixels: usize, lut: *const f32, n: usize) {
    let a = slice::from_raw_parts_mut(data, pixels * 3);
    let t = slice::from_raw_parts(lut, n * n * n * 3);
    let sc = (n - 1) as f32 / 65535.;
    let chunk = (pixels / 10 + 4096) * 3;
    std::thread::scope(|pool| {
        for part in a.chunks_mut(chunk) {
            pool.spawn(move || {
                for p in part.chunks_exact_mut(3) {
                    let mut base = 0;
                    let mut f = [0.; 3];
                    for j in 0..3 {
                        let x = p[j] as f32 * sc;
                        let i = (x as usize).min(n - 2);
                        f[j] = x - i as f32;
                        base = base * n + i;
                    }
                    for j in 0..3 {
                        let i = base * 3 + j;
                        let l = |k: usize| t[k] + (t[k + 3] - t[k]) * f[2];
                        let m = |k: usize| {
                            let a = l(k);
                            a + (l(k + 3 * n) - a) * f[1]
                        };
                        let v = m(i);
                        p[j] = ((v + (m(i + 3 * n * n) - v) * f[0]) * 65535. + 0.5) as u16;
                    }
                }
            });
        }
    });
}

// The source is packed RGB16. The plane contains a contiguous mask or gain in stops.
// Mode 0 applies the local correction, 1 compresses to SDR, 2 draws the preview.
#[no_mangle]
pub unsafe extern "C" fn local(
    rgb: *mut u16,
    plane: *const f32,
    pixels: usize,
    mode: u32,
    a: f32,
    b: f32,
    c: f32,
) {
    let data = slice::from_raw_parts_mut(rgb, pixels * 3);
    let weights = slice::from_raw_parts(plane, pixels);
    let chunk = pixels / 10 + 4096;
    let coef = [(1. + b) * a, a, (1. - b) * a];
    std::thread::scope(|pool| {
        for (part, map) in data.chunks_mut(chunk * 3).zip(weights.chunks(chunk)) {
            pool.spawn(move || {
                for (p, &w) in part.chunks_exact_mut(3).zip(map) {
                    if w == 0. && mode != 1 {
                        continue;
                    }
                    let lum = p[0] as f32 * 0.2289746 + p[1] as f32 * 0.6917385 + p[2] as f32 * 0.0792869;
                    match mode {
                        0 => {
                            for j in 0..3 {
                                let v = p[j] as f32;
                                let t = (v + (v - lum) * c) * coef[j];
                                p[j] = (v + (t - v) * w + 0.5) as u16;
                            }
                        }
                        1 => {
                            let y = lum / 65535.;
                            let scale = 1.
                                + b * (1. - y) * (1. - y) * 1.7
                                + a * (0.105 * w - 0.215 * y * y * y);
                            for x in p {
                                *x = (*x as f32 * scale + 0.5) as u16;
                            }
                        }
                        _ => {
                            for j in 0..3 {
                                let v = p[j] as f32;
                                p[j] = (v + ([65535., 8000., 24500.][j] - v) * w * 0.54) as u16;
                            }
                        }
                    }
                }
            });
        }
    });
}

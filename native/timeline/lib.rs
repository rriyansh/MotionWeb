// No third-party dependencies. The host copies the result synchronously.
const MAX_FRAMES: usize = 30 * 120;
static mut TIMES: [f64; MAX_FRAMES] = [0.0; MAX_FRAMES];

#[no_mangle]
pub extern "C" fn frame_times(count: u32, fps: u32) -> *const f64 {
    let count = count as usize;
    if count == 0 || count > MAX_FRAMES || !(15..=120).contains(&fps) {
        return core::ptr::null();
    }
    let ptr = core::ptr::addr_of_mut!(TIMES).cast::<f64>();
    for i in 0..count {
        // The sandbox module is single-threaded and the range is checked above.
        unsafe { ptr.add(i).write(i as f64 * 1000.0 / fps as f64) };
    }
    ptr
}

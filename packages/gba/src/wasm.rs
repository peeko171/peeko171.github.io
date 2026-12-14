//! wasm-bindgen surface for the web target. Thin wrapper over `Gba`.
//! Gated to wasm32 so host `cargo test` never invokes the macro.
use crate::rtc::DateTime;
use crate::Gba;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct WasmGba {
    inner: Gba,
}

#[wasm_bindgen]
impl WasmGba {
    #[wasm_bindgen(constructor)]
    pub fn new() -> WasmGba {
        console_error_panic_hook_set();
        WasmGba { inner: Gba::new() }
    }

    pub fn load_rom(&mut self, bytes: &[u8]) {
        self.inner.load_rom(bytes);
    }

    /// Boot a multiboot (`.mb`) image as a child unit (Single-Pak link receive):
    /// the image runs from EWRAM at `0x020000C0`. Returns `false` if the image
    /// is too small or too large for EWRAM.
    pub fn load_multiboot(&mut self, bytes: &[u8]) -> bool {
        self.inner.load_multiboot(bytes)
    }

    pub fn run_frame(&mut self) {
        self.inner.run_frame();
    }

    /// Resumable frame runner for the synchronous local-link (duo) path.
    pub fn run_slice(&mut self, max_cycles: u32) -> u32 {
        let (_, frame_done, paused) = self.inner.run_slice(max_cycles);
        if frame_done {
            1
        } else if paused {
            2
        } else {
            0
        }
    }

    // ---- Cartridge Real-Time Clock (Seiko S-3511A) ----

    /// Set the in-game RTC from broken-down local date/time components.
    /// Called by `gbaemu.html`'s `syncEmulatorRtc()` so local timezone & custom
    /// offsets apply cleanly.
    pub fn set_rtc_time(
        &mut self,
        year: u32,
        month: u32,
        day: u32,
        dow: u32,
        hour: u32,
        minute: u32,
        second: u32,
    ) {
        self.inner.rtc.set_date_time(DateTime {
            year,
            month,
            day,
            dow,
            hour,
            minute,
            second,
        });
    }

    /// Set the in-game RTC from a Unix timestamp in seconds (`BigInt` in JS).
    pub fn set_rtc_timestamp(&mut self, unix_seconds: i64) {
        self.inner.rtc.set_timestamp(unix_seconds);
    }

    /// Set the raw 7-byte S-3511A BCD registers `[year, month, day, dow, hour, min, sec]`.
    pub fn set_rtc_bytes(&mut self, bytes: &[u8]) {
        self.inner.rtc.set_raw_bcd(bytes);
    }

    /// Set the RTC offset in seconds relative to the active clock.
    pub fn set_rtc_offset_seconds(&mut self, offset_seconds: i32) {
        self.inner.rtc.set_offset_seconds(offset_seconds as i64);
    }

    /// 240×160 RGBA8888 framebuffer (copied into a fresh JS `Uint8Array`).
    pub fn framebuffer(&self) -> Vec<u8> {
        self.inner.framebuffer().to_vec()
    }

    /// Address of the framebuffer inside wasm linear memory.
    pub fn framebuffer_ptr(&self) -> usize {
        self.inner.framebuffer().as_ptr() as usize
    }

    /// Length in bytes of the framebuffer view (240×160×4 = 153600).
    pub fn framebuffer_len(&self) -> usize {
        self.inner.framebuffer().len()
    }

    /// Raw pressed-button bitmask (bit layout per `keypad::Key`).
    pub fn set_keys(&mut self, bits: u32) {
        self.inner.set_keys(bits);
    }

    /// Autofire/turbo mask (bit set = that button pulses each frame).
    pub fn set_turbo_mask(&mut self, mask: u32) {
        self.inner.keypad.turbo_mask = mask & 0x3FF;
    }

    /// Interleaved-stereo f32 samples produced since the last call.
    pub fn drain_audio(&mut self) -> Vec<f32> {
        self.inner.drain_audio()
    }

    pub fn frame_count(&self) -> u32 {
        self.inner.frame_count()
    }

    // ---- battery save (cartridge SRAM/Flash/EEPROM) ----
    pub fn save_ram(&self) -> Vec<u8> {
        self.inner.save_ram().to_vec()
    }
    pub fn load_save_ram(&mut self, bytes: &[u8]) {
        self.inner.load_save_ram(bytes);
    }
    pub fn save_dirty(&self) -> bool {
        self.inner.save_dirty()
    }
    pub fn clear_save_dirty(&mut self) {
        self.inner.clear_save_dirty();
    }
    pub fn reset_save(&mut self) {
        self.inner.reset_save();
    }
    pub fn save_type(&self) -> String {
        self.inner.save_type_str().to_string()
    }

    // ---- save states (full machine snapshot) ----
    pub fn save_state(&self) -> Vec<u8> {
        self.inner.save_state()
    }
    pub fn load_state(&mut self, blob: &[u8]) -> bool {
        self.inner.load_state(blob).is_ok()
    }

    pub fn state_hash(&self) -> u32 {
        let bytes = self.inner.save_state();
        let mut h: u32 = 0x811c_9dc5;
        for b in bytes {
            h ^= b as u32;
            h = h.wrapping_mul(0x0100_0193);
        }
        h
    }

    // ---- cheats ----
    pub fn set_cheats(&mut self, codes_newline_joined: &str) {
        self.inner.set_cheats(codes_newline_joined);
    }

    pub fn parse_cheat_summary(&self, code: &str) -> Vec<u32> {
        let lines = crate::cheats::parse_cheat(code);
        let unsupported = lines
            .iter()
            .filter(|l| l.r#type == crate::cheats::LineType::Unsupported)
            .count() as u32;
        let total = lines.len() as u32;
        vec![total - unsupported, unsupported, total]
    }

    // ---- debug / introspection ----
    pub fn debug_state(&self) -> String {
        self.inner.debug_state_json()
    }
    pub fn read8(&mut self, addr: u32) -> u32 {
        self.inner.dbg_read8(addr)
    }
    pub fn read16(&mut self, addr: u32) -> u32 {
        self.inner.dbg_read16(addr)
    }
    pub fn vram(&self) -> Vec<u8> {
        self.inner.mem.vram.to_vec()
    }
    pub fn pram(&self) -> Vec<u8> {
        self.inner.mem.pram.to_vec()
    }
    pub fn oam(&self) -> Vec<u8> {
        self.inner.mem.oam.to_vec()
    }

    // ---- SIO trace ----
    pub fn sio_set_trace(&mut self, on: bool) {
        self.inner.sio_set_trace(on);
    }
    pub fn sio_clear_trace(&mut self) {
        self.inner.sio_clear_trace();
    }
    pub fn sio_trace(&self) -> String {
        self.inner.sio_trace_json()
    }

    // ---- async WebRTC link-cable bridge ----
    pub fn sio_set_link(&mut self, connected: bool, master: bool) {
        self.inner.sio_set_link(connected, master);
    }

    pub fn sio_take_outgoing(&mut self) -> i32 {
        match self.inner.sio_take_outgoing() {
            Some(v) => (v & 0xFFFF) as i32,
            None => -1,
        }
    }

    pub fn sio_peek_mlt_send(&self) -> u32 {
        self.inner.sio_peek_mlt_send()
    }

    pub fn sio_deliver_multiplay(&mut self, m0: u32, m1: u32, m2: u32, m3: u32, error: bool) {
        self.inner.sio_deliver_multiplay(m0, m1, m2, m3, error);
    }

    pub fn sio_apply_remote_multiplay(
        &mut self,
        m0: u32,
        m1: u32,
        m2: u32,
        m3: u32,
        error: bool,
    ) {
        self.inner.sio_apply_remote_multiplay(m0, m1, m2, m3, error);
    }

    pub fn sio_set_wireless_adapter(&mut self, enabled: bool) {
        self.inner.sio_set_wireless_adapter(enabled);
    }

    // ---- Wireless Adapter peer seam ----
    pub fn sio_wl_update(&mut self, frames: u32) {
        self.inner.wl_update(frames);
    }

    pub fn sio_wl_host_add_client(&mut self) -> u16 {
        self.inner.wl_host_add_client()
    }

    pub fn sio_wl_client_set_connected(&mut self, devid: u16, clnum: u16) {
        self.inner.wl_client_set_connected(devid, clnum);
    }

    pub fn sio_wl_disconnect_peer(&mut self) {
        self.inner.wl_disconnect_peer();
    }

    pub fn sio_wl_deliver_packet(&mut self, bytes: &[u8]) {
        self.inner.wl_deliver_packet(bytes);
    }

    pub fn sio_wl_take_outgoing(&mut self) -> Option<Vec<u8>> {
        self.inner.wl_take_outgoing()
    }

    pub fn sio_wl_diag(&mut self) -> String {
        self.inner.wl_diag()
    }

    pub fn sio_wl_pending_connect(&mut self) -> i32 {
        match self.inner.wl_take_pending_connect() {
            Some(devid) => devid as i32,
            None => -1,
        }
    }

    pub fn sio_wl_trace(&mut self) -> String {
        self.inner.wl_trace_json()
    }

    pub fn sio_wl_add_scanned_host(&mut self, devid: u16, data: &[u32]) {
        let mut d = [0u32; 6];
        for (slot, &v) in d.iter_mut().zip(data.iter()) {
            *slot = v;
        }
        self.inner.wl_add_scanned_host(devid, d);
    }

    pub fn sio_wl_clear_scanned_hosts(&mut self) {
        self.inner.wl_clear_scanned_hosts();
    }

    pub fn sio_wl_broadcast(&mut self) -> Option<Vec<u32>> {
        self.inner.wl_broadcast().map(|(devid, data)| {
            let mut out = Vec::with_capacity(7);
            out.push(devid as u32);
            out.extend_from_slice(&data);
            out
        })
    }

    // ---- IWRAM write-watch ----
    pub fn set_watch(&mut self, lo: u32, hi: u32) {
        self.inner.set_watch(lo, hi);
    }
    pub fn clear_watch(&mut self) {
        self.inner.clear_watch();
    }
    pub fn watch_log(&self) -> String {
        self.inner.take_watch_log()
    }
}

#[wasm_bindgen]
pub struct WasmHome {
    inner: crate::home::Home,
}

#[wasm_bindgen]
impl WasmHome {
    #[wasm_bindgen(constructor)]
    pub fn new() -> WasmHome {
        console_error_panic_hook_set();
        WasmHome {
            inner: crate::home::Home::new(),
        }
    }

    pub fn set_games(
        &mut self,
        ids_newline: &str,
        titles_newline: &str,
        systems_newline: &str,
        playables_newline: &str,
    ) {
        self.inner
            .set_games_from_str(ids_newline, titles_newline, systems_newline, playables_newline);
    }

    pub fn run_frame(&mut self, buttons: u32) -> String {
        action_token(self.inner.run_frame(buttons))
    }

    pub fn pointer(&mut self, x: i32, y: i32) -> String {
        action_token(self.inner.pointer(x, y))
    }

    pub fn set_icon(&mut self, id: &str, rgba: &[u8]) {
        self.inner.set_icon(id, rgba);
    }

    pub fn set_crisp(&mut self, crisp: bool) {
        self.inner.set_crisp(crisp);
    }

    pub fn scroll_by(&mut self, delta: i32) {
        self.inner.scroll_by(delta);
    }

    pub fn framebuffer(&self) -> Vec<u8> {
        self.inner.framebuffer().to_vec()
    }

    pub fn framebuffer_ptr(&self) -> usize {
        self.inner.framebuffer().as_ptr() as usize
    }
    pub fn framebuffer_len(&self) -> usize {
        self.inner.framebuffer().len()
    }
    pub fn width(&self) -> u32 {
        crate::home::HOME_W as u32
    }
    pub fn height(&self) -> u32 {
        crate::home::HOME_H as u32
    }
}

#[wasm_bindgen]
pub fn nds_title(rom: &[u8]) -> String {
    crate::nds::parse_banner(rom).map(|b| b.title).unwrap_or_default()
}

#[wasm_bindgen]
pub fn nds_icon_rgba(rom: &[u8]) -> Vec<u8> {
    crate::nds::parse_banner(rom).map(|b| b.icon_rgba).unwrap_or_default()
}

fn action_token(a: crate::home::HomeAction) -> String {
    match a {
        crate::home::HomeAction::None => String::new(),
        crate::home::HomeAction::AddGame => "add".to_string(),
        crate::home::HomeAction::Launch(id) => format!("play:{id}"),
        crate::home::HomeAction::ComingSoon(label) => format!("soon:{label}"),
        crate::home::HomeAction::SetCrisp(v) => {
            if v {
                "crisp:1".to_string()
            } else {
                "crisp:0".to_string()
            }
        }
        crate::home::HomeAction::ClearAll => "clearall".to_string(),
    }
}

fn console_error_panic_hook_set() {
    use std::sync::Once;
    static SET: Once = Once::new();
    SET.call_once(|| {
        std::panic::set_hook(Box::new(|info| {
            web_error(&format!("gba-core panic: {info}"));
        }));
    });
}

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = console, js_name = error)]
    fn web_error(s: &str);
}

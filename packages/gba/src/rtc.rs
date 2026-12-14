// Seiko S-3511A RTC sitting on GPIO at ROM 0x080000C4 / 0xC6 / 0xC8.
// FireRed / Ruby / Sapphire / Emerald read the date/time for berry growth
// and time-based events.

/// Broken-down local date/time, mirroring JS `Date` accessors.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DateTime {
    /// Full year, e.g. 2026.
    pub year: u32,
    /// Month 1..=12.
    pub month: u32,
    /// Day of month 1..=31.
    pub day: u32,
    /// Day of week 0..=6, Sunday = 0.
    pub dow: u32,
    /// Hour 0..=23.
    pub hour: u32,
    /// Minute 0..=59.
    pub minute: u32,
    /// Second 0..=59.
    pub second: u32,
}

/// Fixed default clock — deterministic for the differential harness.
/// 2000-01-01 00:00:00, which was a Saturday (dow = 6).
fn default_now() -> DateTime {
    DateTime {
        year: 2000,
        month: 1,
        day: 1,
        dow: 6,
        hour: 0,
        minute: 0,
        second: 0,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RtcState {
    Idle,
    Cmd,
    Reply,
    Recv,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ClockSource {
    /// Default callback (used by native unit tests / differential harness).
    Callback,
    /// Explicit local date/time pushed by the host (e.g. `WasmGba::set_rtc_time`).
    Fixed(DateTime),
    /// Pre-encoded 7-byte BCD payload pushed by the host (`WasmGba::set_rtc_bytes`).
    RawBcd([u32; 7]),
}

pub struct Rtc {
    pub enabled: bool,
    selected: bool, // CS high
    clk: u32,
    data: u32,
    dir: u32, // GPIO_DIR — bits set = pin is OUT (CPU writes)
    state: RtcState,
    buffer: u32,
    bits: u32,
    cmd: u32,
    payload: Vec<u32>,
    cursor: usize,
    status: u32,
    #[allow(dead_code)]
    has_been_initialized: bool,
    payload_len: usize,
    now_fn: fn() -> DateTime,
    clock_source: ClockSource,
    offset_seconds: i64,
}

impl Default for Rtc {
    fn default() -> Self {
        Self {
            enabled: false,
            selected: false,
            clk: 0,
            data: 0,
            dir: 0,
            state: RtcState::Idle,
            buffer: 0,
            bits: 0,
            cmd: 0,
            payload: Vec::new(),
            cursor: 0,
            status: 0x80,
            has_been_initialized: false,
            payload_len: 0,
            now_fn: default_now,
            clock_source: ClockSource::Callback,
            offset_seconds: 0,
        }
    }
}

impl Rtc {
    pub fn new() -> Self {
        Self::default()
    }

    /// Install a custom clock callback.
    pub fn set_now_fn(&mut self, now_fn: fn() -> DateTime) {
        self.now_fn = now_fn;
        self.clock_source = ClockSource::Callback;
    }

    /// Set the RTC date/time directly from broken-down local components.
    pub fn set_date_time(&mut self, dt: DateTime) {
        self.clock_source = ClockSource::Fixed(dt);
    }

    /// Set the RTC from a Unix timestamp (UTC seconds) plus any configured offset.
    pub fn set_timestamp(&mut self, unix_seconds: i64) {
        let adjusted = unix_seconds.saturating_add(self.offset_seconds);
        self.clock_source = ClockSource::Fixed(unix_to_datetime(adjusted));
    }

    /// Set raw S-3511A 7-byte BCD registers `[year, month, day, dow, hour, min, sec]`.
    pub fn set_raw_bcd(&mut self, bytes: &[u8]) {
        if bytes.len() >= 7 {
            let mut bcd = [0u32; 7];
            for (i, &b) in bytes.iter().take(7).enumerate() {
                bcd[i] = if i == 4 { (b & 0x3F) as u32 } else { b as u32 };
            }
            self.clock_source = ClockSource::RawBcd(bcd);
        }
    }

    /// Store a second offset (used when advancing from a stored timestamp).
    pub fn set_offset_seconds(&mut self, offset: i64) {
        let delta = offset.saturating_sub(self.offset_seconds);
        self.offset_seconds = offset;
        if let ClockSource::Fixed(dt) = self.clock_source {
            let secs = datetime_to_unix(dt).saturating_add(delta);
            self.clock_source = ClockSource::Fixed(unix_to_datetime(secs));
        }
    }

    pub fn read(&self, off: u32) -> u32 {
        match off {
            0xC4 => {
                if !self.enabled {
                    return 0;
                }
                let sck = self.clk & 1;
                let sio = self.data & 1;
                let cs = if self.selected { 1 } else { 0 };
                let in_mask = (!self.dir) & 0x7;
                ((sck | (sio << 1) | (cs << 2)) & in_mask) & 0xFFFF_FFFF
            }
            0xC6 => self.dir,
            0xC8 => {
                if self.enabled {
                    1
                } else {
                    0
                }
            }
            _ => 0,
        }
    }

    pub fn write(&mut self, off: u32, v: u32) {
        match off {
            0xC4 => {
                if !self.enabled {
                    return;
                }
                let new_cs = (v >> 2) & 1;
                let new_sck = v & 1;
                let new_sio = (v >> 1) & 1;

                if !self.selected && new_cs != 0 {
                    self.state = RtcState::Cmd;
                    self.bits = 0;
                    self.buffer = 0;
                } else if self.selected && new_cs == 0 {
                    self.state = RtcState::Idle;
                }
                self.selected = new_cs == 1;

                let sck_rising = self.clk == 0 && new_sck != 0;
                self.clk = new_sck;

                if self.selected {
                    if self.state == RtcState::Cmd && sck_rising {
                        self.buffer = ((self.buffer << 1) | new_sio) & 0xFF;
                        self.bits += 1;
                        if self.bits == 8 {
                            self.begin_command(self.buffer);
                        }
                    } else if self.state == RtcState::Reply && sck_rising {
                        let byte = self.payload.get(self.cursor).copied().unwrap_or(0);
                        self.data = (byte >> self.bits) & 1;
                        self.bits += 1;
                        if self.bits == 8 {
                            self.bits = 0;
                            self.cursor += 1;
                            if self.cursor >= self.payload.len() {
                                self.state = RtcState::Idle;
                            }
                        }
                    } else if self.state == RtcState::Recv && sck_rising {
                        self.buffer = (self.buffer | (new_sio << self.bits)) & 0xFF;
                        self.bits += 1;
                        if self.bits == 8 {
                            self.payload.push(self.buffer);
                            self.buffer = 0;
                            self.bits = 0;
                            self.cursor += 1;
                            if self.cursor >= self.payload_len {
                                self.finish_write();
                            }
                        }
                    }
                }
                if self.state == RtcState::Cmd || self.state == RtcState::Recv {
                    self.data = new_sio;
                }
            }
            0xC6 => self.dir = v & 0x7,
            0xC8 => self.enabled = (v & 1) == 1,
            _ => {}
        }
    }

    fn begin_command(&mut self, cmd: u32) {
        self.cmd = cmd;
        self.cursor = 0;
        self.bits = 0;
        self.buffer = 0;
        self.payload = Vec::new();

        let reg = (cmd >> 1) & 0x7;
        let reading = (cmd & 1) == 1;

        match reg {
            0 => {
                // Reset / force.
                self.status = 0x40;
                self.state = RtcState::Idle;
            }
            1 => {
                // Status.
                if reading {
                    self.payload = vec![self.status];
                    self.state = RtcState::Reply;
                } else {
                    self.payload_len = 1;
                    self.state = RtcState::Recv;
                }
            }
            2 => {
                // Date/time (7 bytes BCD).
                if reading {
                    self.payload = self.date_time_bcd();
                    self.state = RtcState::Reply;
                } else {
                    self.payload_len = 7;
                    self.state = RtcState::Recv;
                }
            }
            3 => {
                // Time only (3 bytes).
                if reading {
                    self.payload = self.date_time_bcd()[4..].to_vec();
                    self.state = RtcState::Reply;
                } else {
                    self.payload_len = 3;
                    self.state = RtcState::Recv;
                }
            }
            _ => {
                self.state = RtcState::Idle;
            }
        }
    }

    fn finish_write(&mut self) {
        let reg = (self.cmd >> 1) & 0x7;
        if reg == 1 && !self.payload.is_empty() {
            self.status = self.payload[0];
        }
        self.state = RtcState::Idle;
    }

    fn date_time_bcd(&self) -> Vec<u32> {
        if let ClockSource::RawBcd(bcd) = self.clock_source {
            return bcd.to_vec();
        }
        let d = match self.clock_source {
            ClockSource::Fixed(dt) => dt,
            ClockSource::Callback => {
                let base = (self.now_fn)();
                if self.offset_seconds == 0 {
                    base
                } else {
                    unix_to_datetime(datetime_to_unix(base).saturating_add(self.offset_seconds))
                }
            }
            ClockSource::RawBcd(_) => unreachable!(),
        };
        let bcd = |n: u32| -> u32 { (((n / 10) << 4) | (n % 10)) & 0xFF };
        vec![
            bcd(d.year % 100),
            bcd(d.month),
            bcd(d.day),
            bcd(d.dow),
            bcd(d.hour),
            bcd(d.minute),
            bcd(d.second),
        ]
    }
}

/// Civil-date conversion (Howard Hinnant's algorithm) — `no_std`/wasm-safe.
fn unix_to_datetime(unix_seconds: i64) -> DateTime {
    let days = unix_seconds.div_euclid(86_400);
    let secs_of_day = unix_seconds.rem_euclid(86_400) as u32;

    // 1970-01-01 was a Thursday (dow = 4).
    let dow = (days + 4).rem_euclid(7) as u32;

    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64; // [0, 146096]
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365; // [0, 399]
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); // [0, 365]
    let mp = (5 * doy + 2) / 153; // [0, 11]
    let d = doy - (153 * mp + 2) / 5 + 1; // [1, 31]
    let m = if mp < 10 { mp + 3 } else { mp - 9 }; // [1, 12]
    let year = (y + if m <= 2 { 1 } else { 0 }).max(2000) as u32;

    DateTime {
        year,
        month: m as u32,
        day: d as u32,
        dow,
        hour: secs_of_day / 3600,
        minute: (secs_of_day % 3600) / 60,
        second: secs_of_day % 60,
    }
}

fn datetime_to_unix(dt: DateTime) -> i64 {
    let y = dt.year as i64 - if dt.month <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = dt.month as u64;
    let d = dt.day as u64;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + (doe as i64) - 719_468;
    days * 86_400 + (dt.hour as i64) * 3600 + (dt.minute as i64) * 60 + (dt.second as i64)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn enable(rtc: &mut Rtc) {
        rtc.write(0xC8, 1);
        rtc.write(0xC6, 0x7);
    }

    fn clock_in(rtc: &mut Rtc, cs: u32, sio: u32) {
        rtc.write(0xC4, (cs << 2) | (sio << 1) | 0);
        rtc.write(0xC4, (cs << 2) | (sio << 1) | 1);
    }

    fn clock_out_bit(rtc: &mut Rtc, cs: u32) -> u32 {
        rtc.write(0xC4, cs << 2);
        rtc.write(0xC4, (cs << 2) | 1);
        rtc.write(0xC6, 0x5);
        let v = rtc.read(0xC4);
        rtc.write(0xC6, 0x7);
        (v >> 1) & 1
    }

    fn send_command(rtc: &mut Rtc, cmd: u32) {
        for i in (0..8).rev() {
            clock_in(rtc, 1, (cmd >> i) & 1);
        }
    }

    fn read_byte(rtc: &mut Rtc) -> u32 {
        let mut byte = 0u32;
        for i in 0..8 {
            byte |= clock_out_bit(rtc, 1) << i;
        }
        byte
    }

    #[test]
    fn status_read_returns_power_on_default() {
        let mut rtc = Rtc::default();
        enable(&mut rtc);
        send_command(&mut rtc, 0x63);
        let b = read_byte(&mut rtc);
        assert_eq!(b, 0x80);
    }

    #[test]
    fn status_write_then_read_matches() {
        let mut rtc = Rtc::default();
        enable(&mut rtc);
        send_command(&mut rtc, 0x62);
        for i in 0..8 {
            clock_in(&mut rtc, 1, (0x42 >> i) & 1);
        }
        rtc.write(0xC4, 0);
        send_command(&mut rtc, 0x63);
        assert_eq!(read_byte(&mut rtc), 0x42);
    }

    #[test]
    fn datetime_read_yields_default_epoch_bcd() {
        let mut rtc = Rtc::default();
        enable(&mut rtc);
        send_command(&mut rtc, 0x65);
        let expected = [0x00, 0x01, 0x01, 0x06, 0x00, 0x00, 0x00];
        for &e in expected.iter() {
            assert_eq!(read_byte(&mut rtc), e);
        }
    }

    #[test]
    fn injectable_clock_is_honored() {
        let mut rtc = Rtc::default();
        rtc.set_now_fn(|| DateTime {
            year: 2023,
            month: 12,
            day: 25,
            dow: 1,
            hour: 13,
            minute: 45,
            second: 9,
        });
        enable(&mut rtc);
        send_command(&mut rtc, 0x65);
        let expected = [0x23, 0x12, 0x25, 0x01, 0x13, 0x45, 0x09];
        for &e in expected.iter() {
            assert_eq!(read_byte(&mut rtc), e);
        }
    }

    #[test]
    fn set_date_time_updates_bcd_output() {
        let mut rtc = Rtc::default();
        rtc.set_date_time(DateTime {
            year: 2026,
            month: 12,
            day: 14,
            dow: 1,
            hour: 14,
            minute: 20,
            second: 5,
        });
        enable(&mut rtc);
        send_command(&mut rtc, 0x65);
        let expected = [0x26, 0x12, 0x14, 0x01, 0x14, 0x20, 0x05];
        for &e in expected.iter() {
            assert_eq!(read_byte(&mut rtc), e);
        }
    }

    #[test]
    fn read_when_disabled_returns_zero() {
        let rtc = Rtc::default();
        assert_eq!(rtc.read(0xC4), 0);
    }
}

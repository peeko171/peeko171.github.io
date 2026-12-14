/* @ts-self-types="./gba_core.d.ts" */

export class WasmGba {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmGbaFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmgba_free(ptr, 0);
    }
    clear_save_dirty() {
        wasm.wasmgba_clear_save_dirty(this.__wbg_ptr);
    }
    clear_watch() {
        wasm.wasmgba_clear_watch(this.__wbg_ptr);
    }
    /**
     * @returns {string}
     */
    debug_state() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgba_debug_state(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * Interleaved-stereo f32 samples produced since the last call.
     * @returns {Float32Array}
     */
    drain_audio() {
        const ret = wasm.wasmgba_drain_audio(this.__wbg_ptr);
        var v1 = getArrayF32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v1;
    }
    /**
     * @returns {number}
     */
    frame_count() {
        const ret = wasm.wasmgba_frame_count(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 240×160 RGBA8888 framebuffer (copied into a fresh JS `Uint8Array`).
     * @returns {Uint8Array}
     */
    framebuffer() {
        const ret = wasm.wasmgba_framebuffer(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * Length in bytes of the framebuffer view (240×160×4 = 153600).
     * @returns {number}
     */
    framebuffer_len() {
        const ret = wasm.wasmgba_framebuffer_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Address of the framebuffer inside wasm linear memory.
     * @returns {number}
     */
    framebuffer_ptr() {
        const ret = wasm.wasmgba_framebuffer_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * Boot a multiboot (`.mb`) image as a child unit (Single-Pak link receive):
     * the image runs from EWRAM at `0x020000C0`. Returns `false` if the image
     * is too small or too large for EWRAM.
     * @param {Uint8Array} bytes
     * @returns {boolean}
     */
    load_multiboot(bytes) {
        const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgba_load_multiboot(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    /**
     * @param {Uint8Array} bytes
     */
    load_rom(bytes) {
        const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgba_load_rom(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {Uint8Array} bytes
     */
    load_save_ram(bytes) {
        const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgba_load_save_ram(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @param {Uint8Array} blob
     * @returns {boolean}
     */
    load_state(blob) {
        const ptr0 = passArray8ToWasm0(blob, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgba_load_state(this.__wbg_ptr, ptr0, len0);
        return ret !== 0;
    }
    constructor() {
        const ret = wasm.wasmgba_new();
        this.__wbg_ptr = ret;
        WasmGbaFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {Uint8Array}
     */
    oam() {
        const ret = wasm.wasmgba_oam(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @param {string} code
     * @returns {Uint32Array}
     */
    parse_cheat_summary(code) {
        const ptr0 = passStringToWasm0(code, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.wasmgba_parse_cheat_summary(this.__wbg_ptr, ptr0, len0);
        var v2 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        return v2;
    }
    /**
     * @returns {Uint8Array}
     */
    pram() {
        const ret = wasm.wasmgba_pram(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @param {number} addr
     * @returns {number}
     */
    read16(addr) {
        const ret = wasm.wasmgba_read16(this.__wbg_ptr, addr);
        return ret >>> 0;
    }
    /**
     * @param {number} addr
     * @returns {number}
     */
    read8(addr) {
        const ret = wasm.wasmgba_read8(this.__wbg_ptr, addr);
        return ret >>> 0;
    }
    reset_save() {
        wasm.wasmgba_reset_save(this.__wbg_ptr);
    }
    run_frame() {
        wasm.wasmgba_run_frame(this.__wbg_ptr);
    }
    /**
     * Resumable frame runner for the synchronous local-link (duo) path.
     * @param {number} max_cycles
     * @returns {number}
     */
    run_slice(max_cycles) {
        const ret = wasm.wasmgba_run_slice(this.__wbg_ptr, max_cycles);
        return ret >>> 0;
    }
    /**
     * @returns {boolean}
     */
    save_dirty() {
        const ret = wasm.wasmgba_save_dirty(this.__wbg_ptr);
        return ret !== 0;
    }
    /**
     * @returns {Uint8Array}
     */
    save_ram() {
        const ret = wasm.wasmgba_save_ram(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @returns {Uint8Array}
     */
    save_state() {
        const ret = wasm.wasmgba_save_state(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @returns {string}
     */
    save_type() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgba_save_type(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {string} codes_newline_joined
     */
    set_cheats(codes_newline_joined) {
        const ptr0 = passStringToWasm0(codes_newline_joined, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgba_set_cheats(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * Raw pressed-button bitmask (bit layout per `keypad::Key`).
     * @param {number} bits
     */
    set_keys(bits) {
        wasm.wasmgba_set_keys(this.__wbg_ptr, bits);
    }
    /**
     * Set the raw 7-byte S-3511A BCD registers `[year, month, day, dow, hour, min, sec]`.
     * @param {Uint8Array} bytes
     */
    set_rtc_bytes(bytes) {
        const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgba_set_rtc_bytes(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * Set the RTC offset in seconds relative to the active clock.
     * @param {number} offset_seconds
     */
    set_rtc_offset_seconds(offset_seconds) {
        wasm.wasmgba_set_rtc_offset_seconds(this.__wbg_ptr, offset_seconds);
    }
    /**
     * Set the in-game RTC from broken-down local date/time components.
     * Called by `gbaemu.html`'s `syncEmulatorRtc()` so local timezone & custom
     * offsets apply cleanly.
     * @param {number} year
     * @param {number} month
     * @param {number} day
     * @param {number} dow
     * @param {number} hour
     * @param {number} minute
     * @param {number} second
     */
    set_rtc_time(year, month, day, dow, hour, minute, second) {
        wasm.wasmgba_set_rtc_time(this.__wbg_ptr, year, month, day, dow, hour, minute, second);
    }
    /**
     * Set the in-game RTC from a Unix timestamp in seconds (`BigInt` in JS).
     * @param {bigint} unix_seconds
     */
    set_rtc_timestamp(unix_seconds) {
        wasm.wasmgba_set_rtc_timestamp(this.__wbg_ptr, unix_seconds);
    }
    /**
     * Autofire/turbo mask (bit set = that button pulses each frame).
     * @param {number} mask
     */
    set_turbo_mask(mask) {
        wasm.wasmgba_set_turbo_mask(this.__wbg_ptr, mask);
    }
    /**
     * @param {number} lo
     * @param {number} hi
     */
    set_watch(lo, hi) {
        wasm.wasmgba_set_watch(this.__wbg_ptr, lo, hi);
    }
    /**
     * @param {number} m0
     * @param {number} m1
     * @param {number} m2
     * @param {number} m3
     * @param {boolean} error
     */
    sio_apply_remote_multiplay(m0, m1, m2, m3, error) {
        wasm.wasmgba_sio_apply_remote_multiplay(this.__wbg_ptr, m0, m1, m2, m3, error);
    }
    sio_clear_trace() {
        wasm.wasmgba_sio_clear_trace(this.__wbg_ptr);
    }
    /**
     * @param {number} m0
     * @param {number} m1
     * @param {number} m2
     * @param {number} m3
     * @param {boolean} error
     */
    sio_deliver_multiplay(m0, m1, m2, m3, error) {
        wasm.wasmgba_sio_deliver_multiplay(this.__wbg_ptr, m0, m1, m2, m3, error);
    }
    /**
     * @returns {number}
     */
    sio_peek_mlt_send() {
        const ret = wasm.wasmgba_sio_peek_mlt_send(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {boolean} connected
     * @param {boolean} master
     */
    sio_set_link(connected, master) {
        wasm.wasmgba_sio_set_link(this.__wbg_ptr, connected, master);
    }
    /**
     * @param {boolean} on
     */
    sio_set_trace(on) {
        wasm.wasmgba_sio_set_trace(this.__wbg_ptr, on);
    }
    /**
     * @param {boolean} enabled
     */
    sio_set_wireless_adapter(enabled) {
        wasm.wasmgba_sio_set_wireless_adapter(this.__wbg_ptr, enabled);
    }
    /**
     * @returns {number}
     */
    sio_take_outgoing() {
        const ret = wasm.wasmgba_sio_take_outgoing(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {string}
     */
    sio_trace() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgba_sio_trace(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} devid
     * @param {Uint32Array} data
     */
    sio_wl_add_scanned_host(devid, data) {
        const ptr0 = passArray32ToWasm0(data, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgba_sio_wl_add_scanned_host(this.__wbg_ptr, devid, ptr0, len0);
    }
    /**
     * @returns {Uint32Array | undefined}
     */
    sio_wl_broadcast() {
        const ret = wasm.wasmgba_sio_wl_broadcast(this.__wbg_ptr);
        let v1;
        if (ret[0] !== 0) {
            v1 = getArrayU32FromWasm0(ret[0], ret[1]).slice();
            wasm.__wbindgen_free(ret[0], ret[1] * 4, 4);
        }
        return v1;
    }
    sio_wl_clear_scanned_hosts() {
        wasm.wasmgba_sio_wl_clear_scanned_hosts(this.__wbg_ptr);
    }
    /**
     * @param {number} devid
     * @param {number} clnum
     */
    sio_wl_client_set_connected(devid, clnum) {
        wasm.wasmgba_sio_wl_client_set_connected(this.__wbg_ptr, devid, clnum);
    }
    /**
     * @param {Uint8Array} bytes
     */
    sio_wl_deliver_packet(bytes) {
        const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.wasmgba_sio_wl_deliver_packet(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @returns {string}
     */
    sio_wl_diag() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgba_sio_wl_diag(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    sio_wl_disconnect_peer() {
        wasm.wasmgba_sio_wl_disconnect_peer(this.__wbg_ptr);
    }
    /**
     * @returns {number}
     */
    sio_wl_host_add_client() {
        const ret = wasm.wasmgba_sio_wl_host_add_client(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    sio_wl_pending_connect() {
        const ret = wasm.wasmgba_sio_wl_pending_connect(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {Uint8Array | undefined}
     */
    sio_wl_take_outgoing() {
        const ret = wasm.wasmgba_sio_wl_take_outgoing(this.__wbg_ptr);
        let v1;
        if (ret[0] !== 0) {
            v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
            wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        }
        return v1;
    }
    /**
     * @returns {string}
     */
    sio_wl_trace() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgba_sio_wl_trace(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} frames
     */
    sio_wl_update(frames) {
        wasm.wasmgba_sio_wl_update(this.__wbg_ptr, frames);
    }
    /**
     * @returns {number}
     */
    state_hash() {
        const ret = wasm.wasmgba_state_hash(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {Uint8Array}
     */
    vram() {
        const ret = wasm.wasmgba_vram(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @returns {string}
     */
    watch_log() {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmgba_watch_log(this.__wbg_ptr);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
}
if (Symbol.dispose) WasmGba.prototype[Symbol.dispose] = WasmGba.prototype.free;

export class WasmHome {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        WasmHomeFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_wasmhome_free(ptr, 0);
    }
    /**
     * @returns {Uint8Array}
     */
    framebuffer() {
        const ret = wasm.wasmhome_framebuffer(this.__wbg_ptr);
        var v1 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
        return v1;
    }
    /**
     * @returns {number}
     */
    framebuffer_len() {
        const ret = wasm.wasmhome_framebuffer_len(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    framebuffer_ptr() {
        const ret = wasm.wasmhome_framebuffer_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    height() {
        const ret = wasm.wasmhome_height(this.__wbg_ptr);
        return ret >>> 0;
    }
    constructor() {
        const ret = wasm.wasmhome_new();
        this.__wbg_ptr = ret;
        WasmHomeFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @param {number} x
     * @param {number} y
     * @returns {string}
     */
    pointer(x, y) {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmhome_pointer(this.__wbg_ptr, x, y);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} buttons
     * @returns {string}
     */
    run_frame(buttons) {
        let deferred1_0;
        let deferred1_1;
        try {
            const ret = wasm.wasmhome_run_frame(this.__wbg_ptr, buttons);
            deferred1_0 = ret[0];
            deferred1_1 = ret[1];
            return getStringFromWasm0(ret[0], ret[1]);
        } finally {
            wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
        }
    }
    /**
     * @param {number} delta
     */
    scroll_by(delta) {
        wasm.wasmhome_scroll_by(this.__wbg_ptr, delta);
    }
    /**
     * @param {boolean} crisp
     */
    set_crisp(crisp) {
        wasm.wasmhome_set_crisp(this.__wbg_ptr, crisp);
    }
    /**
     * @param {string} ids_newline
     * @param {string} titles_newline
     * @param {string} systems_newline
     * @param {string} playables_newline
     */
    set_games(ids_newline, titles_newline, systems_newline, playables_newline) {
        const ptr0 = passStringToWasm0(ids_newline, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passStringToWasm0(titles_newline, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len1 = WASM_VECTOR_LEN;
        const ptr2 = passStringToWasm0(systems_newline, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len2 = WASM_VECTOR_LEN;
        const ptr3 = passStringToWasm0(playables_newline, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len3 = WASM_VECTOR_LEN;
        wasm.wasmhome_set_games(this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
    }
    /**
     * @param {string} id
     * @param {Uint8Array} rgba
     */
    set_icon(id, rgba) {
        const ptr0 = passStringToWasm0(id, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ptr1 = passArray8ToWasm0(rgba, wasm.__wbindgen_malloc);
        const len1 = WASM_VECTOR_LEN;
        wasm.wasmhome_set_icon(this.__wbg_ptr, ptr0, len0, ptr1, len1);
    }
    /**
     * @returns {number}
     */
    width() {
        const ret = wasm.wasmhome_width(this.__wbg_ptr);
        return ret >>> 0;
    }
}
if (Symbol.dispose) WasmHome.prototype[Symbol.dispose] = WasmHome.prototype.free;

/**
 * @param {Uint8Array} rom
 * @returns {Uint8Array}
 */
export function nds_icon_rgba(rom) {
    const ptr0 = passArray8ToWasm0(rom, wasm.__wbindgen_malloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.nds_icon_rgba(ptr0, len0);
    var v2 = getArrayU8FromWasm0(ret[0], ret[1]).slice();
    wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    return v2;
}

/**
 * @param {Uint8Array} rom
 * @returns {string}
 */
export function nds_title(rom) {
    let deferred2_0;
    let deferred2_1;
    try {
        const ptr0 = passArray8ToWasm0(rom, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.nds_title(ptr0, len0);
        deferred2_0 = ret[0];
        deferred2_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred2_0, deferred2_1, 1);
    }
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg___wbindgen_throw_ea4887a5f8f9a9db: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbg_error_ff666cb1272fba04: function(arg0, arg1) {
            console.error(getStringFromWasm0(arg0, arg1));
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            const offset = table.grow(4);
            table.set(0, undefined);
            table.set(offset + 0, undefined);
            table.set(offset + 1, null);
            table.set(offset + 2, true);
            table.set(offset + 3, false);
        },
    };
    return {
        __proto__: null,
        "./gba_core_bg.js": import0,
    };
}

const WasmGbaFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmgba_free(ptr, 1));
const WasmHomeFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_wasmhome_free(ptr, 1));

function getArrayF32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getFloat32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU32FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint32ArrayMemory0().subarray(ptr / 4, ptr / 4 + len);
}

function getArrayU8FromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}

let cachedFloat32ArrayMemory0 = null;
function getFloat32ArrayMemory0() {
    if (cachedFloat32ArrayMemory0 === null || cachedFloat32ArrayMemory0.byteLength === 0) {
        cachedFloat32ArrayMemory0 = new Float32Array(wasm.memory.buffer);
    }
    return cachedFloat32ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    return decodeText(ptr >>> 0, len);
}

let cachedUint32ArrayMemory0 = null;
function getUint32ArrayMemory0() {
    if (cachedUint32ArrayMemory0 === null || cachedUint32ArrayMemory0.byteLength === 0) {
        cachedUint32ArrayMemory0 = new Uint32Array(wasm.memory.buffer);
    }
    return cachedUint32ArrayMemory0;
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArray32ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 4, 4) >>> 0;
    getUint32ArrayMemory0().set(arg, ptr / 4);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(ptr, len) {
    numBytesDecoded += len;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
        cachedTextDecoder.decode();
        numBytesDecoded = len;
    }
    return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedFloat32ArrayMemory0 = null;
    cachedUint32ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = module.ok && expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;


    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('gba_core_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };

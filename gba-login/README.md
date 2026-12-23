# GBA login gateway rebuild

1. The package includes `gba/src/index.js` and a private `gba/wrangler.jsonc`. Deploy that Worker with its D1 binding and secrets `PWD_PEEKO`, `PWD_PEEKI`, and `MASTER_PWD`. Disable its public `workers.dev` URL and remove public routes/domains; the gateway uses a private service binding.
2. Deploy `gba-ai` privately (`workers_dev:false`, `preview_urls:false`). Do not set `AI_PWD`. Keep `AI_GATEWAY_API_KEY` there if needed.
3. Deploy `gba-login` from this folder. Add secrets `PWD_PEEKO`, `PWD_PEEKI` (same values as the gba Worker), and `SESSION_SECRET` (random, at least 32 characters).
4. The login config binds `GBA` to Worker `gba` and `GBA_AI` to Worker `gba-ai`. Adjust service names if yours differ.
5. Add a Cloudflare rate-limit rule for `POST /login` (e.g. 10 requests/minute per IP).
6. Publish `gbaemu.html` and `gbaemu-sw.js` together to the root of GitHub Pages.

The signed session is held only in page memory and expires after 12 hours. Reload, logout, navigation, and Back/Forward restoration require login again. The login gate protects the emulator UI and API, not public static HTML/ROM files. Save metadata and file downloads are account-filtered. Background save uploads and shared service-worker save caching are disabled so one account cannot reuse another account's credentials or cached save files. Offline queued save bytes can be uploaded manually after signing in.

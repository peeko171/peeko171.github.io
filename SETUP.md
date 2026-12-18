# AI Assistant setup (Kilo Gateway, free)

`gbaemu.html` has an **AI Assistant** panel. It never talks to the AI provider directly — it calls a Cloudflare Worker (`worker.js`) that holds the key and proxies to Kilo Gateway. The only model allowed is the free `nvidia/nemotron-3.5-lightning:free`.

## 1. Get a Kilo API key (optional)

Kilo's free models can be called **anonymously** with no key, capped at about 200 requests/hour per IP. A key is optional — skip this whole section if you don't want one.

1. Open <https://kilo.ai/gateway> (signup starts at <https://app.kilo.ai/get-started>).
2. Sign up with a free account — no credit card or phone verification needed.
3. Open **Your Profile** on your **personal** account (not an organization account).
4. Scroll to the bottom of the profile page and copy your API key.
5. Copy it somewhere safe immediately — you usually can't view the full value again.

Keep the key named **`AI_GATEWAY_API_KEY`** — that is the variable the Worker already reads. Do not put it in `gbaemu.html`, do not commit it to this public repo, and do not paste it into the chat UI.

## 2. Put the key in the Worker

From this repo's root:

```bash
wrangler login                            # one-time browser login
wrangler secret put AI_GATEWAY_API_KEY    # paste the key when prompted, press Enter
wrangler deploy worker.js --name gba-ai   # redeploy so the secret is used
```

Useful variants:

```bash
wrangler secret list                      # confirm the secret name is present (value hidden)
wrangler secret put AI_GATEWAY_API_KEY    # run again to replace/rotate a leaked key
wrangler secret delete AI_GATEWAY_API_KEY # remove it; free models then work anonymously
```

For **local testing** with `wrangler dev`, put the key in a git-ignored `.dev.vars` file instead:

```
AI_GATEWAY_API_KEY=your_key_here
```

Then add `.dev.vars` to `.gitignore`. The Worker reads `env.AI_GATEWAY_API_KEY` in both cases; `FALLBACK_GATEWAY_KEY` in `worker.js` is a last-resort alternative if you really want the key in the file (not recommended).

If you skip the key entirely, `worker.js` simply omits the `Authorization` header. Free `:free` models still work anonymously, subject to Kilo's rate limit.

If Wrangler asks for a config file, add a minimal `wrangler.toml`:

```toml
name = "gba-ai"
main = "worker.js"
compatibility_date = "2026-12-18"
```

## 3. Confirm the page URL

The deployed endpoint is:

```
https://gba-ai.peeko171.workers.dev/api/chat
```

That URL is already pre-filled in the page under **AI Assistant → Options → Worker URL**. CORS on the Worker only allows `https://peeko171.github.io` (plus localhost for local testing), so browser requests from elsewhere are blocked.

## 4. Use it

1. Open <https://peeko171.github.io/gbaemu.html>.
2. Open the **AI Assistant** panel (chat column on desktop; the **AI** tab in the Saves/Chat sheet on mobile).
3. Type a question and press Send. Text streams into the bubble; **Stop** cancels, **Clear** resets the conversation.
4. **Include game context** is on by default: it sends the ROM name, a few CPU registers, and 64 bytes of IWRAM as text. The free Nemotron model is text-only, so screenshots are not sent.

## Limits and things to know

- **Free only:** the Worker replaces any requested model ID with `nvidia/nemotron-3.5-lightning:free`. Paid models cannot be selected.
- **Rate limit:** the Worker allows 3 requests/minute per IP to stay under Kilo's ~200/hour free limit. A 429 response means slow down.
- **Model IDs change.** If Kilo retires the free model you'll get a `404` saying the ID is no longer supported. Check the catalog at <https://kilo.ai/gateway>, then update **both** `DEFAULT_MODEL` in `worker.js` and the `<option value="...">` in `gbaemu.html`.
- **Privacy:** Kilo notes that free endpoints may log prompts/responses for model improvement. Don't send personal data or sensitive save information.
- **Key is server-side.** The page only knows the Worker URL. After deploying you can delete the local `worker.js` if you don't want the Worker source in the repo.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `404 Model ID ... no longer supported` | Kilo changed the free model ID | Update `DEFAULT_MODEL` and the page's `<option value>` |
| `429 Too many requests` | Free hourly limit hit | Wait, or raise `RATE_LIMIT` in `worker.js` |
| CORS error in console | Page origin isn't `peeko171.github.io` | Check `ALLOWED_ORIGINS` in `worker.js` |
| `Could not reach Kilo Gateway` | Worker network/upstream failure | Redeploy the Worker, retry |
| `(no response)` bubble | Empty upstream stream | Retry; if persistent check the model catalog |

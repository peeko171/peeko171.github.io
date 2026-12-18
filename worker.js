/**
 * AI chat proxy for gbaemu.html — powered by Vercel AI Gateway
 *
 * The AI Gateway API key lives here (server-side), never in gbaemu.html.
 * Only the free model is allowed — no request can consume paid credits.
 *
 * Recommended setup — keep the key out of this file entirely:
 *   wrangler secret put AI_GATEWAY_API_KEY
 * Then deploy:
 *   wrangler deploy worker.js --name gba-ai
 *
 * If you really want to paste the key into this file, put it in
 * FALLBACK_GATEWAY_KEY below, but DO NOT commit it — this repo is public.
 * A Worker secret is safer. Create a key at:
 *   https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fai-gateway%2Fapi-keys
 *
 * Endpoint: POST /api/chat
 * Body: { messages: [{role, content}], context?, model?, stream? }
 * Returns: SSE stream of { delta } events, or plain JSON when stream:false.
 */

const AI_GATEWAY_URL = 'https://ai-gateway.vercel.sh/v1/chat/completions';
const FALLBACK_GATEWAY_KEY = ''; // optional: paste a gateway key here — prefer a Worker secret

// Free models only. The Worker refuses any other model ID, so no request can
// consume paid credits even if a modified page asks for one.
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning-free';
const ALLOWED_MODELS = new Set([DEFAULT_MODEL]);

const MAX_MESSAGES = 40;
const MAX_CHARS = 8000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 12;

const SYSTEM_PROMPT = [
  'You are a friendly assistant embedded in a browser retro-game emulator (GB / GBC / GBA).',
  'Keep answers concise and practical. When emulator context is provided, use it to give',
  'game-specific help, but say so plainly if you are unsure rather than inventing details.',
  'You can help with game strategies, save data, cheat concepts, and how the emulator works.'
].join(' ');

const recentRequests = new Map();

// Browser requests are expected from the GitHub Pages site. Localhost is
// allowed so you can test the page before deploying. Non-browser clients are
// NOT blocked by CORS — this is browser-level scoping, not authentication.
const ALLOWED_ORIGINS = new Set(['https://peeko171.github.io']);
const LOCAL_DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function makeResponseHelpers(request) {
  const origin = request.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGINS.has(origin) || LOCAL_DEV_ORIGIN.test(origin);

  function corsHeaders(extra = {}) {
    return {
      ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}),
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin',
      ...extra
    };
  }

  function json(body, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: corsHeaders({ 'Content-Type': 'application/json' })
    });
  }

  return { corsHeaders, json };
}

function rateLimited(ip) {
  const now = Date.now();
  const hits = (recentRequests.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (hits.length >= RATE_LIMIT) {
    recentRequests.set(ip, hits);
    return true;
  }
  hits.push(now);
  recentRequests.set(ip, hits);
  if (recentRequests.size > 2000) {
    for (const [key, times] of recentRequests) {
      if (!times.length || now - times[times.length - 1] > RATE_WINDOW_MS) {
        recentRequests.delete(key);
      }
    }
  }
  return false;
}

function buildMessages(body) {
  const raw = Array.isArray(body.messages) ? body.messages : [];
  const messages = raw
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));

  const context = body.context && typeof body.context === 'object' ? body.context : null;
  if (context) {
    const { screenshot, ...rest } = context;
    const notes = [];
    if (typeof screenshot === 'string' && screenshot.startsWith('data:image/')) {
      notes.push('A screenshot was captured but this free text-only model cannot view images, so it was omitted.');
    }
    const summary = `Emulator context (JSON):\n${JSON.stringify(rest).slice(0, MAX_CHARS)}`;
    messages.unshift({ role: 'user', content: `${summary}\n${notes.join('\n')}`.trim() });
  }

  return [{ role: 'system', content: SYSTEM_PROMPT }, ...messages];
}

export default {
  async fetch(request, env) {
    const { corsHeaders, json } = makeResponseHelpers(request);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (request.method !== 'POST') {
      return json({ error: 'Use POST /api/chat' }, 405);
    }

    const apiKey = env.AI_GATEWAY_API_KEY || FALLBACK_GATEWAY_KEY;
    if (!apiKey || apiKey.startsWith('REPLACE')) {
      return json({
        error: 'No AI Gateway key configured. Run: wrangler secret put AI_GATEWAY_API_KEY (or fill in FALLBACK_GATEWAY_KEY in worker.js).'
      }, 500);
    }

    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
    if (rateLimited(ip)) {
      return json({ error: 'Too many requests. Wait a minute and try again.' }, 429);
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON body' }, 400);
    }

    const model = ALLOWED_MODELS.has(body.model) ? body.model : DEFAULT_MODEL;
    const messages = buildMessages(body);
    if (messages.length <= 1) {
      return json({ error: 'No message to send' }, 400);
    }

    const stream = body.stream !== false;
    // No temperature: the free Nemotron's supported parameters aren't published,
    // and some reasoning models reject it. 2048 leaves room for reasoning + answer.
    const upstreamBody = {
      model,
      messages,
      stream,
      max_tokens: 2048
    };

    let upstream;
    try {
      upstream = await fetch(AI_GATEWAY_URL, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(upstreamBody)
      });
    } catch (error) {
      return json({ error: `Could not reach AI Gateway: ${error.message}` }, 502);
    }

    if (!upstream.ok) {
      const text = await upstream.text();
      let detail = text;
      try { detail = JSON.parse(text)?.error?.message || text; } catch {}
      return json({ error: `AI Gateway error ${upstream.status}: ${detail}`.slice(0, 600) }, upstream.status);
    }

    if (!stream) {
      const data = await upstream.json();
      return json({ reply: data.choices?.[0]?.message?.content || '' });
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();

    (async () => {
      const reader = upstream.body.getReader();
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newline;
          while ((newline = buffer.indexOf('\n')) !== -1) {
            const line = buffer.slice(0, newline).trim();
            buffer = buffer.slice(newline + 1);
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (data === '[DONE]') {
              await writer.write(encoder.encode('data: [DONE]\n\n'));
              continue;
            }
            try {
              const event = JSON.parse(data);
              const delta =
                event.choices?.[0]?.delta?.content ??
                event.choices?.[0]?.delta?.reasoning_content ??
                event.choices?.[0]?.delta?.reasoning;
              if (delta) {
                await writer.write(encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`));
              }
            } catch {}
          }
        }
      } catch {
        await writer.write(encoder.encode(`data: ${JSON.stringify({ error: 'Stream interrupted' })}\n\n`));
      } finally {
        try { await writer.close(); } catch {}
      }
    })();

    return new Response(readable, {
      headers: corsHeaders({
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no'
      })
    });
  }
};

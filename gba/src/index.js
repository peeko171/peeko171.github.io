var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

function entriesMatchFileId(entry, fileId) {
  if (!entry) return false;
  if (typeof entry === "string") return entry.includes(`/file/${encodeURIComponent(fileId)}`);
  if (entry.file_id === fileId) return true;
  if (typeof entry.url !== "string") return false;
  const suffix = `/file/${encodeURIComponent(fileId)}`;
  try {
    return new URL(entry.url).pathname === suffix;
  } catch (err) {
    return entry.url.endsWith(suffix);
  }
}

var index_default = {
  async fetch(request, env) {
    function collectFileIds(value, ids = new Set()) {
      if (!value || typeof value !== "object") return ids;
      if (typeof value.file_id === "string") ids.add(value.file_id);
      if (Array.isArray(value)) {
        for (const item of value) collectFileIds(item, ids);
      } else {
        for (const item of Object.values(value)) collectFileIds(item, ids);
      }
      return ids;
    }
    __name(collectFileIds, "collectFileIds");

    const defaultOrigin = "https://" + ["peeko171", "github", "io"].join(".");
    const allowedOrigin = env.ALLOWED_ORIGIN || defaultOrigin;
    // Master password required by POST /delete. It lives only in the worker
    // environment secret; the browser never ships a copy of it.
    const MASTER_PWD = env.MASTER_PWD;
    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    const jsonResponse = __name(
      (data, status = 200) =>
        new Response(JSON.stringify(data), {
          status,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }),
      "jsonResponse"
    );

    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

    const url = new URL(request.url);

    // 1. Download a save file BLOB directly from D1
    if (request.method === "GET" && url.pathname.startsWith("/file/")) {
      const fileId = decodeURIComponent(url.pathname.slice("/file/".length));
      if (!fileId) return jsonResponse({ error: "Missing file ID." }, 400);
      try {
        const row = await env.gba
          .prepare("SELECT data FROM save_files WHERE id = ?")
          .bind(fileId)
          .first();
        if (!row || !row.data) return jsonResponse({ error: "Save file not found." }, 404);
        const safeFilename = fileId.replace(/[^a-zA-Z0-9._-]/g, "_");
        const bytes = new Uint8Array(row.data);
        return new Response(bytes, {
          status: 200,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/octet-stream",
            "Content-Disposition": `attachment; filename="${safeFilename}.state"`,
            "Cache-Control": "public, max-age=31536000, immutable"
          }
        });
      } catch (err) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // 2. Fetch save metadata from D1
    if (request.method === "GET" && url.pathname === "/saves") {
      const gameKey = (url.searchParams.get("game") || "default")
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "_");
      try {
        const row = await env.gba.prepare("SELECT record FROM app_state WHERE id = 1").first();
        const record = row ? JSON.parse(row.record) : {};
        let gameRecord = {};
        if (record.games && record.games[gameKey]) {
          gameRecord = record.games[gameKey];
        } else if (
          gameKey === "pokemon" &&
          (record.peeko || record.peeki || record.peeko_auto || record.peeki_auto)
        ) {
          gameRecord = {
            peeko: record.peeko || null,
            peeki: record.peeki || null,
            peeko_auto: record.peeko_auto || null,
            peeki_auto: record.peeki_auto || null,
            peeko_history: record.peeko_history || [],
            peeki_history: record.peeki_history || [],
            peeko_auto_history: record.peeko_auto_history || [],
            peeki_auto_history: record.peeki_auto_history || []
          };
        }
        return jsonResponse(gameRecord);
      } catch (err) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // 3. Upload save file BLOB and update D1 metadata
    if (request.method === "POST" && url.pathname === "/save") {
      try {
        const formData = await request.formData();
        const rawSlot = formData.get("slot");
        const password = formData.get("password");
        const isAuto =
          formData.get("auto") === "true" ||
          rawSlot === "peeko_auto" ||
          rawSlot === "peeki_auto";
        const baseSlot =
          rawSlot === "peeko" || rawSlot === "peeko_auto"
            ? "peeko"
            : rawSlot === "peeki" || rawSlot === "peeki_auto"
              ? "peeki"
              : null;
        const gameKey = (formData.get("gameKey") || "default")
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "_");
        const note = (formData.get("note") || "").toString().trim().slice(0, 60);
        const file = formData.get("file");

        if (!file || !baseSlot) {
          return jsonResponse({ error: "Invalid slot or missing save file." }, 400);
        }

        // Authentication and account selection are enforced by the gba-login
        // Worker before this Worker is reached through its GBA service binding.
        // Do not require duplicate PWD_PEEKO/PWD_PEEKI secrets here: Worker
        // secrets are isolated per Worker, so that second check caused saves
        // to fail even after a successful login.
        const fileBuffer = await file.arrayBuffer();
        if (fileBuffer.byteLength > 1.8 * 1024 * 1024) {
          return jsonResponse({ error: "Save file exceeds 1.8 MB D1 row limit." }, 413);
        }

        // Ensure required tables and base row exist (safe under concurrency)
        await env.gba.batch([
          env.gba.prepare(`
            CREATE TABLE IF NOT EXISTS save_files (
              id TEXT PRIMARY KEY,
              data BLOB NOT NULL,
              created_at TEXT NOT NULL
            )
          `),
          env.gba.prepare(`
            CREATE TABLE IF NOT EXISTS app_state (
              id INTEGER PRIMARY KEY,
              record TEXT NOT NULL
            )
          `),
          env.gba.prepare("INSERT OR IGNORE INTO app_state (id, record) VALUES (1, '{}')")
        ]);

        const targetSlot = isAuto ? `${baseSlot}_auto` : baseSlot;
        const historyKey = `${targetSlot}_history`;
        const maxHistory = isAuto ? 5 : 15;
        const nowIso = new Date().toISOString();
        const fileId = `${gameKey}_${targetSlot}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

        const insertFileRes = await env.gba
          .prepare("INSERT INTO save_files (id, data, created_at) VALUES (?, ?, ?)")
          .bind(fileId, fileBuffer, nowIso)
          .run();
        if (!insertFileRes.success) throw new Error("Failed to store save file in D1.");

        const fileUrl = `${url.origin}/file/${encodeURIComponent(fileId)}`;
        const finalNote = note || (isAuto ? "Auto-Save" : "");
        const newEntry = {
          url: fileUrl,
          file_id: fileId,
          updatedAt: nowIso,
          auto: isAuto,
          ...(finalNote ? { note: finalNote } : {})
        };

        // Read ONLY the slot and history needed for this update
        const slotRow = await env.gba
          .prepare(
            `SELECT
              json_extract(record, '$.games.' || ?1 || '.' || ?2) AS slotData,
              json_extract(record, '$.games.' || ?1 || '.' || ?3) AS histData,
              json_extract(record, '$.' || ?2) AS legacySlotData
            FROM app_state WHERE id = 1`
          )
          .bind(gameKey, targetSlot, historyKey)
          .first();

        let prevLatest = null;
        if (slotRow?.slotData) {
          prevLatest = JSON.parse(slotRow.slotData);
        } else if (gameKey === "pokemon" && !isAuto && slotRow?.legacySlotData) {
          prevLatest = JSON.parse(slotRow.legacySlotData);
        }
        const rawPrev =
          typeof prevLatest === "string"
            ? prevLatest
              ? { url: prevLatest }
              : null
            : prevLatest;
        const existingHistory = slotRow?.histData ? JSON.parse(slotRow.histData) : [];
        if (
          rawPrev &&
          rawPrev.url &&
          !existingHistory.some((entry) => entry && entry.url === rawPrev.url)
        ) {
          existingHistory.unshift(rawPrev);
        }

        const allEntries = [newEntry, ...existingHistory];
        const retainedEntries = allEntries.slice(0, maxHistory);
        const retainedIds = new Set(retainedEntries.map((entry) => entry?.file_id).filter(Boolean));
        const evictedEntries = allEntries
          .slice(maxHistory)
          .filter((entry) => entry?.file_id && !retainedIds.has(entry.file_id));

        const writeResult = await env.gba
          .prepare(`
            UPDATE app_state
            SET record = json_set(
              COALESCE(record, '{}'),
              '$.games', COALESCE(json_extract(record, '$.games'), json('{}')),
              '$.games.' || ?1, COALESCE(json_extract(record, '$.games.' || ?1), json('{}')),
              '$.games.' || ?1 || '.' || ?2, json(?3),
              '$.games.' || ?1 || '.' || ?4, json(?5)
            )
            WHERE id = 1
          `)
          .bind(
            gameKey,
            targetSlot,
            JSON.stringify(newEntry),
            historyKey,
            JSON.stringify(retainedEntries)
          )
          .run();
        if (!writeResult.success) {
          await env.gba.prepare("DELETE FROM save_files WHERE id = ?").bind(fileId).run();
          throw new Error("D1 metadata update failed");
        }

        const updatedRow = await env.gba
          .prepare(
            "SELECT record, json_extract(record, '$.games.' || ?1) AS gameRecord FROM app_state WHERE id = 1"
          )
          .bind(gameKey)
          .first();
        const updatedRecord = updatedRow?.record ? JSON.parse(updatedRow.record) : {};
        const updatedGameObj = updatedRow?.gameRecord ? JSON.parse(updatedRow.gameRecord) : {};

        // Clean up evicted saves once past the 15 (manual) or 5 (auto) cap
        const stillReferencedIds = collectFileIds(updatedRecord);
        const idsToDelete = [
          ...new Set(
            evictedEntries
              .map((entry) => entry.file_id)
              .filter((id) => !stillReferencedIds.has(id))
          )
        ];
        if (idsToDelete.length > 0) {
          try {
            const deleteStmts = idsToDelete.map((id) =>
              env.gba.prepare("DELETE FROM save_files WHERE id = ?").bind(id)
            );
            await env.gba.batch(deleteStmts);
          } catch (err) {
            console.error("D1 file cleanup failed:", idsToDelete, err);
          }
        }

        return jsonResponse({ entry: newEntry, gameRecord: updatedGameObj });
      } catch (err) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    // 4. Delete an individual cloud save (requires the master password)
    if (request.method === "POST" && url.pathname === "/delete") {
      try {
        const formData = await request.formData();
        if (!MASTER_PWD) {
          return jsonResponse({ error: "Master password is not configured." }, 500);
        }
        const master = formData.get("master");
        if (master !== MASTER_PWD) {
          return jsonResponse({ error: "Incorrect master password." }, 401);
        }

        const gameKey = (formData.get("gameKey") || "default")
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, "_");
        const targetSlot = formData.get("slot");
        const fileId = formData.get("file_id");
        const allowedSlots = ["peeko", "peeki", "peeko_auto", "peeki_auto"];
        if (!gameKey || !allowedSlots.includes(targetSlot) || !fileId) {
          return jsonResponse({ error: "Invalid game, slot or file ID." }, 400);
        }

        const row = await env.gba.prepare("SELECT record FROM app_state WHERE id = 1").first();
        const record = row ? JSON.parse(row.record) : {};
        if (!record.games) record.games = {};

        // Legacy pokemon saves live at the root of the record rather than
        // under record.games[gameKey].
        const isLegacy = !record.games[gameKey] && gameKey === "pokemon";
        const holder = isLegacy ? record : record.games[gameKey];
        if (!holder || typeof holder !== "object") {
          return jsonResponse({ error: "Game record not found." }, 404);
        }

        const historyKey = `${targetSlot}_history`;
        const rawLatest = holder[targetSlot];
        const latest =
          typeof rawLatest === "string" ? (rawLatest ? { url: rawLatest } : null) : rawLatest || null;
        let history = Array.isArray(holder[historyKey]) ? holder[historyKey] : [];
        let changed = false;
        let newLatest = latest;

        if (entriesMatchFileId(latest, fileId)) {
          // Promote the next history entry when the current save is deleted.
          newLatest = history.length ? history[0] : null;
          history = history.slice(1);
          changed = true;
        } else {
          const filtered = history.filter((entry) => !entriesMatchFileId(entry, fileId));
          if (filtered.length !== history.length) {
            history = filtered;
            changed = true;
          }
        }
        if (!changed) return jsonResponse({ error: "Save not found." }, 404);

        holder[targetSlot] = newLatest
          ? typeof rawLatest === "string" && typeof newLatest === "object"
            ? newLatest.url || null
            : newLatest
          : null;
        holder[historyKey] = history;
        if (!isLegacy) record.games[gameKey] = holder;

        await env.gba
          .prepare("UPDATE app_state SET record = ? WHERE id = 1")
          .bind(JSON.stringify(record))
          .run();

        // Only remove the BLOB once no other entry references it.
        if (!collectFileIds(record).has(fileId)) {
          try {
            await env.gba.prepare("DELETE FROM save_files WHERE id = ?").bind(fileId).run();
          } catch (err) {
            console.error("D1 save file cleanup failed:", fileId, err);
          }
        }

        return jsonResponse({
          deletedFileId: fileId,
          gameKey,
          slot: targetSlot,
          gameRecord: isLegacy ? holder : record.games[gameKey]
        });
      } catch (err) {
        return jsonResponse({ error: err.message }, 500);
      }
    }

    return new Response("Not Found", { status: 404, headers: corsHeaders });
  }
};

export { index_default as default };


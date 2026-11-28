// Lógica de la API, independiente de dónde se ejecute (Netlify o servidor Node).
// Recibe un "store" con: getJSON, setJSON, del, getBin, setBin.
import crypto from "node:crypto";

const TZ = "Europe/Madrid";
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 h
const UNDO_GRACE_MS = 2 * 60 * 1000; // una mesa puede deshacer su propio clic durante 2 min

export function nowStamp(d = new Date()) {
  const p = new Intl.DateTimeFormat("es-ES", {
    timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(d).reduce((a, x) => ((a[x.type] = x.value), a), {});
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}:${p.second}`;
}

const emptyBulletin = () => ({
  active: false, id: "", boletin: "--", delegacion: "--", dias: "--",
  fechaPeticion: "--", urgentNote: "", filename: "", rows: [], uploadedAt: "", hasPdf: false,
});

function secret(env) {
  return env.TOKEN_SECRET || crypto.createHash("sha256").update("crc-ltv:" + (env.SUPERVISOR_PIN || "")).digest("hex");
}
function sign(payload, env) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = crypto.createHmac("sha256", secret(env)).update(body).digest("base64url");
  return `${body}.${mac}`;
}
function verify(token, env) {
  try {
    const [body, mac] = String(token || "").split(".");
    const good = crypto.createHmac("sha256", secret(env)).update(body).digest("base64url");
    if (!mac || mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return false;
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.role === "supervisor" && p.exp > Date.now();
  } catch { return false; }
}

export function createApi(store, env = process.env) {
  const N = Math.max(1, parseInt(env.NUM_MESAS || "7", 10));
  const deskIds = Array.from({ length: N }, (_, i) => String(i + 1));

  const readAcks = async (id) => {
    const out = {};
    await Promise.all(deskIds.map(async (d) => {
      const a = id ? await store.getJSON(`acks/${id}/${d}`) : null;
      out[d] = a && a.confirmed ? a : { confirmed: false, timestamp: "", by: "" };
    }));
    return out;
  };

  const buildState = async () => {
    const cur = (await store.getJSON("current")) || emptyBulletin();
    const desks = await readAcks(cur.active ? cur.id : "");
    return { ...cur, numDesks: N, desks };
  };

  const archive = async () => {
    const cur = await store.getJSON("current");
    if (!cur || !cur.active) return;
    const acks = await readAcks(cur.id);
    const confirmedCount = Object.values(acks).filter((a) => a.confirmed).length;
    await store.setJSON(`history/${cur.id}`, { archivedAt: nowStamp(), confirmedCount, bulletin: cur, acks });
    const idx = ((await store.getJSON("history-index")) || []).filter((x) => x.id !== cur.id);
    idx.unshift({ id: cur.id, boletin: cur.boletin, archivedAt: nowStamp(), confirmedCount, numDesks: N });
    await store.setJSON("history-index", idx.slice(0, 50));
  };

  const bump = async () => { const v = ((await store.getJSON("version")) || 0) + 1; await store.setJSON("version", v); return v; };

  const isSup = (headers) => verify((headers.authorization || "").replace(/^Bearer\s+/i, ""), env);
  const json = (status, data) => ({ status, json: data });
  const forbidden = () => json(401, { error: "Acción reservada al supervisor. Identifícate con el PIN." });

  // handle({method, path, query, body, headers}) -> {status, json | bin}
  return async function handle(req) {
    const { method, path, headers = {}, body = {}, query = {} } = req;
    const sup = isSup(headers);

    if (method === "GET" && path === "/api/state") {
      const v = (await store.getJSON("version")) || 0;
      if (query.v !== undefined && String(query.v) === String(v)) return json(200, { unchanged: true, version: v, supervisor: sup });
      return json(200, { ...(await buildState()), version: v, supervisor: sup });
    }

    if (method === "POST" && path === "/api/login") {
      if (!env.SUPERVISOR_PIN) return json(500, { error: "El servidor no tiene configurado SUPERVISOR_PIN." });
      const a = Buffer.from(String(body.pin || "")), b = Buffer.from(String(env.SUPERVISOR_PIN));
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        await new Promise((r) => setTimeout(r, 700)); // freno básico a fuerza bruta
        return json(403, { error: "PIN incorrecto." });
      }
      return json(200, { token: sign({ role: "supervisor", exp: Date.now() + TOKEN_TTL_MS }, env) });
    }

    if (method === "POST" && path === "/api/confirm") {
      const desk = String(body.desk || ""), by = String(body.by || "").trim().slice(0, 60);
      if (!deskIds.includes(desk)) return json(400, { error: "Mesa no válida." });
      const cur = await store.getJSON("current");
      if (!cur || !cur.active) return json(409, { error: "No hay boletín activo." });
      if (body.bulletinId !== cur.id) return json(409, { error: "Ha llegado un boletín nuevo. Revísalo antes de confirmar.", stale: true });
      const prev = await store.getJSON(`acks/${cur.id}/${desk}`);
      if (!(prev && prev.confirmed)) {
        const d = new Date();
        await store.setJSON(`acks/${cur.id}/${desk}`, { confirmed: true, timestamp: nowStamp(d), ts: d.getTime(), by });
        await bump();
      }
      return json(200, { ok: true });
    }

    if (method === "POST" && path === "/api/undo") {
      const desk = String(body.desk || "");
      if (!deskIds.includes(desk)) return json(400, { error: "Mesa no válida." });
      const cur = await store.getJSON("current");
      if (!cur || !cur.active || body.bulletinId !== cur.id) return json(409, { error: "Boletín no vigente.", stale: true });
      const prev = await store.getJSON(`acks/${cur.id}/${desk}`);
      if (prev && prev.confirmed) {
        if (!sup && Date.now() - (prev.ts || 0) > UNDO_GRACE_MS) return json(401, { error: "Pasados 2 minutos solo el supervisor puede anular un acuse." });
        await store.del(`acks/${cur.id}/${desk}`);
        await bump();
      }
      return json(200, { ok: true });
    }

    if (method === "GET" && path === "/api/pdf") {
      const cur = await store.getJSON("current");
      const id = query.id || (cur && cur.id);
      const bin = id ? await store.getBin(`pdf/${id}`) : null;
      if (!bin) return json(404, { error: "Sin PDF." });
      return { status: 200, bin, contentType: "application/pdf" };
    }

    if (method === "GET" && path === "/api/history") {
      return json(200, { items: (await store.getJSON("history-index")) || [] });
    }

    // ---- A partir de aquí: solo supervisor ----
    if (!sup && method === "POST" && /^\/api\/(bulletin|edit|clear|restore)$/.test(path)) return forbidden();

    if (method === "POST" && path === "/api/bulletin") {
      const { parsed = {}, filename = "", pdfBase64 = "" } = body;
      await archive();
      const id = `${Date.now()}`;
      let hasPdf = false;
      if (pdfBase64) { await store.setBin(`pdf/${id}`, Buffer.from(pdfBase64, "base64")); hasPdf = true; }
      await store.setJSON("current", {
        active: true, id, boletin: parsed.boletin || filename.replace(/\.pdf$/i, "") || "--",
        delegacion: parsed.delegacion || "--", dias: parsed.dias || "--", fechaPeticion: parsed.fechaPeticion || "--",
        urgentNote: "", filename, rows: Array.isArray(parsed.rows) ? parsed.rows : [], uploadedAt: nowStamp(), hasPdf,
      });
      await bump();
      return json(200, { ok: true, id });
    }

    if (method === "POST" && path === "/api/edit") {
      const cur = await store.getJSON("current");
      if (!cur || !cur.active) return json(409, { error: "No hay boletín activo." });
      for (const k of ["boletin", "delegacion", "dias", "fechaPeticion", "urgentNote"]) if (typeof body[k] === "string") cur[k] = body[k];
      if (Array.isArray(body.rows)) cur.rows = body.rows;
      await store.setJSON("current", cur);
      await bump();
      return json(200, { ok: true });
    }

    if (method === "POST" && path === "/api/clear") {
      await archive();
      await store.setJSON("current", emptyBulletin());
      await bump();
      return json(200, { ok: true });
    }

    if (method === "POST" && path === "/api/restore") {
      const item = await store.getJSON(`history/${body.id}`);
      if (!item) return json(404, { error: "No existe en el historial." });
      await archive();
      await store.setJSON("current", { ...item.bulletin, active: true });
      for (const d of deskIds) {
        const a = item.acks && item.acks[d];
        if (a && a.confirmed) await store.setJSON(`acks/${item.bulletin.id}/${d}`, a);
        else await store.del(`acks/${item.bulletin.id}/${d}`);
      }
      await bump();
      return json(200, { ok: true });
    }

    return json(404, { error: "No encontrado." });
  };
}

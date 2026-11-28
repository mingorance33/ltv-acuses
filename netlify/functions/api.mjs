import { createApi } from "../../lib/core.js";
import { netlifyStore } from "../../lib/store-netlify.js";

const handle = createApi(netlifyStore());

export default async (req) => {
  try {
    const url = new URL(req.url);
    let body = {};
    if (req.method === "POST") { try { body = await req.json(); } catch { body = {}; } }
    const r = await handle({
      method: req.method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      body,
      headers: Object.fromEntries(req.headers),
    });
    const h = { "Cache-Control": "no-store" };
    if (r.bin) return new Response(r.bin, { status: r.status, headers: { ...h, "Content-Type": r.contentType } });
    return new Response(JSON.stringify(r.json), { status: r.status, headers: { ...h, "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ error: "Error temporal de almacenamiento" }), {
      status: 500,
      headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
    });
  }
};

export const config = { path: "/api/*" };

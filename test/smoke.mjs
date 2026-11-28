import assert from "node:assert/strict";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { createApi } from "../lib/core.js";
import { fsStore } from "../lib/store-fs.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ltv-"));
const api = createApi(fsStore(dir), { SUPERVISOR_PIN: "1234", NUM_MESAS: "7" });
const call = (method, p, body = {}, headers = {}, query = {}) => api({ method, path: p, body, headers, query });

let r = await call("GET", "/api/state");
assert.equal(r.json.active, false);

r = await call("POST", "/api/login", { pin: "mal" }); assert.equal(r.status, 403);
r = await call("POST", "/api/login", { pin: "1234" }); assert.equal(r.status, 200);
const auth = { authorization: "Bearer " + r.json.token };

r = await call("POST", "/api/bulletin", { parsed: { boletin: "X" } }); assert.equal(r.status, 401, "sin PIN no se sube");

const pdf = fs.readFileSync(new URL("../ejemplo.pdf", import.meta.url));
r = await call("POST", "/api/bulletin", { parsed: { boletin: "2860039 SUR", rows: [{ codigoLtv: "(1)" }] }, filename: "a.pdf", pdfBase64: pdf.toString("base64") }, auth);
assert.equal(r.status, 200); const id1 = r.json.id;

r = await call("GET", "/api/state"); assert.equal(r.json.active, true); assert.equal(r.json.rows.length, 1);
const v = r.json.version;
r = await call("GET", "/api/state", {}, {}, { v }); assert.equal(r.json.unchanged, true);

r = await call("POST", "/api/confirm", { desk: "3", by: "Ana", bulletinId: "otro" }); assert.equal(r.status, 409);
r = await call("POST", "/api/confirm", { desk: "3", by: "Ana", bulletinId: id1 }); assert.equal(r.status, 200);
r = await call("POST", "/api/confirm", { desk: "9", bulletinId: id1 }); assert.equal(r.status, 400);
r = await call("GET", "/api/state"); assert.equal(r.json.desks["3"].by, "Ana"); assert.ok(r.json.version > v);
console.log("mesa 3 ->", r.json.desks["3"].timestamp);

r = await call("GET", "/api/pdf"); assert.equal(r.status, 200); assert.equal(r.bin.length, pdf.length);

r = await call("POST", "/api/undo", { desk: "3", bulletinId: id1 }); assert.equal(r.status, 200);
r = await call("GET", "/api/state"); assert.equal(r.json.desks["3"].confirmed, false);

await call("POST", "/api/confirm", { desk: "1", by: "Luis", bulletinId: id1 });
await new Promise((x) => setTimeout(x, 5));
r = await call("POST", "/api/bulletin", { parsed: { boletin: "Segundo" }, filename: "b.pdf" }, auth); const id2 = r.json.id;
r = await call("GET", "/api/history"); assert.equal(r.json.items.length, 1); assert.equal(r.json.items[0].confirmedCount, 1);
r = await call("GET", "/api/state"); assert.equal(r.json.desks["1"].confirmed, false, "el boletín nuevo empieza limpio");

r = await call("POST", "/api/restore", { id: id1 }, auth); assert.equal(r.status, 200);
r = await call("GET", "/api/state"); assert.equal(r.json.desks["1"].by, "Luis");

r = await call("POST", "/api/clear", {}, auth);
r = await call("GET", "/api/state"); assert.equal(r.json.active, false);
console.log("OK: todas las pruebas del backend pasan");

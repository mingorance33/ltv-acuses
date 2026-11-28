// Almacenamiento en ficheros (servidor de la oficina). Carpeta data/ (o DATA_DIR).
import fs from "node:fs/promises";
import path from "node:path";

export function fsStore(dir) {
  const file = (k, ext) => path.join(dir, k.replace(/[^a-zA-Z0-9_\-\/]/g, "_") + ext);
  const atomicWrite = async (f, data) => {
    await fs.mkdir(path.dirname(f), { recursive: true });
    const tmp = f + "." + process.pid + ".tmp";
    await fs.writeFile(tmp, data);
    await fs.rename(tmp, f);
  };
  return {
    async getJSON(k) { try { return JSON.parse(await fs.readFile(file(k, ".json"), "utf8")); } catch { return null; } },
    async setJSON(k, v) { await atomicWrite(file(k, ".json"), JSON.stringify(v)); },
    async del(k) { try { await fs.unlink(file(k, ".json")); } catch {} },
    async getBin(k) { try { return await fs.readFile(file(k, ".bin")); } catch { return null; } },
    async setBin(k, buf) { await atomicWrite(file(k, ".bin"), buf); },
  };
}

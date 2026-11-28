// Almacenamiento en Netlify Blobs (para la prueba en Netlify).
import { getStore } from "@netlify/blobs";

export function netlifyStore(name = "ltv-acuses") {
  const store = () => getStore({ name, consistency: "strong" });
  return {
    async getJSON(k) {
      return (await store().get(k, { type: "json" })) ?? null;
    },
    async setJSON(k, v) {
      await store().setJSON(k, v);
    },
    async del(k) {
      try { await store().delete(k); } catch {}
    },
    async getBin(k) {
      const ab = await store().get(k, { type: "arrayBuffer" });
      return ab ? Buffer.from(ab) : null;
    },
    async setBin(k, buf) {
      await store().set(k, buf);
    },
  };
}

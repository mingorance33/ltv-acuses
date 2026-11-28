// Almacenamiento en Netlify Blobs (para la prueba en Netlify).
import { getStore } from "@netlify/blobs";

export function netlifyStore(name = "ltv-acuses") {
  const s = () => getStore({ name, consistency: "strong" });
  return {
    async getJSON(k) {
      return (await s().get(k, { type: "json" })) ?? null;
    },
    async setJSON(k, v) {
      await s().setJSON(k, v);
    },
    async del(k) {
      await s().delete(k);
    },
    async getBin(k) {
      const ab = await s().get(k, { type: "arrayBuffer" });
      return ab ? Buffer.from(ab) : null;
    },
    async setBin(k, buf) {
      await s().set(k, buf);
    },
  };
}

// Where wins live: files in Documents / Little Wins, written by the main process (store.js). This is the page's side of it.
// A win: { id, createdAt, kind: "note" | "screenshot", text, image, width?, height?, star? }
// Any picture a browser can decode becomes a PNG, at most 2600 px on its long side.
export async function toPng(blob) {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
  if (k === 1 && blob.type === "image/png") {          // already what we keep: no need to draw and encode it again
    const same = { png: blob.slice(0, blob.size, "image/png"), width: bmp.width, height: bmp.height };
    bmp.close?.();
    return same;
  }
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const png = await new Promise((r) => c.toBlob(r, "image/png"));
  if (!png) throw new Error("could not read that picture");
  return { png, width: c.width, height: c.height };
}

export function diskStorage(desktop) {
  const url = (w) => (w.image ? `picture/${encodeURIComponent(w.id)}` : null);
  return {
    list: () => desktop.list(),
    async add({ text, blob, createdAt, star }) {
      const size = blob ? await toPng(blob) : null;
      return desktop.add({ text: text || "", createdAt, star: !!star,
        ...(size ? { png: new Uint8Array(await size.png.arrayBuffer()), width: size.width, height: size.height } : {}) });
    },
    async update(w, patch) { return Object.assign(w, await desktop.update(w.id, patch)); },
    remove: (w) => desktop.remove(w.id),
    url: async (w) => url(w),
    async blob(w) {
      if (!w.image) return null;
      const r = await fetch(url(w));
      if (!r.ok) throw new Error("a picture is missing from the folder");
      return r.blob();
    },
  };
}

// enten-resolver v1 (F66). One resolver per file host, shared by every source.
export const manifest = { id: "pixeldrain", name: "Pixeldrain", kind: "resolver", version: "0.1.0", domains: ["pixeldrain.com"] };

export async function resolve(url) {
  const id = new URL(url).pathname.split("/").pop();
  const info = enten.json(await (await enten.fetch(`https://pixeldrain.com/api/file/${id}/info`)).text());
  return { url: `https://pixeldrain.com/api/file/${id}?download`, filename: info.name, size: info.size };
}

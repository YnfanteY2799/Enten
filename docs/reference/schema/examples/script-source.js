// enten-source v1 · script (F65). Example only: files.example is a placeholder domain.
// Runs in Enten's QuickJS sandbox: no filesystem, network limited to manifest.domains.
export const manifest = {
  id: "user.example-script", name: "Example Script", mode: "anime", lang: "en",
  kind: "script", version: "0.1.0",
  domains: ["files.example"],     // the only hosts enten.fetch may reach
  hosts: ["direct", "pixeldrain"], // resolvers this source hands links to
};

export async function search(query, page = 1) {
  const res = await enten.fetch(`https://files.example/search?q=${encodeURIComponent(query)}&p=${page}`);
  const doc = enten.html(await res.text());
  return {
    results: doc.querySelectorAll(".item").map((el) => ({
      title: el.querySelector(".title").text,
      url: el.querySelector("a").attr("href"),
    })),
  };
}

export async function episode(url) {
  const doc = enten.html(await (await enten.fetch(url)).text());
  return {
    links: doc.querySelectorAll("a.dl").map((a) => ({ host: a.attr("data-host"), url: a.attr("href"), quality: a.attr("data-q") })),
  };
}

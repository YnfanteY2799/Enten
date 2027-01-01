import type { SeriesRef } from "@/api/Search/index.ts";
import type { TorrentSource } from "@/utils/functions/addTorrent.ts";
import type { Mode } from "@/types/common.ts";

/** What was pasted into the search box when it is no search: something to download, or a series at a tracker. */
export type Pasted =
	| { kind: "torrent"; source: TorrentSource; name: string | null; isMagnet: boolean }
	| { kind: "series"; mode: Mode; seriesRef: SeriesRef; site: string; name: string | null };

const MAGNET = /^magnet:\?(?=.*\bxt=urn:bt(?:ih|mh):)/i;

/** The trackers a link can come from, by the end of their address. */
const SITES: ReadonlyArray<{ host: string; provider: SeriesRef["provider"]; site: string }> = [
	{ host: "anilist.co", provider: "anilist", site: "AniList" },
	{ host: "myanimelist.net", provider: "mal", site: "MyAnimeList" },
	{ host: "kitsu.app", provider: "kitsu", site: "Kitsu" },
	{ host: "kitsu.io", provider: "kitsu", site: "Kitsu" },
];

function decoded(text: string): string {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

/** `Sousou-no-Frieren` and `Sousou_no_Frieren__Part_2` are words with something else between them. */
function wordsOf(slug: string | undefined): string | null {
	return (
		decoded(slug ?? "")
			.replace(/[-_\s]+/g, " ")
			.trim() || null
	);
}

function seriesAt(url: URL): Pasted | null {
	const host = url.hostname.toLowerCase().replace(/^www\./, "");
	const found = SITES.find((site) => site.host === host);
	const [kind, id, slug] = url.pathname.split("/").filter(Boolean);
	if (!found || (kind !== "anime" && kind !== "manga") || !id) return null;
	const isNumber = /^\d+$/.test(id);
	// Only Kitsu names a series by its words.
	if (!isNumber && (found.provider !== "kitsu" || !/^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(decoded(id)))) return null;
	const name = wordsOf(found.provider === "kitsu" ? (isNumber ? undefined : id) : slug);
	return { kind: "series", mode: kind, seriesRef: { provider: found.provider, id: decoded(id) }, site: found.site, name };
}

/**
 * Reads a magnet, the address of a `.torrent`, or a link to a series on AniList, MyAnimeList or Kitsu. `null` for everything else, which is
 * searched. It only reads the text: nobody is asked.
 *
 * @example
 * ```ts
 * readPasted("https://anilist.co/anime/154587/Sousou-no-Frieren/"); // { kind: "series", mode: "anime", name: "Sousou no Frieren", … }
 * readPasted("frieren 30"); // null
 * ```
 */
export function readPasted(text: string): Pasted | null {
	const one = text.trim();
	if (MAGNET.test(one)) {
		const name = new URLSearchParams(one.slice(one.indexOf("?") + 1)).get("dn")?.trim();
		return { kind: "torrent", source: { magnet: one }, name: name || null, isMagnet: true };
	}
	if (!/^https?:\/\/\S+$/i.test(one)) return null;
	let url: URL;
	try {
		url = new URL(one);
	} catch {
		return null;
	}
	const file = url.pathname.split("/").pop() ?? "";
	if (/\.torrent$/i.test(file)) {
		const name = decoded(file).replace(/\.torrent$/i, "");
		return { kind: "torrent", source: { torrentUrl: one }, name: name || null, isMagnet: false };
	}
	return seriesAt(url);
}

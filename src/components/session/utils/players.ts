import { open } from "@tauri-apps/plugin-dialog";

import type { ExternalPlayerPrefs } from "@/stores/settingsStore.ts";
import type { PlayerKind } from "@/api/Player/index.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

const NAMES: Record<Exclude<PlayerKind, "custom">, string> = { enten: "Enten", vlc: "VLC", mpv: "mpv", "mpc-hc": "MPC", potplayer: "PotPlayer", iina: "IINA" };

/** What a program's file name says it is. */
const FILES: ReadonlyArray<[RegExp, PlayerKind]> = [
	[/^vlc$/i, "vlc"],
	[/^mpv(net)?$/i, "mpv"],
	[/^mpc-(hc|be)(64)?$/i, "mpc-hc"],
	[/^potplayer/i, "potplayer"],
	[/^iina(-cli)?$/i, "iina"],
];

/** What starts inside a macOS app, when it is not named after the app. */
const INSIDE: Partial<Record<PlayerKind, string>> = { iina: "iina-cli", mpv: "mpv" };

/** Where Enten's own player works so far. */
export const WINDOWS = typeof navigator !== "undefined" && navigator.platform.startsWith("Win");

export function playerName(kind: PlayerKind, t: IntlState["t"]): string {
	return kind === "custom" ? t("player.custom") : NAMES[kind];
}

/** Whether it tells Enten where it is while it plays. */
export function tellsPosition(kind: PlayerKind): boolean {
	return kind !== "custom";
}

/**
 * The settings for a program the user chose. One that Enten knows by its name is used as that player.
 *
 * @example
 * ```ts
 * externalFor("D:\\Apps\\vlc\\vlc.exe"); // { kind: "vlc", path: "D:\\Apps\\vlc\\vlc.exe" }
 * ```
 */
export function externalFor(path: string): Pick<ExternalPlayerPrefs, "kind" | "path"> {
	const name = (path.split(/[\\/]/).pop() ?? "").replace(/\.(exe|app)$/i, "");
	const kind = FILES.find(([file]) => file.test(name))?.[1] ?? "custom";
	return { kind, path: /\.app$/i.test(path) ? `${path}/Contents/MacOS/${INSIDE[kind] ?? name}` : path };
}

/** The settings once the user showed Enten this program. It is remembered for its player, also after another one is picked. */
export function withProgram({ paths }: ExternalPlayerPrefs, { kind, path }: ReturnType<typeof externalFor>): Partial<ExternalPlayerPrefs> {
	return { kind, path, paths: { ...paths, [kind]: path } };
}

/** Asks for a program. `null` when nothing was chosen. */
export async function chooseProgram(t: IntlState["t"], title = t("player.choose.title")): Promise<Pick<ExternalPlayerPrefs, "kind" | "path"> | null> {
	const chosen = await open({
		multiple: false,
		title,
		filters: WINDOWS ? [{ name: t("player.choose.programs"), extensions: ["exe"] }] : undefined,
	});
	return typeof chosen === "string" && chosen !== "" ? externalFor(chosen) : null;
}

/** `12:34`, `1:02:03`. */
export function clockText(seconds: number): string {
	const whole = Math.max(0, Math.floor(seconds));
	const two = (part: number): string => String(part).padStart(2, "0");
	const hours = Math.floor(whole / 3600);
	const minutes = Math.floor(whole / 60) % 60;
	return hours > 0 ? `${String(hours)}:${two(minutes)}:${two(whole % 60)}` : `${String(minutes)}:${two(whole % 60)}`;
}

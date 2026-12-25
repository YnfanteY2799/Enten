import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Ink } from "./sprites.ts";

/** His skin and the colour of his things, per palette: its two inks, in a lightness that suits a frog on either base. */
const COATS: Record<EntenPalette, readonly [skin: string, things: string]> = {
	shu: ["#e2492c", "#4a72b8"],
	ai: ["#4f78c4", "#2fa3a8"],
	matcha: ["#86b049", "#c98a4b"],
	sakura: ["#f08fae", "#8a93b5"],
	kinzumi: ["#dba93c", "#4a4742"],
	jazz: ["#c8803e", "#a8443a"],
	"jazz-night": ["#5a7fcb", "#e0a845"],
	tokyo: ["#ef4453", "#4f7cc9"],
	"tokyo-jazz": ["#e8854a", "#6473b8"],
	"tokyo-night": ["#7a86f2", "#38b6cc"],
	"tokyo-jazz-night": ["#3fa9c4", "#e8b84a"],
	frieren: ["#6cc7a8", "#d9b04c"],
	"frieren-night": ["#8b9df0", "#b98ae8"],
	journey: ["#62a6da", "#e08a52"],
	"journey-night": ["#f2a65a", "#4fb3aa"],
	akira: ["#ea2f35", "#3a4a70"],
	"akira-night": ["#ff4668", "#2fcfdc"],
	enten: ["#f0633c", "#2f7f96"],
	magatsumi: ["#cc3352", "#8a63b8"],
	tobimune: ["#f5833a", "#f0b83f"],
	koyoi: ["#48a893", "#e6c545"],
	kuregumo: ["#7698e6", "#f0cb4e"],
	mumei: ["#929ca8", "#e8803a"],
	"mumei-night": ["#5f93ba", "#f08a4c"],
};

const channels = (hex: string): Array<number> => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** `amount` of the way from one colour to the other. */
function mix(from: string, to: string, amount: number): string {
	const target = channels(to);
	return `#${channels(from)
		.map((value, index) =>
			Math.round(value + ((target[index] ?? 0) - value) * amount)
				.toString(16)
				.padStart(2, "0"),
		)
		.join("")}`;
}

/** Every ink in this palette, on a light or a dark page. */
export function inksFor(palette: EntenPalette, dark: boolean): Record<Ink, string> {
	const [coat, thing] = COATS[palette];
	// Lit up a little at night, or he sinks into the page.
	const skin = dark ? mix(coat, "#ffffff", 0.06) : coat;
	const things = dark ? mix(thing, "#ffffff", 0.12) : thing;
	return {
		H: skin,
		I: mix(skin, "#ffffff", 0.34),
		B: mix(skin, "#2a1020", 0.2),
		F: mix(skin, "#ffffff", 0.2),
		O: mix(skin, "#1a0c14", dark ? 0.56 : 0.64),
		L: mix("#fff1da", skin, 0.08),
		E: "#ffffff",
		P: "#1c141c",
		M: mix(skin, "#1a0410", 0.8),
		W: dark ? "#c08d58" : "#a8743f",
		D: dark ? "#8a5c38" : "#74492a",
		G: dark ? "#84b85c" : "#5b8a3a",
		S: dark ? "#f0c05a" : "#d39a2c",
		A: dark ? "#7fb9d6" : "#5f9bb8",
		C: things,
		X: mix(things, "#1a0c14", 0.35),
		T: dark ? "#ec5f85" : "#de4f76",
		N: "var(--muted-foreground)",
		K: dark ? "#4b4956" : "#2b2830",
		V: dark ? "#e9e4da" : "#fffdf8",
		U: dark ? "#9aa1b0" : "#a3a8b4",
		Y: dark ? "#ffdf80" : "#f5b93c",
	};
}

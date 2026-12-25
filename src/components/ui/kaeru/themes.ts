import { DRIFT, WEAR } from "./wardrobe.ts";

import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Rows } from "./casts.ts";
import type { Layer } from "./sprites.ts";

/**
 * How Kaeru takes after a palette, beyond his colours (`inks.ts`) and what turns up in his stories (`casts.ts`, `timers.ts`). Each follows the
 * scene that the sidebar paints for it (`seasonal/utils/themes`).
 */
export type KaeruTheme = {
	wear: ReadonlyArray<Layer>;
	/** It is tied or painted on, so it does not come off his head when he hops. */
	fixed?: boolean;
	/** What drifts around him. */
	drift: (frame: number, seed: number) => Array<Layer>;
	/** The palette in one small picture. He dreams of it. */
	token: Rows;
};

const NOTE = ["..CCCCC", "..C...C", "..C...C", "..C...C", "CCC.CCC", "CCC.CCC"];
const FLOWER = [".TT.TT.", "TTTTTTT", ".TTSTT.", ".TSSST.", "TTTSTTT", "TT.T.TT"];

/** Every palette has a look and an air of its own. */
export const THEMES: Record<EntenPalette, KaeruTheme> = {
	shu: { wear: WEAR.fox, drift: DRIFT.maple, token: ["HHHHHHH", ".H...H.", ".HHHHH.", ".H...H.", ".H...H.", ".H...H."] },
	ai: {
		wear: WEAR.scarf,
		fixed: true,
		drift: DRIFT.dye,
		token: ["K.....K", "KK...KK", ".KKKKK.", "..KVK..", "..K.K..", ".K...K."],
	},
	matcha: { wear: WEAR.sprout, drift: DRIFT.leaves, token: ["..N.N..", ".N.N...", "GGGGGGG", "WWWWWWW", ".WWWWW.", "..DDD.."] },
	sakura: { wear: WEAR.blossom, drift: DRIFT.petals, token: FLOWER },
	kinzumi: { wear: WEAR.eboshi, drift: DRIFT.gold, token: ["..KKK..", ".K..KK.", "K....KK", "K....SS", ".K..S..", "..KK..."] },
	jazz: { wear: WEAR.beret, drift: DRIFT.notes, token: NOTE },
	"jazz-night": {
		wear: WEAR.fedora,
		drift: DRIFT.rain,
		token: ["..KKK..", ".KKUKK.", "KKCCCKK", "KUCECUK", "KKCCCKK", ".KKUKK."],
	},
	tokyo: { wear: WEAR.cap, drift: DRIFT.lights, token: ["...V...", "..VVV..", ".VVVVV.", ".VKKKV.", "VVKKKVV"] },
	"tokyo-jazz": { wear: WEAR.headphones, fixed: true, drift: DRIFT.notes, token: NOTE },
	"tokyo-night": {
		wear: WEAR.headphones,
		fixed: true,
		drift: DRIFT.rain,
		token: ["...C...", ".CCCCC.", "CCCCCCC", "...W...", "...W...", "..WW..."],
	},
	"tokyo-jazz-night": {
		wear: WEAR.fedora,
		drift: DRIFT.lights,
		token: ["S......", ".SS....", "..S..SS", "..S..S.", "..SSSS.", "...SS.."],
	},
	frieren: { wear: WEAR.flowers, drift: DRIFT.lifting, token: ["CC.K.CC", "CCCKCCC", ".CCKCC.", ".CCKCC.", "CC...CC"] },
	"frieren-night": {
		wear: WEAR.moon,
		drift: DRIFT.meteors,
		token: ["...Y...", "...Y...", "YYYYYYY", ".YYYYY.", ".YY.YY.", ".Y...Y."],
	},
	journey: { wear: WEAR.kasa, drift: DRIFT.fluff, token: ["...S...", "..WWW..", ".WWSWW.", "WWWWWWW", "..HHH..", "..HHH.."] },
	"journey-night": {
		wear: WEAR.kasa,
		drift: DRIFT.fireflies,
		token: ["..KKK..", ".YYYYY.", "YYSYSYY", "YYYYYYY", ".YYYYY.", "..KKK.."],
	},
	akira: { wear: WEAR.goggles, drift: DRIFT.streaks, token: [".......", ".HHHVV.", "HHHHVVV", "HHHHVVV", ".HHHVV."] },
	"akira-night": { wear: WEAR.goggles, drift: DRIFT.neon, token: [".......", ".HHHCC.", "HHHHCCC", "HHHHCCC", ".HHHCC."] },
	enten: {
		wear: WEAR.patches,
		fixed: true,
		drift: DRIFT.bubbles,
		token: ["H...HH.", "HH.HHHH", ".HHHEHP", "HH.HHHH", "H...HH."],
	},
	magatsumi: {
		wear: WEAR.spiderLily,
		drift: DRIFT.redPetals,
		token: ["H..H..H", ".H.H.H.", "H.HHH.H", ".HHSHH.", "...G...", "...G..."],
	},
	tobimune: { wear: WEAR.feather, drift: DRIFT.embers, token: [".....KK", "...KKUK", "..KKUK.", ".KKUKK.", ".KUKK..", "S......"] },
	koyoi: { wear: WEAR.lilypad, drift: DRIFT.bubbles, token: ["...T...", ".T.T.T.", ".TTTTT.", "TTTSTTT", ".TTTTT.", "GGGGGGG"] },
	kuregumo: { wear: WEAR.cloud, drift: DRIFT.rain, token: ["...YYY.", "..YYY..", ".YYYYY.", "...YY..", "..YY...", ".Y....."] },
	mumei: { wear: WEAR.hachimaki, drift: DRIFT.embers, token: ["KKKKKK.", "KKKKKK.", "KKKKKK.", "..WW...", "..WW...", "..WW..."] },
	"mumei-night": {
		wear: WEAR.towel,
		drift: DRIFT.steam,
		token: [".N.N.N.", "N.N.N..", ".N.N.N.", "WWWWWWW", "WWWWWWW", ".DDDDD."],
	},
};

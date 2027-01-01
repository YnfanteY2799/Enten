import {
	crow,
	forge,
	frozen,
	goldfish,
	bath,
	bubbles,
	inkCut,
	leafCut,
	lotus,
	polishing,
	souls,
	spiderLily,
	storm,
	wings,
	showFeather,
	showForge,
	showKoi,
	showLily,
	showLotus,
	showSteam,
	showStorm,
} from "./specials/blades.ts";
import { dyeing, enso, fireworks, koiLeap, mending, moonViewing, petalStorm, sneeze, swallow, tea } from "./specials/ink.ts";
import { campfire, dandelion, flowerField, grimoire, lantern, map, noseButterfly, seasons, staff } from "./specials/road.ts";
import { bike, graffiti, neonSign, onigiri, ride, searchlight, umbrella, vending } from "./specials/city.ts";
import { doubleBass, drums, gramophone, groove, karaoke, piano, sax, trumpet } from "./specials/music.ts";
import { FALLS, type Fall } from "./falls.ts";
import { DRIFT, OUTFITS, SLUNG, WEAR } from "./wardrobe.ts";

import type { EntenPalette } from "@/utils/consts/palettes.ts";
import type { Ink, Layer, Outfit } from "./sprites.ts";
import type { BikePaint } from "./bike.ts";
import type { Act } from "./acting.ts";
import type { Rows } from "./casts.ts";

/**
 * How Kaeru takes after a palette, beyond his colours (`inks.ts`) and what turns up in his stories (`casts.ts`, `timers.ts`). Each follows the
 * scene that the sidebar paints for it (`seasonal/utils/themes`).
 */
export type KaeruTheme = {
	wear: ReadonlyArray<Layer>;
	outfit?: Outfit;
	/** What he carries on his back. */
	slung?: ReadonlyArray<Layer>;
	/** It is tied or painted on, so it does not come off his head when he hops. */
	fixed?: boolean;
	/** What drifts around him. */
	drift: (frame: number, seed: number) => Array<Layer>;
	/**
	 * What he only does in this palette: one on a light page and another on a dark one, and no two palettes share any. They keep to his left:
	 * a scene's own things stand on his right.
	 */
	day: Act;
	night: Act;
	/** One more that is only his here, on a light and on a dark page. */
	always?: Act;
	/** He comes on his bike, and it stays parked behind him. */
	bike?: BikePaint;
	/** The lights on his suit. They leave a trail when he hops. */
	lights?: readonly [outer: Ink, inner: Ink];
	/** What brings him down when he is let go high up. */
	fall: Fall;
	/** The palette in one small picture. He dreams of it. */
	token: Rows;
};

const NOTE = ["..CCCCC", "..C...C", "..C...C", "..C...C", "CCC.CCC", "CCC.CCC"];
const FLOWER = [".TT.TT.", "TTTTTTT", ".TTSTT.", ".TSSST.", "TTTSTTT", "TT.T.TT"];

/** Every palette has a look, an air and acts of its own. */
export const THEMES: Record<EntenPalette, KaeruTheme> = {
	shu: {
		wear: WEAR.fox,
		drift: DRIFT.maple,
		day: koiLeap,
		night: fireworks,
		fall: FALLS.kite,
		token: ["HHHHHHH", ".H...H.", ".HHHHH.", ".H...H.", ".H...H.", ".H...H."],
	},
	ai: {
		wear: WEAR.scarf,
		fixed: true,
		drift: DRIFT.dye,
		day: swallow,
		night: dyeing,
		fall: FALLS.cloth,
		token: ["K.....K", "KK...KK", ".KKKKK.", "..KVK..", "..K.K..", ".K...K."],
	},
	matcha: {
		wear: WEAR.sprout,
		drift: DRIFT.leaves,
		day: tea,
		night: moonViewing,
		fall: FALLS.rotor,
		token: ["..N.N..", ".N.N...", "GGGGGGG", "WWWWWWW", ".WWWWW.", "..DDD.."],
	},
	sakura: { wear: WEAR.blossom, drift: DRIFT.petals, day: sneeze, night: petalStorm, fall: FALLS.blossom, token: FLOWER },
	kinzumi: {
		wear: WEAR.eboshi,
		drift: DRIFT.gold,
		day: enso,
		night: mending,
		fall: FALLS.fans,
		token: ["..KKK..", ".K..KK.", "K....KK", "K....SS", ".K..S..", "..KK..."],
	},
	jazz: { wear: WEAR.beret, drift: DRIFT.notes, day: sax, night: piano, fall: FALLS.bunch, token: NOTE },
	"jazz-night": {
		wear: WEAR.fedora,
		drift: DRIFT.rain,
		day: gramophone,
		night: doubleBass,
		fall: FALLS.record,
		token: ["..KKK..", ".KKUKK.", "KKCCCKK", "KUCECUK", "KKCCCKK", ".KKUKK."],
	},
	tokyo: { wear: WEAR.cap, drift: DRIFT.lights, day: onigiri, night: vending, fall: FALLS.bag, token: ["...V...", "..VVV..", ".VVVVV.", ".VKKKV.", "VVKKKVV"] },
	"tokyo-jazz": { wear: WEAR.headphones, fixed: true, drift: DRIFT.notes, day: groove, night: karaoke, fall: FALLS.bass, token: NOTE },
	"tokyo-night": {
		wear: WEAR.headphones,
		fixed: true,
		drift: DRIFT.rain,
		day: umbrella,
		night: neonSign,
		fall: FALLS.umbrella,
		token: ["...C...", ".CCCCC.", "CCCCCCC", "...W...", "...W...", "..WW..."],
	},
	"tokyo-jazz-night": {
		wear: WEAR.fedora,
		drift: DRIFT.lights,
		day: drums,
		night: trumpet,
		fall: FALLS.horn,
		token: ["S......", ".SS....", "..S..SS", "..S..S.", "..SSSS.", "...SS.."],
	},
	frieren: {
		wear: WEAR.meadowHat,
		outfit: OUTFITS.meadowMage,
		slung: SLUNG.bellCrook,
		drift: DRIFT.lifting,
		day: noseButterfly,
		night: flowerField,
		always: seasons,
		fall: FALLS.flowerSpell,
		token: ["CC.K.CC", "CCCKCCC", ".CCKCC.", ".CCKCC.", "CC...CC"],
	},
	"frieren-night": {
		wear: WEAR.moonHat,
		outfit: OUTFITS.moonMage,
		slung: SLUNG.moonCrook,
		drift: DRIFT.meteors,
		day: grimoire,
		night: staff,
		fall: FALLS.moonSpell,
		token: ["...Y...", "...Y...", "YYYYYYY", ".YYYYY.", ".YY.YY.", ".Y...Y."],
	},
	journey: {
		wear: WEAR.kasa,
		drift: DRIFT.fluff,
		day: dandelion,
		night: campfire,
		fall: FALLS.dandelions,
		token: ["...S...", "..WWW..", ".WWSWW.", "WWWWWWW", "..HHH..", "..HHH.."],
	},
	"journey-night": {
		wear: WEAR.kasa,
		drift: DRIFT.fireflies,
		day: map,
		night: lantern,
		fall: FALLS.skyLantern,
		token: ["..KKK..", ".YYYYY.", "YYSYSYY", "YYYYYYY", ".YYYYY.", "..KKK.."],
	},
	akira: {
		wear: WEAR.goggles,
		outfit: OUTFITS.racer,
		fixed: true,
		bike: { main: "C", shade: "X", trim: "S" },
		lights: ["S", "Y"],
		drift: DRIFT.streaks,
		day: bike,
		night: ride,
		fall: FALLS.giantArm,
		token: [".......", ".HHHVV.", "HHHHVVV", "HHHHVVV", ".HHHVV."],
	},
	"akira-night": {
		wear: WEAR.goggles,
		outfit: OUTFITS.neonRacer,
		fixed: true,
		bike: { main: "K", shade: "P", trim: "C" },
		lights: ["C", "T"],
		drift: DRIFT.neon,
		day: graffiti,
		night: searchlight,
		fall: FALLS.machineArm,
		token: [".......", ".HHHCC.", "HHHHCCC", "HHHHCCC", ".HHHCC."],
	},
	enten: {
		wear: WEAR.patches,
		outfit: OUTFITS.koi,
		always: showKoi,
		fixed: true,
		drift: DRIFT.bubbles,
		day: goldfish,
		night: inkCut,
		fall: FALLS.lotusLeaf,
		token: ["H...HH.", "HH.HHHH", ".HHHEHP", "HH.HHHH", "H...HH."],
	},
	magatsumi: {
		wear: WEAR.spiderLily,
		outfit: OUTFITS.lily,
		always: showLily,
		drift: DRIFT.redPetals,
		day: spiderLily,
		night: souls,
		fall: FALLS.mapleLeaf,
		token: ["H..H..H", ".H.H.H.", "H.HHH.H", ".HHSHH.", "...G...", "...G..."],
	},
	tobimune: {
		wear: WEAR.feather,
		outfit: OUTFITS.feather,
		always: showFeather,
		drift: DRIFT.embers,
		day: crow,
		night: wings,
		fall: FALLS.ginkgoLeaf,
		token: [".....KK", "...KKUK", "..KKUK.", ".KKUKK.", ".KUKK..", "S......"],
	},
	koyoi: {
		wear: WEAR.lilypad,
		outfit: OUTFITS.lotus,
		always: showLotus,
		drift: DRIFT.bubbles,
		day: bubbles,
		night: lotus,
		fall: FALLS.lilyPad,
		token: ["...T...", ".T.T.T.", ".TTTTT.", "TTTSTTT", ".TTTTT.", "GGGGGGG"],
	},
	kuregumo: {
		wear: WEAR.cloud,
		outfit: OUTFITS.storm,
		always: showStorm,
		drift: DRIFT.rain,
		day: storm,
		night: frozen,
		fall: FALLS.taroLeaf,
		token: ["...YYY.", "..YYY..", ".YYYYY.", "...YY..", "..YY...", ".Y....."],
	},
	mumei: {
		wear: WEAR.hachimaki,
		outfit: OUTFITS.forge,
		always: showForge,
		drift: DRIFT.embers,
		day: forge,
		night: leafCut,
		fall: FALLS.oakLeaf,
		token: ["KKKKKK.", "KKKKKK.", "KKKKKK.", "..WW...", "..WW...", "..WW..."],
	},
	"mumei-night": {
		wear: WEAR.towel,
		outfit: OUTFITS.steam,
		always: showSteam,
		drift: DRIFT.steam,
		day: polishing,
		night: bath,
		fall: FALLS.bambooLeaf,
		token: [".N.N.N.", "N.N.N..", ".N.N.N.", "WWWWWWW", "WWWWWWW", ".DDDDD."],
	},
};

import { frierenNight } from "./frierenNight.ts";
import { journeyNight } from "./journeyNight.ts";
import { akiraNight } from "./akiraNight.ts";
import { jazzNight } from "./jazzNight.ts";
import { jazz } from "./jazz.ts";
import { kinzumi } from "./kinzumi.ts";
import { frieren } from "./frieren.ts";
import { journey } from "./journey.ts";
import { matcha } from "./matcha.ts";
import { sakura } from "./sakura.ts";
import { akira } from "./akira.ts";
import { shu } from "./shu.ts";
import { ai } from "./ai.ts";
import { enten, koyoi, kuregumo, magatsumi, mumei, mumeiNight, tobimune } from "./blades.ts";

import type { ScenePainter } from "../types.ts";

/** One drawn scene per palette outside the Tokyo family (those live in `scenes.ts`). */
export const THEME_SCENES = {
	ai: ai as ScenePainter,
	shu: shu as ScenePainter,
	jazz: jazz as ScenePainter,
	akira: akira as ScenePainter,
	matcha: matcha as ScenePainter,
	sakura: sakura as ScenePainter,
	kinzumi: kinzumi as ScenePainter,
	frieren: frieren as ScenePainter,
	journey: journey as ScenePainter,
	"jazz-night": jazzNight as ScenePainter,
	"akira-night": akiraNight as ScenePainter,
	"frieren-night": frierenNight as ScenePainter,
	"journey-night": journeyNight as ScenePainter,
	enten: enten as ScenePainter,
	magatsumi: magatsumi as ScenePainter,
	tobimune: tobimune as ScenePainter,
	koyoi: koyoi as ScenePainter,
	kuregumo: kuregumo as ScenePainter,
	mumei: mumei as ScenePainter,
	"mumei-night": mumeiNight as ScenePainter,
};

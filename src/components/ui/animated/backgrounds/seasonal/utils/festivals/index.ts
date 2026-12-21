import { christmas } from "./christmas.ts";
import { halloween } from "./halloween.ts";
import { shogatsu } from "./shogatsu.ts";
import { tanabata } from "./tanabata.ts";

import type { ScenePainter } from "../types.ts";

/** One drawn scene per festival. They follow the same composition rule as the theme scenes (`themes/shared.ts`). */
export const FESTIVAL_SCENES = {
	christmas: christmas as ScenePainter,
	halloween: halloween as ScenePainter,
	shogatsu: shogatsu as ScenePainter,
	tanabata: tanabata as ScenePainter,
};

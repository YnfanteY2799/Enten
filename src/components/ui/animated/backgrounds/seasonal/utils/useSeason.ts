import { getSceneTheme } from "./getSeasonalTheme.ts";
import { useMemo } from "react";

import type { Hemisphere, ScenePreference, SceneTheme } from "./types.ts";
import type { EntenPalette } from "@/utils/consts/palettes.ts";

export default function useSeason(
	date: Date,
	hemisphere: Hemisphere,
	scene: ScenePreference,
	palette?: EntenPalette | string,
): SceneTheme | null {
	const time = date.getTime();
	return useMemo(() => getSceneTheme(scene, new Date(time), hemisphere, palette), [time, hemisphere, scene, palette]);
}

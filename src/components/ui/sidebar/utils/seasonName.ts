import type { CalendarSceneId, SceneTheme } from "../../animated/backgrounds/seasonal/utils/types.ts";
import type { IntlState } from "@/utils/i18n/types.ts";

const CALENDAR_KEYS: Record<CalendarSceneId, string> = {
	halloween: "settings.appearance.festival.halloween",
	christmas: "settings.appearance.festival.christmas",
	shogatsu: "settings.appearance.festival.shogatsu",
	tanabata: "settings.appearance.festival.tanabata",
	winter: "sidebar.season.winter",
	autumn: "sidebar.season.autumn",
	spring: "sidebar.season.spring",
	summer: "sidebar.season.summer",
};

/**
 * The scene's name in the app's language. Festivals and seasons are translated; a palette's scene keeps the palette's own name.
 *
 * @example
 * ```ts
 * seasonName(season, t); // "Navidad"
 * ```
 */
export function seasonName(season: SceneTheme, t: IntlState["t"]): string {
	return season.id in CALENDAR_KEYS ? t(CALENDAR_KEYS[season.id as CalendarSceneId]) : season.label;
}

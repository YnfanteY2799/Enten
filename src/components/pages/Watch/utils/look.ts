import type { SubtitleStyle } from "@/api/Player/index.ts";

/** Fonts that every Windows has. Empty: mpv's own. One that was set by hand is added. */
export const FONTS: ReadonlyArray<string> = ["", "Segoe UI", "Arial", "Verdana", "Tahoma", "Trebuchet MS", "Georgia", "Comic Sans MS", "Consolas"];

export const SIZES = { min: 50, max: 250, step: 10 } as const;
/** Higher than half of the picture is over the faces. */
export const HEIGHTS = { min: 50, max: 100, step: 5 } as const;

export function styleOf({ size, position, font, outline, background, forceStyle }: SubtitleStyle): SubtitleStyle {
	return { size, position, font, outline, background, forceStyle };
}

import { getSeasonalTheme } from "@/components/ui/animated/backgrounds/seasonal/utils/getSeasonalTheme.ts";
import { useEffect, useEffectEvent, useMemo, useState } from "react";

import type { CalendarSceneId, Hemisphere } from "@/components/ui/animated/backgrounds/seasonal/utils/types.ts";
import type { InkPhase, InkSeason, InkSky, InkSkyInput } from "./types.ts";

export type SkyWash = {
	/** Top and bottom of the sky wash, with their alpha baked in. */
	top: string;
	bottom: string;
	/** Soft light around the sun or moon. */
	glow: string;
	/** The disc itself. */
	disc: string;
	/** Star colour. Night only. */
	star: string;
	/** 0 to 1: how many stars are lit in this phase. */
	stars: number;
};

/**
 * Sky colours per phase and per theme.
 *
 * Why two sets: a wash that glows on a dark card turns to mud on the cream one, so the light set is paler, bluer and kinder to dark text.
 */
export const SKY: Record<"dark" | "light", Record<InkPhase, SkyWash>> = {
	dark: {
		dusk: { top: "#6a4c9347", bottom: "#f2905a3d", glow: "#ffb27a", disc: "#ff7a4a", star: "#ffe4d6", stars: 0.3 },
		dawn: { top: "#f2a58a38", bottom: "#8e6aa82e", glow: "#ffc9a0", disc: "#ff9f78", star: "#ffe9ee", stars: 0.2 },
		night: { top: "#0f1b3d8c", bottom: "#1d2f5e55", glow: "#7a8fd6", disc: "#e8ecff", star: "#eef2ff", stars: 1 },
		day: { top: "#bfe0f03d", bottom: "#f3e0b02e", glow: "#fff2c4", disc: "#ffe9a8", star: "#ffffff", stars: 0 },
	},
	light: {
		dawn: { top: "#f6c1a873", bottom: "#c9b3e059", glow: "#ffd2b0", disc: "#f08a62", star: "#7a6aa8", stars: 0.15 },
		night: { top: "#9db0e080", bottom: "#c7d0ee59", glow: "#8fa0d8", disc: "#5b6aa8", star: "#5b6aa8", stars: 0.8 },
		dusk: { top: "#cbb2e073", bottom: "#f7c08d73", glow: "#ffbf8a", disc: "#e86a3c", star: "#6a5a98", stars: 0.2 },
		day: { top: "#d8ecf68c", bottom: "#fbf3d659", glow: "#fff0b8", disc: "#f4c75a", star: "#7a6aa8", stars: 0 },
	},
};

/** A tint that leans on the whole card, so the season shows even when no particle is on screen. */
export const SEASON_TINT: Record<"dark" | "light", Record<InkSeason, string>> = {
	dark: { spring: "#f3a6c04d", summer: "#5fbf9a42", autumn: "#e28a3a4d", winter: "#a9c8e845" },
	light: { spring: "#f3a6c066", summer: "#5fbf9a4d", autumn: "#e28a3a5c", winter: "#a9c8e866" },
};

export type ParticleKind = "petal" | "leaf" | "snow" | "firefly" | "glint";

/** Which particle belongs to which season and hour, and how many. Few on purpose: every one is a moving layer. */
export function particlePlan(season: InkSeason, phase: InkPhase): { kind: ParticleKind; count: number } {
	if (season === "spring") return { kind: "petal", count: phase === "night" ? 6 : 11 };
	if (season === "autumn") return { kind: "leaf", count: phase === "night" ? 6 : 9 };
	if (season === "winter") return { kind: "snow", count: phase === "night" ? 20 : 16 };
	if (phase === "dusk") return { kind: "firefly", count: 8 };
	if (phase === "night") return { kind: "firefly", count: 12 };
	return { kind: "glint", count: phase === "dawn" ? 6 : 10 };
}

export const PARTICLE_COLORS: Record<"dark" | "light", Record<ParticleKind, ReadonlyArray<string>>> = {
	dark: {
		leaf: ["#d9573a", "#e8962f", "#dcb446", "#b8602f"],
		petal: ["#f7b6cb", "#fbd0dc", "#f29ab6"],
		firefly: ["#d8f56a", "#f2f58a"],
		glint: ["#ffffff", "#fff4cf"],
		snow: ["#ffffff", "#eaf3ff"],
	},
	light: {
		leaf: ["#c4452a", "#d9801f", "#c9a02e", "#a5532a"],
		petal: ["#ee8fb0", "#f4a9c2", "#e57ba0"],
		firefly: ["#9fc02a", "#b8c93a"],
		glint: ["#f7d77a", "#ffffff"],
		snow: ["#9db8d8", "#b4c9e2"],
	},
};

/** Ripple count and lazy period per season. Winter water barely moves. */
export const RIPPLE_PLAN: Record<InkSeason, { count: number; period: number }> = {
	spring: { count: 3, period: 8 },
	summer: { count: 4, period: 6.5 },
	autumn: { count: 3, period: 8.5 },
	winter: { count: 2, period: 11 },
};

/** Dominican Republic sits near 19° N. The south flips the sign so the seasons and day length invert together. */
const LATITUDE_DEG = 19;

const AXIAL_TILT_DEG = 23.44;

export type SunTimes = { sunrise: number; sunset: number };

const RAD = Math.PI / 180;

/**
 * Day of the year, 1 to 366, in the date's local calendar.
 */
export function dayOfYear(date: Date): number {
	const start = new Date(date.getFullYear(), 0, 0);
	return Math.floor((date.getTime() - start.getTime()) / 86_400_000);
}

/**
 * Local sunrise and sunset as decimal hours.
 *
 * Why an approximation: the scene only needs the right mood, not an almanac. It assumes solar noon at 12:00 on the wall clock.
 * Santo Domingo is about 40 minutes off that, and nobody notices a dawn that is 40 minutes early.
 */
export function sunTimes(date: Date, hemisphere: Hemisphere): SunTimes {
	const latitude = (hemisphere === "south" ? -LATITUDE_DEG : LATITUDE_DEG) * RAD;
	const declination = AXIAL_TILT_DEG * RAD * Math.sin(((2 * Math.PI) / 365) * (284 + dayOfYear(date)));
	const cosHourAngle = Math.min(1, Math.max(-1, -Math.tan(latitude) * Math.tan(declination)));
	const halfDay = (Math.acos(cosHourAngle) * 12) / Math.PI;
	return { sunrise: 12 - halfDay, sunset: 12 + halfDay };
}

/** Festival scenes of the seasonal background, folded into the season they fall in up north. */
const FESTIVAL_SEASON: Record<CalendarSceneId, InkSeason> = {
	halloween: "autumn",
	christmas: "winter",
	shogatsu: "winter",
	tanabata: "summer",
	spring: "spring",
	summer: "summer",
	autumn: "autumn",
	winter: "winter",
};

const FLIPPED: Record<InkSeason, InkSeason> = { spring: "autumn", summer: "winter", autumn: "spring", winter: "summer" };

/**
 * The season Enten's seasonal background shows for this date, so the hero and the background never disagree.
 * Trap: `getSeasonalTheme` names festivals by the calendar, not the hemisphere (Christmas is a festival in Sydney too), so a festival flips down south.
 */
export function seasonFor(date: Date, hemisphere: Hemisphere): InkSeason {
	const id = getSeasonalTheme(date, hemisphere).id as CalendarSceneId;
	const season = FESTIVAL_SEASON[id];
	return id !== season && hemisphere === "south" ? FLIPPED[season] : season;
}

/**
 * Dawn and dusk are windows around the sun's edge, not points, so the colours get time to turn.
 */
export function phaseFor(hour: number, { sunrise, sunset }: SunTimes): InkPhase {
	if (hour >= sunrise - 0.9 && hour < sunrise + 0.9) return "dawn";
	if (hour >= sunrise + 0.9 && hour < sunset - 1.4) return "day";
	if (hour >= sunset - 1.4 && hour < sunset + 0.8) return "dusk";
	return "night";
}

/** An hour that lands inside the asked phase. Used when a preview pins the phase but not the hour. */
export function representativeHour(phase: InkPhase, { sunrise, sunset }: SunTimes): number {
	if (phase === "dawn") return sunrise + 0.1;
	if (phase === "day") return (sunrise + sunset) / 2;
	if (phase === "dusk") return sunset - 0.4;
	const nightLength = 24 - (sunset - sunrise);
	return (sunset + nightLength / 2) % 24;
}

function arcFraction(hour: number, from: number, length: number): number {
	const elapsed = (((hour - from) % 24) + 24) % 24;
	return Math.min(1, Math.max(0, elapsed / length));
}

/**
 * Resolve the sky for a date, with optional pins for previews and tests.
 *
 * Trap: `time` wins over `hour`, and `hour` wins over the clock. A pinned `time` with no `hour` lands in the middle of that phase.
 */
export function resolveSky({ date = new Date(), hour, time = "auto", season = "auto", hemisphere = "north" }: InkSkyInput): InkSky {
	const times = sunTimes(date, hemisphere);
	const clockHour = hour ?? date.getHours() + date.getMinutes() / 60;
	const phase = time === "auto" ? phaseFor(clockHour, times) : time;
	const resolvedHour = time === "auto" ? clockHour : (hour ?? representativeHour(time, times));
	const dayLength = times.sunset - times.sunrise;
	const sun = phase === "night" ? null : arcFraction(resolvedHour, times.sunrise, dayLength);
	const moon = phase === "night" ? arcFraction(resolvedHour, times.sunset, 24 - dayLength) : null;
	return { phase, season: season === "auto" ? seasonFor(date, hemisphere) : season, hour: resolvedHour, sun, moon };
}

const CLOCK_MS = 60_000;

/**
 * The sky for right now, re-checked once a minute.
 *
 * Why a minute: the sun crawls and the phase changes a few times a day, so a faster tick only re-renders for nothing.
 * Trap: when a preview pins the date, hour or time there is no clock to follow, so the interval never starts.
 *
 * @example
 * ```tsx
 * const sky = useInkSky({ hemisphere: "north" });
 * ```
 */
export function useInkSky({ date, hour, time, season, hemisphere }: InkSkyInput): InkSky {
	// State
	const [now, setNow] = useState<number>(() => Date.now());

	// Constants
	const live = date === undefined && hour === undefined && (time ?? "auto") === "auto";

	// Memoized Constants
	const sky = useMemo(() => resolveSky({ date: date ?? new Date(now), hour, time, season, hemisphere }), [now, date, hour, time, season, hemisphere]);

	// Dependant Hooks
	const refresh = useEffectEvent((): void => setNow(Date.now()));

	// Effects
	useEffect(() => {
		if (!live) return;
		const id = window.setInterval(refresh, CLOCK_MS);
		return () => window.clearInterval(id);
	}, [live]);

	return sky;
}

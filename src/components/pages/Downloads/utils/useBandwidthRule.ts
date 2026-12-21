import { scheduleWindow, type ScheduleWindow } from "@/utils/functions/schedule.ts";
import { useSettingsSlice, type BandwidthPrefs } from "@/stores/settingsStore.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useEffect, useEffectEvent, useState } from "react";

type BandwidthOverride = NonNullable<BandwidthPrefs["override"]>;

export type BandwidthRule = {
	ready: boolean;
	/** The weekly schedule is switched on. */
	enabled: boolean;
	/** What the schedule says now, and until when. */
	window: ScheduleWindow;
	/** "Ignore the schedule for a while", if that is running. */
	override: BandwidthOverride | null;
	startOverride: (kind: BandwidthOverride["kind"]) => void;
	clearOverride: () => void;
	setEnabled: (enabled: boolean) => void;
};

const HOUR_MS = 60 * 60 * 1000;

function readOverride(raw: unknown, now: number): BandwidthOverride | null {
	if (!raw || typeof raw !== "object") return null;
	const { kind, until } = raw as { kind?: unknown; until?: unknown };
	if ((kind !== "hour" && kind !== "tomorrow") || typeof until !== "number" || !Number.isFinite(until)) return null;
	return until > now ? { kind, until } : null;
}

function tomorrowSixAm(): number {
	const next = new Date();
	next.setDate(next.getDate() + 1);
	return next.setHours(6, 0, 0, 0);
}

/**
 * The bandwidth schedule as the hero shows it: the rule in force, its end, and the quick override.
 *
 * Trap: the engine does not read `bandwidth.*` yet (F29). The week is the placeholder from `sessionStore`, the same one the sidebar shows,
 * so the two agree, but neither slows a download.
 *
 * @example
 * ```ts
 * const rule = useBandwidthRule();
 * rule.startOverride("hour");
 * ```
 */
export default function useBandwidthRule(): BandwidthRule {
	// State
	const [now, setNow] = useState<number>(() => Date.now());

	// Hooks
	const cells = useSessionStore((state) => state.schedule);
	const { value: bandwidth, ready, patch } = useSettingsSlice("bandwidth");

	// Constants
	const override = readOverride(bandwidth.override, now);
	const window_ = scheduleWindow(cells, new Date(now));
	const nextChange = override?.until ?? window_.until?.getTime() ?? null;

	// Functions
	function startOverride(kind: BandwidthOverride["kind"]): void {
		setNow(Date.now());
		patch({ override: { kind, until: kind === "hour" ? Date.now() + HOUR_MS : tomorrowSixAm() } });
	}

	function clearOverride(): void {
		setNow(Date.now());
		patch({ override: null });
	}

	const onChangeDue = useEffectEvent((): void => {
		setNow(Date.now());
		if (override !== null && override.until <= Date.now()) patch({ override: null });
	});

	// Effects
	useEffect(() => {
		if (nextChange === null) return;
		const id = window.setTimeout(onChangeDue, Math.max(0, nextChange - Date.now()) + 50);
		return (): void => window.clearTimeout(id);
	}, [nextChange]);

	return {
		ready,
		enabled: bandwidth.scheduleEnabled !== false,
		window: window_,
		override,
		startOverride,
		clearOverride,
		setEnabled: (scheduleEnabled): void => patch({ scheduleEnabled }),
	};
}

import { scheduleNow, type ScheduleNow } from "@/utils/functions/schedule.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { useEffect, useState } from "react";

const TICK_MS = 30_000;

/** The bandwidth schedule's state for the current half-hour, re-checked every 30 seconds. */
export default function useScheduleNow(): ScheduleNow {
	// State
	const [now, setNow] = useState<Date>(() => new Date());

	// Hooks
	const cells = useSessionStore((state) => state.schedule);

	// Functions
	function tick(): () => void {
		const id = setInterval((): void => setNow(new Date()), TICK_MS);
		return (): void => clearInterval(id);
	}

	// Effects
	useEffect(tick, []);

	return scheduleNow(cells, now);
}

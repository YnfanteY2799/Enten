import { usePlayerStore, type Sleep } from "@/stores/playerStore.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { PanelTitle } from "../WatchPanel.tsx";
import { useState, type ReactNode } from "react";
import { RING } from "../RoundButton.tsx";

const MINUTES = [15, 30, 60] as const;

type Choice = (typeof MINUTES)[number] | "off" | "episode";

/**
 * *Stop by itself*: after this episode, or in some minutes. For whoever falls asleep.
 *
 * @example
 * ```tsx
 * <SleepRow episodes />
 * ```
 */
export default function SleepRow({ episodes }: { /** It has episodes that follow. */ episodes: boolean }): ReactNode {
	// State
	const [minutes, setMinutes] = useState<Choice | null>(null);

	// Hooks
	const { t, locale } = useIntl();
	const sleep = usePlayerStore((store) => store.sleep);

	// Constants
	const now: Choice | null = sleep === null ? "off" : sleep === "episode" ? sleep : minutes;
	const at = typeof sleep === "number" ? new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(sleep) : null;

	// Functions
	function pick(choice: Choice): void {
		const next: Sleep = choice === "off" ? null : choice === "episode" ? choice : Date.now() + choice * 60_000;
		setMinutes(choice);
		usePlayerStore.setState({ sleep: next });
	}

	function option(choice: Choice, label: string): ReactNode {
		return (
			<button
				key={choice}
				type="button"
				aria-pressed={now === choice}
				onClick={(): void => pick(choice)}
				className={cn(
					RING,
					"h-9 rounded-full whitespace-nowrap",
					now === choice ? "bg-white font-semibold text-black" : "hover:bg-white/10",
					choice === "episode" && "col-span-2",
				)}
			>
				{label}
			</button>
		);
	}

	return (
		<>
			<PanelTitle>{t("watch.sleep")}</PanelTitle>
			<fieldset className="m-0 grid grid-cols-4 gap-1 border-0 p-0">
				<legend className="sr-only">{t("watch.sleep")}</legend>
				{option("off", t("watch.sleep.off"))}
				{MINUTES.map((one) => option(one, t("watch.sleep.minutes", { n: one })))}
				{episodes && option("episode", t("watch.sleep.episode"))}
			</fieldset>
			<p role="status" className="mt-2 mb-0 text-[12.5px] text-pretty text-white/70">
				{at ? t("watch.sleep.at", { at }) : t(sleep === "episode" ? "watch.sleep.episode.hint" : "watch.sleep.hint")}
			</p>
		</>
	);
}

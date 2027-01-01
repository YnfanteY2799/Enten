import { saveSliceNow, useSettingsSlice, type RecommendationsPrefs } from "@/stores/settingsStore.ts";
import Switch from "@/components/ui/animated/form/switch/index.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { CaretDownIcon } from "@phosphor-icons/react";
import { cn } from "@/utils/functions/helpers.ts";
import { useId, useState, type ReactNode } from "react";
import ShelfTitle from "./ShelfTitle.tsx";

import type { ForYouPage } from "../utils/useForYou.ts";
import type { ForYou, PickWeights } from "@/api/ForYou/index.ts";
import type { Mode } from "@/types/common.ts";

const WEIGHTS: ReadonlyArray<keyof PickWeights> = ["after", "liked", "genres", "maker", "here", "planned", "week"];

type HowMadeProps = { mode: Mode; page: ForYou } & Pick<ForYouPage, "restore" | "refresh">;

/**
 * *How picks are made*: in plain words, with the weights for who asks, whether scores count, and the way back for what was not for the user.
 *
 * @example
 * ```tsx
 * <HowMade mode="anime" page={page} restore={restore} refresh={refresh} />
 * ```
 */
export default function HowMade({ mode, page, restore, refresh }: HowMadeProps): ReactNode {
	// State
	const [isOpen, setIsOpen] = useState<boolean>(false);
	const [isSure, setIsSure] = useState<boolean>(false);

	// Hooks
	const { t, intl } = useIntl();
	const weightsId = useId();
	const { value: prefs } = useSettingsSlice("recommendations");
	const { main } = useSettingsSlice("trackers").value;

	// Constants
	const { weights, dismissed } = page;
	const pill = "h-9 rounded-full px-4 text-[13.5px]";

	// Functions
	async function save(next: Partial<RecommendationsPrefs>): Promise<void> {
		await saveSliceNow("recommendations", next);
		await refresh();
	}

	return (
		<section data-how aria-labelledby="foryou-how" className="max-w-3xl">
			<ShelfTitle id="foryou-how" mark="仕">
				{t("foryou.how")}
			</ShelfTitle>
			<p className="mt-3 text-[14.5px] leading-relaxed text-pretty text-muted-foreground">{t("foryou.how.body", { mode })}</p>
			<p className="mt-2 text-[14.5px] leading-relaxed text-pretty text-muted-foreground">
				{t(main === "anilist" ? "foryou.how.anilist" : "foryou.how.nobody")}
			</p>
			<button
				type="button"
				aria-expanded={isOpen}
				aria-controls={weightsId}
				onClick={(): void => setIsOpen(!isOpen)}
				className={cn(FOCUS_RING, "mt-3 inline-flex h-8 items-center gap-1.5 rounded-full pr-3 text-[13.5px] font-semibold")}
			>
				<CaretDownIcon aria-hidden weight="bold" className={cn("size-3.5 transition-transform motion-reduce:transition-none", isOpen && "rotate-180")} />
				{t(isOpen ? "foryou.weights.hide" : "foryou.weights.show")}
			</button>
			<div id={weightsId} hidden={!isOpen}>
				<p className="mt-1 text-[13.5px] text-muted-foreground">{t("foryou.weights.about")}</p>
				<dl className="m-0 mt-2 max-w-md divide-y divide-border/50 text-[14px]">
					{WEIGHTS.map((name) => (
						<div key={name} className="flex items-baseline justify-between gap-4 py-1.5">
							<dt>{t(`foryou.weight.${name}`, { mode })}</dt>
							<dd className="m-0 font-semibold tabular-nums">{intl.formatNumber(weights[name])}</dd>
						</div>
					))}
				</dl>
			</div>
			<div className="mt-5 flex flex-col gap-4">
				<Switch
					size="sm"
					checked={prefs.useScores}
					label={t("foryou.scores")}
					description={t("foryou.scores.about")}
					onCheckedChange={(useScores): void => void save({ useScores })}
				/>
				<Switch
					size="sm"
					checked={prefs.enabled}
					label={t("foryou.on")}
					description={t("foryou.on.about")}
					onCheckedChange={(enabled): void => void save({ enabled })}
				/>
			</div>
			{dismissed > 0 && (
				<div className="mt-5 flex flex-wrap items-center gap-2" aria-live="polite">
					{isSure ? (
						<>
							<p className="mr-1 text-[14px]">{t("foryou.reset.sure", { count: dismissed })}</p>
							<Button
								type="button"
								className={pill}
								onClick={(): void => {
									setIsSure(false);
									restore();
								}}
							>
								{t("foryou.reset.yes")}
							</Button>
							<Button type="button" variant="ghost" onClick={(): void => setIsSure(false)} className={pill}>
								{t("foryou.reset.no")}
							</Button>
						</>
					) : (
						<Button type="button" variant="outline" onClick={(): void => setIsSure(true)} className={pill}>
							{t("foryou.reset", { count: dismissed })}
						</Button>
					)}
				</div>
			)}
		</section>
	);
}

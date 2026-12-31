import { BroadcastIcon, FolderSimpleIcon, ListStarIcon, SparkleIcon } from "@phosphor-icons/react";
import { TRACKER_NAMES, TRACKERS, type MainTracker } from "@/utils/consts/trackers.ts";
import useMainTracker from "@/utils/hooks/useMainTracker.ts";
import FormError from "@/components/ui/FormError.tsx";
import { ipcMessage } from "@/utils/functions/helpers.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ChoiceCard from "./ChoiceCard.tsx";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

const LOOKS: Readonly<Record<MainTracker, { icon: Icon; mark: string }>> = {
	anilist: { icon: BroadcastIcon, mark: "報" },
	mal: { icon: ListStarIcon, mark: "録" },
	kitsu: { icon: SparkleIcon, mark: "狐" },
	local: { icon: FolderSimpleIcon, mark: "家" },
};

/**
 * Who tells Enten about series, on the *Sources* step of Setup. AniList is picked at first. One that this version cannot ask is not to be
 * picked, and says so.
 *
 * @example
 * ```tsx
 * <TrackerChoice />
 * ```
 */
export default function TrackerChoice(): ReactNode {
	// Hooks
	const t = useT();
	const { main, can, pick, error } = useMainTracker();

	return (
		<section aria-labelledby="setup-trackers" className="mt-3 flex flex-col gap-3">
			<div>
				<h3 id="setup-trackers" className="font-heading text-[18px] font-bold tracking-[-0.02em]">
					{t("setup.trackers.title")}
				</h3>
				<p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{t("setup.trackers.body")}</p>
			</div>
			<fieldset className="m-0 grid grid-cols-2 gap-2.5 border-0 p-0">
				<legend className="sr-only">{t("setup.trackers.title")}</legend>
				{TRACKERS.map((id) => (
					<ChoiceCard
						key={id}
						size="sm"
						value={id}
						disabled={!can(id)}
						icon={LOOKS[id].icon}
						mark={LOOKS[id].mark}
						selected={main === id}
						name="setup-main-tracker"
						title={id === "local" ? t("trackers.local") : TRACKER_NAMES[id]}
						body={t(id === "mal" && !can(id) ? "setup.trackers.malOff" : `setup.trackers.${id}`)}
						onPick={(): void => pick(id)}
					/>
				))}
			</fieldset>
			<FormError>{error ? t("trackers.failed", { error: ipcMessage(error, t("undo.failed")) }) : null}</FormError>
		</section>
	);
}

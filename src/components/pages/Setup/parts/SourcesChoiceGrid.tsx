import { FloppyDiskIcon, GlobeHemisphereEastIcon, LinkSimpleIcon, SkipForwardIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import ChoiceCard from "./ChoiceCard.tsx";

import type { SetupSourcesChoice } from "@/components/pages/Setup/utils/setup.ts";
import type { ReactNode } from "react";

type ChoiceOption = { mark: string; bodyKey: string; titleKey: string; value: SetupSourcesChoice; Icon: typeof GlobeHemisphereEastIcon };
type SourcesChoiceGridProps = { choice: SetupSourcesChoice; onPick: (next: SetupSourcesChoice) => void };

const CHOICES: ReadonlyArray<ChoiceOption> = [
	{ value: "repo", mark: "庫", titleKey: "setup.sources.repo", bodyKey: "setup.sources.repoBody", Icon: GlobeHemisphereEastIcon },
	{ value: "feed", mark: "線", titleKey: "setup.sources.feed", bodyKey: "setup.sources.feedBody", Icon: LinkSimpleIcon },
	{ value: "mihon", mark: "移", titleKey: "setup.sources.mihon", bodyKey: "setup.sources.mihonBody", Icon: FloppyDiskIcon },
	{ value: "skip", mark: "後", titleKey: "setup.sources.skip", bodyKey: "setup.sources.skipBody", Icon: SkipForwardIcon },
];

/**
 * Radio grid for Setup sources: repo, feed, Mihon, or skip.
 */
export default function SourcesChoiceGrid({ choice, onPick }: SourcesChoiceGridProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<fieldset className="m-0 grid grid-cols-2 gap-2.5 border-0 p-0">
			<legend className="sr-only">{t("setup.sources.title")}</legend>
			{CHOICES.map((option) => (
				<ChoiceCard
					key={option.value}
					size="sm"
					mark={option.mark}
					icon={option.Icon}
					value={option.value}
					name="setup-sources-choice"
					body={t(option.bodyKey)}
					title={t(option.titleKey)}
					selected={choice === option.value}
					onPick={(): void => onPick(option.value)}
				/>
			))}
		</fieldset>
	);
}

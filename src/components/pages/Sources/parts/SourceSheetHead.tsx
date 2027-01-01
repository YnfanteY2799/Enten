import { Description, Header, Title } from "@/components/ui/animated/overlay/dialog/index.tsx";
import { sourceMonogram } from "@/utils/functions/helpers.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { languageName, sourceTone } from "../utils/index.ts";
import SourceMonogram from "./SourceMonogram.tsx";

import type { Source } from "@/api/Sources/index.ts";
import type { ReactNode } from "react";

const TYPE_LABEL: Record<Source["type"], string> = { rss: "RSS", torznab: "Torznab", json: "JSON", html: "HTML", wasm: "WASM" };

const MODE_LABEL: Record<Source["mode"], string> = { anime: "Anime", manga: "Manga", both: "Both" };

function Chip({ children }: { children: ReactNode }): ReactNode {
	return (
		<span className="inline-flex h-7 items-center rounded-full bg-foreground/5 px-3 text-[12px] font-medium text-foreground/70 ring-1 ring-border/55">
			{children}
		</span>
	);
}

/**
 * The top of a source's sheet: its seal, its name, and what it is in a few chips.
 *
 * @example
 * ```tsx
 * <SourceSheetHead source={source} />
 * ```
 */
export default function SourceSheetHead({ source }: { source: Source }): ReactNode {
	// Hooks
	const t = useT();
	const { locale } = useIntl();

	// Constants
	/** The source's own language (its manifest), not the *Language* preference of the sheet. */
	const lang = source.lang ? (languageName(source.lang, locale) ?? t("sources.lang.multi")) : null;

	return (
		<Header className="gap-4 pb-5">
			<div className="flex min-w-0 items-center gap-3.5 pe-8">
				<SourceMonogram label={sourceMonogram(source.name)} tone={sourceTone(source)} size="lg" />
				<div className="flex min-w-0 flex-1 flex-col justify-center gap-2.5">
					<Title className="font-heading text-[24px] leading-none font-bold tracking-tight">{source.name}</Title>
					<Description className="sr-only">
						{TYPE_LABEL[source.type]} · {MODE_LABEL[source.mode]}
						{source.repoUrl ? ` · ${source.repoUrl}` : ""}
					</Description>
					<div className="flex flex-wrap gap-1.5">
						<Chip>{TYPE_LABEL[source.type]}</Chip>
						{lang && <Chip>{lang}</Chip>}
						<Chip>{MODE_LABEL[source.mode]}</Chip>
						{source.version && <Chip>v{source.version}</Chip>}
						{source.nsfw && <Chip>18+</Chip>}
						{source.unsigned && <Chip>{t("setup.sources.unsigned")}</Chip>}
					</div>
				</div>
			</div>
		</Header>
	);
}

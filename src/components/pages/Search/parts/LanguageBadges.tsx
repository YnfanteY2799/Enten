import { useMemo, type ReactNode } from "react";
import { ClosedCaptioningIcon, SpeakerHighIcon, TranslateIcon } from "@phosphor-icons/react";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReleaseLanguages } from "@/api/Parse/index.ts";

type LanguageBadgesProps = { languages: ReleaseLanguages | undefined };

/** At most this many codes per badge; the rest go to `+N`, with every name in the tooltip. */
const SHOWN = 3;

/** Short code on the badge: `es-419` reads `ES-LA`, the way release names write it. */
function short(code: string): string {
	return code === "es-419" ? "ES-LA" : code.toUpperCase();
}

type BadgeProps = {
	icon: ReactNode;
	codes: ReadonlyArray<string>;
	flag: string | null;
	label: string;
	names: (codes: ReadonlyArray<string>) => string;
	strong?: boolean;
};

function Badge({ icon, codes, flag, label, names, strong = false }: BadgeProps): ReactNode {
	if (codes.length === 0 && flag === null) return null;
	const shown = codes.slice(0, SHOWN).map(short).join(" ");
	const more = codes.length - SHOWN;
	const title = [label, codes.length > 0 ? names(codes) : null, flag].filter(Boolean).join(" · ");
	return (
		<span
			title={title}
			className={cn(
				"inline-flex items-center gap-1 rounded-md px-1.5 text-[11.5px] font-medium tracking-wide",
				strong ? "bg-primary/10 text-primary" : "bg-foreground/[0.05] text-foreground/80",
			)}
		>
			{icon}
			<span className="sr-only">{label}:</span>
			{shown || flag}
			{more > 0 && <span className="text-muted-foreground">+{more}</span>}
		</span>
	);
}

/**
 * What a release says about its languages: audio (speaker), subtitles (captions), and codes it names without saying which.
 * Dubs are the strong badge: a dub is the rarer, sought thing.
 *
 * @example
 * ```tsx
 * <LanguageBadges languages={parsed?.languages} />
 * ```
 */
export default function LanguageBadges({ languages }: LanguageBadgesProps): ReactNode {
	// Hooks
	const t = useT();
	const { locale } = useIntl();

	// Memoized Constants
	const display = useMemo(() => new Intl.DisplayNames([locale], { type: "language" }), [locale]);

	if (!languages) return null;

	// Constants
	const names = (codes: ReadonlyArray<string>): string => codes.map((code) => display.of(code) ?? code).join(", ");
	const audio = languages.audio ?? [];
	const subs = languages.subs ?? [];
	const unspecified = languages.unspecified ?? [];
	const audioFlag = languages.multiAudio ? t("search.lang.multiAudio") : languages.dualAudio ? t("search.lang.dualAudio") : null;
	const icon = "size-3 shrink-0";

	return (
		<>
			<Badge
				icon={<SpeakerHighIcon aria-hidden weight="bold" className={icon} />}
				codes={audio}
				flag={audioFlag}
				label={t("search.lang.audio")}
				names={names}
				strong={audio.some((code) => code !== "ja") || audioFlag !== null}
			/>
			<Badge
				icon={<ClosedCaptioningIcon aria-hidden weight="bold" className={icon} />}
				codes={subs}
				flag={languages.multiSubs ? t("search.lang.multiSubs") : null}
				label={t("search.lang.subs")}
				names={names}
			/>
			<Badge
				icon={<TranslateIcon aria-hidden weight="bold" className={icon} />}
				codes={unspecified}
				flag={null}
				label={t("search.lang.unspecified")}
				names={names}
			/>
		</>
	);
}

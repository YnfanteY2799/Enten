import { SETUP_SCREENS_DEFAULTS, SETUP_WATCHING_DEFAULTS, readSetupDraft, type SetupDraft } from "@/components/pages/Setup/utils/setup.ts";
import SetupStepHeader from "@/components/pages/Setup/parts/SetupStepHeader.tsx";
import { readMode, readUiPrefs } from "@/utils/uiPrefs.ts";
import { PALETTE_LABELS, type EntenPalette } from "@/utils/consts/palettes.ts";
import { useIntl, useT } from "@/utils/i18n/IntlProvider.tsx";
import { CaretRightIcon } from "@phosphor-icons/react";
import { FOCUS_RING } from "@/utils/consts/classes.ts";
import { cn } from "@/utils/functions/helpers.ts";
import { useMemo, type ReactNode } from "react";

import type { MessageValues } from "@/utils/i18n/types.ts";

type SummaryRow = { step: number; label: string; value: string };
type Translate = (id: string, values?: MessageValues) => string;
/** Jump back to a prior step to edit (keeps the draft). */
type ReadyStepProps = { onJump: (step: number) => void };

function truncatePath(path: string, max = 36): string {
	const trimmed = path.trim();
	if (trimmed.length <= max) return trimmed;
	return `…${trimmed.slice(-(max - 1))}`;
}

function paletteLabel(palette: EntenPalette | undefined, locale: string): string {
	if (!palette) return "—";
	const labels = PALETTE_LABELS[palette];
	return locale.startsWith("es") ? labels.en : `${labels.en} · ${labels.ja}`;
}

function buildRows(draft: SetupDraft, locale: string, t: Translate): Array<SummaryRow> {
	const prefs = readUiPrefs();
	const mode = readMode();
	const folders = draft.folders ?? draft.folderDefaults;
	const look = draft.look ?? {
		base: prefs.base ?? "system",
		palette: (prefs.palette ?? "shu") as EntenPalette,
		oled: Boolean(prefs.oled),
	};
	const lockMethod = draft.lockMethod ?? "none";
	const sourcesChoice = draft.sourcesChoice ?? "skip";
	const watching = draft.watching ?? SETUP_WATCHING_DEFAULTS;
	const screens = draft.screens ?? SETUP_SCREENS_DEFAULTS;

	const sourcesValue = ((): string => {
		switch (sourcesChoice) {
			case "repo":
				return draft.sourcesSummary?.startsWith("repo:")
					? t("setup.ready.sources.repoNamed", { name: draft.sourcesSummary.slice(5) })
					: t("setup.ready.sources.repo");
			case "feed":
				return t("setup.ready.sources.feed");
			case "mihon":
				return t("setup.ready.sources.mihon");
			default:
				return t("setup.ready.sources.skip");
		}
	})();

	const watchingBits: Array<string> = [
		watching.streamWhileDownloading ? t("setup.ready.watching.streamOn") : t("setup.ready.watching.streamOff"),
		t(`setup.watching.streamSafety.${watching.streamSafety}`),
		watching.scanEnabled ? t("setup.ready.watching.scanOn") : t("setup.ready.watching.scanOff"),
		watching.partyEnabled
			? t("setup.ready.watching.partyOn", { network: t(`setup.watching.network.${watching.partyNetwork}`) })
			: t("setup.ready.watching.partyOff"),
	];

	return [
		{ step: 0, label: t("setup.ready.lang"), value: locale === "es" ? "Español" : "English" },
		{ step: 1, label: t("setup.ready.mode"), value: mode === "manga" ? t("setup.mode.manga") : t("setup.mode.anime") },
		{
			step: 2,
			label: t("setup.ready.folders"),
			value: folders
				? t("setup.ready.foldersValue", {
						anime: truncatePath(folders.anime || "—"),
						manga: truncatePath(folders.manga || "—"),
					})
				: "—",
		},
		{
			step: 3,
			label: t("setup.ready.look"),
			value: t("setup.ready.lookValue", {
				base: t(`setup.look.base.${look.base}`),
				palette: paletteLabel(look.palette, locale),
				oled: look.oled ? t("setup.ready.oledOn") : t("setup.ready.oledOff"),
			}),
		},
		{ step: 4, label: t("setup.ready.lock"), value: lockMethod === "pin" ? t("setup.ready.lockPin") : t("setup.ready.lockNone") },
		{ step: 5, label: t("setup.ready.sources"), value: sourcesValue },
		{ step: 6, label: t("setup.ready.watching"), value: watchingBits.join(" · ") },
		{
			step: 7,
			label: t("setup.ready.screens"),
			value: t("setup.ready.screensValue", {
				blur: t(`setup.screens.blur.${screens.blurLevel}`),
				library: t(`setup.screens.library.${screens.libraryView}`),
				card: t(`library.card.${screens.cardStyle}`),
				following: t(`setup.screens.following.${screens.followingView}`),
				sync: screens.syncAniList ? t("setup.ready.syncOn") : t("setup.ready.syncOff"),
			}),
		},
	];
}

/**
 * Setup step 8 — All set. Unclipped summary of every choice; tap a row to edit.
 *
 * Trap: the PIN never appears here — only "PIN at start" vs "No lock".
 *
 * @example
 * ```tsx
 * <ReadyStep onJump={setStep} />
 * ```
 */
export default function ReadyStep({ onJump }: ReadyStepProps): ReactNode {
	// Hooks
	const t = useT();
	const { locale } = useIntl();

	// Memoized Constants
	const rows = useMemo(() => buildRows(readSetupDraft(), locale, t), [locale, t]);

	return (
		<div className="flex flex-col gap-5">
			<SetupStepHeader title={t("setup.ready.title")} body={t("setup.ready.body")} />

			<ul className="m-0 flex list-none flex-col overflow-hidden rounded-2xl border border-border/70 bg-foreground/2.5 p-0">
				{rows.map((row) => (
					<li key={row.step} className="border-b border-border/50 last:border-b-0">
						<button
							type="button"
							onClick={(): void => onJump(row.step)}
							className={cn(
								FOCUS_RING,
								// Inside the row: the list cuts what is outside.
								"flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors [--enten-focus-offset:-3px] hover:bg-foreground/4 focus-visible:rounded-[15px] focus-visible:bg-foreground/4",
							)}
						>
							<span className="min-w-0 flex-1">
								<span className="block text-[12px] font-medium tracking-wide text-muted-foreground uppercase">{row.label}</span>
								<span className="mt-1 block text-[13.5px] leading-snug text-pretty text-foreground">{row.value}</span>
							</span>
							<CaretRightIcon size={14} weight="bold" className="mt-1 shrink-0 text-muted-foreground/70" aria-hidden />
						</button>
					</li>
				))}
			</ul>

			<p className="text-[12.5px] leading-relaxed text-muted-foreground">{t("setup.ready.note")}</p>
		</div>
	);
}

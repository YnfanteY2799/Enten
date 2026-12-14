import { SETUP_SCREENS_DEFAULTS, readSetupDraft, writeSetupDraft } from "@/components/pages/Setup/utils/setup.ts";
import { readMode } from "@/components/providers/MainAppProvider/utils/layoutMode.ts";
import SettingRow from "@/components/pages/Settings/parts/SettingRow.tsx";
import Segmented from "@/components/ui/animated/form/segmented/index.tsx";
import { Switch } from "@/components/ui/animated/form/switch/index.tsx";
import { fetchSettings, syncSettingsPatch } from "@/utils/uiPrefs.ts";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";

import type { SetupScreens, SetupCardStyle, SetupBlurLevel, SetupLibraryView, SetupFollowingView } from "@/components/pages/Setup/utils/setup.ts";

function isBlurLevel(value: unknown): value is SetupBlurLevel {
	return value === "small" || value === "medium" || value === "high";
}

function isLibraryView(value: unknown): value is SetupLibraryView {
	return value === "grid" || value === "list" || value === "compact";
}

function isCardStyle(value: unknown): value is SetupCardStyle {
	return value === "poster" || value === "spine" || value === "banner" || value === "info" || value === "minimal";
}

function isFollowingView(value: unknown): value is SetupFollowingView {
	return value === "upcoming" || value === "week" || value === "month";
}

function defaultCardForMode(mode: "anime" | "manga"): SetupCardStyle {
	return mode === "manga" ? "spine" : "poster";
}

function readScreensFromSettings(raw: Record<string, unknown> | null, mode: "anime" | "manga"): SetupScreens {
	const theme = raw?.theme && typeof raw.theme === "object" ? (raw.theme as Record<string, unknown>) : {};
	const library = raw?.library && typeof raw.library === "object" ? (raw.library as Record<string, unknown>) : {};
	const following = raw?.following && typeof raw.following === "object" ? (raw.following as Record<string, unknown>) : {};
	const favorites = raw?.favorites && typeof raw.favorites === "object" ? (raw.favorites as Record<string, unknown>) : {};
	const cardBag = library.cardStyle && typeof library.cardStyle === "object" ? (library.cardStyle as Record<string, unknown>) : {};
	const modeCard = cardBag[mode];
	return {
		cardStyle: isCardStyle(modeCard) ? modeCard : defaultCardForMode(mode),
		blurLevel: isBlurLevel(theme.blurLevel) ? theme.blurLevel : SETUP_SCREENS_DEFAULTS.blurLevel,
		libraryView: isLibraryView(library.view) ? library.view : SETUP_SCREENS_DEFAULTS.libraryView,
		followingView: isFollowingView(following.view) ? following.view : SETUP_SCREENS_DEFAULTS.followingView,
		syncAniList: typeof favorites.syncAniList === "boolean" ? favorites.syncAniList : SETUP_SCREENS_DEFAULTS.syncAniList,
	};
}

function patchScreensSettings(next: SetupScreens, mode: "anime" | "manga"): void {
	syncSettingsPatch({
		theme: { blurLevel: next.blurLevel },
		following: { view: next.followingView },
		favorites: { syncAniList: next.syncAniList },
		library: { view: next.libraryView, cardStyle: { [mode]: next.cardStyle } },
	});
}

/**
 * Setup step 7 — Your screens (F159). Blur, library layout, card style, Following
 * window, favourites sync. Defaults match the schema.
 *
 * Trap: card style is per mode — this step edits the active mode and leaves the
 * other on its schema default (poster / spine).
 *
 * @example
 * ```tsx
 * <ScreensStep />
 * ```
 */
export default function ScreensStep(): ReactNode {
	// State
	const [screens, setScreens] = useState<SetupScreens>(() => {
		const mode = readMode();
		const draft = readSetupDraft().screens;
		return draft ?? { ...SETUP_SCREENS_DEFAULTS, cardStyle: defaultCardForMode(mode) };
	});
	const [ready, setReady] = useState<boolean>(false);

	// Hooks
	const t = useT();

	// Constants
	const mode = readMode();

	// Functions
	function persist(patch: Partial<SetupScreens>): void {
		setScreens((prev) => {
			const next = { ...prev, ...patch };
			writeSetupDraft({ screens: next });
			patchScreensSettings(next, mode);
			return next;
		});
	}

	// Effects
	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled) return;
			const draft = readSetupDraft().screens;
			const next =
				draft ??
				(settings
					? readScreensFromSettings(settings as unknown as Record<string, unknown>, mode)
					: { ...SETUP_SCREENS_DEFAULTS, cardStyle: defaultCardForMode(mode) });
			setScreens(next);
			writeSetupDraft({ screens: next });
			setReady(true);
		});
		return (): void => {
			cancelled = true;
		};
	}, [mode]);

	return (
		<div className="flex flex-col gap-5">
			<div>
				<h2 className="font-heading text-[28px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{t("setup.screens.title")}</h2>
				<p className="mt-2.5 max-w-[42ch] text-[14px] leading-relaxed text-pretty text-muted-foreground">{t("setup.screens.body")}</p>
			</div>

			<div className="rounded-2xl border border-border/70 bg-foreground/2.5 px-4">
				<SettingRow title={t("setup.screens.blur")} hint={t("setup.screens.blurHint")}>
					<Segmented
						size="sm"
						disabled={!ready}
						value={screens.blurLevel}
						aria-label={t("setup.screens.blur")}
						onValueChange={(next): void => persist({ blurLevel: next })}
						options={[
							{ value: "small", label: t("setup.screens.blur.small") },
							{ value: "medium", label: t("setup.screens.blur.medium") },
							{ value: "high", label: t("setup.screens.blur.high") },
						]}
					/>
				</SettingRow>

				<SettingRow title={t("setup.screens.library")} hint={t("setup.screens.libraryHint")}>
					<Segmented
						size="sm"
						disabled={!ready}
						value={screens.libraryView}
						aria-label={t("setup.screens.library")}
						onValueChange={(next): void => persist({ libraryView: next })}
						options={[
							{ value: "grid", label: t("setup.screens.library.grid") },
							{ value: "list", label: t("setup.screens.library.list") },
							{ value: "compact", label: t("setup.screens.library.compact") },
						]}
					/>
				</SettingRow>

				<SettingRow title={t("setup.screens.card")} hint={t("setup.screens.cardHint")}>
					<Segmented
						size="sm"
						disabled={!ready}
						value={screens.cardStyle}
						aria-label={t("setup.screens.card")}
						onValueChange={(next): void => persist({ cardStyle: next })}
						options={[
							{ value: "info", label: t("setup.screens.card.info") },
							{ value: "spine", label: t("setup.screens.card.spine") },
							{ value: "banner", label: t("setup.screens.card.banner") },
							{ value: "poster", label: t("setup.screens.card.poster") },
							{ value: "minimal", label: t("setup.screens.card.minimal") },
						]}
					/>
				</SettingRow>

				<SettingRow title={t("setup.screens.following")} hint={t("setup.screens.followingHint")}>
					<Segmented
						size="sm"
						disabled={!ready}
						value={screens.followingView}
						aria-label={t("setup.screens.following")}
						onValueChange={(next): void => persist({ followingView: next })}
						options={[
							{ value: "upcoming", label: t("setup.screens.following.upcoming") },
							{ value: "week", label: t("setup.screens.following.week") },
							{ value: "month", label: t("setup.screens.following.month") },
						]}
					/>
				</SettingRow>

				<SettingRow title={t("setup.screens.sync")} hint={t("setup.screens.syncHint")}>
					<Switch
						disabled={!ready}
						checked={screens.syncAniList}
						ariaLabel={t("setup.screens.sync")}
						onCheckedChange={(next): void => persist({ syncAniList: next })}
					/>
				</SettingRow>
			</div>

			<p className="text-[12.5px] leading-relaxed text-muted-foreground">{t("setup.screens.note")}</p>
		</div>
	);
}

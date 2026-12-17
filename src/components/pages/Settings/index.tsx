import { groupsForMode, parseSettingsGroup, SECTION_REDUCED, SECTION_VARIANTS, type SettingsGroupId } from "./utils/index.ts";
import { useLayout } from "@/components/providers/MainAppProvider/utils/useLayout.ts";
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import useAmbientFocus from "@/components/ui/Ambient/useAmbientFocus.ts";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import PageShell from "@/components/ui/Shell/Page.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useSearchParams } from "react-router";

import PlaceholderSection from "./parts/PlaceholderSection.tsx";

import AppearanceSection from "./sub-settings/AppearanceSection.tsx";
import DownloadsSection from "./sub-settings/DownloadsSection.tsx";
import NetworkSection from "./sub-settings/NetworkSection.tsx";
import SourcesSection from "./sub-settings/SourcesSection.tsx";
import GeneralSection from "./sub-settings/GeneralSection.tsx";
import SafetySection from "./sub-settings/SafetySection.tsx";
import SecuritySection from "./sub-settings/SecuritySection.tsx";
import DevicesSection from "./sub-settings/DevicesSection.tsx";
import PlaybackSection from "./sub-settings/PlaybackSection.tsx";
import SettingsNav from "./parts/SettingsNav.tsx";

/**
 * Settings: sticky group index + one pane at a time, with a directional Motion swap.
 *
 * Trap: group comes from `?g=` so sidebar deep links (`settings?g=notifications`) land correctly.
 * Mode hides Playback or Reader — never both. Section bodies live in `sub-settings/`; shared chrome in `parts/`.
 *
 * @example
 * ```tsx
 * <Route path="/Settings" element={<SettingsPage />} />
 * ```
 */
export default function SettingsPage(): ReactNode {
	// Refs
	const directionRef = useRef<1 | -1>(1);
	const prevGroupRef = useRef<SettingsGroupId | null>(null);

	// Hooks
	const t = useT();
	const { mode } = useLayout();
	const reduce = Boolean(useReducedMotion());
	const [searchParams, setSearchParams] = useSearchParams();
	useAmbientFocus(null, "calm");

	// Memoized Constants
	const groups = useMemo(() => groupsForMode(mode), [mode]);
	const group = useMemo(() => parseSettingsGroup(searchParams.get("g"), mode), [searchParams, mode]);
	const activeMeta = useMemo(() => groups.find((entry) => entry.id === group) ?? groups[0], [groups, group]);

	// Memoized Functions
	const selectGroup = useCallback(
		(next: SettingsGroupId): void => {
			const from = groups.findIndex((entry) => entry.id === group);
			const to = groups.findIndex((entry) => entry.id === next);
			directionRef.current = to >= from ? 1 : -1;
			setSearchParams(
				(prev) => {
					const params = new URLSearchParams(prev);
					params.set("g", next);
					return params;
				},
				{ replace: true },
			);
		},
		[group, groups, setSearchParams],
	);

	// Effects — deep links / mode flips update travel direction without a click.
	useEffect(() => {
		const prev = prevGroupRef.current;
		prevGroupRef.current = group;
		if (prev === null || prev === group) return;
		const from = groups.findIndex((entry) => entry.id === prev);
		const to = groups.findIndex((entry) => entry.id === group);
		if (from < 0 || to < 0) return;
		directionRef.current = to >= from ? 1 : -1;
	}, [group, groups]);

	// Constants
	const variants = reduce ? SECTION_REDUCED : SECTION_VARIANTS;
	const title = activeMeta ? t(activeMeta.titleKey) : "";
	const mark = activeMeta?.mark ?? "";

	return (
		<PageShell>
			<PageShell.Item className="pb-8">
				<div className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{t("settings.eyebrow")}</div>
				<h1 className="flex items-baseline gap-3 font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.015em] max-md:text-[30px]">
					{t("settings.title")}
					<span aria-hidden className="text-[16px] font-semibold tracking-[0.3em] text-primary/80">
						設定
					</span>
				</h1>
			</PageShell.Item>

			<PageShell.Item className="flex items-start gap-10 max-lg:flex-col max-lg:gap-6">
				<div className="sticky top-6 max-lg:static">
					<SettingsNav groups={groups} active={group} onSelect={selectGroup} />
				</div>

				<div className="min-w-0 flex-1 overflow-x-clip">
					<AnimatePresence mode="wait" custom={directionRef.current} initial={false}>
						<m.div key={group} role="region" aria-label={title} custom={directionRef.current} variants={variants} initial="enter" animate="center" exit="exit">
							{group === "general" ? <GeneralSection title={title} mark={mark} /> : null}
							{group === "appearance" ? <AppearanceSection title={title} mark={mark} /> : null}
							{group === "sources" ? <SourcesSection title={title} mark={mark} /> : null}
							{group === "downloads" ? <DownloadsSection title={title} mark={mark} /> : null}
							{group === "network" ? <NetworkSection title={title} mark={mark} /> : null}
							{group === "safety" ? <SafetySection title={title} mark={mark} /> : null}
							{group === "security" ? <SecuritySection title={title} mark={mark} /> : null}
							{group === "devices" ? <DevicesSection title={title} mark={mark} /> : null}
							{group === "playback" ? <PlaybackSection title={title} mark={mark} /> : null}
							{group === "reader" ? <PlaceholderSection title={title} mark={mark} hintKey="settings.reader.stub" /> : null}
							{group === "about" ? <PlaceholderSection title={title} mark={mark} hintKey="settings.about.stub" /> : null}
						</m.div>
					</AnimatePresence>
				</div>
			</PageShell.Item>
		</PageShell>
	);
}

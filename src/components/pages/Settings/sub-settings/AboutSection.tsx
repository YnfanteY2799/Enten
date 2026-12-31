import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import SettingSection from "../parts/SettingSection.tsx";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { openUrl } from "@tauri-apps/plugin-opener";

import type { ReactNode } from "react";

/** What Enten's own player is made of (`src-tauri/libs/mpv/README.md`). The mpv link is the commit that ships. */
const PARTS = [
	{ id: "mpv", name: "mpv (libmpv)", source: "https://github.com/mpv-player/mpv/tree/ec8b33a694" },
	{ id: "ffmpeg", name: "FFmpeg", source: "https://github.com/FFmpeg/FFmpeg" },
	{ id: "build", name: "mpv-winbuild", source: "https://github.com/zhongfly/mpv-winbuild" },
	{ id: "anime4k", name: "Anime4K", source: "https://github.com/bloc97/Anime4K" },
] as const;

/** What Enten reads and did not write (`docs/reference/trackers-rules.md` §4). */
const LISTS = [{ id: "ids", name: "Fribb/anime-lists", source: "https://github.com/Fribb/anime-lists" }] as const;

/**
 * Settings → About. So far what the player owes its makers (M18), and the list of IDs its (M09): the licenses and where the source is. The rest comes with M16.
 *
 * @example
 * ```tsx
 * <AboutSection title="About" mark="情報" />
 * ```
 */
export default function AboutSection({ title, mark }: { title: string; mark: string }): ReactNode {
	// Hooks
	const t = useT();

	// Functions
	function renderSource(name: string, source: string): ReactNode {
		return (
			<Button
				type="button"
				variant="outline"
				aria-label={t("settings.about.sourceOf", { name })}
				className="h-9 rounded-full px-4 text-[13px]"
				onClick={(): void => void openUrl(source).catch(() => undefined)}
			>
				{t("settings.about.source")}
			</Button>
		);
	}

	return (
		<SettingSection title={title} mark={mark}>
			<p className="py-6 text-[13.5px] leading-relaxed text-muted-foreground">{t("settings.about.stub")}</p>
			<SettingGroupTitle>{t("settings.about.player")}</SettingGroupTitle>
			{PARTS.map(({ id, name, source }) => (
				<SettingRow key={id} title={name} hint={t(`settings.about.player.${id}`)}>
					{renderSource(name, source)}
				</SettingRow>
			))}
			<SettingGroupTitle>{t("settings.about.lists")}</SettingGroupTitle>
			{LISTS.map(({ id, name, source }) => (
				<SettingRow key={id} title={name} hint={t(`settings.about.lists.${id}`)}>
					{renderSource(name, source)}
				</SettingRow>
			))}
		</SettingSection>
	);
}

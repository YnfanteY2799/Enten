import { chooseProgram, playerName, tellsPosition, withProgram } from "@/components/session/utils/players.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { saveSliceNow, useSettingsSlice } from "@/stores/settingsStore.ts";
import { playerDetectOptions } from "@/api/Player/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import Select from "@/components/ui/Select.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import TextField from "./TextField.tsx";

import type { PlayerKind } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/** What the program is started with when the user leaves it empty. */
const FILE = "{file}";

/** Full screen, in the words of each player. */
const EXAMPLES: Partial<Record<PlayerKind, string>> = {
	vlc: "--fullscreen",
	mpv: "--fullscreen",
	"mpc-hc": "/fullscreen",
	iina: "--mpv-fullscreen",
};

/**
 * Settings → Playback → Watching (F20, F37, F124, F160): the program episodes open in, or Enten itself, when one counts as watched, and the pictures of where they
 * were left.
 *
 * @example
 * ```tsx
 * <ExternalPlayerGroup />
 * ```
 */
export default function ExternalPlayerGroup(): ReactNode {
	// Hooks
	const t = useT();
	const client = useQueryClient();
	const { value: external, ready, patch } = useSettingsSlice("player.external");
	const { value: player, patch: patchPlayer } = useSettingsSlice("player");
	const { value: home, patch: patchHome } = useSettingsSlice("home");
	const { data: found } = useQuery({ ...playerDetectOptions, enabled: isTauriRuntime() });

	// Constants
	const { args, paths, options: extra } = external;
	const kind = player.builtin ? "enten" : external.kind;
	const known = kind !== "none" && kind !== "enten" ? kind : null;
	// The one the user showed Enten, or the one it found by itself.
	const shown = known && (external.path || paths[known] || "");
	const path = known && (shown || found?.find((one) => one.kind === known)?.path);
	const listed = (found ?? []).map((one) => ({ value: one.kind as PlayerKind | "none" | "other", label: one.name }));
	const mine =
		kind !== "none" && !listed.some(({ value }) => value === kind)
			? [{ value: kind, label: kind === "custom" ? t("settings.playback.player.custom") : playerName(kind, t) }]
			: [];
	const options = [
		{ value: "none" as const, label: t("settings.playback.player.none") },
		...listed,
		...mine,
		{ value: "other" as const, label: t("settings.playback.player.other") },
	];
	const hint =
		kind === "none" ? "settings.playback.player.hint.none" : kind === "enten" ? "player.enten" : tellsPosition(kind) ? "player.follows" : "player.blind";

	// Functions
	async function choose(): Promise<void> {
		try {
			const program = await chooseProgram(t);
			if (!program) return;
			patchPlayer({ builtin: false });
			// The list below asks Rust, which has to know it first.
			await saveSliceNow("player.external", withProgram(external, program));
			await client.invalidateQueries({ queryKey: playerDetectOptions.queryKey });
		} catch (cause) {
			showToast({ key: "player", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	/** Back to the one Enten finds. */
	async function forget(): Promise<void> {
		if (!known) return;
		// Settings are merged, so a key that is left out would stay.
		await saveSliceNow("player.external", { path: "", paths: { ...paths, [known]: "" } });
		await client.invalidateQueries({ queryKey: playerDetectOptions.queryKey });
	}

	return (
		<>
			<SettingGroupTitle>{t("settings.playback.group.external")}</SettingGroupTitle>
			<SettingRow title={t("settings.playback.player")} hint={t(hint)}>
				<Select
					value={kind}
					disabled={!ready}
					options={options}
					ariaLabel={t("settings.playback.player")}
					onChange={(next: PlayerKind | "none" | "other"): void => {
						if (next === "other") void choose();
						else {
							patchPlayer({ builtin: next === "enten" });
							if (next !== "enten") patch({ kind: next, path: "" });
						}
					}}
				/>
			</SettingRow>
			{path && (
				<SettingRow title={t("settings.playback.program")} hint={<span className="break-all">{path}</span>}>
					<span className="flex flex-wrap justify-end gap-2">
						{shown && known !== "custom" && (
							<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]" onClick={(): void => void forget()}>
								{t("settings.playback.program.forget")}
							</Button>
						)}
						<Button type="button" variant="outline" className="h-9 rounded-full px-4 text-[13px]" onClick={(): void => void choose()}>
							{t("settings.playback.program.change")}
						</Button>
					</span>
				</SettingRow>
			)}
			{kind === "custom" && (
				<SettingRow title={t("settings.playback.args")} hint={t("settings.playback.args.hint")}>
					<TextField
						value={args}
						disabled={!ready}
						ariaLabel={t("settings.playback.args")}
						onCommit={(next): void => patch({ args: next.includes(FILE) ? next : `${next} ${FILE}`.trim() })}
					/>
				</SettingRow>
			)}
			{known && known !== "custom" && (
				<SettingRow
					title={t("settings.playback.options")}
					hint={EXAMPLES[known] ? t("settings.playback.options.hint", { example: EXAMPLES[known] }) : t("settings.playback.options.potplayer")}
				>
					<TextField
						disabled={!ready}
						value={extra[known] ?? ""}
						placeholder={EXAMPLES[known]}
						ariaLabel={t("settings.playback.options")}
						onCommit={(next): void => patch({ options: { ...extra, [known]: next.trim() } })}
					/>
				</SettingRow>
			)}
			<StepperRow
				unit="%"
				min={50}
				max={100}
				step={5}
				disabled={!ready}
				value={player.watchedAt}
				title={t("settings.playback.watchedAt")}
				hint={t("settings.playback.watchedAt.hint")}
				onChange={(watchedAt): void => patchPlayer({ watchedAt })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={home.continueFrames}
				title={t("settings.playback.frames")}
				hint={t("settings.playback.frames.hint")}
				onChange={(continueFrames): void => patchHome({ continueFrames })}
			/>
			<SwitchRow
				disabled={!ready}
				checked={home.tonight}
				title={t("settings.playback.tonight")}
				hint={t("settings.playback.tonight.hint")}
				onChange={(tonight): void => patchHome({ tonight })}
			/>
		</>
	);
}

import { chooseProgram, playerName, tellsPosition } from "@/components/session/utils/players.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import { playerDetectOptions } from "@/api/Player/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import Select from "@/components/ui/Select.tsx";
import { useQuery } from "@tanstack/react-query";
import TextField from "./TextField.tsx";

import type { PlayerKind } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/** What the program is started with when the user leaves it empty. */
const FILE = "{file}";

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
	const { value: external, ready, patch } = useSettingsSlice("player.external");
	const { value: player, patch: patchPlayer } = useSettingsSlice("player");
	const { value: home, patch: patchHome } = useSettingsSlice("home");
	const { data: found } = useQuery({ ...playerDetectOptions, enabled: isTauriRuntime() });

	// Constants
	const { args } = external;
	const kind = player.builtin ? "enten" : external.kind;
	const path = player.builtin ? "" : external.path;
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
			patch(program);
		} catch (cause) {
			showToast({ key: "player", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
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
					<Button type="button" variant="outline" className="h-9 rounded-full px-4 text-[13px]" onClick={(): void => void choose()}>
						{t("settings.playback.program.change")}
					</Button>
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

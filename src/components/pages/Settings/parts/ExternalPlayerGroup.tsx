import { chooseProgram, playerName, tellsPosition, withProgram } from "@/components/session/utils/players.ts";
import SettingGroupTitle from "@/components/ui/settings/SettingGroupTitle.tsx";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import SettingRow from "@/components/ui/settings/SettingRow.tsx";
import StepperRow from "@/components/ui/settings/StepperRow.tsx";
import SwitchRow from "@/components/ui/settings/SwitchRow.tsx";
import { saveSliceNow, useSettingsSlice } from "@/stores/settingsStore.ts";
import { playerDetectOptions, type PlayerFound, type PlayerKind } from "@/api/Player/index.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";
import Select from "@/components/ui/Select.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import TextField from "./TextField.tsx";

import type { ReactNode } from "react";
import type { IntlState } from "@/utils/i18n/types.ts";

/** What the program is started with when the user leaves it empty. */
const FILE = "{file}";

/** Full screen, in the words of each player. */
const EXAMPLES: Partial<Record<PlayerKind, string>> = {
	vlc: "--fullscreen",
	mpv: "--fullscreen",
	"mpc-hc": "/fullscreen",
	iina: "--mpv-fullscreen",
};

type PlayerChoice = PlayerKind | "none" | "other";

/** The programs Enten found, and the one in use when it is not among them. */
function optionsOf(found: ReadonlyArray<PlayerFound> | undefined, kind: PlayerKind | "none", t: IntlState["t"]): Array<{ value: PlayerChoice; label: string }> {
	const listed = (found ?? []).map((one) => ({ value: one.kind as PlayerChoice, label: one.name }));
	const mine =
		kind !== "none" && !listed.some(({ value }) => value === kind)
			? [{ value: kind, label: kind === "custom" ? t("settings.playback.player.custom") : playerName(kind, t) }]
			: [];
	return [{ value: "none", label: t("settings.playback.player.none") }, ...listed, ...mine, { value: "other", label: t("settings.playback.player.other") }];
}

function hintOf(kind: PlayerKind | "none"): string {
	if (kind === "none") return "settings.playback.player.hint.none";
	if (kind === "enten") return "player.enten";
	return tellsPosition(kind) ? "player.follows" : "player.blind";
}

type ProgramRowProps = {
	path: string;
	/** The user showed it to Enten, so it can be forgotten. */
	own: boolean;
	onForget: () => void;
	onChoose: () => void;
};

/** Where the program is, and another one. */
function ProgramRow({ path, own, onForget, onChoose }: ProgramRowProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<SettingRow title={t("settings.playback.program")} hint={<span className="break-all">{path}</span>}>
			<span className="flex flex-wrap justify-end gap-2">
				{own && (
					<Button type="button" variant="ghost" className="h-9 rounded-full px-4 text-[13px]" onClick={onForget}>
						{t("settings.playback.program.forget")}
					</Button>
				)}
				<Button type="button" variant="outline" className="h-9 rounded-full px-4 text-[13px]" onClick={onChoose}>
					{t("settings.playback.program.change")}
				</Button>
			</span>
		</SettingRow>
	);
}

type OptionsRowProps = {
	player: PlayerKind;
	value: string;
	disabled: boolean;
	onCommit: (next: string) => void;
};

/** What the program is started with, next to the file. */
function OptionsRow({ player, value, disabled, onCommit }: OptionsRowProps): ReactNode {
	// Hooks
	const t = useT();

	// Constants
	const example = EXAMPLES[player];

	return (
		<SettingRow
			title={t("settings.playback.options")}
			hint={example ? t("settings.playback.options.hint", { example }) : t("settings.playback.options.potplayer")}
		>
			<TextField
				disabled={disabled}
				value={value}
				placeholder={example}
				ariaLabel={t("settings.playback.options")}
				onCommit={(next): void => onCommit(next.trim())}
			/>
		</SettingRow>
	);
}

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
			<SettingRow title={t("settings.playback.player")} hint={t(hintOf(kind))}>
				<Select
					value={kind}
					disabled={!ready}
					options={optionsOf(found, kind, t)}
					ariaLabel={t("settings.playback.player")}
					onChange={(next: PlayerChoice): void => {
						if (next === "other") void choose();
						else {
							patchPlayer({ builtin: next === "enten" });
							if (next !== "enten") patch({ kind: next, path: "" });
						}
					}}
				/>
			</SettingRow>
			{path && <ProgramRow path={path} own={Boolean(shown) && known !== "custom"} onForget={(): void => void forget()} onChoose={(): void => void choose()} />}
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
				<OptionsRow player={known} value={extra[known] ?? ""} disabled={!ready} onCommit={(next): void => patch({ options: { ...extra, [known]: next } })} />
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

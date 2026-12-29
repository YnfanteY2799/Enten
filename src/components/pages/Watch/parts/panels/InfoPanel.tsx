import revealFiles from "@/components/pages/Downloads/utils/revealFiles.ts";
import { breakablePath, formatSizeBytes } from "@/utils/functions/helpers.ts";
import { clockText } from "@/components/session/utils/players.ts";
import { codecName, trackName } from "../../utils/words.ts";
import { useIntl } from "@/utils/i18n/IntlProvider.tsx";
import { PanelRow } from "../WatchPanel.tsx";
import { RING } from "../RoundButton.tsx";

import type { WatchState } from "@/api/Player/index.ts";
import type { ReactNode } from "react";

/**
 * *File info*: what is in the file, and whether the graphics card decodes it.
 *
 * @example
 * ```tsx
 * <InfoPanel state={state} path={file.path} bytes={file.bytes} />
 * ```
 */
export default function InfoPanel({ state, path, bytes }: { state: WatchState; path: string | null; bytes: number | null }): ReactNode {
	const { video, tracks, durationS, name } = state;

	// Hooks
	const words = useIntl();
	const { t } = words;

	// Constants
	const audio = tracks.find(({ kind, selected }) => kind === "audio" && selected);
	const subs = tracks.filter(({ kind }) => kind === "subs").length;

	return (
		<>
			<dl className="m-0">
				<PanelRow name={t("watch.info.file")}>{path ? breakablePath(path.split(/[\\/]/).pop() ?? name) : name}</PanelRow>
				{video && (
					<PanelRow name={t("watch.info.video")}>
						{codecName(video.codec)} · {video.width}×{video.height}
						{video.hdr && " · HDR"}
					</PanelRow>
				)}
				{video && <PanelRow name={t("watch.info.decoding")}>{t(video.hardware ? "watch.info.card" : "watch.info.processor")}</PanelRow>}
				<PanelRow name={t("watch.audio")}>{audio ? trackName(audio, words) : t("watch.audio.none")}</PanelRow>
				<PanelRow name={t("watch.subs")}>{t("watch.info.tracks", { count: subs })}</PanelRow>
				{durationS !== null && <PanelRow name={t("watch.info.length")}>{clockText(durationS)}</PanelRow>}
				{bytes !== null && <PanelRow name={t("watch.info.size")}>{formatSizeBytes(bytes)}</PanelRow>}
			</dl>
			{path && (
				<button
					type="button"
					onClick={(): void => void revealFiles(path, t("series.file.gone"))}
					className={`${RING} mt-3 h-9 rounded-full border border-white/20 px-4 text-[13px] font-medium hover:bg-white/10`}
				>
					{t("series.menu.show")}
				</button>
			)}
		</>
	);
}

import { CameraIcon, FilmStripIcon, GifIcon, type Icon } from "@phosphor-icons/react";
import { clockText } from "@/components/session/utils/players.ts";
import { saveSlice, useSettingsSlice } from "@/stores/settingsStore.ts";
import { reveal, type Captures } from "../../utils/useCapture.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { PILL, RING } from "../RoundButton.tsx";
import { PanelTitle } from "../WatchPanel.tsx";
import PanelSwitch from "./PanelSwitch.tsx";

import type { ReactNode } from "react";

type CapturePanelProps = {
	captures: Captures;
	/** Its folder has this name. `null`: a video outside the Library. */
	series: string | null;
};

type TileProps = { icon: Icon; name: string; about: string; busy: boolean; disabled: boolean; onClick: () => void };

function Tile({ icon: Glyph, name, about, busy, disabled, onClick }: TileProps): ReactNode {
	return (
		<button
			type="button"
			aria-busy={busy}
			onClick={onClick}
			disabled={disabled}
			className={`${RING} flex min-w-0 flex-col items-center gap-1 rounded-xl border border-white/12 px-1 py-3 hover:bg-white/10 disabled:opacity-50`}
		>
			{busy ? (
				<span aria-hidden className="size-5 rounded-full border-2 border-white/25 border-t-white motion-safe:animate-spin" />
			) : (
				<Glyph aria-hidden className="size-5" />
			)}
			<span className="text-[13px] font-medium">{name}</span>
			<span className="text-[12px] text-white/70 tabular-nums">{about}</span>
		</button>
	);
}

/**
 * *Capture* (F45): a still, a clip or a GIF. They take what was just seen, or the part between I and O.
 *
 * @example
 * ```tsx
 * <CapturePanel captures={captures} series="Frieren" />
 * ```
 */
export default function CapturePanel({ captures, series }: CapturePanelProps): ReactNode {
	const { part, busy, last, still, take, seconds, mark, unmark } = captures;

	// Hooks
	const t = useT();
	const { value: prefs, ready } = useSettingsSlice("player.capture");

	// Constants
	const marked = part.fromS !== null && part.toS !== null;
	const where = prefs.folder || t("watch.capture.pictures");
	const about = (kind: "clip" | "gif"): string => t(marked ? "watch.capture.marked" : "watch.capture.last", { n: seconds(kind) });

	return (
		<>
			<div className="grid grid-cols-3 gap-2">
				<Tile
					icon={CameraIcon}
					name={t("watch.capture.still")}
					about={t("watch.capture.now")}
					busy={busy === "still"}
					disabled={busy !== null}
					onClick={still}
				/>
				<Tile
					icon={FilmStripIcon}
					name={t("watch.capture.clip")}
					about={about("clip")}
					busy={busy === "clip"}
					disabled={busy !== null}
					onClick={(): void => take("clip")}
				/>
				<Tile
					icon={GifIcon}
					name={t("watch.capture.gif")}
					about={about("gif")}
					busy={busy === "gif"}
					disabled={busy !== null}
					onClick={(): void => take("gif")}
				/>
			</div>
			<PanelTitle>{t("watch.capture.part")}</PanelTitle>
			<p className="m-0 min-h-5 text-pretty text-white/80 tabular-nums">
				{marked
					? t("watch.capture.part.both", { from: clockText(part.fromS ?? 0), to: clockText(part.toS ?? 0) })
					: part.fromS !== null
						? t("watch.capture.part.from", { at: clockText(part.fromS) })
						: part.toS !== null
							? t("watch.capture.part.to", { at: clockText(part.toS) })
							: t("watch.capture.part.none")}
			</p>
			<div className="mt-2 flex flex-wrap gap-2">
				<button type="button" className={PILL} onClick={(): void => mark("from")}>
					{t("watch.capture.in")}
				</button>
				<button type="button" className={PILL} onClick={(): void => mark("to")}>
					{t("watch.capture.out")}
				</button>
				{(part.fromS !== null || part.toS !== null) && (
					<button type="button" className={PILL} onClick={unmark}>
						{t("watch.capture.unmark")}
					</button>
				)}
			</div>
			<div className="mt-4 border-t border-white/10 pt-2">
				<PanelSwitch
					disabled={!ready}
					checked={prefs.stillSource !== "video"}
					label={t("watch.capture.subtitles")}
					onChange={(on): void => saveSlice("player.capture", { stillSource: on ? "subtitles" : "video" })}
				/>
			</div>
			<p className="mt-3 mb-0 text-[12.5px] break-words text-white/70">{t("watch.capture.where", { folder: [where, series].filter(Boolean).join("/") })}</p>
			{last && (
				<div data-capture-last className="mt-3 flex items-center gap-3 rounded-lg bg-white/8 p-2">
					{last.picture && <img src={last.picture} alt="" className="h-12 w-20 shrink-0 rounded-md object-cover" />}
					<span className="min-w-0 flex-1 truncate" title={last.path}>
						{last.path.split(/[\\/]/).pop()}
					</span>
					<button type="button" className={PILL} onClick={(): void => reveal(last, t("watch.capture.gone"))}>
						{t("watch.capture.show")}
					</button>
				</div>
			)}
		</>
	);
}

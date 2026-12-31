import { favoriteSet, seriesDetailOptions, type SeriesDetail, type Unit } from "@/api/Library/index.ts";
import { readerSet, type ReaderCopy, type ReaderNext, type ReaderTarget } from "@/api/Reader/index.ts";
import { ipcMessage, isTauriRuntime } from "@/utils/functions/helpers.ts";
import { outsideText } from "@/components/session/utils/readers.ts";
import { seriesPath } from "@/components/pages/Series/utils/paths.ts";
import { unitName } from "@/components/pages/Library/utils/words.ts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router";
import { useSettingsSlice } from "@/stores/settingsStore.ts";
import useRead from "@/components/session/utils/useRead.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { showToast } from "@/stores/undoStore.ts";

import type { ReaderSession } from "@/api/Reader/index.ts";
import type { Sitting } from "./useSitting.ts";

export type BookActions = {
	series: ReaderSession["series"];
	detail: SeriesDetail | undefined;
	/** Of the series, or the name of the file. */
	title: string;
	/** `null`: it still arrives. */
	fileId: number | null;
	/** "Open in YACReader". */
	outside: string;
	/** `null`: a book without a series has no heart. */
	favorite: boolean | null;
	/** To where reading began. */
	back: () => void;
	/** The chapter or volume before or after this one, when it is a file of the Library. */
	open: (next: ReaderNext) => void;
	/** Another one of the series. Nothing happens for the one that is open. */
	openUnit: (fileId: number, unit: Unit) => void;
	/** The group of this copy is read from now on. One that nobody signed is only this one. */
	openCopy: (copy: ReaderCopy) => void;
	openOutside: () => void;
	setFavorite: (on: boolean) => void;
};

/**
 * What one does with a whole book in the reader, whether it has pages or text: the next one, another copy, the heart and the way back.
 *
 * @example
 * ```ts
 * const { title, open, back } = useBook(sitting, { fileId: 12, exact: true });
 * ```
 */
export default function useBook({ session }: Sitting, target: ReaderTarget): BookActions {
	// Hooks
	const t = useT();
	const read = useRead();
	const navigate = useNavigate();
	const location = useLocation();
	const client = useQueryClient();
	const { value: external } = useSettingsSlice("reader.external");
	const series = session?.series ?? null;
	const { data: detail } = useQuery({ ...seriesDetailOptions("manga", series?.id ?? 0), enabled: series !== null && isTauriRuntime() });

	// Constants
	/** Who sent here knew what it is called. */
	const told: unknown = location.state;
	const title = series?.title ?? session?.file.name ?? (typeof told === "string" ? told : "");
	const fileId = session ? session.file.id : "fileId" in target ? target.fileId : null;

	// Functions
	async function openCopy({ fileId: id, group }: ReaderCopy): Promise<void> {
		try {
			// First: what comes after it is the copy of this group, too.
			if (series) await readerSet(series.id, { group });
			read({ fileId: id, name: title, exact: true });
		} catch (cause) {
			showToast({ key: "reader", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	async function setFavorite(on: boolean): Promise<void> {
		if (!series) return;
		const { queryKey } = seriesDetailOptions("manga", series.id);
		client.setQueryData(queryKey, (prev) => prev && { ...prev, favorite: on });
		try {
			await favoriteSet("manga", series.id, on);
		} catch (cause) {
			client.setQueryData(queryKey, (prev) => prev && { ...prev, favorite: !on });
			showToast({ key: "reader", tone: "error", text: ipcMessage(cause, t("undo.failed")) });
		}
	}

	return {
		series,
		detail,
		title,
		fileId,
		outside: outsideText(external, t),
		favorite: series ? (detail?.favorite ?? series.favorite) : null,
		back: () => {
			if (location.key !== "default") void navigate(-1);
			else void navigate(series ? seriesPath(series.id) : "/Library", { replace: true });
		},
		open: (next) => {
			if (next.fileId !== null) read({ fileId: next.fileId, name: `${title} ${unitName(next, t)}` });
		},
		openUnit: (id, unit) => {
			if (id !== fileId && unit.id !== session?.unit?.id) read({ fileId: id, name: `${title} ${unitName(unit, t)}` });
		},
		openCopy: (copy) => void openCopy(copy),
		openOutside: () => {
			if (fileId !== null) read({ fileId, name: session?.unit ? `${title} ${unitName(session.unit, t)}` : title }, true);
		},
		setFavorite: (on) => void setFavorite(on),
	};
}

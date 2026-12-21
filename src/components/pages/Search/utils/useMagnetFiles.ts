import { torrentInspect, type MetaFile } from "@/api/Torrents/index.ts";
import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useEffect, useState } from "react";

export type MagnetFiles = { status: "idle" | "loading" | "failed" } | { status: "ready"; files: Array<MetaFile> };

/**
 * The file list behind a magnet, read when the component mounts. Nothing is downloaded or added.
 *
 * @example
 * ```ts
 * const preview = useMagnetFiles(hit.magnet);
 * ```
 */
export default function useMagnetFiles(magnet: string | null): MagnetFiles {
	// State
	const [preview, setPreview] = useState<MagnetFiles>({ status: "idle" });

	// Effects
	useEffect(() => {
		if (!magnet || !isTauriRuntime()) return;
		let cancelled = false;
		setPreview({ status: "loading" });
		torrentInspect({ magnet })
			.then(({ files }) => {
				if (!cancelled) setPreview({ status: "ready", files });
			})
			.catch(() => {
				if (!cancelled) setPreview({ status: "failed" });
			});
		return (): void => {
			cancelled = true;
		};
	}, [magnet]);

	return preview;
}

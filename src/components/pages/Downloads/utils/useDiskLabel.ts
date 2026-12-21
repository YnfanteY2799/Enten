import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { useQuery } from "@tanstack/react-query";
import { appDataDir } from "@tauri-apps/api/path";

function driveOf(path: string): string | null {
	return /^[a-z]:/i.exec(path)?.[0].toUpperCase() ?? null;
}

/** Short library path (`~/Anime`, last two segments, or null when unset). */
function shortFolder(path: string): string | null {
	const parts = path.trim().replace(/\\/g, "/").split("/").filter(Boolean);
	const first = parts[0];
	if (first === undefined) return null;
	const home = /^[a-z]:$/i.test(first) ? parts[1] : first;
	if (parts.length >= 3 && /^(users|home)$/i.test(home ?? "")) return `~/${parts[parts.length - 1]}`;
	return parts.slice(-2).join("/");
}

/**
 * What to print beside the free space: the library folder, or the drive letter when the library lives on another drive.
 *
 * Why: the engine measures the drive downloads land on (app data). With the library on `D:`, "412 GB ~/Anime" would be the wrong drive's number.
 *
 * @example
 * ```ts
 * const label = useDiskLabel("C:/Users/me/Videos/Anime"); // "~/Anime"
 * ```
 */
export default function useDiskLabel(folder: string): string | null {
	// Hooks
	const { data: dataDir } = useQuery({ queryKey: ["app-data-dir"], queryFn: appDataDir, enabled: isTauriRuntime(), staleTime: Infinity });

	// Constants
	const dataDrive = driveOf(dataDir ?? "");
	const folderDrive = driveOf(folder.trim());

	if (dataDrive !== null && folderDrive !== null && dataDrive !== folderDrive) return dataDrive;
	return shortFolder(folder);
}

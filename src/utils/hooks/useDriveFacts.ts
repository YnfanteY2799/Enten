import { isTauriRuntime } from "@/utils/functions/helpers.ts";
import { driveStatus } from "@/api/Torrents/index.ts";
import { useQuery } from "@tanstack/react-query";

export type DriveFacts = {
	/** Both folders are on one drive: the files only change their name. */
	same: boolean;
	/** What has to be copied leaves the free space the user wants to keep. */
	fits: boolean;
	freeBytes: number;
	reserveBytes: number;
};

const GIB = 1024 ** 3;

/**
 * Before files go from one folder to another (D-88): is it the same drive, and do they fit? `undefined` until it is known, `null` when the new folder
 * cannot be reached.
 *
 * @example
 * ```ts
 * const facts = useDriveFacts(folder.path, "E:\\Anime", folder.bytes);
 * ```
 */
export default function useDriveFacts(from: string | null, to: string | null, bytes: number): DriveFacts | null | undefined {
	// Hooks
	const { data, isError } = useQuery({
		retry: false,
		gcTime: 0,
		queryKey: ["drives", from, to],
		enabled: isTauriRuntime() && to !== null,
		queryFn: async () => {
			const [target, source] = await Promise.all([driveStatus(to ?? ""), from === null ? null : driveStatus(from).catch(() => null)]);
			return { target, same: source !== null && source.drive === target.drive };
		},
	});

	if (isError) return null;
	if (!data) return undefined;
	const { target, same } = data;
	const freeBytes = target.freeGb * GIB;
	const reserveBytes = target.reserveGb * GIB;
	return { same, freeBytes, reserveBytes, fits: same || freeBytes - bytes >= reserveBytes };
}

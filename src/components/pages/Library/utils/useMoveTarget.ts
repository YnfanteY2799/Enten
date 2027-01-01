import { libraryFoldersOptions, type LibraryFolder } from "@/api/Library/index.ts";
import useDriveFacts from "@/utils/hooks/useDriveFacts.ts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { Mode } from "@/types/common.ts";

type MoveTargetOptions = {
	mode: Mode;
	open: boolean;
	/** The folder the files are in, when it is one. */
	folder: string | null;
	bytes: number;
};

type UseMoveTarget = {
	/** The folders of the library they can go to. */
	targets: ReadonlyArray<LibraryFolder>;
	/** The one that is picked, or the only one there is. */
	target: LibraryFolder | undefined;
	/** Whether they fit there. */
	facts: ReturnType<typeof useDriveFacts>;
	pick: (path: string | null) => void;
};

/**
 * Where *Move to…* can move files, and where it will.
 *
 * @example
 * ```ts
 * const { targets, target, facts, pick } = useMoveTarget({ mode, open, folder, bytes });
 * ```
 */
export default function useMoveTarget({ mode, open, folder, bytes }: MoveTargetOptions): UseMoveTarget {
	// State
	const [picked, setPicked] = useState<string | null>(null);

	// Hooks
	const { data: folders = [] } = useQuery({ ...libraryFoldersOptions(mode), enabled: open });

	// Constants
	const inside = (path: string): boolean => folder !== null && /^[\\/]/.test(folder.slice(path.length)) && folder.toLowerCase().startsWith(path.toLowerCase());
	const from = folders.find(({ path }) => inside(path))?.path ?? null;
	const targets = folders.filter(({ path }) => path !== from);
	const target = targets.find(({ path }) => path === picked) ?? (targets.length === 1 ? targets[0] : undefined);
	// Several series can be in different folders: then it is a copy when one of them is.
	const other = from ?? folders.find(({ path }) => path !== target?.path)?.path ?? null;

	// Dependant Hooks
	const facts = useDriveFacts(other, open ? (target?.path ?? null) : null, bytes);

	return { targets, target, facts, pick: setPicked };
}

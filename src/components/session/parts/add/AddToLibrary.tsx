import { lazy, Suspense, useState, type ReactNode } from "react";
import { useAddStore } from "@/stores/addStore.ts";

const AddDialog = lazy(() => import("./AddDialog.tsx"));

/**
 * The dialog of *Drop to add*, read from disk the first time something is dropped or picked.
 *
 * @example
 * ```tsx
 * <AddToLibrary />
 * ```
 */
export default function AddToLibrary(): ReactNode {
	// State
	const [used, setUsed] = useState<boolean>(false);

	// Hooks
	const open = useAddStore(({ paths }) => paths.length > 0);

	// Constants
	if (open && !used) setUsed(true);

	return used ? (
		<Suspense fallback={null}>
			<AddDialog />
		</Suspense>
	) : null;
}

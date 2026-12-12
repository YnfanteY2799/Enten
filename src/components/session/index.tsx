import { lazy, Suspense, useState, type ReactNode } from "react";
import { loadNotificationsPanel } from "./utils/loaders.ts";
import { useSessionStore } from "@/stores/sessionStore.ts";
import LockScreen from "./parts/LockScreen.tsx";

const NotificationsPanel = lazy(loadNotificationsPanel);

/**
 * App-level session overlays: the notifications dialog and the lock screen. The shell mounts them once, beside the sidebar.
 *
 * The notifications dialog is its own chunk. It mounts on the first open and then stays mounted, so every close still plays its exit.
 */
export default function SessionOverlays(): ReactNode {
	// State
	const [panelMounted, setPanelMounted] = useState<boolean>(false);

	// Hooks
	const panelOpen = useSessionStore((state) => state.panelOpen);

	// Constants
	if (panelOpen && !panelMounted) setPanelMounted(true);

	return (
		<>
			{panelMounted && (
				<Suspense fallback={null}>
					<NotificationsPanel />
				</Suspense>
			)}
			<LockScreen />
		</>
	);
}

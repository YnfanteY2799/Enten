import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { bindLockSessionEvents, useSessionStore } from "@/stores/sessionStore.ts";
import { loadNotificationsPanel } from "./utils/loaders.ts";
import LockScreen from "./parts/LockScreen.tsx";
import PrivacyCurtain from "./parts/PrivacyCurtain.tsx";

const NotificationsPanel = lazy(loadNotificationsPanel);

/**
 * App-level session overlays: notifications, privacy curtain, and the lock screen.
 * The shell mounts them once, and not in the sidebar: that one stops while Watch is open, and Enten can lock there too.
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

	// Effects
	useEffect(() => bindLockSessionEvents(), []);

	return (
		<>
			{panelMounted && (
				<Suspense fallback={null}>
					<NotificationsPanel />
				</Suspense>
			)}
			<PrivacyCurtain />
			<LockScreen />
		</>
	);
}

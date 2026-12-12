import NotificationsPanel from "./parts/NotificationsPanel.tsx";
import LockScreen from "./parts/LockScreen.tsx";

import type { ReactNode } from "react";

/** App-level session overlays: the notifications dialog and the lock screen. The shell mounts them once, beside the sidebar. */
export default function SessionOverlays(): ReactNode {
	return (
		<>
			<NotificationsPanel />
			<LockScreen />
		</>
	);
}

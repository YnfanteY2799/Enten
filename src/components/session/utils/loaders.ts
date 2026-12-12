/** The notifications dialog chunk. The bell calls this on hover / focus so the first open does not wait on it. */
export function loadNotificationsPanel(): Promise<typeof import("../parts/NotificationsPanel.tsx")> {
	return import("../parts/NotificationsPanel.tsx");
}

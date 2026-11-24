import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import AsciiSharks from "@/components/ui/animated/backgrounds/asciiEnten/index.tsx";
import { useEffect, type ReactNode } from "react";
import "./App.css";

/**
 * Demo shell: greets via Rust and shows the reply.
 *
 * Requests notification permission on mount so the Rust `greet` toast can show
 * (required on Android 13+; harmless on desktop when already allowed).
 *
 * @example
 * ```tsx
 * <App />
 * ```
 */
export default function App(): ReactNode {
	// State

	// Effects
	useEffect(() => {
		async function ensureNotificationPermission(): Promise<void> {
			const granted = await isPermissionGranted();
			if (!granted) {
				await requestPermission();
			}
		}

		void ensureNotificationPermission();
	}, []);

	return (
		<main className="relative h-full w-full overflow-hidden bg-black font-sans">
			<AsciiSharks variant="enten" decorations="full" easterEgg={{ idleMs: 10000 }} className="absolute inset-0" />
		</main>
	);
}

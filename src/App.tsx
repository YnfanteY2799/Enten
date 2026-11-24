import { useEffect, useState, type ReactNode } from "react";
import reactLogo from "./assets/react.svg";
import { invoke } from "@tauri-apps/api/core";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import "./App.css";
import AsciiSharks from "./components/ui/animated/backgrounds/AsciiSharks";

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
	const [greetMsg, setGreetMsg] = useState<string>("");
	const [name, setName] = useState<string>("");

	// Functions
	async function greet(): Promise<void> {
		setGreetMsg(await invoke<string>("greet", { name }));
	}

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

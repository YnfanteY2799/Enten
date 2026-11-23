import { useEffect, useState, type ReactNode } from "react";
import reactLogo from "./assets/react.svg";
import { invoke } from "@tauri-apps/api/core";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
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
		<main className="container">
			<h1>Welcome to Tauri + React</h1>

			<div className="row">
				<a href="https://vite.dev" target="_blank" rel="noopener">
					<img src="/vite.svg" className="logo vite" alt="Vite logo" />
				</a>
				<a href="https://tauri.app" target="_blank" rel="noopener">
					<img src="/tauri.svg" className="logo tauri" alt="Tauri logo" />
				</a>
				<a href="https://react.dev" target="_blank" rel="noopener">
					<img src={reactLogo} className="logo react" alt="React logo" />
				</a>
			</div>
			<p>Click on the Tauri, Vite, and React logos to learn more.</p>

			<form
				className="row"
				onSubmit={(e) => {
					e.preventDefault();
					void greet();
				}}>
				<input id="greet-input" onChange={(e) => setName(e.currentTarget.value)} placeholder="Enter a name..." />
				<button type="submit">Greet</button>
			</form>
			<p>{greetMsg}</p>
		</main>
	);
}

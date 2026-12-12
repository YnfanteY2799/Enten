import Ink, { type InkColor, type InkHandle } from "@/components/ui/animated/backgrounds/ink/Ink.tsx";
import { startIdlePaintingLoop, type HomageState } from "./utils/idlePaintings.ts";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { UI_KEY } from "@/components/providers/MainAppProvider/utils/layoutMode.ts";
import EntenIcon from "@/components/ui/animated/Icons/Brand/EntenIcon.tsx";
import { useNavigate, useSearchParams } from "react-router";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { m, useReducedMotion } from "motion/react";
import { EASE_OUT } from "@/utils/consts/ease.ts";
import { invoke } from "@tauri-apps/api/core";

const EXIT_FADE_MS = 280;
const MAX_INK_CHANNEL = 0.48;
const THEME_INK_TOKENS = ["--primary", "--anime", "--manga", "--gold"] as const;

const FALLBACK_INK_COLORS: ReadonlyArray<InkColor> = [
	[0.48, 0.14, 0.08],
	[0.16, 0.28, 0.48],
	[0.48, 0.38, 0.16],
];

function softenInkColor([r, g, b]: InkColor): InkColor {
	const peak = Math.max(r, g, b);
	if (peak <= MAX_INK_CHANNEL || peak === 0) return [r, g, b];
	const scale = MAX_INK_CHANNEL / peak;
	return [r * scale, g * scale, b * scale];
}

function parseCssColor(raw: string): InkColor | null {
	const value = raw.trim();
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
	if (hex) {
		const h = hex[1];
		return h.length === 3
			? [parseInt(h[0] + h[0], 16) / 255, parseInt(h[1] + h[1], 16) / 255, parseInt(h[2] + h[2], 16) / 255]
			: [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
	}
	const rgb = /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)/i.exec(value);

	return rgb ? [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255] : null;
}

function pickThemeInkColors(): ReadonlyArray<InkColor> {
	if (typeof document === "undefined") return FALLBACK_INK_COLORS;
	const styles = getComputedStyle(document.documentElement);
	const seen = new Set<string>();
	const colors: Array<InkColor> = [];
	for (const token of THEME_INK_TOKENS) {
		const parsed = parseCssColor(styles.getPropertyValue(token));
		if (!parsed) continue;
		const key = parsed.map((n) => n.toFixed(3)).join(",");
		if (seen.has(key)) continue;
		seen.add(key);
		colors.push(softenInkColor(parsed));
	}
	if (colors.length === 0) return FALLBACK_INK_COLORS;
	for (let i = colors.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[colors[i], colors[j]] = [colors[j], colors[i]];
	}
	return colors;
}

async function resolveNextRoute(): Promise<string> {
	try {
		const settings = await invoke<{ setupDone?: boolean }>("settings_get");
		if (settings.setupDone === false) return "/Setup";
		return "/";
	} catch {
		if (typeof localStorage === "undefined") return "/";
		try {
			const raw = localStorage.getItem(UI_KEY);
			if (!raw) return "/";
			const parsed = JSON.parse(raw) as { setupDone?: boolean };
			return parsed.setupDone === false ? "/Setup" : "/";
		} catch {
			return "/";
		}
	}
}

/**
 * Full-screen launch splash: theme ink dye, the Enten mark, and `ENTEN` letter-spacing reveal.
 * After 30 s idle, Ink loops stylized homages (10 s paint → 20 s hold → erase/clean → next). Stays until
 * dismissed (click / Enter / Space / Escape); `?hold=1` keeps it pinned. Next route is `/Setup` when
 * `setupDone` is false, otherwise `/`.
 *
 * @example
 * ```tsx
 * <Route path="/Splash" element={<SplashPage />} />
 * ```
 */
export default function SplashPage(): ReactNode {
	// Refs
	const targetRef = useRef<string>("/");
	const leavingRef = useRef<boolean>(false);
	const inkRef = useRef<InkHandle | null>(null);

	// State
	const [leaving, setLeaving] = useState<boolean>(false);
	const [inkColors] = useState<ReadonlyArray<InkColor>>(pickThemeInkColors);
	const [homage, setHomage] = useState<HomageState>(null);

	// Hooks
	const t = useT();
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const reduce = Boolean(useReducedMotion());

	// Constants
	const hold = searchParams.get("hold") === "1";
	const phase = homage?.phase;
	const inkDissipation = phase === "erase" ? 4.2 : phase === "hold" || phase === "paint" ? 0.22 : 0.95;
	const inkAmbient = phase === undefined ? 1.8 : 0;

	// Memoized Functions
	const onAdvance = useEffectEvent((): void => advance());
	const onHomage = useEffectEvent((next: HomageState): void => setHomage(next));

	// Functions
	function advance(): void {
		if (hold || leavingRef.current) return;
		leavingRef.current = true;
		if (reduce) {
			void navigate(targetRef.current, { replace: true });
			return;
		}
		setLeaving(true);
		window.setTimeout(() => {
			void navigate(targetRef.current, { replace: true });
		}, EXIT_FADE_MS);
	}

	// Effects
	useEffect(() => {
		let cancelled = false;
		void resolveNextRoute().then((next) => {
			if (!cancelled) targetRef.current = next;
		});
		return () => {
			cancelled = true;
		};
	}, []);

	useEffect(() => {
		if (hold) return;
		function onKeyDown(event: KeyboardEvent): void {
			if (event.key === "Enter" || event.key === " " || event.key === "Escape") {
				event.preventDefault();
				onAdvance();
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [hold]);

	useEffect(() => {
		if (reduce) return;
		return startIdlePaintingLoop(() => inkRef.current, onHomage);
	}, [reduce]);

	return (
		<m.main
			initial={{ opacity: 1 }}
			onClick={hold ? undefined : advance}
			animate={{ opacity: leaving ? 0 : 1 }}
			transition={reduce ? { duration: 0 } : { duration: EXIT_FADE_MS / 1000, ease: EASE_OUT }}
			className="relative flex min-h-dvh w-full flex-col items-center justify-center overflow-hidden bg-background text-foreground select-none"
		>
			<div className="pointer-events-none absolute inset-0" aria-hidden>
				<Ink ref={inkRef} colors={inkColors} burstOnMount ambientEvery={inkAmbient} dissipation={inkDissipation} />
			</div>

			<div className="relative z-10 flex flex-col items-center">
				<EntenIcon size="5xl" entranceAnimation="scenicUkiyoE" animateInView clickAnimation title="Enten" variant="ukiyoe" breakLoop />

				<m.h1
					animate={{ opacity: 1, letterSpacing: "0.34em", filter: "blur(0px)" }}
					transition={reduce ? { duration: 0 } : { duration: 0.85, ease: EASE_OUT, delay: 0.85 }}
					className="mt-8 pl-[0.34em] font-heading text-3xl font-medium text-foreground sm:text-4xl"
					initial={reduce ? { opacity: 1, letterSpacing: "0.34em" } : { opacity: 0, letterSpacing: "0.68em", filter: "blur(6px)" }}
				>
					ENTEN
				</m.h1>

				<m.p
					className="mt-3 text-xs tracking-[0.22em] text-muted-foreground uppercase"
					initial={reduce ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
					animate={{ opacity: 1, y: 0 }}
					transition={reduce ? { duration: 0 } : { duration: 0.55, ease: EASE_OUT, delay: 1.45 }}
				>
					{t("splash.tagline")}
				</m.p>
			</div>

			{homage && homage.phase !== "erase" && (
				<m.p
					key={homage.painting.id}
					initial={{ opacity: 0, y: 6 }}
					animate={{ opacity: 1, y: 0 }}
					transition={{ duration: 0.45, ease: EASE_OUT }}
					className="pointer-events-none absolute right-0 bottom-8 left-0 z-10 px-6 text-center font-heading text-sm text-muted-foreground"
				>
					{homage.painting.label}
				</m.p>
			)}

			{!hold && (
				<button
					type="button"
					onClick={advance}
					className="sr-only focus:not-sr-only focus:fixed focus:right-6 focus:bottom-6 focus:z-20 focus:rounded-md focus:bg-card focus:px-3 focus:py-1.5 focus:text-xs focus:text-foreground focus:ring-2 focus:ring-ring"
				>
					{t("splash.skip")}
				</button>
			)}
		</m.main>
	);
}

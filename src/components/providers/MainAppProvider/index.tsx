import { LazyMotion, MotionConfig, domMax, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import ModeTide, { MODE_TIDE_DURATION_MS, MODE_TIDE_SWAP_MS } from "./parts/ModeTide.tsx";
import { useSessionStore } from "@/stores/sessionStore.ts";
import { resolveEntrancePreset } from "@/components/ui/sidebar/utils/entrance.ts";
import { isTypingTarget } from "@/utils/functions/helpers.ts";
import { readMode, writeMode, fetchSettings } from "@/utils/uiPrefs.ts";
import { useSidebarStore } from "@/stores/sidebarStore.ts";
import { onRead, useReaderStore } from "@/stores/readerStore.ts";
import ClipboardMagnetOffer from "@/components/session/parts/ClipboardMagnetOffer.tsx";
import BackupTroubleToast from "@/components/session/parts/BackupTroubleToast.tsx";
import WhenDoneBanner from "@/components/session/parts/WhenDoneBanner.tsx";
import DropAnywhere from "@/components/session/parts/DropAnywhere.tsx";
import GamingRest from "@/components/session/parts/GamingRest.tsx";
import SourcesStoppedToast from "@/components/session/parts/SourcesStoppedToast.tsx";
import SourcesBackToast from "@/components/session/parts/SourcesBackToast.tsx";
import SourcesUpdatedToast from "@/components/session/parts/SourcesUpdatedToast.tsx";
import PlayerSession from "@/components/session/parts/player/PlayerSession.tsx";
import ReaderPickDialog from "@/components/session/parts/reader/ReaderPickDialog.tsx";
import AddToLibrary from "@/components/session/parts/add/AddToLibrary.tsx";
import LibraryJobNotice from "@/components/session/parts/library/LibraryJobNotice.tsx";
import VolumeNotice from "@/components/session/parts/library/VolumeNotice.tsx";
import SessionOverlays from "@/components/session/index.tsx";
import Toasts from "@/components/session/parts/Toasts.tsx";
import PageTransition from "./parts/PageTransition.tsx";
import ShellSidebar from "./parts/ShellSidebar.tsx";
import ShellFrame from "./parts/ShellFrame.tsx";
import { LayoutContext } from "@/utils/hooks/useLayout.ts";
import { useTheme } from "../ThemeProvider.tsx";

import type { EntranceProp, Mode } from "@/types/common.ts";
import type { CollapseMotion } from "./utils/types.ts";
import type { LayoutState } from "@/types/layout.ts";
import type { NavItemDef } from "@/types/nav.ts";

type MainAppProviderProps = {
	children?: ReactNode;
	forceCollapsed?: boolean;
	/** The app nav (declared in `pages/index.tsx`). Sidebar and ⌘K read it through `useLayout().nav`. */
	nav?: ReadonlyArray<NavItemDef>;
};

const NO_NAV: ReadonlyArray<NavItemDef> = [];

// The lock is one of them: they stay while a video has the window, and the sidebar does not.
const OVERLAYS: ReactNode = (
	<>
		<SessionOverlays />
		<GamingRest />
		<WhenDoneBanner />
		<ClipboardMagnetOffer />
		<DropAnywhere />
		<AddToLibrary />
		<SourcesUpdatedToast />
		<SourcesStoppedToast />
		<SourcesBackToast />
		<BackupTroubleToast />
		<PlayerSession />
		<ReaderPickDialog />
		<LibraryJobNotice />
		<VolumeNotice />
		<Toasts />
	</>
);

/**
 * App shell: sidebar plus main column, exposed to pages through `useLayout()`.
 *
 * Mount as a children-only wrapper (`<MainAppProvider>{page}</MainAppProvider>`)
 * or as a route layout (no children → `<PageTransition />` over the outlet).
 * Either way it must render inside the router: the sidebar rows are router links.
 * ponytail: the nav arrives as a prop, not an import, because `pages/index.tsx` already imports this shell.
 * `ShellFrame` owns the sidebar width and everything that moves with it.
 *
 * Trap: ⌘/Ctrl+B toggles the rail with the same spring as the pointer control;
 * ⌘/Ctrl+L locks now. Reduced motion stays instant. Date follows the clock.
 * Do not read `collapsed` here or put it in the layout value: either one re-renders the
 * whole page on the click, which is the frame the animation should start on.
 *
 * @example
 * ```tsx
 * <MainAppProvider>
 *   <HomePage />
 * </MainAppProvider>
 * ```
 */
export default function MainAppProvider({ children, forceCollapsed = false, nav = NO_NAV }: MainAppProviderProps): ReactNode {
	// Refs
	const tideSwapRef = useRef<number | null>(null);
	const tideEndRef = useRef<number | null>(null);
	const mainRef = useRef<HTMLElement>(null);

	// State
	const [motionMode, setMotionMode] = useState<CollapseMotion>("animate");
	const [tideTarget, setTideTarget] = useState<Mode | null>(null);
	const [entrance, setEntrance] = useState<EntranceProp>("auto");
	const [mode, setModeState] = useState<Mode>(readMode);
	const [tideWave, setTideWave] = useState<number>(0);
	const modeRef = useRef<Mode>(mode);

	// Hooks
	const storeSetCollapsed = useSidebarStore((s) => s.setCollapsed);
	const setHemisphere = useSidebarStore((s) => s.setHemisphere);
	const { theme, setTheme, palette, setPalette } = useTheme();
	const hemisphere = useSidebarStore((s) => s.hemisphere);
	const setScene = useSidebarStore((s) => s.setScene);
	const setHour = useSidebarStore((s) => s.setHour);
	const scene = useSidebarStore((s) => s.scene);
	const hour = useSidebarStore((s) => s.hour);
	const reduce = Boolean(useReducedMotion());

	// Constants
	const collapseMotion: CollapseMotion = reduce ? "instant" : motionMode;
	const preset = resolveEntrancePreset(entrance, palette);

	// Memoized Functions
	const setMode = useCallback(
		(next: Mode): void => {
			if (next === modeRef.current) return;
			if (tideSwapRef.current !== null) window.clearTimeout(tideSwapRef.current);
			if (tideEndRef.current !== null) window.clearTimeout(tideEndRef.current);

			if (reduce) {
				modeRef.current = next;
				setModeState(next);
				writeMode(next);
				return;
			}

			setTideTarget(next);
			setTideWave((wave) => wave + 1);
			tideSwapRef.current = window.setTimeout(() => {
				modeRef.current = next;
				setModeState(next);
				writeMode(next);
				tideSwapRef.current = null;
			}, MODE_TIDE_SWAP_MS);
			tideEndRef.current = window.setTimeout(() => {
				setTideTarget(null);
				tideEndRef.current = null;
			}, MODE_TIDE_DURATION_MS);
		},
		[reduce],
	);

	const setCollapsed = useCallback(
		(next: boolean): void => {
			setMotionMode("animate");
			// While reading it is only for now: the setting is not the reader's.
			if (onRead()) useReaderStore.setState({ sidebar: !next });
			else storeSetCollapsed(next);
		},
		[storeSetCollapsed],
	);

	const toggleCollapsed = useCallback(
		(_source: "pointer" | "keyboard" = "pointer"): void => {
			const collapsed = onRead() ? !useReaderStore.getState().sidebar : useSidebarStore.getState().collapsed;
			setCollapsed(!(forceCollapsed || collapsed));
		},
		[forceCollapsed, setCollapsed],
	);

	const shownNav = useMemo(
		() => nav.map((item) => (item.children ? { ...item, children: item.children.filter(({ only }) => only === undefined || only === mode) } : item)),
		[nav, mode],
	);

	const value = useMemo<LayoutState>(
		() => ({
			setCollapsed,
			toggleCollapsed,
			scene,
			setScene,
			hemisphere,
			setHemisphere,
			palette,
			setPalette,
			theme,
			setTheme,
			mode,
			setMode,
			hour,
			setHour,
			entrance,
			setEntrance,
			mainRef,
			nav: shownNav,
		}),
		[
			setCollapsed,
			toggleCollapsed,
			scene,
			setScene,
			hemisphere,
			setHemisphere,
			palette,
			setPalette,
			theme,
			setTheme,
			mode,
			setMode,
			hour,
			setHour,
			entrance,
			shownNav,
		],
	);

	// Functions
	function bindShellShortcuts(): () => void {
		function onKey(event: KeyboardEvent): void {
			if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || isTypingTarget(event.target)) return;
			const key = event.key.toLowerCase();
			if (key === "b") {
				event.preventDefault();
				toggleCollapsed("keyboard");
				return;
			}
			if (key === "l") {
				event.preventDefault();
				useSessionStore.getState().lock();
			}
		}
		window.addEventListener("keydown", onKey);
		return (): void => window.removeEventListener("keydown", onKey);
	}

	function publishLayout(): () => void {
		window.__entenLayout = value;
		return (): void => {
			delete window.__entenLayout;
		};
	}

	// Effects
	useEffect(bindShellShortcuts, [toggleCollapsed]);
	useEffect(publishLayout, [value]);

	useEffect(() => {
		let cancelled = false;
		void fetchSettings().then((settings) => {
			if (cancelled || !settings) return;
			if (settings.mode === "anime" || settings.mode === "manga") {
				modeRef.current = settings.mode;
				setModeState(settings.mode);
				writeMode(settings.mode);
			}
			storeSetCollapsed(settings.sidebar === "collapsed");
		});
		return (): void => {
			cancelled = true;
		};
	}, [storeSetCollapsed]);

	useEffect(() => {
		return (): void => {
			if (tideSwapRef.current !== null) window.clearTimeout(tideSwapRef.current);
			if (tideEndRef.current !== null) window.clearTimeout(tideEndRef.current);
		};
	}, []);

	return (
		<LazyMotion features={domMax} strict>
			<MotionConfig reducedMotion="user">
				<LayoutContext.Provider value={value}>
					<ShellFrame
						mode={mode}
						preset={preset}
						mainRef={mainRef}
						overlays={OVERLAYS}
						motion={collapseMotion}
						forceCollapsed={forceCollapsed}
						sidebar={<ShellSidebar setMotionMode={setMotionMode} />}
						tide={<ModeTide target={tideTarget} waveId={tideWave} />}
					>
						{children ?? <PageTransition />}
					</ShellFrame>
				</LayoutContext.Provider>
			</MotionConfig>
		</LazyMotion>
	);
}

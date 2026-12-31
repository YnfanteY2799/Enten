import { XIcon } from "@phosphor-icons/react";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { useEffect, useRef, type ReactNode } from "react";
import { EASE_OUT_STRONG } from "@/utils/consts/ease.ts";
import { cn } from "@/utils/functions/helpers.ts";
import RoundButton from "./RoundButton.tsx";
import { m, useReducedMotion } from "motion/react";

type WatchPanelProps = { title: string; onClose: () => void; className?: string; children: ReactNode };

/**
 * A panel at the side of the video, or of the pages. It is solid enough to read over any picture: the page cannot blur what lies under it.
 *
 * @example
 * ```tsx
 * <WatchPanel title="Sound" onClose={close}><SoundPanel … /></WatchPanel>
 * ```
 */
export default function WatchPanel({ title, onClose, className, children }: WatchPanelProps): ReactNode {
	// Refs
	const ref = useRef<HTMLElement>(null);

	// Hooks
	const t = useT();
	const from = useReducedMotion() ? 0 : 24;

	// Effects
	useEffect(() => ref.current?.focus({ preventScroll: true }), []);

	return (
		<m.aside
			ref={ref}
			tabIndex={-1}
			aria-label={title}
			data-watch-panel
			initial={{ opacity: 0, x: from }}
			exit={{ opacity: 0, x: from, transition: { duration: 0.14 } }}
			animate={{ opacity: 1, x: 0, transition: { duration: 0.26, ease: EASE_OUT_STRONG } }}
			className={cn(
				"absolute top-18 right-4 bottom-30 z-20 flex w-[360px] max-w-[calc(100%-2rem)] flex-col overflow-clip rounded-2xl border border-white/15 bg-black/88 text-white outline-none",
				className,
			)}
		>
			<header className="flex items-center gap-2 border-b border-white/10 py-2 ps-4 pe-2">
				<h2 className="flex-1 text-[14.5px] font-semibold">{title}</h2>
				<RoundButton icon={XIcon} label={t("watch.panel.close", { title })} onClick={onClose} className="size-9" />
			</header>
			<div className="min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:rgb(255_255_255/0.3)_transparent] overflow-y-auto overscroll-contain p-4 text-[13.5px]">
				{children}
			</div>
		</m.aside>
	);
}

/** A small heading inside a panel. */
export function PanelTitle({ children }: { children: ReactNode }): ReactNode {
	return <h3 className="mt-5 mb-1.5 text-[12.5px] font-semibold text-white/70 first:mt-0">{children}</h3>;
}

/** A fact with its value on the right. */
export function PanelRow({ name, children }: { name: string; children: ReactNode }): ReactNode {
	return (
		<div className="flex items-baseline justify-between gap-4 border-b border-white/8 py-2.5 last:border-0">
			<dt className="shrink-0 text-white/75">{name}</dt>
			<dd className="m-0 min-w-0 text-right break-words">{children}</dd>
		</div>
	);
}

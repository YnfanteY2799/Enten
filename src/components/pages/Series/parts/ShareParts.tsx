import { CheckIcon, ClockIcon, CopyIcon, EyeIcon, PlugsIcon, UserIcon, type Icon } from "@phosphor-icons/react";
import useCopied from "@/components/pages/Search/utils/useCopied.ts";
import Button from "@/components/ui/animated/form/button/index.tsx";
import { FIELD_CLASS } from "@/utils/consts/classes.ts";
import { useT } from "@/utils/i18n/IntlProvider.tsx";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/** What to know before the link is made. */
const POINTS: ReadonlyArray<{ name: string; icon: Icon }> = [
	{ name: "open", icon: ClockIcon },
	{ name: "port", icon: PlugsIcon },
	{ name: "seen", icon: EyeIcon },
	{ name: "you", icon: UserIcon },
];

/**
 * What sharing means, before anyone presses *Make the link* (D-78).
 *
 * @example
 * ```tsx
 * <SharePoints />
 * ```
 */
export function SharePoints({ className }: { className?: string }): ReactNode {
	// Hooks
	const t = useT();

	return (
		<ul className={cn("m-0 flex list-none flex-col gap-3 p-0 text-[14px] leading-relaxed", className)}>
			{POINTS.map(({ name, icon: Glyph }) => (
				<li key={name} className="flex gap-3">
					<Glyph aria-hidden weight="duotone" className="mt-0.5 size-5 shrink-0 text-primary" />
					{t(`series.share.point.${name}`)}
				</li>
			))}
		</ul>
	);
}

/**
 * The magnet link that was made, and *Copy*.
 *
 * @example
 * ```tsx
 * <ShareLinkField magnet={link.magnet} />
 * ```
 */
export function ShareLinkField({ magnet }: { magnet: string }): ReactNode {
	// Hooks
	const t = useT();
	const [copied, copy] = useCopied();

	return (
		<div className="flex gap-2">
			<input
				readOnly
				value={magnet}
				aria-label={t("series.share.link")}
				onFocus={(event): void => event.target.select()}
				className={cn(FIELD_CLASS, "h-10 min-w-0 flex-1 font-mono text-[12.5px]")}
			/>
			<Button type="button" className="h-10 rounded-full px-5" onClick={(): void => void copy(magnet)}>
				{copied ? <CheckIcon aria-hidden weight="bold" className="size-4" /> : <CopyIcon aria-hidden weight="bold" className="size-4" />}
				{t(copied ? "series.share.copied" : "series.share.copy")}
			</Button>
		</div>
	);
}

type StopShareProps = {
	busy: boolean;
	/** There is something else to press first. */
	quiet: boolean;
	onStop: () => void;
};

/**
 * *Stop sharing*.
 *
 * @example
 * ```tsx
 * <StopShare busy={busy} quiet={false} onStop={stop} />
 * ```
 */
export function StopShare({ busy, quiet, onStop }: StopShareProps): ReactNode {
	// Hooks
	const t = useT();

	return (
		<Button
			type="button"
			data-stop-share
			disabled={busy}
			variant={quiet ? "ghost" : "default"}
			onClick={onStop}
			className={cn("mr-auto h-9 rounded-full px-4 text-[13px]", quiet && "border border-border/70")}
		>
			{t("library.shared.stop")}
		</Button>
	);
}

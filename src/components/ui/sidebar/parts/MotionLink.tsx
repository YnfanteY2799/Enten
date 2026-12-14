import { m, type HTMLMotionProps } from "motion/react";
import { useHref, useLinkClickHandler } from "react-router";

import type { ReactNode } from "react";

type MotionLinkProps = Omit<HTMLMotionProps<"a">, "href"> & { to: string };

/**
 * Router link with motion props (hover, tap, entrance spreads): a real href, plain click for in-app navigation, modifier clicks left to the browser.
 *
 * Trap: do not use `m.create(Link)`. The router's `Link` hands its `<a>` a fresh merged ref callback on every render, so React
 * detaches and re-attaches it, and motion unmounts and re-mounts the element's visual element each time. Every row then replays
 * its entrance on each route change (the whole sidebar blinks). `m.a` keeps one stable ref.
 *
 * @example
 * ```tsx
 * <MotionLink to="/Sources" whileTap={{ scale: 0.97 }}>Sources</MotionLink>
 * ```
 */
export default function MotionLink({ to, onClick, ...rest }: MotionLinkProps): ReactNode {
	// Hooks
	const href = useHref(to);
	const navigate = useLinkClickHandler<HTMLAnchorElement>(to);

	// Functions
	function handleClick(event: Parameters<NonNullable<MotionLinkProps["onClick"]>>[0]): void {
		onClick?.(event);
		if (!event.defaultPrevented) navigate(event);
	}

	return <m.a {...rest} href={href} onClick={handleClick} />;
}

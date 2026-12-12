import { MOTION_EASE_OUT } from "@/components/ui/animated/shared/motion-presets.ts";
import { m, type HTMLMotionProps, type Variants } from "motion/react";
import { cn } from "@/utils/functions/helpers.ts";

import type { ReactNode } from "react";

/**
 * Page entrance: each block rises 12 px and fades in, 50 ms apart.
 * Opacity and y only — a filter blur would leave `filter: blur(0)` on the node
 * and cut backdrop-filter children off from the layer behind them.
 */
const PAGE_HOST: Variants = { hidden: {}, visible: { transition: { staggerChildren: 0.05, delayChildren: 0.03 } } };

const PAGE_ITEM: Variants = {
	hidden: { opacity: 0, y: 12 },
	visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: MOTION_EASE_OUT } },
};

const PAGE_SHELL_CLASS = "w-full px-10 pt-9 pb-16 max-md:px-4 max-md:pt-3 max-md:pb-8 2xl:px-14";

type PageShellProps = {
	children: ReactNode;
	className?: string;
} & Omit<HTMLMotionProps<"div">, "children" | "initial" | "animate" | "variants">;

type PageItemProps = {
	children: ReactNode;
	className?: string;
} & Omit<HTMLMotionProps<"div">, "children" | "variants">;

function PageShellRoot({ children, className, ...rest }: PageShellProps): ReactNode {
	return (
		<m.div initial="hidden" animate="visible" variants={PAGE_HOST} className={cn(PAGE_SHELL_CLASS, className)} {...rest}>
			{children}
		</m.div>
	);
}

function PageItem({ children, className, ...rest }: PageItemProps): ReactNode {
	return (
		<m.div variants={PAGE_ITEM} className={className} {...rest}>
			{children}
		</m.div>
	);
}

/**
 * Full-width page chrome with staggered Motion entrance. Shared by Sources / Settings-style pages.
 *
 * Trap: keep host/item motion opacity+y only — blur on the host poisons backdrop-filter descendants.
 *
 * @example
 * ```tsx
 * <PageShell>
 *   <PageShell.Item>Header</PageShell.Item>
 *   <PageShell.Item>Body</PageShell.Item>
 * </PageShell>
 * ```
 */
const PageShell = Object.assign(PageShellRoot, { Item: PageItem });
export default PageShell;

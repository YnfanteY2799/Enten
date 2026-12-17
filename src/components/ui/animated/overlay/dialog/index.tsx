/**
 * @module animated/dialog
 *
 * Responsive animated dialog built on {@link https://base-ui.com/react/components/dialog | Base UI Dialog}
 * and {@link https://motion.dev/docs/react-motion | Motion}.
 *
 * ## Overview
 *
 * Compound component API (similar to Radix/shadcn) that renders:
 *
 * - **Drawer shell** (≤ 1023px) — bottom sheet with drag handle, drag-to-dismiss, and optional
 *   snap-to-fullscreen gestures.
 * - **Modal shell** (≥ 1024px) — centered or edge-docked panel with spring animations and an
 *   optional animated close button.
 *
 * Accessibility (focus trap, `aria-*`, title/description roles) is delegated to Base UI.
 * Enter/exit choreography is handled by Motion + `AnimatePresence`.
 * Drawer/modal layout uses SSR-safe `useSyncExternalStore` media queries (mobile-first).
 * `prefers-reduced-motion` disables panel/backdrop animation while preserving dismiss behaviour.
 *
 * ## Quick start
 *
 * @example Basic usage (uncontrolled)
 * ```tsx
 * import {
 *   Dialog,
 *   Trigger,
 *   Content,
 *   Header,
 *   Title,
 *   Description,
 *   DialogFooter,
 *   Close,
 * } from "@/components/ui/animated/overlay/dialog";
 *
 * <Dialog>
 *   <Trigger render={<Button>Open</Button>} />
 *   <Content showCloseButton>
 *     <Header>
 *       <Title>Edit profile</Title>
 *       <Description>Make changes here.</Description>
 *     </Header>
 *     <DialogFooter>
 *       <Close render={<Button variant="outline">Cancel</Button>} />
 *       <Button type="submit">Save</Button>
 *     </DialogFooter>
 *   </Content>
 * </Dialog>
 * ```
 *
 * @example Controlled + custom motion
 * ```tsx
 * const [open, setOpen] = useState<boolean>(false);
 *
 * <Dialog open={open} onOpenChange={setOpen}>
 *   <Trigger render={<Button>Open</Button>} />
 *   <Content
 *     open={open}
 *     onOpenChange={setOpen}
 *     animation="pop"
 *     backdrop="blur"
 *     position="center"
 *     size="lg"
 *     dismissible
 *   >
 *     …
 *   </Content>
 * </Dialog>
 * ```
 *
 * @example Controlled lightbox (no trigger — open from app state)
 * ```tsx
 * const [previewUrl, setPreviewUrl] = useState<string | null>(null);
 *
 * <Dialog open={!!previewUrl} onOpenChange={(open) => !open && setPreviewUrl(null)}>
 *   <Content
 *     animation="pop"
 *     backdrop="blur"
 *     size="xl"
 *     className="border-none bg-transparent p-0 shadow-none"
 *   >
 *     <Header className="sr-only">
 *       <Title>Image preview</Title>
 *     </Header>
 *     {previewUrl ? <img src={previewUrl} alt="" className="w-full rounded-lg object-contain" /> : null}
 *   </Content>
 * </Dialog>
 * ```
 *
 * ## Responsive behaviour
 *
 * | Viewport | Shell | Breakpoint |
 * |----------|-------|------------|
 * | Mobile + tablet (≤ 1023px) | Bottom/top drawer (`MEDIA_QUERIES.DRAWER`) | below `lg` |
 * | Desktop (≥ 1024px) | Modal per `position` + `size` | `lg` and up |
 *
 * Resizing while open keeps the layout locked until the dialog closes (no mid-session shell swap).
 * Use `size` for width; `className` for visual overrides on the panel (borders, padding, etc.).
 *
 * ## Compound API
 *
 * | Export | Role |
 * |--------|------|
 * | `Dialog` | Root state container (controlled or uncontrolled) |
 * | `Trigger` | Opens the dialog |
 * | `Content` | Animated backdrop + panel (drawer or modal) |
 * | `Close` | Explicit dismiss control (footer actions) |
 * | `Portal` | Low-level portal passthrough |
 * | `Header`, `Body`, `Title`, `Description` | Layout + a11y regions |
 * | `DialogFooter` / `Footer` | Bottom action row (stacks on mobile) |
 *
 * ## Scroll behaviour
 *
 * `scrollBehavior="inside"` (or `scrollable`) caps the panel and scrolls {@link Body}.
 * `scrollBehavior="outside"` scrolls the viewport wrapper so the whole panel moves.
 *
 * ## Base UI mapping
 *
 * | This module | Base UI | Notes |
 * |-------------|---------|-------|
 * | `Dialog` | `Dialog.Root` | Adds exit-animation wiring (`preventUnmountOnClose`, `actionsRef`) |
 * | `Trigger` | `Dialog.Trigger` | Supports legacy Radix `asChild` → `render` |
 * | `Close` | `Dialog.Close` | Same `asChild` → `render` mapping |
 * | `Portal` | `Dialog.Portal` | `keepMounted` keeps the portal through Motion exit |
 * | `Content` | `Dialog.Backdrop` + `Dialog.Popup` | Motion-owned DOM via `render` |
 * | `Title` | `Dialog.Title` | Animated typography tokens |
 * | `Description` | `Dialog.Description` | Muted helper text |
 *
 * ## Exit animation lifecycle
 *
 * 1. Close requested → `Dialog` calls `eventDetails.preventUnmountOnClose()` so Base UI
 *    keeps the portal mounted.
 * 2. `AnimatePresence` runs Motion exit on backdrop + panel.
 * 3. `onExitComplete` → `actionsRef.current.unmount()` releases the portal
 *    (skipped when `keepMounted`; `useMenuShellExitUnmount` is the fallback if Motion never fires).
 *
 * @see {@link ./utils.ts} for motion presets, breakpoints, and layout tokens.
 */
import { useOverlayKeepMounted } from "@/components/ui/animated/shared/OverlayKeepMountedContext.tsx";
import DialogDrawerPanel from "@/components/ui/animated/overlay/dialog/parts/DialogDrawerPanel.tsx";
import { useMenuShellExitUnmount } from "@/components/ui/animated/shared/menu-shell-lifecycle.ts";
import { AnimatedErrorBoundary } from "@/components/ui/animated/shared/AnimatedErrorBoundary.tsx";
import DialogModalPanel from "@/components/ui/animated/overlay/dialog/parts/DialogModalPanel.tsx";
import { AnimatePresence, m, type Transition } from "motion/react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "@/utils/functions/helpers";
import {
	memo,
	useRef,
	useMemo,
	Children,
	useState,
	useEffect,
	useContext,
	useCallback,
	createContext,
	isValidElement,
	useLayoutEffect,
	useSyncExternalStore,
	type ComponentProps,
	type CSSProperties,
	type ReactElement,
	type RefObject,
	type ReactNode,
	type Ref,
} from "react";
import {
	getDrawerLayoutServerSnapshot,
	desktopModalWrapperClasses,
	sanitizeDialogPopupStyle,
	getDialogBackdropZIndex,
	reducedMotionTransition,
	getSlideDockShellClass,
	resolveDialogScrollMode,
	getMediaQuerySnapshot,
	subscribeToMediaQuery,
	getNestedDialogCount,
	getDialogPanelZIndex,
	DRAWER_STACK_PEEK_PX,
	drawerStackSpring,
	backdropClasses,
	MEDIA_QUERIES,
	type DialogScrollMode,
	type ModalContentProps,
	type InnerModalProps,
} from "./utils.ts";

/** Imperative handle exposed on `Dialog.Root` via `actionsRef` (close, unmount). */
export type DialogRootActions = DialogPrimitive.Root.Actions;

/** Second argument to {@link Dialog} `onOpenChange` — includes `preventUnmountOnClose()`. */
export type DialogRootChangeEventDetails = DialogPrimitive.Root.ChangeEventDetails;

/** @internal Passed from {@link Dialog} to {@link Content} for post-exit `unmount()`. */
const DialogActionsContext = createContext<RefObject<DialogRootActions | null> | null>(null);

/** @internal Syncs {@link ModalContentProps.dismissible} to root `disablePointerDismissal`. */
const DialogDismissibleContext = createContext<((dismissible: boolean | null) => void) | null>(null);

/** @internal Mirrors open state so {@link Content} works without an explicit `open` prop. */
const DialogOpenContext = createContext<boolean | undefined>(undefined);

/** @internal Propagates resolved scroll mode to {@link Body} (`inside` only scrolls the body). */
const DialogScrollModeContext = createContext<DialogScrollMode>(false);

/** @internal Nesting depth for stacked modals (-1 = outside any dialog). */
const DialogDepthContext = createContext(-1);

interface DialogCloseStackEntry {
	close: () => void;
	dismissible: boolean;
}

interface DialogCloseStackContextValue {
	stackRef: RefObject<Array<DialogCloseStackEntry>>;
	registerClose: (close: () => void, dismissible: boolean) => () => void;
	closeTopmost: () => void;
}

/** @internal Shared close stack for nested dialogs — backdrop dismisses the topmost layer. */
const DialogCloseStackContext = createContext<DialogCloseStackContextValue | null>(null);

/** Mobile-first fallback when drawer media query is not subscribed (dialog closed). */
const DRAWER_LAYOUT_WHEN_IDLE = true;

/**
 * SSR-safe media query that only subscribes while `enabled` — avoids resize-driven
 * re-renders when the dialog is closed.
 */
function useGatedMediaQuery(query: string, enabled: boolean, getServerSnapshot: () => boolean, idleValue: boolean): boolean {
	// Refs
	const cachedRef = useRef(idleValue);

	// Memoized Functions
	const subscribe = useCallback(
		(onStoreChange: () => void): (() => void) => (!enabled ? () => {} : subscribeToMediaQuery(query, onStoreChange)),
		[enabled, query],
	);

	const getSnapshot = useCallback((): boolean => {
		if (!enabled) return cachedRef.current;
		const next = getMediaQuerySnapshot(query);
		cachedRef.current = next;
		return next;
	}, [enabled, query]);

	return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** SSR-safe drawer breakpoint — subscribed only while the dialog is open. */
function useIsDrawerLayout(enabled: boolean): boolean {
	return useGatedMediaQuery(MEDIA_QUERIES.DRAWER, enabled, getDrawerLayoutServerSnapshot, DRAWER_LAYOUT_WHEN_IDLE);
}

/** SSR-safe `prefers-reduced-motion` — subscribed only while the dialog is open. */
function usePrefersReducedMotion(enabled: boolean): boolean {
	return useGatedMediaQuery(MEDIA_QUERIES.PREFERS_REDUCED_MOTION, enabled, () => false, false);
}

/**
 * Locks drawer vs modal layout for the duration of an open session so resizing
 * the viewport does not swap shells mid-dialog.
 */
function useLockedDrawerLayout(resolvedOpen: boolean): boolean {
	// State
	const [lockedIsDrawer, setLockedIsDrawer] = useState<boolean | null>(null);

	// Hooks
	const isDrawerViewport = useIsDrawerLayout(resolvedOpen);

	// Lock on the open edge, clear on close — during render so the first open frame never swaps shells.
	const nextLocked = resolvedOpen ? (lockedIsDrawer ?? isDrawerViewport) : null;
	if (nextLocked !== lockedIsDrawer) setLockedIsDrawer(nextLocked);

	return lockedIsDrawer ?? isDrawerViewport;
}

type DialogRootProps = ComponentProps<typeof DialogPrimitive.Root>;

type DialogTriggerProps = ComponentProps<typeof DialogPrimitive.Trigger> & {
	/**
	 * Radix compatibility — merges the single child into Base UI's `render` prop.
	 * Prefer `render={<Button />}` for new code.
	 */
	asChild?: boolean;
};

type DialogCloseProps = ComponentProps<typeof DialogPrimitive.Close> & {
	/** @see DialogTriggerProps.asChild */
	asChild?: boolean;
};

type DialogRenderComposeProps = { asChild?: boolean; children?: ReactNode; render?: unknown; nativeButton?: boolean };

/** @internal Maps Radix `asChild` / lone child to Base UI `render`. */
function composeDialogRender<P extends object>({ asChild, children, render, nativeButton, ...rest }: DialogRenderComposeProps & P) {
	if (asChild || (Children.count(children) === 1 && isValidElement(children))) {
		const child = Children.only(children) as ReactElement;
		return { ...rest, render: render ?? child, nativeButton: nativeButton ?? (typeof child.type === "string" ? child.type === "button" : false) };
	}

	return { ...rest, render, nativeButton, children };
}

type DialogPortalProps = ComponentProps<typeof DialogPrimitive.Portal>;

/**
 * Portals dialog children to `document.body` (or custom `container`).
 *
 * Animated {@link Content} passes `keepMounted` so the portal survives through Motion exit.
 */
export function Portal({ keepMounted: keepMountedProp, ...rest }: DialogPortalProps): ReactNode {
	const keepMounted = useOverlayKeepMounted(keepMountedProp);
	return <DialogPrimitive.Portal data-slot="dialog-portal" keepMounted={keepMounted} {...rest} />;
}

/**
 * Opens the dialog when activated.
 *
 * Use the Base UI `render` prop to compose with custom elements (e.g. `Button`).
 *
 * @example
 * ```tsx
 * <Trigger render={<Button variant="outline">Settings</Button>} />
 * ```
 */
export function Trigger({ asChild, children, render, nativeButton, className, ...rest }: DialogTriggerProps): ReactNode {
	const triggerProps = composeDialogRender({ asChild, children, render, nativeButton, className, ...rest }) as ComponentProps<typeof DialogPrimitive.Trigger>;

	return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...triggerProps} />;
}

/**
 * Closes the dialog when activated — for explicit footer actions (Cancel, etc.).
 *
 * This is **not** the animated ✕ controlled by {@link ModalContentProps.showCloseButton}.
 * Use `showCloseButton` on {@link Content} for the top-right dismiss control.
 *
 * @example
 * ```tsx
 * <Close render={<Button variant="ghost">Cancel</Button>} />
 * ```
 */
export function Close({ asChild, children, render, nativeButton, className, ...rest }: DialogCloseProps): ReactNode {
	const closeProps = composeDialogRender({ asChild, children, render, nativeButton, className, ...rest }) as ComponentProps<typeof DialogPrimitive.Close>;

	return <DialogPrimitive.Close data-slot="dialog-close" {...closeProps} />;
}

/**
 * Accessible dialog title (`<h2>`). Required for screen readers when the dialog has a heading.
 */
export function Title({ ref, className, ...rest }: ComponentProps<typeof DialogPrimitive.Title>): ReactNode {
	return <DialogPrimitive.Title ref={ref} data-slot="dialog-title" className={cn("text-lg leading-none font-semibold tracking-tight", className)} {...rest} />;
}

/**
 * Accessible description paragraph linked to the dialog via `aria-describedby`.
 */
export function Description({ ref, className, ...rest }: ComponentProps<typeof DialogPrimitive.Description>): ReactNode {
	return <DialogPrimitive.Description ref={ref} data-slot="dialog-description" className={cn("text-sm text-muted-foreground", className)} {...rest} />;
}

/** Top section wrapper — title, description, and optional leading content. */
export function Header({ className, ...rest }: ComponentProps<"div">): ReactNode {
	return <div data-slot="dialog-header" className={cn("flex shrink-0 flex-col gap-1.5", className)} {...rest} />;
}

/**
 * Scrollable main content region.
 *
 * Scrolls when {@link Content} uses `scrollBehavior="inside"` (or `scrollable`).
 * With `scrollBehavior="outside"`, the viewport wrapper scrolls instead — pass
 * `scrollable={true}` here only if you still want an inner scroll region.
 * Without a {@link Body}, the whole inner area scrolls on `inside`.
 */
export function Body({ scrollable: scrollableProp, className, ...rest }: ComponentProps<"div"> & { scrollable?: boolean }): ReactNode {
	// Hooks
	const scrollMode = useContext(DialogScrollModeContext);

	// Constants
	const scrollable = scrollableProp ?? scrollMode === "inside";

	return (
		<div
			data-slot="dialog-body"
			className={cn("min-h-0 flex-1 py-4", scrollable && "touch-pan-y scrollbar-thin overflow-y-auto overscroll-contain", className)}
			{...rest}
		/>
	);
}

/** @internal Sync tree walk — detects {@link Body} without a mount-time layout flash. */
function treeContainsDialogBody(node: ReactNode): boolean {
	let found = false;

	Children.forEach(node, (child) => {
		if (found || !isValidElement(child)) return;

		if (child.type === Body) {
			found = true;
			return;
		}

		const childProps = child.props as { children?: ReactNode; "data-slot"?: string };
		if (childProps["data-slot"] === "dialog-body") {
			found = true;
			return;
		}

		if (childProps.children !== undefined && treeContainsDialogBody(childProps.children)) found = true;
	});

	return found;
}

/** @internal Motion shell — drawer sheet or desktop panel. */
const InnerModal = memo(function InnerModal(props: InnerModalProps): ReactNode {
	// Props
	const {
		children,
		isDrawer,
		size = "default",
		scrollMode = false,
		dismissible = true,
		animation = "slide",
		position = "center",
		reduceMotion = false,
		showCloseButton = false,
		...rest
	} = props;

	// Memoized Constants
	const hasDialogBody = useMemo(() => treeContainsDialogBody(children), [children]);

	const panelProps = { ...rest, size, scrollMode, dismissible, animation, position, reduceMotion, showCloseButton, hasDialogBody };

	return isDrawer ? <DialogDrawerPanel {...panelProps}>{children}</DialogDrawerPanel> : <DialogModalPanel {...panelProps}>{children}</DialogModalPanel>;
});

interface DialogAnimatedBackdropRenderProps {
	className?: string;
	style?: CSSProperties;
	ref?: Ref<HTMLDivElement>;
}

interface DialogBackdropProps extends DialogAnimatedBackdropRenderProps {
	backdropTransition: Transition;
	backdropClass: string;
	reduceMotion: boolean;
	dismissible: boolean;
	backdropZIndex: number;
	onClick?: ComponentProps<"div">["onClick"];
}

/** @internal Memoized backdrop layer — stable sibling for Base UI `render`. */
function DialogBackdrop({
	className: backdropClassName,
	style,
	ref: backdropRef,
	backdropTransition,
	reduceMotion,
	dismissible,
	backdropClass,
	backdropZIndex,
	onClick,
}: DialogBackdropProps): ReactNode {
	const closeStack = useContext(DialogCloseStackContext);

	const handleClick = useCallback(
		(event: React.MouseEvent<HTMLDivElement>): void => {
			if (!dismissible) return;
			if (closeStack) {
				closeStack.closeTopmost();
				return;
			}
			onClick?.(event);
		},
		[dismissible, closeStack, onClick],
	);

	return (
		<m.div
			ref={backdropRef}
			onClick={handleClick}
			style={{ ...style, zIndex: backdropZIndex }}
			exit={{ opacity: 0, transition: backdropTransition }}
			initial={reduceMotion ? { opacity: 1 } : { opacity: 0 }}
			animate={{ opacity: 1, transition: backdropTransition }}
			className={cn("fixed inset-0", backdropClass, backdropClassName)}
		/>
	);
}

interface DialogAnimatedPopupRenderProps {
	ref?: Ref<HTMLDivElement>;
	style?: CSSProperties;
	className?: string;
}

interface DialogAnimatedPopupProps {
	popup: DialogAnimatedPopupRenderProps & Omit<ComponentProps<"div">, keyof DialogAnimatedPopupRenderProps>;
	modalProps: Omit<InnerModalProps, "children" | "panelZIndex">;
	slideShellClass: string | null;
	children: ReactNode;
	isDrawer: boolean;
}

/** @internal Memoized popup shell — stable sibling for Base UI `render`. */
const DialogAnimatedPopup = memo(function DialogAnimatedPopup({ popup, isDrawer, slideShellClass, modalProps, children }: DialogAnimatedPopupProps): ReactNode {
	// Constants
	const { className: popupClassName, style, ref: popupRef, ...popupRest } = popup;
	const scrollOutside = modalProps.scrollMode === "outside";

	// Hooks
	const depth = useContext(DialogDepthContext);

	const panelZIndex = getDialogPanelZIndex(depth);
	const stackFromTop = modalProps.position === "top";
	const nestedDialogCount = getNestedDialogCount(style);
	const popupLayoutStyle = sanitizeDialogPopupStyle(style);

	const stackScale = 1 - nestedDialogCount * 0.012;
	const stackOffset = nestedDialogCount * DRAWER_STACK_PEEK_PX;
	const modalWrapperPosition = modalProps.position === "top" || modalProps.position === "bottom" ? modalProps.position : ("center" as const);

	const drawerStackAnimate = useMemo(
		() => ({ y: nestedDialogCount > 0 ? (stackFromTop ? stackOffset : -stackOffset) : 0, scale: nestedDialogCount > 0 ? stackScale : 1 }),
		[nestedDialogCount, stackFromTop, stackOffset, stackScale],
	);

	if (isDrawer) {
		return (
			<div
				{...popupRest}
				ref={popupRef}
				style={{ ...popupLayoutStyle, zIndex: panelZIndex }}
				className={cn("group/dialog pointer-events-none fixed inset-0 outline-none data-nested-dialog-open:pointer-events-none", popupClassName)}
			>
				<m.div
					className="h-full w-full"
					animate={drawerStackAnimate}
					transition={modalProps.reduceMotion ? { duration: 0 } : drawerStackSpring}
					style={{ transformOrigin: stackFromTop ? "top center" : "bottom center" }}
				>
					<InnerModal {...modalProps} panelZIndex={panelZIndex}>
						{children}
					</InnerModal>
				</m.div>
			</div>
		);
	}

	return (
		<div
			{...popupRest}
			ref={popupRef}
			style={{ ...popupLayoutStyle, zIndex: panelZIndex }}
			className={cn(
				"group/dialog pointer-events-none outline-none data-nested-dialog-open:pointer-events-none",
				slideShellClass ??
					cn(
						"fixed inset-0 flex justify-center",
						// Keep pointer-events-none so empty-area clicks hit the backdrop (no static onClick).
						// Wheel over the panel still scrolls this overflow ancestor.
						scrollOutside
							? "items-start overflow-x-hidden overflow-y-auto overscroll-contain py-0"
							: desktopModalWrapperClasses[modalWrapperPosition],
					),
				!slideShellClass && "fixed",
				popupClassName,
			)}
		>
			<InnerModal {...modalProps} panelZIndex={panelZIndex}>
				{children}
			</InnerModal>
		</div>
	);
});

/**
 * Animated dialog surface — backdrop + panel with responsive drawer/modal layouts.
 *
 * Renders inside {@link Portal} with `keepMounted` and coordinates exit animations
 * with {@link Dialog} via internal context. Reads open state from context when the
 * `open` prop is omitted (uncontrolled usage).
 *
 * ### Drawer gestures (≤ 1023px)
 *
 * Drag the **handle** (not the sheet body) when `dismissible`:
 *
 * - **Bottom sheet** — drag down to dismiss; drag up to expand to fullscreen (`100dvh`)
 * - **Top sheet** — drag up to dismiss; drag down to expand to fullscreen
 * - Fast flings use velocity thresholds alongside offset distance
 *
 * ### Desktop (≥ 1024px)
 *
 * - Panel positioned per `position` with `size` max-width
 * - Optional animated close button (top-right) via `showCloseButton`
 * - `className` applies to the motion panel shell (desktop + drawer), merged last
 *
 * ### Close button vs {@link Close}
 *
 * `showCloseButton` renders an animated ✕ wired to Base UI's close action — **not** the
 * {@link Close} export. Use {@link Close} for explicit footer actions (Cancel).
 *
 * @example Full-featured with scrolling
 * ```tsx
 * <Content
 *   animation="slideScale"
 *   backdrop="blur"
 *   position="center"
 *   size="default"
 *   showCloseButton
 *   dismissible
 *   scrollBehavior="inside"
 * >
 *   <Header>…</Header>
 *   <Body>…long content…</Body>
 *   <DialogFooter>…</DialogFooter>
 * </Content>
 * ```
 *
 * @example Outside scroll — whole panel moves in the viewport
 * ```tsx
 * <Content scrollBehavior="outside" size="lg" showCloseButton>
 *   <Header>…</Header>
 *   <Body>…long content…</Body>
 *   <Footer>…</Footer>
 * </Content>
 * ```
 *
 * @example Minimal lightbox
 * ```tsx
 * <Dialog open={!!url} onOpenChange={(open) => !open && setUrl(null)}>
 *   <Content className="border-none bg-transparent p-0 shadow-none" backdrop="blur" animation="pop">
 *     <Header className="sr-only"><Title>Preview</Title></Header>
 *     <img src={url} alt="" />
 *   </Content>
 * </Dialog>
 * ```
 */
export function Content(props: ComponentProps<typeof DialogPrimitive.Popup> & ModalContentProps): ReactNode {
	const {
		keepMounted: keepMountedProp,
		showCloseButton = false,
		animation = "slide",
		backdrop = "opaque",
		position = "center",
		scrollBehavior,
		scrollable = false,
		dismissible = true,
		size = "default",
		onOpenChange,
		className,
		children,
		open,
		ref,
	} = props;

	// Hooks
	const setContentDismissible = useContext(DialogDismissibleContext);
	const keepMounted = useOverlayKeepMounted(keepMountedProp);
	const closeStack = useContext(DialogCloseStackContext);
	const actionsRef = useContext(DialogActionsContext);
	const contextOpen = useContext(DialogOpenContext);
	const depth = useContext(DialogDepthContext);

	// Constants
	const resolvedOpen = open ?? contextOpen ?? false;
	const showBackdrop = depth === 0;
	const backdropZIndex = getDialogBackdropZIndex();
	const backdropClass = backdropClasses[backdrop];
	const scrollMode = resolveDialogScrollMode(scrollable, scrollBehavior);

	// Dependant Hooks
	const isDrawer = useLockedDrawerLayout(resolvedOpen);
	const reduceMotion = usePrefersReducedMotion(resolvedOpen);

	// Memoized Functions
	const handleClose = useCallback((): void => {
		onOpenChange?.(false);
		actionsRef?.current?.close();
	}, [actionsRef, onOpenChange]);

	const handleExitComplete = useCallback((): void => {
		if (keepMounted || resolvedOpen) return;
		actionsRef?.current?.unmount();
	}, [actionsRef, keepMounted, resolvedOpen]);

	// Memoized Constants
	const slideShellClass = useMemo((): string | null => {
		if (isDrawer || (position !== "left" && position !== "right")) return null;
		return getSlideDockShellClass(position, size);
	}, [isDrawer, position, size]);

	const backdropTransition = useMemo(() => (reduceMotion ? reducedMotionTransition : { duration: 0.32, ease: [0.16, 1, 0.3, 1] as const }), [reduceMotion]);

	const modalProps = useMemo(
		(): Omit<InnerModalProps, "children" | "panelZIndex"> => ({
			animation,
			showCloseButton,
			position,
			dismissible,
			scrollMode,
			reduceMotion,
			onClose: handleClose,
			className,
			isDrawer,
			size,
		}),
		[animation, showCloseButton, position, dismissible, scrollMode, reduceMotion, handleClose, className, isDrawer, size],
	);

	// Memoized Functions
	const renderBackdrop = useCallback(
		(props: DialogAnimatedBackdropRenderProps & { onClick?: ComponentProps<"div">["onClick"] }): ReactElement => (
			<DialogBackdrop
				{...props}
				backdropTransition={backdropTransition}
				reduceMotion={reduceMotion}
				dismissible={dismissible}
				backdropClass={backdropClass}
				backdropZIndex={backdropZIndex}
			/>
		),
		[backdropTransition, reduceMotion, dismissible, backdropClass, backdropZIndex],
	);

	const renderPopup = useCallback(
		(popupProps: DialogAnimatedPopupProps["popup"]): ReactElement => (
			<DialogAnimatedPopup popup={popupProps} isDrawer={isDrawer} slideShellClass={slideShellClass} modalProps={modalProps}>
				{children}
			</DialogAnimatedPopup>
		),
		[children, isDrawer, modalProps, slideShellClass],
	);

	// Functions
	function syncContentDismissible(): () => void {
		setContentDismissible?.(dismissible);
		return () => setContentDismissible?.(null);
	}

	function registerStackedClose(): (() => void) | undefined {
		if (!resolvedOpen || !closeStack) return;
		return closeStack.registerClose(handleClose, dismissible);
	}

	// Effects
	useLayoutEffect(syncContentDismissible, [dismissible, setContentDismissible]);
	useEffect(registerStackedClose, [resolvedOpen, closeStack, handleClose, dismissible]);
	useMenuShellExitUnmount(resolvedOpen, keepMounted, () => actionsRef?.current?.unmount());

	return (
		<AnimatedErrorBoundary label="Dialog">
			<Portal keepMounted={keepMounted}>
				<DialogScrollModeContext.Provider value={scrollMode}>
					<AnimatePresence mode="wait" onExitComplete={handleExitComplete}>
						{resolvedOpen && (
							<>
								{showBackdrop ? <DialogPrimitive.Backdrop render={renderBackdrop} /> : null}
								<DialogPrimitive.Popup ref={ref} render={renderPopup} />
							</>
						)}
					</AnimatePresence>
				</DialogScrollModeContext.Provider>
			</Portal>
		</AnimatedErrorBoundary>
	);
}

/** Bottom action row — typically Cancel / Confirm buttons. Stacks on mobile, row on `sm+`. */
export function Footer({ className, ...rest }: ComponentProps<"div">): ReactNode {
	return <div data-slot="dialog-footer" className={cn("flex shrink-0 flex-col-reverse gap-2 pt-4 sm:flex-row", className)} {...rest} />;
}

/**
 * Root state container — wraps {@link https://base-ui.com/react/components/dialog#root | Dialog.Root}.
 *
 * Supports controlled and uncontrolled open state. When uncontrolled, internal state is kept
 * in sync with trigger/close interactions so {@link Content} can read open state from
 * context without requiring an explicit `open` prop.
 *
 * @example Uncontrolled
 * ```tsx
 * <Dialog>
 *   <Trigger render={<Button>Open</Button>} />
 *   <Content>…</Content>
 * </Dialog>
 * ```
 *
 * @example Controlled
 * ```tsx
 * <Dialog open={open} onOpenChange={setOpen}>
 *   …
 * </Dialog>
 * ```
 */
export function Dialog({ open: openProp, defaultOpen, onOpenChange, children, ...rest }: DialogRootProps): ReactNode {
	// Refs
	const actionsRef = useRef<DialogRootActions | null>(null);
	const ownStackRef = useRef<Array<DialogCloseStackEntry>>([]);

	// State
	const [contentDismissible, setContentDismissible] = useState<boolean | null>(null);
	const [uncontrolledOpen, setUncontrolledOpen] = useState<boolean>(defaultOpen ?? false);

	// Hooks
	const depth = useContext(DialogDepthContext) + 1;
	const parentCloseStack = useContext(DialogCloseStackContext);

	// Constants
	const resolvedOpen = openProp ?? uncontrolledOpen;
	const stackRef = parentCloseStack?.stackRef ?? ownStackRef;

	// Memoized Functions
	const setContentDismissibleStable = useCallback((value: boolean | null): void => {
		setContentDismissible((prev) => (prev === value ? prev : value));
	}, []);

	const handleOpenChange = useCallback(
		(open: boolean, eventDetails: DialogRootChangeEventDetails): void => {
			if (!open) {
				const gesture = eventDetails.reason === "escape-key" || eventDetails.reason === "outside-press";
				if (gesture && contentDismissible !== true) return;
				eventDetails.preventUnmountOnClose();
			}
			if (openProp === undefined) setUncontrolledOpen(open);
			onOpenChange?.(open, eventDetails);
		},
		[contentDismissible, onOpenChange, openProp],
	);

	const registerClose = useCallback(
		(close: () => void, dismissible: boolean): (() => void) => {
			const entry: DialogCloseStackEntry = { close, dismissible };
			stackRef.current.push(entry);
			return () => {
				stackRef.current = stackRef.current.filter((item) => item !== entry);
			};
		},
		[stackRef],
	);

	const closeTopmost = useCallback((): void => {
		const top = stackRef.current[stackRef.current.length - 1];
		if (top?.dismissible) top.close();
	}, [stackRef]);

	// Memoized Constants
	const closeStackValue = useMemo(
		(): DialogCloseStackContextValue => parentCloseStack ?? { stackRef, registerClose, closeTopmost },
		[parentCloseStack, stackRef, registerClose, closeTopmost],
	);

	return (
		<DialogDepthContext.Provider value={depth}>
			<DialogCloseStackContext.Provider value={closeStackValue}>
				<DialogOpenContext.Provider value={resolvedOpen}>
					<DialogActionsContext.Provider value={actionsRef}>
						<DialogDismissibleContext.Provider value={setContentDismissibleStable}>
							<DialogPrimitive.Root
								data-slot="dialog"
								actionsRef={actionsRef}
								defaultOpen={defaultOpen}
								disablePointerDismissal={contentDismissible !== true}
								onOpenChange={handleOpenChange}
								open={resolvedOpen}
								{...rest}
							>
								{children}
							</DialogPrimitive.Root>
						</DialogDismissibleContext.Provider>
					</DialogActionsContext.Provider>
				</DialogOpenContext.Provider>
			</DialogCloseStackContext.Provider>
		</DialogDepthContext.Provider>
	);
}

// Re-Exports
export type { ScrollBehavior, DialogScrollMode, ModalContentProps, ModalPosition, ModalSize, BackdropVariant, AnimationVariant } from "./utils.ts";

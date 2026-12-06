import { CaretUpDownIcon, CheckIcon, LockKeyIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { useSidebarSession } from "../utils/sidebarPlaceholders.ts";
import { AnimatePresence, m } from "motion/react";
import { EASE_OUT, SCALE_IN } from "../utils/motion.ts";
import { PLACEHOLDER_PIN } from "../utils/sidebarPlaceholders.ts";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { FOCUS_RING } from "../utils/chrome.ts";
import ProfileAvatar from "./ProfileAvatar.tsx";
import { cn } from "@/utils/functions/helpers.ts";
import { createPortal } from "react-dom";
import PinPad from "./PinPad.tsx";

import type { SidebarProfile } from "../utils/types.ts";
import type { ReactNode } from "react";

type ProfileSwitcherProps = { collapsed: boolean; onNavigate: (id: string) => void };

type MenuSpot = { left: number; bottom: number; width: number; collapsed: boolean };

const ITEM =
	"flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] hover:bg-foreground/5 focus-visible:bg-foreground/5 focus-visible:outline-none";

/**
 * Profile button and its switch menu (RC-12's `LG`): avatar, name and "N profiles",
 * a menu to switch, Manage profiles and Lock now. A PIN-protected profile swaps the
 * menu for the PIN pad first.
 *
 * Trap: the sidebar clips overflow, so the menu is portaled to `body` and placed from
 * the button's rect: above the button when expanded, beside it in the rail. It closes
 * on Escape and on an outside press. Switching only changes the active profile for now.
 * ponytail: RC-12 also restores the profile's mode, theme and palette, and toasts "Now Ana".
 *
 * @example
 * ```tsx
 * <ProfileSwitcher collapsed={collapsed} onNavigate={onNavigate} />
 * ```
 */
export default function ProfileSwitcher({ collapsed, onNavigate }: ProfileSwitcherProps): ReactNode {
	// Refs
	const buttonRef = useRef<HTMLButtonElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);

	// State
	const [spot, setSpot] = useState<MenuSpot | null>(null);
	const [pending, setPending] = useState<SidebarProfile | null>(null);

	// Hooks
	const profiles = useSidebarSession((state) => state.profiles);
	const activeId = useSidebarSession((state) => state.activeProfileId);
	const switchProfile = useSidebarSession((state) => state.switchProfile);
	const lock = useSidebarSession((state) => state.lock);

	// Memoized Functions
	const dismiss = useEffectEvent((): void => close());

	// Constants
	const active = profiles.find((profile) => profile.id === activeId) ?? profiles[0];
	const open = spot !== null;

	// Functions
	function close(): void {
		setSpot(null);
		setPending(null);
	}

	function toggle(): void {
		const button = buttonRef.current;
		if (open || !button) {
			close();
			return;
		}
		const rect = button.getBoundingClientRect();
		setSpot(
			collapsed
				? { left: rect.right + 10, bottom: window.innerHeight - rect.bottom, width: 248, collapsed }
				: { left: rect.left, bottom: window.innerHeight - rect.top + 8, width: Math.max(rect.width, 224), collapsed },
		);
	}

	function pick(profile: SidebarProfile): void {
		if (profile.id !== activeId && profile.pin === true) {
			setPending(profile);
			return;
		}
		if (profile.id !== activeId) switchProfile(profile.id);
		close();
	}

	// Effects
	useEffect(() => {
		if (!open) return;
		const onPointer = (e: PointerEvent): void => {
			const target = e.target;
			if (target instanceof Node && (menuRef.current?.contains(target) || buttonRef.current?.contains(target))) return;
			dismiss();
		};
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") dismiss();
		};
		window.addEventListener("pointerdown", onPointer);
		window.addEventListener("keydown", onKey);
		return (): void => {
			window.removeEventListener("pointerdown", onPointer);
			window.removeEventListener("keydown", onKey);
		};
	}, [open]);

	if (!active) return null;

	return (
		<>
			<button
				ref={buttonRef}
				type="button"
				aria-haspopup="menu"
				aria-expanded={open}
				aria-label={`Profile: ${active.name}`}
				title={collapsed ? active.name : undefined}
				onClick={toggle}
				className={cn(
					"flex w-full items-center gap-2.5 rounded-2xl text-left transition-colors hover:bg-foreground/5",
					FOCUS_RING,
					collapsed ? "ml-1.5 w-10 justify-center p-1" : "px-2 py-1.5",
				)}
			>
				<ProfileAvatar profile={active} size={32} />
				{!collapsed && (
					<>
						<span className="min-w-0 flex-1">
							<span className="block truncate text-[13px] font-medium">{active.name}</span>
							<span className="block truncate text-[11px] text-muted-foreground">{active.kids === true ? "Kids" : `${String(profiles.length)} profiles`}</span>
						</span>
						<CaretUpDownIcon className="size-3.5 text-muted-foreground" />
					</>
				)}
			</button>
			{createPortal(
				<AnimatePresence>
					{spot !== null && (
						<m.div
							key="profile-menu"
							ref={menuRef}
							role="menu"
							initial={{ opacity: 0, y: 6, scale: SCALE_IN }}
							animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.18, ease: EASE_OUT } }}
							exit={{ opacity: 0, y: 4, transition: { duration: 0.1, ease: EASE_OUT } }}
							style={{ left: spot.left, bottom: spot.bottom, width: spot.width, transformOrigin: spot.collapsed ? "0% 100%" : "50% 100%" }}
							className="fixed z-60 rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
						>
							{pending ? (
								<div className="flex flex-col items-center px-2 py-3">
									<PinPad
										size="sm"
										label={`${pending.name}'s PIN`}
										hint={`Placeholder PIN: ${PLACEHOLDER_PIN}`}
										onDone={(pin): boolean => {
											if (pin !== PLACEHOLDER_PIN) return false;
											switchProfile(pending.id);
											close();
											return true;
										}}
									/>
									<button
										type="button"
										onClick={(): void => setPending(null)}
										className="mt-3 text-[12.5px] font-medium text-muted-foreground hover:text-foreground"
									>
										Back
									</button>
								</div>
							) : (
								<>
									<div className="px-2.5 pt-1.5 pb-1 text-[10.5px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">Switch profile</div>
									{profiles.map((profile) => (
										<button
											key={profile.id}
											type="button"
											role="menuitem"
											onClick={(): void => pick(profile)}
											className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-foreground/5 focus-visible:bg-foreground/5 focus-visible:outline-none"
										>
											<ProfileAvatar profile={profile} size={26} />
											<span className="min-w-0 flex-1 truncate text-[13px]">{profile.name}</span>
											{profile.pin === true && profile.id !== activeId && <LockKeyIcon className="size-3.5 text-muted-foreground" />}
											{profile.id === activeId && <CheckIcon weight="bold" className="size-3.5 text-primary" />}
										</button>
									))}
									<div className="my-1 h-px bg-border" />
									<button
										type="button"
										role="menuitem"
										className={ITEM}
										onClick={(): void => {
											close();
											onNavigate("profiles?manage=1");
										}}
									>
										<PencilSimpleIcon className="size-4 text-muted-foreground" /> Manage profiles
									</button>
									<button
										type="button"
										role="menuitem"
										className={ITEM}
										onClick={(): void => {
											close();
											lock();
										}}
									>
										<LockKeyIcon className="size-4 text-muted-foreground" /> Lock now
									</button>
								</>
							)}
						</m.div>
					)}
				</AnimatePresence>,
				document.body,
			)}
		</>
	);
}

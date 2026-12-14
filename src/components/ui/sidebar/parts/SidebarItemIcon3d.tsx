import type { SidebarItemDef } from "../utils/utils.ts";
import type { ReactNode } from "react";

type SidebarItemIcon3dProps = { icon: NonNullable<SidebarItemDef["icon3d"]> };

/**
 * The collapsed-rail 3D icon: an image source or a component, drawn a little larger than the flat icon.
 *
 * @example
 * ```tsx
 * <SidebarItemIcon3d icon="/icons/3d/library.webp" />
 * ```
 */
export default function SidebarItemIcon3d({ icon: Icon }: SidebarItemIcon3dProps): ReactNode {
	return typeof Icon === "string" ? (
		<img src={Icon} alt="" draggable={false} className="size-6 max-w-none object-contain select-none" />
	) : (
		<Icon className="size-6" />
	);
}

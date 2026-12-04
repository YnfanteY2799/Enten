import type { InnerModalProps } from "@/components/ui/animated/overlay/dialog/utils.ts";

export type DialogPanelProps = Omit<InnerModalProps, "isDrawer"> & { hasDialogBody: boolean };

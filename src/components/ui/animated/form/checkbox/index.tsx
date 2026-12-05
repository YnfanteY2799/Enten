import { MOTION_EASE_EXIT, MOTION_EASE_OUT, SPRING_POP } from "@/components/ui/animated/shared/motion-presets.ts";
import { CheckboxFeedbackField } from "@/components/ui/animated/form/checkbox/parts/CheckboxFeedbackField.tsx";
import { AnimatePresence, m, useReducedMotion, type HTMLMotionProps, type SVGMotionProps } from "motion/react";
import { CheckboxLabelField } from "@/components/ui/animated/form/checkbox/parts/CheckboxLabelField.tsx";
import useFormControlState from "@/components/ui/animated/form/addons/use-form-control-state.ts";
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import GetStrictContext from "@/utils/functions/GetStrictContext.tsx";
import useControlledState from "@/utils/hooks/useControlledState.ts";
import { useCallback, useId, type ReactNode, type Ref } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import useMergedRefs from "@/utils/hooks/useMergedRefs.ts";
import { SPRING_PRESS } from "@/utils/consts/ease.ts";
import { cn } from "@/utils/functions/helpers.ts";

import type { FormControlState } from "@/components/ui/animated/form/addons/form-control-state.ts";
const MARK_EXIT = { duration: 0.14, ease: MOTION_EASE_EXIT } as const;

/** Draw after the mark has mostly scaled in — reads as one gesture. */
const PATH_DRAW = { duration: 0.26, ease: MOTION_EASE_OUT, delay: 0.06 } as const;

const LINE_DRAW = { duration: 0.2, ease: MOTION_EASE_OUT, delay: 0.04 } as const;

/** Compact check — shorter stroke so pathLength reads crisp at 16px. */
const CHECK_PATH = "M5 13l4 4L19 7";

type CheckboxContextType = {
	setIsChecked: CheckboxProps["onCheckedChange"];
	isIndeterminate: boolean | undefined;
	prefersReducedMotion: boolean | null;
	noAnimation: boolean;
	isChecked: boolean;
};

const [CheckboxProvider, useCheckbox] = GetStrictContext<CheckboxContextType>("CheckboxContext");

const checkboxBaseClassName =
	"peer relative flex shrink-0 items-center justify-center border border-input shadow-xs outline-none transition-[color,box-shadow,background-color,border-color] duration-200 ease-out group-has-disabled/field:opacity-50 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground dark:data-checked:bg-primary dark:data-indeterminate:bg-primary aria-invalid:data-checked:border-destructive aria-invalid:data-checked:bg-destructive/10 dark:aria-invalid:data-checked:bg-destructive/20";

const checkboxVariants = cva(checkboxBaseClassName, {
	variants: {
		size: { default: "size-4 rounded-[4px]", sm: "size-3.5 rounded-[3px]", lg: "size-5 rounded-[5px]" },
		variant: { default: "bg-background", accent: "bg-input" },
	},
	defaultVariants: { variant: "default", size: "default" },
});

const checkboxIndicatorVariants = cva("grid place-content-center text-current transition-none", {
	variants: { size: { default: "[&>svg]:size-3.5", sm: "[&>svg]:size-3", lg: "[&>svg]:size-4" } },
	defaultVariants: { size: "default" },
});

type InternalCheckboxProps = Omit<CheckboxPrimitive.Root.Props, "render" | "value" | "onCheckedChange" | "className"> & {
	onCheckedChange?: CheckboxPrimitive.Root.Props["onCheckedChange"];
	onChange?: (checked: boolean) => void;
	ref?: Ref<HTMLInputElement>;
	className?: string;
	/** Skip path draw, press scale, and loading label shimmer (dense tables / lists). */
	noAnimation?: boolean;
	/** Boolean `value` maps to `checked` for RHF `{...field}` spread. String keeps Base UI submit value. */
	value?: boolean | string;
};

function InternalCheckbox(props: InternalCheckboxProps & VariantProps<typeof checkboxVariants>): ReactNode {
	// Props
	const {
		className,
		noAnimation = false,
		name,
		checked: checkedProp,
		defaultChecked,
		onCheckedChange,
		onChange,
		indeterminate,
		value: valueProp,
		nativeButton,
		parent,
		disabled,
		readOnly,
		required,
		inputRef: inputRefProp,
		ref,
		id,
		variant,
		size,
		children,
		...rest
	} = props;

	// Hooks
	const prefersReducedMotion = Boolean(useReducedMotion());
	const mergedInputRef = useMergedRefs(inputRefProp, ref);

	// Constants
	const isStatic = noAnimation || prefersReducedMotion;
	const hasBooleanValue = typeof valueProp === "boolean";
	const isRhfBoolean = onChange !== undefined && typeof valueProp !== "string";
	const checked = checkedProp ?? (hasBooleanValue ? valueProp : isRhfBoolean ? (valueProp ?? false) : undefined);
	const submitValue = hasBooleanValue || isRhfBoolean ? undefined : valueProp;
	const handleCheckedChange = onCheckedChange ?? (onChange ? (next: boolean): void => onChange(next) : undefined);

	// Dependant Hooks
	const [isChecked, setIsChecked] = useControlledState({
		value: checked,
		defaultValue: defaultChecked,
		onChange: handleCheckedChange,
	});

	return (
		<CheckboxProvider value={{ isChecked, setIsChecked, isIndeterminate: indeterminate, prefersReducedMotion, noAnimation }}>
			<CheckboxPrimitive.Root
				data-slot="checkbox"
				name={name}
				defaultChecked={defaultChecked}
				checked={checked}
				onCheckedChange={setIsChecked}
				indeterminate={indeterminate}
				value={submitValue}
				nativeButton={nativeButton ?? false}
				parent={parent}
				disabled={disabled}
				readOnly={readOnly}
				required={required}
				inputRef={mergedInputRef}
				id={id}
				className={cn(checkboxVariants({ variant, size }), className)}
				render={(renderProps) =>
					isStatic ? (
						<span {...renderProps} />
					) : (
						<m.span {...(renderProps as HTMLMotionProps<"span">)} whileTap={disabled ? undefined : { scale: 0.96 }} transition={SPRING_PRESS} />
					)
				}
				{...rest}
			>
				{children}
				<InternalCheckboxIndicator size={size} />
			</CheckboxPrimitive.Root>
		</CheckboxProvider>
	);
}

type CheckboxIndicatorProps = SVGMotionProps<SVGSVGElement> & VariantProps<typeof checkboxIndicatorVariants>;

function InternalCheckboxIndicator({ className, size, ...rest }: CheckboxIndicatorProps): ReactNode {
	// Hooks
	const { isChecked, isIndeterminate, prefersReducedMotion, noAnimation } = useCheckbox();

	// Constants
	const isStatic = noAnimation || prefersReducedMotion;
	const showMark = isChecked || Boolean(isIndeterminate);

	if (isStatic) {
		return !showMark ? null : (
			<svg
				className={cn(checkboxIndicatorVariants({ size }), className)}
				xmlns="http://www.w3.org/2000/svg"
				data-slot="checkbox-indicator"
				stroke="currentColor"
				viewBox="0 0 24 24"
				aria-hidden="true"
				strokeWidth="3"
				fill="none"
			>
				{isIndeterminate ? <line x1="6" y1="12" x2="18" y2="12" strokeLinecap="round" /> : <path strokeLinecap="round" strokeLinejoin="round" d={CHECK_PATH} />}
			</svg>
		);
	}

	// Mark lives outside Base UI Indicator so uncheck exit isn't clipped by `hidden`.
	// Enter: soft pop + delayed path draw. Exit: quieter scale/fade (no reverse erase, no blur mud).
	return (
		<span className={cn(checkboxIndicatorVariants({ size }), "pointer-events-none", className)}>
			<AnimatePresence initial={false}>
				{showMark ? (
					<m.svg
						fill="none"
						strokeWidth="2.75"
						aria-hidden="true"
						viewBox="0 0 24 24"
						stroke="currentColor"
						strokeLinecap="round"
						strokeLinejoin="round"
						transition={SPRING_POP}
						data-slot="checkbox-indicator"
						xmlns="http://www.w3.org/2000/svg"
						animate={{ opacity: 1, scale: 1 }}
						initial={{ opacity: 0, scale: 0.55 }}
						style={{ transformOrigin: "center" }}
						key={isIndeterminate ? "indeterminate" : "checked"}
						exit={{ opacity: 0, scale: 0.72, transition: MARK_EXIT }}
						{...rest}
					>
						{isIndeterminate ? (
							<m.line x1="6" y1="12" x2="18" y2="12" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={LINE_DRAW} />
						) : (
							<m.path d={CHECK_PATH} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={PATH_DRAW} />
						)}
					</m.svg>
				) : null}
			</AnimatePresence>
		</span>
	);
}

function describedByIds(base: string | undefined, errorId: string, successId: string, showError: boolean, showSuccess: boolean): string | undefined {
	return [base, showError ? errorId : undefined, showSuccess ? successId : undefined].filter(Boolean).join(" ") || undefined;
}
type CheckboxProps = InternalCheckboxProps &
	VariantProps<typeof checkboxVariants> & {
		label?: ReactNode;
		isDisabled?: boolean;
		children?: ReactNode;
		labelClassName?: string;
		errorMessage?: ReactNode;
		state?: FormControlState;
		successMessage?: ReactNode;
		onStateChange?: (state: FormControlState) => void;
	};

/**
 * Base UI checkbox with press scale, path-draw check, and field-state chrome.
 *
 * Boolean `value` + `onChange` is the RHF `{...field}` path. `onCheckedChange`
 * is forwarded too so a local draw cannot desync from a controlled `checked`
 * (the can't-uncheck trap). `noAnimation` skips press, draw, and label shimmer.
 *
 * @example
 * ```tsx
 * <Checkbox label="Subscribe" />
 * ```
 */
export default function Checkbox(props: CheckboxProps): ReactNode {
	// Props
	const {
		className,
		children,
		variant,
		size,
		label,
		labelClassName,
		id: idProp,
		noAnimation = false,
		state: stateProp = "idle",
		isDisabled = false,
		errorMessage,
		successMessage,
		onStateChange,
		disabled: disabledProp,
		onCheckedChange,
		onChange,
		"aria-describedby": ariaDescribedByProp,
		"aria-invalid": ariaInvalidProp,
		...rest
	} = props;

	// Hooks
	const generatedId = useId();
	const prefersReducedMotion = Boolean(useReducedMotion());

	// Dependant Hooks
	const { effectiveState, isBusy, dismissSuccessOnEdit } = useFormControlState({
		validationInvalid: false,
		state: stateProp,
		onStateChange,
	});
	const checkboxId = idProp ?? generatedId;
	const errorId = `${checkboxId}-error`;
	const successId = `${checkboxId}-success`;
	const disabled = disabledProp ?? isDisabled;
	const isControlDisabled = disabled || isBusy;
	const showError = effectiveState === "error" && Boolean(errorMessage);
	const ariaInvalid = effectiveState === "error" ? true : ariaInvalidProp;
	const showSuccess = effectiveState === "success" && Boolean(successMessage);
	const hasLabel = label !== null && label !== undefined;
	const hasFeedback = showError || showSuccess;
	const ariaDescribedBy = describedByIds(ariaDescribedByProp, errorId, successId, showError, showSuccess);

	// Memoized Functions
	const handleCheckedChange = useCallback<NonNullable<InternalCheckboxProps["onCheckedChange"]>>(
		(checked, details): void => {
			dismissSuccessOnEdit();
			onCheckedChange?.(checked, details);
			onChange?.(checked);
		},
		[dismissSuccessOnEdit, onCheckedChange, onChange],
	);

	const checkbox = (
		<InternalCheckbox
			size={size}
			id={checkboxId}
			variant={variant}
			onChange={onChange}
			className={className}
			noAnimation={noAnimation}
			aria-invalid={ariaInvalid}
			disabled={isControlDisabled}
			aria-busy={isBusy || undefined}
			aria-describedby={ariaDescribedBy}
			onCheckedChange={handleCheckedChange}
			{...rest}
		>
			{children}
		</InternalCheckbox>
	);

	if (!hasLabel && !hasFeedback) return checkbox;

	if (!hasFeedback) {
		return (
			<CheckboxLabelField
				checkbox={checkbox}
				label={label}
				labelClassName={labelClassName}
				effectiveState={effectiveState}
				prefersReducedMotion={prefersReducedMotion}
				noAnimation={noAnimation}
			/>
		);
	}

	return (
		<CheckboxFeedbackField
			checkbox={checkbox}
			label={label}
			labelClassName={labelClassName}
			effectiveState={effectiveState}
			showError={showError}
			showSuccess={showSuccess}
			errorId={errorId}
			successId={successId}
			errorMessage={errorMessage}
			successMessage={successMessage}
			prefersReducedMotion={prefersReducedMotion}
		/>
	);
}

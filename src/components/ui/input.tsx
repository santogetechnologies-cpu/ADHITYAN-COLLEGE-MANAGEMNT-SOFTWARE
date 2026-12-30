import * as React from "react"

import { cn } from "@/lib/utils"

function stripLeadingZeros(raw: string): string {
  if (!raw) return "";
  // Preserve negative sign if allowed
  const isNeg = raw.startsWith("-");
  const body = isNeg ? raw.slice(1) : raw;
  // Convert "010" -> "10", "00" -> "0", while preserving "0." and "0.5"
  const cleaned = body.replace(/^0+(?=\d)/, "");
  return isNeg ? `-${cleaned}` : cleaned;
}

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, id, name, onWheel, onChange, onFocus, onBlur, value, inputMode, maxLength, pattern, ...props }, ref) => {
    const autoId = React.useId();
    const resolvedId = id ?? autoId;
    const resolvedName = name ?? resolvedId;
    const isNumber = type === "number";
    const isTel = type === "tel";
    const isControlledNumber = isNumber && value !== undefined;

    // Local display buffer while focused so Backspace can fully clear even when parent state forces `|| 0`
    const [focused, setFocused] = React.useState(false);
    const [draftValue, setDraftValue] = React.useState<string>(() =>
      isControlledNumber ? String(value ?? "") : ""
    );

    React.useEffect(() => {
      if (!isControlledNumber || focused) return;
      setDraftValue(value === null || value === undefined ? "" : String(value));
    }, [isControlledNumber, focused, value]);

    const resolvedValue = isControlledNumber && focused ? draftValue : value;

    const handleFocus: React.FocusEventHandler<HTMLInputElement> = (e) => {
      if (isControlledNumber) {
        setFocused(true);
        const current = value === null || value === undefined ? "" : String(value);
        setDraftValue(current);
      }
      onFocus?.(e);
    };

    const handleBlur: React.FocusEventHandler<HTMLInputElement> = (e) => {
      if (isControlledNumber) {
        setFocused(false);
        const raw = e.currentTarget.value;
        const cleaned = stripLeadingZeros(raw);
        setDraftValue(cleaned);
      }
      onBlur?.(e);
    };

    const handleChange: React.ChangeEventHandler<HTMLInputElement> = (e) => {
      if (isTel) {
        const cleaned = e.target.value.replace(/\D/g, "").slice(0, 10);
        if (e.target.value !== cleaned) {
          e.target.value = cleaned;
        }
        onChange?.(e);
        return;
      }
      if (isNumber) {
        const cleaned = stripLeadingZeros(e.target.value);
        if (e.target.value !== cleaned) {
          e.target.value = cleaned;
        }
        if (isControlledNumber) {
          setDraftValue(cleaned);
        }
        onChange?.(e);
        return;
      }
      onChange?.(e);
    };

    return (
      <input
        id={resolvedId}
        name={resolvedName}
        type={type}
        value={resolvedValue}
        aria-label={props["aria-label"] ?? (!props["aria-labelledby"] && props.placeholder ? props.placeholder : undefined)}
        inputMode={inputMode ?? (isNumber ? "decimal" : isTel ? "numeric" : undefined)}
        maxLength={maxLength ?? (isTel ? 10 : undefined)}
        pattern={pattern ?? (isTel ? "\\d{10}" : undefined)}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onChange={handleChange}
        onWheel={
          isNumber
            ? (e) => {
                e.currentTarget.blur();
                onWheel?.(e);
              }
            : onWheel
        }
        className={cn(
          "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
          isNumber && "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
          className
        )}
        ref={ref}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

export { Input }

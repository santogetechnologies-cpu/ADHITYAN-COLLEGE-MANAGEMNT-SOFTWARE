import * as React from "react"

import { cn } from "@/lib/utils"

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, id, name, onWheel, onChange, inputMode, maxLength, pattern, ...props }, ref) => {
    const autoId = React.useId();
    const resolvedId = id ?? autoId;
    const resolvedName = name ?? resolvedId;
    const isNumber = type === "number";
    const isTel = type === "tel";
    return (
      <input
        id={resolvedId}
        name={resolvedName}
        type={type}
        aria-label={props["aria-label"] ?? (!props["aria-labelledby"] && props.placeholder ? props.placeholder : undefined)}
        inputMode={inputMode ?? (isNumber ? "decimal" : isTel ? "numeric" : undefined)}
        maxLength={maxLength ?? (isTel ? 10 : undefined)}
        pattern={pattern ?? (isTel ? "\\d{10}" : undefined)}
        onChange={
          isTel
            ? (e) => {
                const cleaned = e.target.value.replace(/\D/g, "").slice(0, 10);
                if (e.target.value !== cleaned) {
                  e.target.value = cleaned;
                }
                onChange?.(e);
              }
            : onChange
        }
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

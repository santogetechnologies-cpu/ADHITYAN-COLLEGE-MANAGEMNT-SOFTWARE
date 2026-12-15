import * as React from "react"
import * as LabelPrimitive from "@radix-ui/react-label"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const labelVariants = cva(
  "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
)

const Label = React.forwardRef<
  React.ElementRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root> &
    VariantProps<typeof labelVariants>
>(({ className, htmlFor, ...props }, ref) => {
  // If no htmlFor is provided and children is plain text/inline label without a nested control,
  // render a semantic span so unlinked <label> elements don't trigger browser accessibility warnings.
  if (!htmlFor && typeof props.children === "string") {
    return (
      <span
        ref={ref as React.Ref<HTMLSpanElement>}
        className={cn(labelVariants(), className)}
        {...(props as React.HTMLAttributes<HTMLSpanElement>)}
      />
    );
  }
  return (
    <LabelPrimitive.Root
      ref={ref}
      htmlFor={htmlFor}
      className={cn(labelVariants(), className)}
      {...props}
    />
  );
})
Label.displayName = LabelPrimitive.Root.displayName

export { Label }

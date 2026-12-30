import { cn } from '~/lib/utils'
import * as React from 'react'

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = '', ...props }, ref) => {
    return (
      <input
        ref={ref}
        className={cn(
          'h-9 min-w-0 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:opacity-50 read-only:text-muted-foreground',
          className
        )}
        {...props}
      />
    )
  }
)
Input.displayName = 'Input'

export default Input

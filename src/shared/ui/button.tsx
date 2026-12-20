import { cva, type VariantProps } from 'class-variance-authority';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/utils';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-[background-color,color,box-shadow,transform] focus-visible:ring-[3px] focus-visible:ring-ring/30 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground shadow-xs hover:bg-primary/90',
        secondary: 'border border-input bg-card text-foreground shadow-xs hover:bg-accent',
        destructive: 'bg-destructive text-card hover:bg-destructive/90',
        ghost: 'text-foreground hover:bg-accent',
      },
      size: { default: 'min-h-12 px-4 py-2', sm: 'min-h-11 px-3 py-2', icon: 'size-11' },
    },
    defaultVariants: { variant: 'primary', size: 'default' },
  },
);
export type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'ghost';
interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  fullWidth?: boolean;
  children: ReactNode;
}
export function Button({
  variant = 'primary',
  size = 'default',
  fullWidth,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), fullWidth && 'w-full', className)}
      {...props}
    >
      {children}
    </button>
  );
}

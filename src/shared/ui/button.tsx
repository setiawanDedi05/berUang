import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'destructive' | 'ghost';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--ink)] text-[var(--paper)] border border-transparent hover:opacity-90',
  secondary:
    'bg-[var(--paper)] text-[var(--ink)] border border-[var(--field)] hover:bg-[var(--soft)]',
  destructive:
    'bg-[var(--err)] text-[var(--paper)] border border-transparent hover:opacity-90',
  ghost:
    'bg-transparent text-[var(--ink)] border border-transparent hover:bg-[var(--soft)]',
};

export function Button({
  variant = 'primary',
  fullWidth = false,
  className = '',
  disabled,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] px-4 py-2 text-[14px] font-medium transition-opacity disabled:cursor-not-allowed disabled:opacity-50 ${
        fullWidth ? 'w-full' : ''
      } ${VARIANT_CLASSES[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

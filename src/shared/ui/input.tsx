import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
  endAdornment?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, endAdornment, id, className = '', ...rest },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const describedBy =
    [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className="text-[14px] font-medium text-[var(--ink)]"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          className={`min-h-[44px] w-full rounded-[12px] border bg-[var(--paper)] px-3.5 py-2.5 text-[16px] text-[var(--ink)] placeholder:text-[var(--sub)] ${
            error ? 'border-[var(--err)]' : 'border-[var(--field)]'
          } ${endAdornment ? 'pr-12' : ''} ${className}`}
          {...rest}
        />
        {endAdornment ? (
          <div className="absolute right-1 flex items-center">{endAdornment}</div>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="text-[12px] text-[var(--sub)]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-[12px] font-medium text-[var(--err)]">
          {error}
        </p>
      ) : null}
    </div>
  );
});

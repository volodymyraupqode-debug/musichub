// Button (DESIGN_SYSTEM.md §6; owner decisions U5, U8). Written after shadcn/ui's MIT-licensed
// Button (https://ui.shadcn.com), restyled with the MusicHub tokens through the `ui:` utilities of
// @musichub/ui/styles.css. Variants: primary, secondary, ghost, danger; sizes: sm, md.
// Server-compatible: no state, no effects, no browser API.
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../lib/cn.js';

export const buttonVariants = cva(
  [
    'ui:inline-flex ui:shrink-0 ui:items-center ui:justify-center ui:gap-2 ui:m-0',
    'ui:whitespace-nowrap ui:rounded-md ui:border ui:border-solid ui:border-transparent',
    'ui:font-sans ui:text-sm ui:font-medium ui:leading-none ui:no-underline',
    // Colours only, not the outline: the focus ring appears at once (DESIGN_SYSTEM.md §3: 120 ms).
    'ui:cursor-pointer ui:select-none ui:transition-[color,background-color,border-color] ui:duration-[120ms]',
    'ui:motion-reduce:transition-none',
    // Keyboard focus: a 2 px outline in the focus-ring token, outside the button.
    'ui:outline-none ui:focus-visible:outline-2 ui:focus-visible:outline-solid',
    'ui:focus-visible:outline-offset-2 ui:focus-visible:outline-ring',
    // Disabled: not interactive, dimmed; the label stays (no colour-only state).
    'ui:disabled:pointer-events-none ui:disabled:cursor-not-allowed ui:disabled:opacity-50',
    'ui:aria-disabled:pointer-events-none ui:aria-disabled:opacity-50',
  ],
  {
    variants: {
      variant: {
        primary:
          'ui:bg-primary ui:text-primary-foreground ui:hover:bg-primary-hover ui:active:bg-primary-active',
        secondary:
          'ui:bg-secondary ui:text-secondary-foreground ui:border-input ui:hover:bg-secondary-hover ui:active:bg-secondary-active',
        ghost:
          'ui:bg-transparent ui:text-foreground ui:hover:bg-ghost-hover ui:active:bg-ghost-active',
        danger:
          'ui:bg-destructive ui:text-destructive-foreground ui:hover:bg-destructive-hover ui:active:bg-destructive-active',
      },
      size: {
        sm: 'ui:h-8 ui:px-3',
        md: 'ui:h-9 ui:px-4',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>['size']>;

export type ButtonProps = ComponentProps<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Render the single child element (e.g. a link) with the button styles instead of a <button>. */
  asChild?: boolean;
};

/**
 * A button. Defaults to `type="button"` (no accidental form submit) and the primary variant in
 * size md. With `asChild`, the child element receives the styles and props instead.
 */
export function Button({
  className,
  variant = 'primary',
  size = 'md',
  asChild = false,
  type,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return <Slot data-variant={variant} data-size={size} className={classes} {...props} />;
  }
  return (
    <button
      type={type ?? 'button'}
      data-variant={variant}
      data-size={size}
      className={classes}
      {...props}
    />
  );
}

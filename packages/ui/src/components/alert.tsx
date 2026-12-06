// Alert (DESIGN_SYSTEM.md §6; UI audit 2026-12-07, docs/audits/2026-12-07-ui-next-component.md §7):
// an inline status message. Written after shadcn/ui's MIT-licensed Alert (https://ui.shadcn.com),
// restyled with the MusicHub tokens through the `ui:` utilities of @musichub/ui/styles.css.
// Variants: info, success, warning, danger. No icon, dismiss button or actions.
// Server-compatible: no state, no effects, no browser API.
import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export const alertVariants = cva(
  [
    // The surface is barely distinguishable from the page canvas (bg.surface on bg.canvas about
    // 1.1:1), so the 4 px inline-start border in the status colour is the boundary cue.
    'ui:m-0 ui:rounded-md ui:border-0 ui:border-l-4 ui:border-solid ui:bg-muted',
    'ui:px-4 ui:py-3 ui:font-sans ui:text-sm ui:leading-normal ui:text-foreground',
  ],
  {
    variants: {
      variant: {
        info: 'ui:border-info',
        success: 'ui:border-success',
        warning: 'ui:border-warning',
        danger: 'ui:border-destructive',
      },
    },
    defaultVariants: { variant: 'info' },
  },
);

/** The title takes the status colour (≥ 4.5:1 on bg.surface in both themes, measured). */
export const alertTitleVariants = cva('ui:m-0 ui:mb-1 ui:font-semibold', {
  variants: {
    variant: {
      info: 'ui:text-info',
      success: 'ui:text-success',
      warning: 'ui:text-warning',
      danger: 'ui:text-destructive',
    },
  },
  defaultVariants: { variant: 'info' },
});

export type AlertVariant = NonNullable<VariantProps<typeof alertVariants>['variant']>;

export type AlertProps = Omit<ComponentProps<'div'>, 'title' | 'children'> & {
  variant?: AlertVariant;
  /** An optional visible title, shown before the message in the variant's status colour. */
  title?: string;
  /** The message. */
  children: ReactNode;
};

/** The live-region role of each variant: danger interrupts (`alert`), the others are polite. */
export function defaultAlertRole(variant: AlertVariant): 'alert' | 'status' {
  return variant === 'danger' ? 'alert' : 'status';
}

/**
 * An inline status message. `role` defaults to `alert` for danger and `status` for info, success
 * and warning; a `role` passed by the caller replaces the default. The meaning must be in the text
 * (title or message): the colour is an additional cue only.
 */
export function Alert({
  className,
  variant = 'info',
  title,
  role,
  children,
  ...props
}: AlertProps) {
  return (
    <div
      role={role ?? defaultAlertRole(variant)}
      data-variant={variant}
      className={cn(alertVariants({ variant }), className)}
      {...props}
    >
      {title ? (
        <p data-slot="alert-title" className={alertTitleVariants({ variant })}>
          {title}
        </p>
      ) : null}
      <div data-slot="alert-message">{children}</div>
    </div>
  );
}

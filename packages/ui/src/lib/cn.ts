import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// tailwind-merge configured for the package's `ui:` prefix (src/styles.css), so a caller's
// `className` overrides a conflicting component class instead of adding to it.
const merge = extendTailwindMerge({ prefix: 'ui' });

/** Joins class names and resolves conflicting `ui:` utilities (the later one wins). */
export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}

import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

/**
 * Merges class names, letting later Tailwind utilities win over earlier ones.
 *
 * Plain string concatenation doesn't work for component props: `"p-2" + "p-4"`
 * leaves both classes in the DOM and the winner depends on stylesheet order, not
 * on the caller's intent.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

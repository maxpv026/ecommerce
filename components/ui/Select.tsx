import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";

/**
 * The one way to render a dropdown: a native <select> (keyboard, screen
 * reader and phone pickers keep working) without the browser's own arrow,
 * which WebKit and Chrome glue to the right border. The chevron sits 14 px
 * from the edge and the text stops before it. On phones it is at least
 * 44 px tall. `className` styles the field itself; `wrapperClassName` places
 * it (block and full width unless told otherwise).
 */
export default function Select({
  className = "",
  wrapperClassName = "block w-full",
  chevronClassName = "text-slate-500 dark:text-slate-400",
  children,
  ...props
}: ComponentProps<"select"> & { wrapperClassName?: string; chevronClassName?: string }) {
  return (
    <span className={`relative ${wrapperClassName}`} data-select>
      <select {...props} className={`cursor-pointer appearance-none truncate pr-10 [-webkit-appearance:none] max-md:min-h-11 ${className}`}>
        {children}
      </select>
      <ChevronDown aria-hidden strokeWidth={2.2} className={`pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${chevronClassName}`} />
    </span>
  );
}

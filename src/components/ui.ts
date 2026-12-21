// Shared class strings for the app's small visual vocabulary. Buttons, fields
// and cards used to repeat (and slowly drift from) their Tailwind recipes in
// each component, most visibly in disabled states. Tailwind only sees literal
// class names, so these helpers return complete strings instead of composing
// fragments.

export type ButtonVariant = "primary" | "secondary" | "ghost" | "link" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const buttonBase =
  "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:cursor-not-allowed";

const buttonSizes: Record<ButtonSize, string> = {
  sm: "px-2 py-1.5 text-sm max-md:min-h-11",
  md: "px-3 py-2 text-sm max-md:min-h-11",
  lg: "px-4 py-2.5 text-sm max-md:min-h-11",
};

const buttonVariants: Record<ButtonVariant, string> = {
  // the one disabled primary: brand-coloured but clearly inert. The muted
  // violet keeps the label readable instead of white-on-lavender. Explore's
  // forms used to fall back to gray, which read as an unstyled native button.
  primary:
    "bg-violet-600 text-white hover:bg-violet-700 disabled:bg-violet-200 disabled:text-violet-700 disabled:hover:bg-violet-200",
  secondary:
    "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50 disabled:text-gray-400 disabled:hover:bg-white",
  ghost: "text-gray-700 hover:bg-gray-100 disabled:text-gray-400 disabled:hover:bg-transparent",
  link: "text-violet-700 hover:bg-gray-100 disabled:text-gray-400 disabled:hover:bg-transparent",
  danger: "text-red-700 hover:bg-red-50 disabled:text-gray-400 disabled:hover:bg-transparent",
};

export const buttonClass = ({
  variant = "primary",
  size = "md",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
} = {}): string => `${buttonBase} ${buttonSizes[size]} ${buttonVariants[variant]}`;

// icon-only controls (close buttons, the history clock) share the square shape
// and the phone-sized hit area
export const iconButtonClass =
  "inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:text-gray-300 max-md:min-h-11 max-md:min-w-11";

export const cardClass = "rounded-xl bg-white shadow-card";
export const raisedCardClass = "rounded-xl bg-white shadow-raised";

// A text field's focus is a violet ring, not the browser's blue outline.
// `outline-none` suppresses the base rule, so the ring itself has to be
// strong enough to read on white — violet-200 around a violet-500 border.
const fieldBase =
  "min-w-0 rounded-lg border border-gray-200 bg-white px-3 py-2 text-gray-900 outline-none transition placeholder:text-gray-500 focus:border-violet-500 focus:ring-2 focus:ring-violet-500 max-md:min-h-11";

export const fieldClass = `${fieldBase} text-sm`;

// the import dialog's paste box keeps its smaller monospace text
export const fieldClassXs = `${fieldBase} text-xs`;

export const selectClass =
  "min-h-10 cursor-pointer rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500 max-md:min-h-11";

// The editor's 25rem rail at xl. It is anchored inside the 77rem editor shell
// (the 48rem column + 1.5rem gap + 25rem rail + the page's 1.25rem gutters).
export const dockedRailClass =
  "xl:fixed xl:top-16 xl:right-[calc(50%_-_38.5rem_+_1.25rem)] xl:w-[25rem]";

// the small uppercase label above a group (finder results, daily pick, stats)
export const eyebrowClass = "text-xs font-semibold tracking-wide uppercase";

// The editor's tagline sits at a fixed spot above the title field; the document
// loading shell renders the same paragraph so the page's first paint is the
// reading itself while the editor chunk loads.
export const taglineClass =
  "mt-2.5 max-w-xl text-sm leading-5 text-gray-600 md:mt-3 md:text-base md:leading-6";

export const segmentedTrackClass = "inline-flex rounded-lg bg-white p-0.5 shadow-card";

// No colour transition: a mid-fade white-on-lavender frame drops below the
// contrast floor, and an axe run right after a click would catch it. The
// selected state snaps, like the library's filter always did.
export const segmentedItemClass = (selected: boolean): string =>
  `cursor-pointer rounded-md px-3 py-2 text-sm font-medium max-md:min-h-11 ${
    selected ? "bg-violet-600 text-white" : "text-gray-700 hover:bg-gray-100"
  }`;

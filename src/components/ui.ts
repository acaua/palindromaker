// Shared class strings for the app's small visual vocabulary. Buttons, fields
// and cards used to repeat (and slowly drift from) their Tailwind recipes in
// each component, most visibly in disabled states. Tailwind only sees literal
// class names, so these helpers return complete strings instead of composing
// fragments. The colors are roles, defined in src/styles/globals.css.

export type ButtonVariant = "primary" | "secondary" | "ghost" | "link" | "danger" | "inverse";
export type ButtonSize = "sm" | "md" | "lg";

const buttonBase =
  "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full font-medium transition disabled:cursor-not-allowed";

const buttonSizes: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-sm max-md:min-h-11",
  md: "px-4 py-2 text-sm max-md:min-h-11",
  lg: "px-5 py-2.5 text-sm max-md:min-h-11",
};

const buttonVariants: Record<ButtonVariant, string> = {
  // the one disabled primary: clearly inert, with a label that stays readable
  primary: "bg-main text-white hover:bg-first disabled:bg-off disabled:text-off-text",
  secondary:
    "border border-line bg-white text-main hover:bg-wash disabled:text-muted/70 disabled:hover:bg-white",
  ghost: "text-main hover:bg-wash disabled:text-muted/70 disabled:hover:bg-transparent",
  link: "text-second hover:bg-wash disabled:text-muted/70 disabled:hover:bg-transparent",
  danger: "text-red-700 hover:bg-red-50 disabled:text-muted/70 disabled:hover:bg-transparent",
  // the main button on a violet card, where the usual focus ring would not show
  inverse:
    "bg-white text-main hover:bg-first-tint focus-visible:outline-white disabled:bg-off disabled:text-off-text",
};

export const buttonClass = ({
  variant = "primary",
  size = "md",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
} = {}): string => `${buttonBase} ${buttonSizes[size]} ${buttonVariants[variant]}`;

// icon-only controls (close buttons, the history clock) share the round shape
// and the phone-sized hit area
export const iconButtonClass =
  "inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted transition hover:bg-wash disabled:cursor-not-allowed disabled:text-muted/50 max-md:min-h-11 max-md:min-w-11";

// a white sheet on the green page; the contrast between the two is the edge,
// so it needs neither border nor shadow
export const cardClass = "rounded-sheet bg-white";

// A text field's focus is a ring in the link color, not the browser's blue
// outline. `outline-none` suppresses the base rule, so the ring itself has to
// be strong enough to read on white.
const fieldFocus =
  "outline-none transition focus:border-second focus:ring-2 focus:ring-second max-md:min-h-11";
const fieldBase = `min-w-0 rounded-xl border border-line bg-white px-3 py-2 text-main placeholder:text-muted ${fieldFocus}`;

export const fieldClass = `${fieldBase} text-sm`;

// the import dialog's paste box keeps its smaller text
export const fieldClassXs = `${fieldBase} text-xs`;

export const selectClass = `min-h-10 cursor-pointer rounded-xl border border-line bg-white px-2 text-sm text-main ${fieldFocus}`;

// The library's search: a white pill on the page. 16px, or iOS zooms in on focus.
export const searchClass = `w-full min-w-0 rounded-full border border-white bg-white px-4 py-2.5 text-base text-main placeholder:text-muted max-md:placeholder:text-sm ${fieldFocus}`;

// a palindrome leading a card, in the library and in Explore
export const cardTextClass =
  "palindrome-text text-xl leading-normal break-words text-main md:text-[1.4375rem]";

// The quiet line under a card's text. Its controls set the height on a phone.
export const cardMetaClass = "flex min-h-9 items-center gap-x-2 text-sm text-muted max-md:min-h-11";

// A link that covers its whole card. The card is `relative`, and anything else
// to press in it comes later in the markup and is `relative` too.
export const cardLinkClass = "after:absolute after:inset-0 after:rounded-sheet";

// The editor's 25rem rail at xl, starting level with the sheet. It is anchored
// inside the 77rem editor shell (the 48rem column + 1.5rem gap + 25rem rail +
// the page's 1.25rem gutters).
export const dockedRailClass =
  "xl:fixed xl:top-32 xl:right-[calc(50%_-_38.5rem_+_1.25rem)] xl:w-[25rem]";

// the small label above a group (finder results, daily pick, stats)
export const eyebrowClass = "text-sm font-semibold";

// The size and spacing of the text being written. The editor adds its own
// height and room below.
export const palindromeSurfaceClass =
  "palindrome-text px-5 pt-5 text-[1.6875rem] leading-[1.75] text-main outline-none md:px-9 md:pt-7 md:text-[2rem]";

// The same for a text being read, which is the only thing on its page: a short
// one is set larger. The room below is for the mirror arc.
export const readingSurfaceClass = (short: boolean): string =>
  `palindrome-text px-5 pt-8 pb-14 leading-[1.95] text-main md:px-9 md:pt-9 md:pb-16 ${
    short ? "text-[1.875rem] md:text-[2.875rem]" : "text-[1.4375rem] md:text-[2rem]"
  }`;

// The segmented control's track on a white sheet. On the page its items stand
// alone, as the tabs of the library and Explore. The caller sets the layout.
export const segmentedTrackClass = "rounded-full bg-page p-1";

// No colour transition: a mid-fade white-on-lavender frame drops below the
// contrast floor, and an axe run right after a click would catch it. The
// selected state snaps, like the library's filter always did.
export const segmentedItemClass = (selected: boolean, size: "sm" | "md" = "md"): string =>
  `min-h-9 cursor-pointer rounded-full font-medium max-md:min-h-11 ${
    size === "sm" ? "px-2 py-1 text-xs" : "px-4 py-1 text-sm"
  } ${selected ? "bg-main text-white" : "text-main hover:bg-second-tint"}`;

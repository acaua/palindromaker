import type { ReactNode } from "react";

// a row's look, for the one that is a link
export const menuRowClass = (tone: "plain" | "danger" = "plain"): string =>
  `flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-sm font-medium max-md:min-h-11 ${
    tone === "danger" ? "text-red-700 hover:bg-red-50" : "text-main hover:bg-wash"
  }`;

// one row inside a card menu (Share, More)
export default function MenuAction({
  icon,
  onClick,
  disabled = false,
  pressed,
  shortcuts,
  title,
  label,
  tone,
  children,
}: {
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  // set only for a row that toggles something
  pressed?: boolean;
  shortcuts?: string;
  title: string;
  // names what the row acts on when its visible text does not
  label?: string;
  tone?: "plain" | "danger";
  children: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcuts}
      title={title}
      onClick={onClick}
      className={`${menuRowClass(tone)} disabled:cursor-not-allowed disabled:bg-transparent disabled:text-muted`}
    >
      <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center">
        {icon}
      </span>
      {children}
    </button>
  );
}

export const menuPanelClass =
  "z-30 w-48 max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl bg-white py-1.5 shadow-pop";

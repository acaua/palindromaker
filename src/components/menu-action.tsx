import type { ReactNode } from "react";

// one row inside a card menu (Share, More)
export default function MenuAction({
  icon,
  onClick,
  disabled = false,
  pressed,
  shortcuts,
  title,
  children,
}: {
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  // set only for a row that toggles something
  pressed?: boolean;
  shortcuts?: string;
  title: string;
  children: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcuts}
      title={title}
      onClick={onClick}
      className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium max-md:min-h-11 ${
        disabled ? "cursor-not-allowed text-muted" : "cursor-pointer text-main hover:bg-wash"
      }`}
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

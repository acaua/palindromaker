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
        disabled
          ? "cursor-not-allowed text-gray-400"
          : "cursor-pointer text-gray-700 hover:bg-gray-50"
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
  "z-30 w-48 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-gray-100 bg-white py-1 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.3)]";

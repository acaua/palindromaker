import { screen } from "@testing-library/react";

// The link of a card led by an inked text. By its text and not its name:
// happy-dom has no inline layout, so the name gets a space at every change of
// ink. The e2e suite checks the real names.
export const cardLink = (text: string): HTMLElement | null =>
  screen.queryAllByRole("link").find((link) => link.textContent === text) ?? null;

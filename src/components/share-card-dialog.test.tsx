import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/share-card-canvas", async (original) => ({
  ...(await original<typeof import("@/lib/share-card-canvas")>()),
  paintShareCard: vi.fn(),
  cardFontReady: vi.fn(() => true),
  loadCardFont: vi.fn(() => Promise.resolve()),
  downloadBlob: vi.fn(),
}));
vi.mock("@/lib/share-card-qr", () => ({ buildCardQr: vi.fn(() => null) }));

import ShareCardDialog from "@/components/share-card-dialog";
import { cardFontReady, downloadBlob, loadCardFont, paintShareCard } from "@/lib/share-card-canvas";
import { buildCardQr } from "@/lib/share-card-qr";

const measureContext = {
  font: "",
  measureText: vi.fn((text: string) => ({ width: text.length * 12 })),
};

const stubClipboard = (write: (items: ClipboardItem[]) => Promise<void>) => {
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  vi.stubGlobal(
    "ClipboardItem",
    class {
      constructor(public readonly items: Record<string, Blob>) {}
    },
  );
  Object.defineProperty(navigator, "clipboard", {
    value: { write },
    configurable: true,
  });
};

const renderDialog = (onClose: () => void = vi.fn(), text = "A grama é amarga") =>
  render(<ShareCardDialog text={text} origin="https://palindromaker.test" onClose={onClose} />);

const canvasOf = () => document.querySelector("dialog canvas") as HTMLCanvasElement | null;

describe("ShareCardDialog", () => {
  beforeEach(() => {
    vi.mocked(buildCardQr).mockReset();
    vi.mocked(buildCardQr).mockReturnValue(null);
    vi.mocked(paintShareCard).mockClear();
    measureContext.measureText.mockImplementation((text) => ({ width: text.length * 12 }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
      () => measureContext as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob(["png"], { type: "image/png" }));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("opens as a modal with a labelled canvas", () => {
    renderDialog();

    const dialog = screen.getByRole("dialog");
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(screen.getByRole("heading", { name: "Share this palindrome as an image" })).toBeTruthy();

    const canvas = canvasOf();
    expect(canvas?.getAttribute("width")).toBe("1080");
    expect(canvas?.getAttribute("aria-label")).toContain("A grama é amarga");
  });

  test("starts without a QR code and encodes one only after opting in", () => {
    renderDialog();

    expect(buildCardQr).not.toHaveBeenCalled();
    const checkbox = screen.getByRole("checkbox", { name: "Add QR code" }) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    const hintId = checkbox.getAttribute("aria-describedby");
    expect(hintId).not.toBeNull();
    expect(document.getElementById(hintId!)?.textContent).toBe("Links to this palindrome");
    expect(vi.mocked(paintShareCard).mock.calls.at(-1)?.[1].qr).toBeNull();

    vi.mocked(buildCardQr).mockReturnValue({
      matrix: [
        [true, false],
        [false, true],
      ],
    });
    fireEvent.click(checkbox);

    expect(buildCardQr).toHaveBeenCalledTimes(1);
    expect(vi.mocked(paintShareCard).mock.calls.at(-1)?.[1].qr?.matrix).toEqual([
      [true, false],
      [false, true],
    ]);
  });

  test("explains when the link is too long for a QR code", () => {
    renderDialog();

    fireEvent.click(screen.getByRole("checkbox", { name: "Add QR code" }));

    expect(screen.getByRole("status").textContent).toBe(
      "This link is too long for a QR code in this format.",
    );
    expect(vi.mocked(paintShareCard).mock.calls.at(-1)?.[1].qr).toBeNull();
  });

  test("offers the three looks and repaints when one is chosen", () => {
    renderDialog();

    for (const label of ["The fold", "Poster", "Arcs"]) {
      expect(screen.getByLabelText(label)).not.toBeNull();
    }
    expect(vi.mocked(paintShareCard).mock.calls.at(-1)?.[1].look).toBe("fold");

    fireEvent.click(screen.getByLabelText("Poster"));

    expect(vi.mocked(paintShareCard).mock.calls.at(-1)?.[1].look).toBe("poster");
  });

  test("repaints the same layout in the chosen colors", () => {
    renderDialog();
    expect(vi.mocked(paintShareCard).mock.calls.at(-1)?.[2]).toBe("violet");
    const layout = vi.mocked(paintShareCard).mock.calls.at(-1)?.[1];

    fireEvent.click(screen.getByRole("radio", { name: "Blue and orange" }));

    const last = vi.mocked(paintShareCard).mock.calls.at(-1);
    expect(last?.[2]).toBe("blue");
    expect(last?.[1]).toBe(layout);
  });

  test("leaves Arcs out for a text that takes several lines", () => {
    renderDialog(vi.fn(), "never odd or even ".repeat(9).trim());

    expect(screen.getByLabelText("Poster")).not.toBeNull();
    expect(screen.queryByLabelText("Arcs")).toBeNull();
  });

  test("a shape too narrow for Arcs shows the fold until the other is back", () => {
    // narrow letters: 78 fit on a landscape line, and 67 on a portrait one
    measureContext.measureText.mockImplementation((text) => ({
      width: text.length * 28,
    }));
    renderDialog(vi.fn(), "a".repeat(72));
    const checked = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).checked;

    expect(screen.queryByLabelText("Arcs")).toBeNull();
    fireEvent.click(screen.getByLabelText("Landscape (16:9)"));
    fireEvent.click(screen.getByLabelText("Arcs"));
    expect(checked("Arcs")).toBe(true);

    fireEvent.click(screen.getByLabelText("Portrait (4:5)"));
    expect(checked("The fold")).toBe(true);

    fireEvent.click(screen.getByLabelText("Landscape (16:9)"));
    expect(checked("Arcs")).toBe(true);
  });

  test("waits for the font before it paints or offers the image", async () => {
    vi.mocked(cardFontReady).mockReturnValueOnce(false);
    let arrive = () => {};
    vi.mocked(loadCardFont).mockReturnValueOnce(
      new Promise((resolve) => {
        arrive = resolve;
      }),
    );
    renderDialog();
    const download = screen.getByRole("button", { name: "Download PNG" });

    expect(paintShareCard).not.toHaveBeenCalled();
    expect(download.hasAttribute("disabled")).toBe(true);

    arrive();
    await waitFor(() => expect(paintShareCard).toHaveBeenCalled());
    expect(download.hasAttribute("disabled")).toBe(false);
  });

  test("switching the ratio repaints at the other social size", () => {
    renderDialog();

    fireEvent.click(screen.getByLabelText("Landscape (16:9)"));

    expect(canvasOf()?.getAttribute("width")).toBe("1200");
    expect(canvasOf()?.getAttribute("height")).toBe("630");
  });

  test("download turns the canvas into a PNG", async () => {
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Download PNG" }));

    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "palindromaker.png");
  });

  test("close fires the dialog's close event", async () => {
    const onClose = vi.fn();
    renderDialog(onClose);

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  test("clicking the backdrop closes the dialog", async () => {
    const onClose = vi.fn();
    renderDialog(onClose);

    // the native backdrop click targets the dialog element itself
    fireEvent.click(screen.getByRole("dialog"));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  test("a throwing 2D context falls into the failed state", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => {
      throw new Error("no context");
    });

    renderDialog();

    expect(screen.getByRole("alert").textContent).toContain("Couldn’t create the image.");
    expect(screen.getByRole("button", { name: "Download PNG" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  test("hides the copy action when the clipboard cannot take images", () => {
    vi.stubGlobal("ClipboardItem", undefined);
    renderDialog();

    expect(screen.queryByRole("button", { name: "Copy image" })).toBeNull();
  });

  test("reports a rejected image copy with a download hint", async () => {
    stubClipboard(() => Promise.reject(new Error("blocked")));
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Copy image" }));

    await waitFor(() =>
      expect(screen.getByText("Couldn’t copy the image. Download it instead.")).toBeTruthy(),
    );
  });

  test("swaps the copy label when the image lands", async () => {
    stubClipboard(() => Promise.resolve());
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Copy image" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Image copied!" })).toBeTruthy());
  });

  test("a second copy restarts the feedback timer", async () => {
    stubClipboard(() => Promise.resolve());
    const timer = vi.spyOn(globalThis, "setTimeout");
    const feedbackTimers = () => timer.mock.calls.filter((call) => call[1] === 2200).length;
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Copy image" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Image copied!" })).toBeTruthy());
    expect(feedbackTimers()).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Image copied!" }));
    await waitFor(() => expect(feedbackTimers()).toBe(2));
  });

  test("switching the ratio clears the copied feedback", async () => {
    stubClipboard(() => Promise.resolve());
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Copy image" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Image copied!" })).toBeTruthy());

    fireEvent.click(screen.getByLabelText("Landscape (16:9)"));

    expect(screen.getByRole("button", { name: "Copy image" })).toBeTruthy();
  });
});

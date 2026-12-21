import type { ReactElement } from "react";
import { Outlet, createRootRoute, createRoute } from "@tanstack/react-router";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";

import DeletedDocument from "@/components/deleted-document";
import { docKey, documentsFor } from "@/lib/documents";
import { trashFor } from "@/lib/trash";
import { renderWithRouter } from "@/test/render-with-router";

beforeEach(() => {
  localStorage.clear();
});

afterEach(cleanup);

const seedDeleted = async () => {
  const documents = documentsFor(localStorage);
  const id = await documents.create({ text: "Level", index: true });
  if (!id) throw new Error("document was not created");
  const snapshot = await documents.unindex(id);
  if (!snapshot) throw new Error("document was not unindexed");
  trashFor(localStorage, documents).add({
    id,
    meta: snapshot.meta!,
    deletedAt: new Date().toISOString(),
  });
  return { id, documents };
};

const renderAt = (ui: ReactElement) => {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const savedRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/saved",
    component: () => ui,
  });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => null,
  });
  return renderWithRouter({
    routeTree: rootRoute.addChildren([savedRoute, homeRoute]),
    initialEntry: "/saved",
  });
};

describe("DeletedDocument", () => {
  test("offers the deleted reading back", async () => {
    const { id, documents } = await seedDeleted();
    const onRestored = vi.fn();
    renderAt(<DeletedDocument id={id} onRestored={onRestored} />);

    expect(
      await screen.findByRole("heading", { name: "This document was deleted" }),
    ).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Restore" }));

    await waitFor(() => expect(onRestored).toHaveBeenCalledTimes(1));
    expect(documents.meta(id)).not.toBeNull();
  });

  test("permanent delete asks once and then purges", async () => {
    const { id } = await seedDeleted();
    renderAt(<DeletedDocument id={id} onRestored={() => {}} />);

    fireEvent.click(await screen.findByRole("button", { name: "Delete permanently" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete it forever?" }));

    expect(await screen.findByText(/no longer available/)).not.toBeNull();
    await waitFor(() => expect(localStorage.getItem(docKey(id))).toBeNull());
  });

  test("a failed permanent delete says so and stays retryable", async () => {
    const { id } = await seedDeleted();
    renderAt(<DeletedDocument id={id} onRestored={() => {}} />);

    fireEvent.click(await screen.findByRole("button", { name: "Delete permanently" }));
    // another tab dropped the pointer, so this purge is refused
    trashFor(localStorage, documentsFor(localStorage)).clear();
    fireEvent.click(screen.getByRole("button", { name: "Delete it forever?" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Couldn’t delete this document permanently. Try again.",
    );
    expect(screen.getByRole("button", { name: "Delete it forever?" })).not.toBeNull();
  });
});

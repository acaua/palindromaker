import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vite-plus/test";

import { AppEnvironmentProvider } from "@/components/app-environment-context";
import { useDailyPalindrome } from "@/hooks/use-daily-palindrome";
import { openAppEnvironment } from "@/lib/app-environment";
import { dayKey, readDailyPick, writeDailyPick } from "@/lib/daily-palindrome";
import type { UiLanguage } from "@/lib/i18n";
import type { SurfacePost } from "@/lib/bluesky-surface";
import type { StorageLike } from "@/lib/storage";
import { makeItem } from "@/test/bluesky-post";

const fakeStorage = (): StorageLike => {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
};

const item = (rkey: string, text = "Never odd or even"): SurfacePost =>
  makeItem({ uri: `at://did:plc:test/app.bsky.feed.post/${rkey}`, text }, "accountExplore");

function Probe({
  items,
  lang,
  now,
}: {
  items: readonly SurfacePost[];
  lang: UiLanguage;
  now?: Date;
}) {
  const pick = useDailyPalindrome(lang, items, now);
  return <p data-testid="pick">{pick?.post.uri ?? "none"}</p>;
}

const renderProbe = (
  storage: StorageLike | null,
  items: readonly SurfacePost[],
  now?: Date,
  lang: UiLanguage = "en",
) =>
  render(
    <AppEnvironmentProvider environment={openAppEnvironment({ storage, detectedLanguages: [] })}>
      <Probe items={items} lang={lang} now={now} />
    </AppEnvironmentProvider>,
  );

afterEach(cleanup);

describe("useDailyPalindrome", () => {
  const now = new Date(2026, 8, 8, 12);

  test("picks deterministically and remembers the day's choice", () => {
    const storage = fakeStorage();
    const items = [item("b"), item("a"), item("c", "No lemon, no melon")];

    renderProbe(storage, items, now);

    const picked = screen.getByTestId("pick").textContent;
    expect(picked).not.toBe("none");
    expect(readDailyPick(storage, dayKey(now), "en")?.uri).toBe(picked);
  });

  test("reuses the remembered uri while it is still a candidate", () => {
    const storage = fakeStorage();
    const items = [item("a"), item("b"), item("c")];
    const remembered = items[1].post.uri;
    writeDailyPick(storage, { day: dayKey(now), lang: "en", uri: remembered });

    renderProbe(storage, items, now);

    expect(screen.getByTestId("pick").textContent).toBe(remembered);
  });

  test("re-picks and overwrites when the remembered uri is gone", () => {
    const storage = fakeStorage();
    writeDailyPick(storage, { day: dayKey(now), lang: "en", uri: "at://did:plc:gone/post/1" });

    renderProbe(storage, [item("a"), item("b")], now);

    const picked = screen.getByTestId("pick").textContent;
    expect(picked).not.toBe("at://did:plc:gone/post/1");
    expect(readDailyPick(storage, dayKey(now), "en")?.uri).toBe(picked);
  });

  test("still picks when storage is unavailable", () => {
    renderProbe(null, [item("a")], now);

    expect(screen.getByTestId("pick").textContent).not.toBe("none");
  });

  test("uses the mount-time day when no clock is injected", () => {
    const storage = fakeStorage();

    renderProbe(storage, [item("a")]);

    const picked = screen.getByTestId("pick").textContent;
    expect(picked).not.toBe("none");
    expect(readDailyPick(storage, dayKey(new Date()), "en")?.uri).toBe(picked);
  });
});

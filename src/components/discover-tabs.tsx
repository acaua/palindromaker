import { Link, useRouterState } from "@tanstack/react-router";

import { segmentedItemClass, segmentedTrackClass } from "@/components/ui";
import { useI18n } from "@/hooks/use-i18n";

// The two sections behind the header's Discover entry: public Bluesky
// palindromes and the community archive. The same segmented track the library
// and Explore filters use, so switching sections reads as a tab change.
export default function DiscoverTabs() {
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const tabs = [
    { to: "/explore", label: t("discover.posts") },
    { to: "/community", label: t("discover.community") },
  ] as const;

  return (
    <nav aria-label={t("discover.tabsAria")} className="mb-4">
      <div className={segmentedTrackClass}>
        {tabs.map((tab) => {
          const active = pathname === tab.to;
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center ${segmentedItemClass(active)}`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

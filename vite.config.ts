import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, lazyPlugins, loadEnv } from "vite-plus";
import { configDefaults } from "vite-plus";
import { sentryVitePlugin } from "@sentry/vite-plugin";

// The app is a static SPA whose canonical origin is only known at build
// time, so the absolute canonical link and og:url / og:image tags are
// injected when the site URL is configured and removed entirely otherwise (a
// literal %VITE_SITE_URL% in a deployed head would be worse than no tag).
// Entry chunk review (2026-12-21): index-*.js is ~515 kB minified / ~156 kB
// gzip and Vite warns at 500 kB. Its raw size is React DOM (~51%), TanStack
// Router/Query and the six synchronous i18n tables — all needed for first
// paint; TipTap, Sentry and the virtualizer already live in their own lazy
// chunks. Splitting vendors would not shrink the initial download, so the
// warning is accepted. Measure again before adding manualChunks or raising
// chunkSizeWarningLimit.
type Preconnect = { href: string; crossOrigin?: boolean };

const siteMetadata = (siteUrl: string | undefined, preconnects: Preconnect[]) => ({
  name: "site-metadata",
  transformIndexHtml(html: string) {
    const tags: string[] = [];
    if (siteUrl) {
      const safe = siteUrl.replace(/["<>]/g, "");
      tags.push(
        // the shell's canonical is the root; /explore, /about and /p share the
        // same document and are not separate server-rendered pages
        `<link rel="canonical" href="${safe}/" />`,
        `<meta property="og:url" content="${safe}/" />`,
        `<meta property="og:image" content="${safe}/og.png" />`,
        `<meta property="og:image:width" content="1200" />`,
        `<meta property="og:image:height" content="630" />`,
        `<meta name="twitter:image" content="${safe}/og.png" />`,
      );
    }
    for (const { href, crossOrigin } of preconnects) {
      tags.push(`<link rel="preconnect" href="${href}"${crossOrigin ? " crossorigin" : ""} />`);
    }
    if (tags.length === 0) return html.replace(/\s*<!-- site-metadata -->/, "");
    return html.replace("<!-- site-metadata -->", tags.join("\n    "));
  },
});

// The custom domain is the site's identity, so a production build always
// carries the canonical/OG tags even when Workers Builds has no override set.
// VITE_SITE_URL still wins for a staging origin or a one-off build.
const PRODUCTION_SITE_URL = "https://palindromaker.acaua.dev";

export default defineConfig(({ mode }) => {
  const configuredEnv = loadEnv(mode, process.cwd(), "");
  const envValue = (key: string): string | undefined =>
    process.env[key]?.trim() || configuredEnv[key]?.trim();
  const configuredSiteUrl = envValue("VITE_SITE_URL")?.replace(/\/+$/, "");
  const siteUrl = configuredSiteUrl || (mode === "production" ? PRODUCTION_SITE_URL : undefined);
  // warm the origins the app talks to on first load (the asynchronous
  // GoatCounter script and, when enabled, the EU Sentry ingest host)
  const preconnects: Preconnect[] = [];
  const addPreconnect = (href: string, crossOrigin = false) => {
    if (!preconnects.some((entry) => entry.href === href)) {
      preconnects.push({ href, crossOrigin });
    }
  };
  const goatcounterUrl = envValue("VITE_GOATCOUNTER_URL");
  if (goatcounterUrl) {
    addPreconnect("https://gc.zgo.at");
    try {
      addPreconnect(new URL(goatcounterUrl).origin);
    } catch {
      // an invalid endpoint is ignored by the app too
    }
  }
  const sentryDsn = envValue("VITE_SENTRY_DSN");
  const sentryActive = mode === "production" || envValue("VITE_SENTRY_ENABLE") === "1";
  if (sentryActive && sentryDsn) {
    try {
      addPreconnect(new URL(sentryDsn).origin, true);
    } catch {
      // an invalid DSN leaves error reporting inert
    }
  }
  // Workers Builds injects the commit SHA; the app tags errors with the same
  // release and the Vite plugin creates that release when it uploads maps.
  const sentryRelease =
    process.env.WORKERS_CI_COMMIT_SHA?.trim() || process.env.SENTRY_RELEASE?.trim() || "";
  const sentryEnvironment =
    process.env.WORKERS_CI_BRANCH && process.env.WORKERS_CI_BRANCH !== "main" ? "preview" : mode;

  return {
    define: {
      __SENTRY_RELEASE__: JSON.stringify(sentryRelease),
      __SENTRY_ENVIRONMENT__: JSON.stringify(sentryEnvironment),
    },
    fmt: {},
    lint: {
      plugins: ["oxc", "typescript", "unicorn", "react", "jsx-a11y"],
      jsPlugins: [
        "@eslint-react/eslint-plugin",
        {
          name: "vite-plus",
          specifier: "vite-plus/oxlint-plugin",
        },
      ],
      categories: {
        correctness: "warn",
      },
      env: {
        builtin: true,
        browser: true,
        node: true,
      },
      settings: {
        "react-x": {
          version: "detect",
          importSource: "react",
          polymorphicPropName: "as",
        },
      },
      ignorePatterns: ["dist", ".wrangler", ".delta"],
      rules: {
        "constructor-super": "error",
        "for-direction": "error",
        "getter-return": "error",
        "no-async-promise-executor": "error",
        "no-case-declarations": "error",
        "no-class-assign": "error",
        "no-compare-neg-zero": "error",
        "no-cond-assign": "error",
        "no-const-assign": "error",
        "no-constant-binary-expression": "error",
        "no-constant-condition": "error",
        "no-control-regex": "error",
        "no-debugger": "error",
        "no-delete-var": "error",
        "no-dupe-class-members": "error",
        "no-dupe-else-if": "error",
        "no-dupe-keys": "error",
        "no-duplicate-case": "error",
        "no-empty": "error",
        "no-empty-character-class": "error",
        "no-empty-pattern": "error",
        "no-empty-static-block": "error",
        "no-ex-assign": "error",
        "no-extra-boolean-cast": "error",
        "no-fallthrough": "error",
        "no-func-assign": "error",
        "no-global-assign": "error",
        "no-import-assign": "error",
        "no-invalid-regexp": "error",
        "no-irregular-whitespace": "error",
        "no-loss-of-precision": "error",
        "no-misleading-character-class": "error",
        "no-new-native-nonconstructor": "error",
        "no-nonoctal-decimal-escape": "error",
        "no-obj-calls": "error",
        "no-prototype-builtins": "error",
        "no-redeclare": "error",
        "no-regex-spaces": "error",
        "no-self-assign": "error",
        "no-setter-return": "error",
        "no-shadow-restricted-names": "error",
        "no-sparse-arrays": "error",
        "no-this-before-super": "error",
        "no-unassigned-vars": "error",
        "no-undef": "error",
        "no-unexpected-multiline": "error",
        "no-unreachable": "error",
        "no-unsafe-finally": "error",
        "no-unsafe-negation": "error",
        "no-unsafe-optional-chaining": "error",
        "no-unused-labels": "error",
        "no-unused-private-class-members": "error",
        "no-unused-vars": "error",
        "no-useless-assignment": "error",
        "no-useless-backreference": "error",
        "no-useless-catch": "error",
        "no-useless-escape": "error",
        "no-with": "error",
        "preserve-caught-error": "error",
        "require-yield": "error",
        "use-isnan": "error",
        "valid-typeof": "error",
        "no-array-constructor": "error",
        "no-unused-expressions": "error",
        "@eslint-react/error-boundaries": "error",
        "@eslint-react/exhaustive-deps": "warn",
        "@eslint-react/no-access-state-in-setstate": "error",
        "@eslint-react/no-array-index-key": "warn",
        "@eslint-react/no-children-count": "warn",
        "@eslint-react/no-children-for-each": "warn",
        "@eslint-react/no-children-map": "warn",
        "@eslint-react/no-children-only": "warn",
        "@eslint-react/no-children-to-array": "warn",
        "@eslint-react/no-clone-element": "warn",
        "@eslint-react/no-component-will-mount": "error",
        "@eslint-react/no-component-will-receive-props": "error",
        "@eslint-react/no-component-will-update": "error",
        "@eslint-react/no-context-provider": "warn",
        "@eslint-react/no-create-ref": "error",
        "@eslint-react/no-direct-mutation-state": "error",
        "@eslint-react/no-forward-ref": "warn",
        "@eslint-react/no-missing-key": "error",
        "@eslint-react/no-nested-component-definitions": "error",
        "@eslint-react/no-nested-lazy-component-declarations": "error",
        "@eslint-react/no-set-state-in-component-did-mount": "warn",
        "@eslint-react/no-set-state-in-component-did-update": "warn",
        "@eslint-react/no-set-state-in-component-will-update": "warn",
        "@eslint-react/no-unnecessary-use-prefix": "warn",
        "@eslint-react/no-unsafe-component-will-mount": "warn",
        "@eslint-react/no-unsafe-component-will-receive-props": "warn",
        "@eslint-react/no-unsafe-component-will-update": "warn",
        "@eslint-react/no-unused-class-component-members": "warn",
        "@eslint-react/no-use-context": "warn",
        "@eslint-react/purity": "warn",
        "@eslint-react/rules-of-hooks": "error",
        "@eslint-react/set-state-in-effect": "warn",
        "@eslint-react/set-state-in-render": "error",
        "@eslint-react/static-components": "error",
        "@eslint-react/unsupported-syntax": "error",
        "@eslint-react/use-memo": "error",
        "@eslint-react/use-state": "warn",
        "@eslint-react/jsx-no-children-prop": "warn",
        "@eslint-react/jsx-no-children-prop-with-children": "error",
        "@eslint-react/jsx-no-comment-textnodes": "warn",
        "@eslint-react/jsx-no-key-after-spread": "error",
        "@eslint-react/jsx-no-leaked-dollar": "warn",
        "@eslint-react/jsx-no-leaked-semicolon": "warn",
        "@eslint-react/jsx-no-namespace": "error",
        "@eslint-react/rsc-function-definition": "error",
        "@eslint-react/dom-no-dangerously-set-innerhtml": "warn",
        "@eslint-react/dom-no-dangerously-set-innerhtml-with-children": "error",
        "@eslint-react/dom-no-find-dom-node": "error",
        "@eslint-react/dom-no-flush-sync": "error",
        "@eslint-react/dom-no-hydrate": "error",
        "@eslint-react/dom-no-render": "error",
        "@eslint-react/dom-no-render-return-value": "error",
        "@eslint-react/dom-no-script-url": "warn",
        "@eslint-react/dom-no-unsafe-iframe-sandbox": "warn",
        "@eslint-react/dom-no-use-form-state": "error",
        "@eslint-react/dom-no-void-elements-with-children": "error",
        "@eslint-react/web-api-no-leaked-event-listener": "warn",
        "@eslint-react/web-api-no-leaked-fetch": "warn",
        "@eslint-react/web-api-no-leaked-intersection-observer": "warn",
        "@eslint-react/web-api-no-leaked-interval": "warn",
        "@eslint-react/web-api-no-leaked-resize-observer": "warn",
        "@eslint-react/web-api-no-leaked-timeout": "warn",
        "@eslint-react/naming-convention-context-name": "warn",
        "@eslint-react/naming-convention-id-name": "warn",
        "@eslint-react/naming-convention-ref-name": "warn",
        "react/rules-of-hooks": "error",
        "react/static-components": "error",
        "react/use-memo": "error",
        "react/void-use-memo": "error",
        "react/preserve-manual-memoization": "error",
        "react/immutability": "error",
        "react/globals": "error",
        "react/refs": "error",
        "react/set-state-in-effect": "error",
        "react/error-boundaries": "error",
        "react/purity": "error",
        "react/set-state-in-render": "error",
        "react/unsupported-syntax": "warn",
        "typescript/ban-ts-comment": "error",
        "typescript/no-duplicate-enum-values": "error",
        "typescript/no-empty-object-type": "error",
        "typescript/no-explicit-any": "error",
        "typescript/no-extra-non-null-assertion": "error",
        "typescript/no-misused-new": "error",
        "typescript/no-namespace": "error",
        "typescript/no-non-null-asserted-optional-chain": "error",
        "typescript/no-require-imports": "error",
        "typescript/no-this-alias": "error",
        "typescript/no-unnecessary-type-constraint": "error",
        "typescript/no-unsafe-declaration-merging": "error",
        "typescript/no-unsafe-function-type": "error",
        "typescript/no-wrapper-object-types": "error",
        "typescript/prefer-as-const": "error",
        "typescript/prefer-namespace-keyword": "error",
        "typescript/triple-slash-reference": "error",
        "jsx-a11y/prefer-tag-over-role": "off",
        "vite-plus/prefer-vite-plus-imports": "error",
      },
      overrides: [
        {
          files: ["**/*.ts", "**/*.tsx", "**/*.mts", "**/*.cts"],
          rules: {
            "constructor-super": "off",
            "getter-return": "off",
            "no-class-assign": "off",
            "no-const-assign": "off",
            "no-dupe-class-members": "off",
            "no-dupe-keys": "off",
            "no-func-assign": "off",
            "no-import-assign": "off",
            "no-new-native-nonconstructor": "off",
            "no-obj-calls": "off",
            "no-redeclare": "off",
            "no-setter-return": "off",
            "no-this-before-super": "off",
            "no-undef": "off",
            "no-unreachable": "off",
            "no-unsafe-negation": "off",
            "no-var": "error",
            "no-with": "off",
            "prefer-const": "error",
            "prefer-rest-params": "error",
            "prefer-spread": "error",
          },
        },
      ],
      options: {
        typeAware: true,
        typeCheck: true,
      },
    },
    staged: {
      "*.{js,mjs,cjs,jsx,ts,tsx,css,md}": "vp fmt --write",
      "src/**/*.{ts,tsx}": ["vp lint --fix", "vitest related --run"],
    },
    plugins: lazyPlugins(() => [
      tailwindcss(),
      react(),
      siteMetadata(siteUrl, preconnects),
      // Hidden source maps are generated, uploaded and removed from dist. The
      // plugin reads SENTRY_AUTH_TOKEN or .env.sentry-build-plugin by itself
      // and skips the upload when neither is present.
      sentryVitePlugin({
        org: process.env.SENTRY_ORG ?? "acauadev",
        project: process.env.SENTRY_PROJECT ?? "palindromaker",
        release: sentryRelease ? { name: sentryRelease } : undefined,
        sourcemaps: { upload: true, delete: true },
        telemetry: false,
      }),
    ]),
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    test: {
      // Two environments, told apart by the test file's extension: plain
      // logic runs in node, anything that renders React runs in a DOM.
      // `exclude` does not cascade from here into the projects, so the
      // Playwright suite has to be excluded where the files are matched.
      projects: [
        {
          extends: true,
          test: {
            name: "unit",
            include: ["src/**/*.test.ts"],
            exclude: [...configDefaults.exclude, "e2e/**"],
          },
        },
        {
          extends: true,
          test: {
            name: "dom",
            include: ["src/**/*.test.tsx"],
            environment: "happy-dom",
            // the goatcounter test injects the count script; happy-dom never
            // evaluates external scripts, and the default reports that as an
            // error log per appendChild — disabled loading is instead
            // reported as success, which also fires the script's "load"
            // event the analytics lib flushes queued counts on
            environmentOptions: {
              happyDOM: {
                settings: {
                  disableJavaScriptFileLoading: true,
                  handleDisabledFileLoadingAsSuccess: true,
                  // the Bluesky embed renders a real iframe; if a test ever
                  // mounts it, don't let happy-dom fetch embed.bsky.app
                  disableIframePageLoading: true,
                },
              },
            },
            setupFiles: ["./src/test/setup.ts"],
          },
        },
      ],
      // `pnpm test:coverage` reports over every source file, tests and the
      // test-only helpers aside. The floor is a few points under the current
      // numbers; CI runs this script, while the deploy's `pnpm check` stays
      // with the faster plain test run.
      coverage: {
        provider: "v8",
        include: ["src/**/*.{ts,tsx}"],
        exclude: ["src/**/*.test.{ts,tsx}", "src/test/**", "src/main.tsx"],
        reporter: ["text-summary"],
        thresholds: {
          statements: 85,
          branches: 80,
          functions: 85,
          lines: 88,
        },
      },
    },
  };
});

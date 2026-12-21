// The only module that names @sentry/react. error-reporting loads it lazily,
// and re-exporting just the three calls the app makes lets the bundler drop
// the rest of the SDK instead of shipping its whole namespace.
export { captureException, init, setTag } from "@sentry/react";

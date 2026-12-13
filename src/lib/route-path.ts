// The one path normalizer for telemetry. Local document ids are not
// analytics dimensions and must not leave the browser: every /d/<id> route
// counts as /d/:id, and the rest of the pathname is already stable.
export const routePath = (pathname: string): string => {
  if (pathname.startsWith("/d/")) return "/d/:id";
  return pathname || "/";
};

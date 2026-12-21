// Where alpha testers send feedback. Email needs no account, takes
// screenshots and any language, and allows a reply asking for details. The
// address is a forwarding alias, so only it belongs in the code.
export const FEEDBACK_EMAIL = "palindromaker@acaua.dev";

// a mailto: link with the subject already filled in
export const feedbackHref = (subject: string): string =>
  `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}`;

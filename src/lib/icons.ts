/** The names of the drawn icons; the drawings are in components/Icon.tsx. */
export const ICONS = [
  "home", "inbox", "interview", "opening", "mandate", "drive", "candidate", "offer", "test", "question", "live", "flag", "result", "chart", "joining", "people", "tree", "policy", "letter", "asset",
  "attendance", "leave", "probation", "exit", "settings", "profile", "document", "help", "team", "desk",
] as const;
export type IconName = (typeof ICONS)[number];

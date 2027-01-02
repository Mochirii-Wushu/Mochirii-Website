// Single-colour strokes inherit each section's ink. The adjacent text labels the link.
const paths: Record<string, string> = {
  guild: "M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 11l4 4 4-4m-4 4V7",
  culture: "M12 18C5 18 3 13 2 7c5 1 8 3 10 11 2-8 5-10 10-11-1 6-3 11-10 11ZM8 9q1-4 4-7 3 3 4 7M5 20q7-2 14 0",
  updates: "M5 7q7-6 14 0l-2 10H7ZM12 2v2m0 13v5m-4-1h8M6 10h12M6 14h12",
  recruitment: "M13 3h6v6M19 3l-9 9M7 5H4v15h15v-4M8 18l-2-2",
  shop: "M4 9v11h16V9M2 9l3-6h14l3 6q-2 4-5 0-2 4-5 0-3 4-5 0-3 4-5 0Zm8 11v-6h4v6",
  auth: "M13 4h7v16h-7M3 12h12m-5-5 5 5-5 5",
  account: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 6 0 0 1 16 0",
  home: "m2 11 10-8 10 8M5 9v11h5v-6h4v6h5V9",
  spotlight: "m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3ZM19 2v5m-2.5-2.5h5",
  gallery: "M3 4h18v16H3ZM3 17l6-6 4 4 3-3 5 5M17 8h.01",
  "social-host": "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
  "forums-host": "M3 4h18v13h-9l-6 4v-4H3ZM7 9h10M7 13h6",
  "games/mochi-pets": "M5 11 4 4l6 4h4l6-4-1 7q6 10-7 10T5 11ZM9 14v1m6-1v1",
  perks: "M3 15C3 2 21 2 21 15q0 4-9 4t-9-4ZM8 12v1m8-1v1m-6 2q2 2 4 0M11 6q1-4 6-4",
  join: "M14 20v-2a6 5 0 0 0-12 0v2m10-13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm3 4h7m-3.5-3.5v7",
  ranks: "m4 10 8-6 8 6M4 15l8-6 8 6M4 20l8-6 8 6",
  leaders: "m3 6 5 5 4-8 4 8 5-5-2 11H5ZM6 21h12",
  tome: "M12 6q-4-3-10-2v14q6-1 10 2 4-3 10-2V4q-6-1-10 2Zm0 0v14",
  spotify: "M9 17V6l12-3v12M9 10l12-3M9 17a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0Zm12-2a3.5 3 0 1 1-7 0 3.5 3 0 0 1 7 0Z",
  announcements: "M3 9h6l11-5v15L9 14H3Zm6 0v5M5 14l2 6h4l-2-6",
  events: "M3 5h18v16H3ZM7 3v5m10-5v5M3 11h18M8 16h3",
  raffle: "M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4Zm12 0v3m0 3v2m0 3v3",
  "gallery-submit": "M12 16V3M7 8l5-5 5 5M4 14v6h16v-6",
  spinner: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 3v9l6 6",
  "leader-dashboard": "M3 4h7v10H3Zm11 0h7v5h-7Zm0 9h7v7h-7ZM3 18h7",
  arrow: "M6 18 18 6M6 6h12v12",
  chevron: "m6 9 6 6 6-6",
  close: "M5 5l14 14M19 5 5 19",
  menu: "M3 6h18M3 12h18M3 18h18",
};

export function ShellIcon({ name }: { name: string }) {
  return (
    <svg className="shell-icon" aria-hidden="true" focusable="false" width="20" height="20"
      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

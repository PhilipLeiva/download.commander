// The app's icon for the listener port, which serves no files. Copies of public/favicon.svg and
// public/apple-touch-icon.png (a test compares them).
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#2e1065"/>
  <path fill="#b45309" d="M43 12h7v16h-7z"/>
  <path fill="#fde68a" d="M13 30 32 14l19 16v23a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2z"/>
  <path fill="none" stroke="#f43f5e" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" d="M8 32 32 12l24 20"/>
  <path fill="#92400e" d="M26 55V42a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v13z"/>
  <path fill="#38bdf8" d="M17 36h7v8h-7zm23 0h7v8h-7z"/>
</svg>
`;

export const ICON_PNG = Buffer.from(
  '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',
  'base64',
);

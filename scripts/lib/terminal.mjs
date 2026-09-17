const colorEnabled =
  Boolean(process.stdout.isTTY) && !("NO_COLOR" in process.env);

const color = (code, value) =>
  colorEnabled ? `\u001b[${code}m${value}\u001b[0m` : value;

export const symbols = {
  success: color("32", "✓"),
  failure: color("31", "✗"),
  warning: color("33", "!"),
  heading: color("36", "◆"),
};

export function formatDuration(milliseconds) {
  if (milliseconds < 1_000) return `${Math.round(milliseconds)} ms`;
  return `${(milliseconds / 1_000).toFixed(milliseconds < 10_000 ? 2 : 1)} s`;
}

export function formatBytes(bytes) {
  if (bytes < 1_000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1_000).toFixed(1)} kB`;
  return `${(bytes / 1_000_000).toFixed(2)} MB`;
}

export function heading(title) {
  console.log(`\n${symbols.heading} ${color("1", title)}`);
}

export function success(message) {
  console.log(`\n${symbols.success} ${color("32", message)}`);
}

export function failure(message) {
  console.error(`\n${symbols.failure} ${color("31", message)}`);
}

export function warning(message) {
  console.warn(`${symbols.warning} ${color("33", message)}`);
}

export function printRows(rows) {
  const width = Math.max(...rows.map(([label]) => label.length));
  for (const [label, value] of rows) {
    console.log(`  ${label.padEnd(width)}   ${value}`);
  }
}

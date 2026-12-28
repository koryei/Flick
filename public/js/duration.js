/** How long a recording is, written one way everywhere: minutes and seconds, like 0:08 or 2:11. */
export function seconds(value) {
  if (value == null) return "";
  // Round before splitting, so 59.6 seconds reads 1:00 and never 0:60.
  const total = Math.round(value);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

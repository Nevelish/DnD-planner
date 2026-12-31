/** A Pathbuilder build ID on its own ("123456") or in any link with "id=123456" in it. */
export function parseBuildId(input: string): string | null {
  const text = input.trim();
  if (/^\d{1,10}$/.test(text)) return text;
  const match = text.match(/[?&#]id=(\d{1,10})\b/i);
  return match ? match[1] : null;
}

/** A plain-text teaser of a markdown recap for notifications and Discord:
 * drops markdown syntax, keeps link text, and cuts at a word boundary. */
export function recapExcerpt(markdown: string, max = 200): string {
  const text = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ") // images
    .replace(/\[\[([^\]|\n]*)\|([^\]\n]*)\]\]/g, "$2") // [[Page|label]] → label
    .replace(/\[\[([^\]\n]*)\]\]/g, "$1") // [[Page]] → Page
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links → their text
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, "") // headings, quotes, list markers
    .replace(/^\[[ xX]\]\s+/gm, "") // checkboxes
    .replace(/[*_~`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/**
 * A recap as Discord markdown: headings become bold lines, wiki links plain
 * text, checklists boxes, links to the planner absolute, and pictures are
 * left out. Cut at a paragraph (or word) to fit `max`; `cut` says if it was.
 */
export function recapForDiscord(markdown: string, origin: string, max = 3500): { text: string; cut: boolean } {
  const text = markdown
    .replace(/\r\n?/g, "\n")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // pictures
    .replace(/\[\[([^\]|\n]*)\|([^\]\n]*)\]\]/g, "$2")
    .replace(/\[\[([^\]\n]*)\]\]/g, "$1")
    .replace(/\]\((\/[^)\s]*)\)/g, (_, path: string) => `](${origin}${path})`)
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm, "**$1**")
    .replace(/^([ \t]*)[-*+] \[[xX]\] /gm, "$1☑ ")
    .replace(/^([ \t]*)[-*+] \[ \] /gm, "$1☐ ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= max) return { text, cut: false };
  const head = text.slice(0, max);
  const paragraph = head.lastIndexOf("\n\n");
  const space = head.lastIndexOf(" ");
  const end = paragraph > max * 0.5 ? paragraph : space > max * 0.6 ? space : max;
  return { text: `${head.slice(0, end).trimEnd()}…`, cut: true };
}

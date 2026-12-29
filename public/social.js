// Only accept bounded, plain-text messages. Never interpret chat as markup.
export const reactions = ["👋", "👏", "💜", "😂", "🔥", "🎉"];
export function cleanMessage(value) {
  if (typeof value !== "string") return "";
  const text = value
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069\ufeff]/gu,
      " ",
    )
    .replace(/\s+/gu, " ")
    .trim();
  if (
    text.length > 120 ||
    /(?:[a-z]+:\/\/|www\.|[\p{L}\p{N}-]+\.[\p{L}]{2,}\b)/iu.test(
      text.normalize("NFKC"),
    )
  )
    return "";
  return text;
}

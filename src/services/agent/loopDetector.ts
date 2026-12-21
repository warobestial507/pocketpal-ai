/** Conservative exact repeated suffix detection on cumulative visible text.
 * Avoid code blocks and require three substantial identical consecutive blocks.
 */
export function repeatedSuffixStart(content: string): number | undefined {
  if (content.length < 150 || content.includes('```')) return undefined;
  const tail = content.trimEnd();
  for (let length = 50; length <= Math.min(500, Math.floor(tail.length / 3)); length++) {
    const end = tail.length;
    const block = tail.slice(end - length);
    if (block.trim().length < 45 || !/\s/.test(block.trim())) continue;
    if (block === tail.slice(end - 2 * length, end - length) &&
        block === tail.slice(end - 3 * length, end - 2 * length)) {
      return end - 2 * length;
    }
  }
  return undefined;
}

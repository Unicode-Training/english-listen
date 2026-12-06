const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

/** So sánh tên theo số tự nhiên: '2.mp3' < '10.mp3'. */
export function naturalCompare(a: string, b: string): number {
  return collator.compare(a, b);
}

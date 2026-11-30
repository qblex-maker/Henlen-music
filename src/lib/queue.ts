export function shuffled<T>(items: T[], random = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function shuffleUpcoming(queue: string[], currentId: string | null, random = Math.random): string[] {
  const index = currentId ? queue.indexOf(currentId) : -1;
  return [...queue.slice(0, index + 1), ...shuffled(queue.slice(index + 1), random)];
}
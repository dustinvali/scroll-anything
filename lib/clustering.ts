import type { Item } from "@/lib/db";

const STOPWORDS = new Set([
  "about",
  "after",
  "again",
  "also",
  "and",
  "are",
  "because",
  "been",
  "before",
  "between",
  "book",
  "can",
  "for",
  "from",
  "has",
  "have",
  "into",
  "its",
  "more",
  "not",
  "novel",
  "one",
  "out",
  "over",
  "series",
  "that",
  "the",
  "their",
  "this",
  "through",
  "with",
  "you"
]);

export function clusterBySimilarity({
  items,
  embeddings,
  threshold
}: {
  items: Item[];
  embeddings: number[][];
  threshold: number;
}) {
  const parents = Array.from({ length: items.length }, (_, index) => index);
  const normalized = embeddings.map(normalize);

  const find = (index: number): number => {
    if (parents[index] !== index) {
      parents[index] = find(parents[index]);
    }
    return parents[index];
  };

  const union = (left: number, right: number) => {
    const leftRoot = find(left);
    const rightRoot = find(right);
    if (leftRoot !== rightRoot) {
      parents[rightRoot] = leftRoot;
    }
  };

  for (let left = 0; left < normalized.length; left += 1) {
    for (let right = left + 1; right < normalized.length; right += 1) {
      if (cosine(normalized[left], normalized[right]) >= threshold) {
        union(left, right);
      }
    }
  }

  const grouped = new Map<number, Item[]>();
  items.forEach((item, index) => {
    const root = find(index);
    grouped.set(root, [...(grouped.get(root) ?? []), item]);
  });

  return Array.from(grouped.values())
    .sort((left, right) => right.length - left.length || left[0].position - right[0].position)
    .map((cluster, index) => ({
      name: labelCluster(cluster, index),
      items: cluster.sort((left, right) => left.position - right.position)
    }));
}

function normalize(vector: number[]) {
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (!length) {
    return vector;
  }
  return vector.map((value) => value / length);
}

function cosine(left: number[], right: number[]) {
  let total = 0;
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    total += left[index] * right[index];
  }
  return total;
}

function labelCluster(items: Item[], index: number) {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const word of item.content.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
      if (word.length < 3 || STOPWORDS.has(word)) {
        continue;
      }
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }

  const terms = Array.from(counts.entries())
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, 2)
    .map(([word]) => word[0].toUpperCase() + word.slice(1));

  return terms.length ? terms.join(" / ") : `Group ${index + 1}`;
}

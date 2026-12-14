export interface FaceTemplate {
  userId: string;
  descriptors: Float32Array[];
}
export const MATCH_THRESHOLD = 0.48;
export const REQUIRED_STABLE_MATCHES = 3;

export function descriptorDistance(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== 128 || b.length !== 128) return Infinity;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) return Infinity;
    sum += (a[i] - b[i]) ** 2;
  }
  return Math.sqrt(sum);
}

// Require both a close match and separation from the next identity. Scores are distances,
// not calibrated probabilities; never present them as a percentage of identity certainty.
export function matchTemplate(descriptor: Float32Array, templates: FaceTemplate[]) {
  const ranked = templates
    .map((template) => ({
      userId: template.userId,
      distance: template.descriptors.length
        ? template.descriptors.reduce(
            (sum, sample) => sum + descriptorDistance(descriptor, sample),
            0,
          ) / template.descriptors.length
        : Infinity,
    }))
    .sort((a, b) => a.distance - b.distance);
  if (!ranked[0] || ranked[0].distance >= MATCH_THRESHOLD) return null;
  if (ranked[1] && ranked[1].distance - ranked[0].distance < 0.08) return null;
  return ranked[0];
}

export function stableMatch(
  previous: { userId: string; count: number } | null,
  userId: string | null,
) {
  if (!userId) return null;
  return { userId, count: previous?.userId === userId ? previous.count + 1 : 1 };
}

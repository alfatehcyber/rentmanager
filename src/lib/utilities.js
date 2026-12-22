// Splits an amount into cents so the shares always add up to the total exactly.
// `weights` need not add up to 100; leftover cents go to the largest remainders.
export function splitAmount(total, weights) {
  const cents = Math.round(total * 100)
  const weightSum = weights.reduce((a, b) => a + b, 0)
  if (!weightSum) return weights.map(() => 0)
  const exact = weights.map(w => (cents * w) / weightSum)
  const shares = exact.map(Math.floor)
  let left = cents - shares.reduce((a, b) => a + b, 0)
  const order = exact.map((v, i) => [v - shares[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (const [, i] of order) {
    if (left <= 0) break
    shares[i]++
    left--
  }
  return shares.map(c => c / 100)
}

export const roundTo2 = n => Math.round(n * 100) / 100

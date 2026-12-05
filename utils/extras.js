export const round2 = n => Math.round(n * 100) / 100;

export const extrasTotal = (extras = []) =>
  round2(extras.reduce((sum, e) => sum + e.price * e.qty, 0));

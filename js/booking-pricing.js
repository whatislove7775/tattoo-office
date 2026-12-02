const minimumPayment = 100;

export const billableBookingRate = rate => rate < minimumPayment ? 0 : rate;

export function bookingFeeForRate(rate, limit) {
  if (rate < minimumPayment) return 0;
  const fee = Math.min(rate, limit);
  const remaining = rate - fee;
  // Leave enough for the final card payment when a promo brings it below 1 ₽.
  if (remaining > 0 && remaining < minimumPayment) {
    return rate >= 2 * minimumPayment ? rate - minimumPayment : 0;
  }
  return fee;
}

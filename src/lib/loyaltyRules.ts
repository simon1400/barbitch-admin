// Цена наклейки bitchcard по карточному году — зеркало strapi/src/utils/loyalty-rules.ts:
// до конца 2026 наклейка за 1 000 Kč, с 1.1.2027 за 2 000 Kč. `Reward.thresholdKc` в базе —
// порог в основе 1 000 Kč за наклейку (3000 = 3 наклейки), реальный порог года — thresholdFor().
export const BASE_STAMP_KC = 1000

export const stampKcFor = (cardYear: number): number => (cardYear >= 2027 ? 2000 : BASE_STAMP_KC)

export const thresholdFor = (thresholdKc: number, cardYear: number): number =>
  (thresholdKc / BASE_STAMP_KC) * stampKcFor(cardYear)

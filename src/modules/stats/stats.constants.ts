/** Stock at or below this many units (or unsold license keys) counts as low on the dashboard. */
export const LOW_STOCK_THRESHOLD = 5;

/** Most low-stock lines the dashboard lists; the rest show up as the list's total. */
export const LOW_STOCK_LIMIT = 20;

/** The dashboard's revenue windows, in whole Jakarta days counted back from today (ADM-1). */
export const REVENUE_PERIODS = { today: 0, last7Days: 6, last30Days: 29 } as const;
export type RevenuePeriod = keyof typeof REVENUE_PERIODS;

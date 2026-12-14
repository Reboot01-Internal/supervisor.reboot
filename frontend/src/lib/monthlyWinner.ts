import { API_URL, apiFetch } from "./api";

export type MonthlyWinnerRecord = { name: string; story: string; has_portrait: boolean };
export const firstWinnerMonth = "2026-12";

export function loadMonthlyWinner(month: string, signal: AbortSignal): Promise<MonthlyWinnerRecord | null> {
  return apiFetch(`/monthly-winner?month=${month}`, { signal });
}

export function winnerPortraitUrl(month: string) {
  return `${API_URL}/monthly-winner/portrait?month=${month}`;
}

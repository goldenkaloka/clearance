export const LIBRARY_FEE_TZS = 1800
export const LIBRARY_CONTROL_NUMBER = '994350235991'

export function formatTzs(amount: number): string {
  return `TZS ${amount.toLocaleString('en-US')}`
}

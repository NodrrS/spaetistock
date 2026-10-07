/**
 * IDs der App: Präfix + Zeit + Zufall (p_…, m_…, o_…). Kein UUID, damit bestehende Daten
 * und Sicherungen ihre IDs behalten. Kollisionen zwischen zwei Handys sind bei sechs
 * Zufallszeichen pro Millisekunde praktisch ausgeschlossen.
 */
export function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

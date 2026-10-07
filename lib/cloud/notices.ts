/**
 * Kurze Hinweise aus dem Hintergrund (Abgleich, Ablehnungen, fremde Änderungen), die der
 * ActivityToaster als Einblendung zeigt. Bewusst ohne React: Store und Sync melden sich hier,
 * ohne die Oberfläche zu kennen.
 */
export type Notice = {
  id: string;
  title: string;
  body?: string;
  tone: 'default' | 'success' | 'warning' | 'danger';
  /** Ziel beim Antippen, z. B. '/aktivitaet'. */
  href?: string;
};

type Listener = (notice: Notice) => void;
const listeners = new Set<Listener>();
let counter = 0;

export function notify(notice: Omit<Notice, 'id'>): void {
  counter += 1;
  const full = { ...notice, id: `notice_${counter}` };
  for (const listener of listeners) listener(full);
}

export function onNotice(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

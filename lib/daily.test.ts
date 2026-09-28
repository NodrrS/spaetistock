/**
 * Prüft die Rechenlogik hinter der Auswertung: Tagessummen, Reichweite, Demo-Verlauf.
 * Läuft ohne App und ohne Test-Framework: npm test
 */
import assert from 'node:assert/strict';
import { coverage, runningLow } from './analytics';
import { dayKey, estimatedSalesOf, outflowOf, withDaily, withoutProduct } from './daily';
import { demoHistory } from './demoHistory';
import type { Movement, Product } from './types';

let n = 0;
const ok = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};
const mv = (reason: Movement['reason'], delta: number, at: string, productId = 'p1'): Movement => ({
  id: `m${Math.random()}`,
  productId,
  productName: productId,
  delta,
  before: 0,
  after: 0,
  reason,
  createdAt: at,
});
const product = (id: string, stock: number): Product => ({
  id,
  name: id,
  category: 'softdrinks',
  unit: 'Flasche',
  stock,
  minStock: 5,
  parLevel: 40,
  packSize: 20,
  purchasePrice: 1,
  salesPrice: 2,
  deposit: 0.25,
  supplier: 'Metro',
  createdAt: '',
  updatedAt: '',
});

console.log('Tagessummen');
ok('Buchung um 00:30 Ortszeit zählt zum neuen Tag (nicht UTC-Vortag)', () => {
  assert.equal(dayKey('2026-09-28T22:30:00Z'), '2026-09-29');
});
ok('jede Buchungsart landet im richtigen Feld', () => {
  const d = withDaily({}, [
    mv('verkauf', -1, '2026-09-28T10:00:00Z'),
    mv('korrektur', -2, '2026-09-28T11:00:00Z'),
    mv('korrektur', 3, '2026-09-28T12:00:00Z'),
    mv('zaehlung', -4, '2026-09-28T13:00:00Z'),
    mv('zaehlung', 2, '2026-09-28T13:05:00Z'),
    mv('lieferung', 20, '2026-09-28T14:00:00Z'),
    mv('schwund', -1, '2026-09-28T15:00:00Z'),
  ]);
  assert.deepEqual(d['2026-09-28']?.p1, {
    sold: 1,
    minus: 2,
    plus: 3,
    countLoss: 4,
    countGain: 2,
    delivered: 20,
    shrink: 1,
  });
});
ok('„−“ und „+“ werden NICHT verrechnet', () => {
  const d = withDaily({}, [
    mv('korrektur', -5, '2026-09-28T10:00:00Z'),
    mv('korrektur', 5, '2026-09-28T11:00:00Z'),
  ]);
  assert.equal(d['2026-09-28']?.p1?.minus, 5);
  assert.equal(d['2026-09-28']?.p1?.plus, 5);
});
ok('Anlage und Import zählen nicht, Objekt bleibt dasselbe', () => {
  const before = {};
  assert.equal(
    withDaily(before, [
      mv('anlage', 10, '2026-09-28T10:00:00Z'),
      mv('import', 5, '2026-09-28T10:00:00Z'),
    ]),
    before,
  );
});
ok('Abgang = Verkauf + „−“ + Schwund + Inventur-Minus; geschätzter Verkauf ohne Schwund', () => {
  const s = { sold: 1, minus: 2, shrink: 1, countLoss: 4, delivered: 20, plus: 3, countGain: 2 };
  assert.equal(outflowOf(s), 8);
  assert.equal(estimatedSalesOf(s), 7);
});
ok('Produkt löschen entfernt es aus allen Tagen, leere Tage verschwinden', () => {
  const d = withDaily({}, [
    mv('verkauf', -1, '2026-09-27T10:00:00Z', 'p1'),
    mv('verkauf', -1, '2026-09-28T10:00:00Z', 'p2'),
    mv('verkauf', -1, '2026-09-28T10:00:00Z', 'p1'),
  ]);
  const r = withoutProduct(d, 'p1');
  assert.equal(r['2026-09-27'], undefined);
  assert.deepEqual(Object.keys(r['2026-09-28'] ?? {}), ['p2']);
});

console.log('Reichweite');
const today = new Date(2026, 8, 28, 12);
ok('ohne Daten: Datenbasis 0, Reichweite unbekannt', () => {
  const r = coverage({}, [product('p1', 30)], today);
  assert.equal(r.basisDays, 0);
  assert.equal(r.items[0]?.daysLeft, null);
});
ok('3 Tage à 6 Abgang, Bestand 30 → 6/Tag, reicht 5 Tage', () => {
  const d = withDaily(
    {},
    ['2026-09-26', '2026-09-27', '2026-09-28'].map((day) => mv('korrektur', -6, `${day}T10:00:00`)),
  );
  const r = coverage(d, [product('p1', 30)], today);
  assert.equal(r.basisDays, 3);
  assert.equal(r.items[0]?.perDay, 6);
  assert.equal(r.items[0]?.daysLeft, 5);
});
ok('Lieferungen und „+“ senken den Abgang nicht', () => {
  const d = withDaily({}, [
    mv('korrektur', -6, '2026-09-28T10:00:00'),
    mv('lieferung', 40, '2026-09-28T11:00:00'),
    mv('korrektur', 12, '2026-09-28T12:00:00'),
  ]);
  assert.equal(coverage(d, [product('p1', 30)], today).items[0]?.perDay, 6);
});
ok('Tage älter als 28 Tage fallen aus dem Fenster', () => {
  const d = withDaily({}, [
    mv('korrektur', -100, '2026-08-01T10:00:00'),
    mv('korrektur', -28, '2026-09-28T10:00:00'),
  ]);
  const r = coverage(d, [product('p1', 10)], today);
  assert.equal(r.basisDays, 28);
  assert.equal(r.items[0]?.perDay, 1);
});
ok('„Wird bald leer“: leere zuerst, dann kürzeste Reichweite, lange Reichweite fehlt', () => {
  const d = withDaily({}, [
    mv('korrektur', -10, '2026-09-28T10:00:00', 'a'),
    mv('korrektur', -10, '2026-09-28T10:00:00', 'b'),
    mv('korrektur', -1, '2026-09-28T10:00:00', 'c'),
  ]);
  const low = runningLow(coverage(d, [product('a', 30), product('b', 0), product('c', 50)], today));
  assert.deepEqual(
    low.map((i) => i.product.id),
    ['b', 'a'],
  );
});

console.log('Demo-Verlauf');
ok('deterministisch, 60 Tage', () => {
  const ps = [product('p1', 30), product('p2', 10)];
  const a = demoHistory(ps, 60, today);
  assert.deepEqual(a, demoHistory(ps, 60, today));
  assert.equal(Object.keys(a).length, 60);
  assert.equal(coverage(a, ps, today).basisDays, 28);
});
ok('realistische Mischung: ein paar Produkte knapp, die meisten nicht', () => {
  const ps = Array.from({ length: 26 }, (_, i) => product(`p${i}`, 5 + ((i * 7) % 40)));
  const low = runningLow(coverage(demoHistory(ps, 60, today), ps, today));
  assert.ok(low.length >= 1 && low.length <= 10, `${low.length} von 26 bald leer`);
});
console.log(`\n${n} Prüfungen bestanden.`);

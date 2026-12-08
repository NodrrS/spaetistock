/**
 * Prüft kleine Bausteine rund um die Konten: Einladungscodes, Pakete und Team-Limits,
 * die deutschen Texte der Aktivitätsliste.
 * Läuft ohne App und ohne Test-Framework: npm test
 */
import assert from 'node:assert/strict';
import { describeActivity } from './activityText';
import { formatInviteCode, inviteUrl, parseInviteCode } from './invite';
import { planOf, todayIn, writerIds } from '../planRules';
import type { Activity, MemberInfo, ShopInfo } from './protocol';

let n = 0;
const ok = (name: string, fn: () => void) => {
  fn();
  n += 1;
  console.log(`  ✓ ${name}`);
};

console.log('Einladungscodes');

ok('Code aus Eingabe: Kleinbuchstaben, Bindestrich, Leerzeichen', () => {
  assert.equal(parseInviteCode('k7qx-m2pd'), 'K7QXM2PD');
  assert.equal(parseInviteCode(' K7QX M2PD '), 'K7QXM2PD');
});

ok('Crockford-Verwechsler: O wird 0, I und L werden 1', () => {
  assert.equal(parseInviteCode('KOQX-M2PD'), 'K0QXM2PD');
  assert.equal(parseInviteCode('K7QI-L2PD'), 'K7Q112PD');
});

ok('Code aus gescanntem Link', () => {
  assert.equal(parseInviteCode('https://app.spaeti.help/beitreten?code=K7QXM2PD'), 'K7QXM2PD');
});

ok('Kein Code: falsche Länge, fremder Link, U im Code', () => {
  assert.equal(parseInviteCode('K7QX'), null);
  assert.equal(parseInviteCode('https://example.com/irgendwas'), null);
  assert.equal(parseInviteCode('K7QX-M2PU'), null);
  assert.equal(parseInviteCode(''), null);
});

ok('Anzeige und Link', () => {
  assert.equal(formatInviteCode('K7QXM2PD'), 'K7QX-M2PD');
  assert.equal(inviteUrl('https://a.dev/', 'K7QXM2PD'), 'https://a.dev/beitreten?code=K7QXM2PD');
});

console.log('Pakete');

const shop = (extra: Partial<ShopInfo> = {}): ShopInfo => ({
  id: 's',
  name: 'Brudi Späti',
  timezone: 'Europe/Berlin',
  complimentary: false,
  createdAt: '',
  ...extra,
});

ok('Free: nur der Inhaber, kostenlos, ohne Auswertung', () => {
  const plan = planOf(shop(), '2026-10-08');
  assert.equal(plan.memberLimit, 0);
  assert.equal(plan.priceLabel, 'kostenlos');
  assert.equal(plan.premium, false);
  assert.equal(plan.label, 'Free');
});

ok('Premium bis einschließlich des Enddatums', () => {
  assert.equal(planOf(shop({ premiumUntil: '2026-10-08' }), '2026-10-08').memberLimit, 3);
  assert.equal(planOf(shop({ premiumUntil: '2026-10-07' }), '2026-10-08').memberLimit, 0);
});

ok('Testversion: volles Premium bis einschließlich des Enddatums, danach Free', () => {
  const plan = planOf(shop({ trialUntil: '2026-10-15' }), '2026-10-15');
  assert.equal(plan.trial, true);
  assert.equal(plan.premium, true);
  assert.equal(plan.memberLimit, 3);
  assert.equal(plan.label, 'Testversion');
  assert.equal(plan.priceLabel, 'kostenlos');
  assert.equal(plan.trialUntil, '2026-10-15');
  const after = planOf(shop({ trialUntil: '2026-10-15' }), '2026-10-16');
  assert.equal(after.trial, false);
  assert.equal(after.premium, false);
  assert.equal(after.memberLimit, 0);
  assert.equal(after.trialUntil, undefined);
});

ok('Bezahltes Premium geht vor der Testversion', () => {
  const plan = planOf(shop({ trialUntil: '2026-10-15', premiumUntil: '2026-11-15' }), '2026-10-10');
  assert.equal(plan.trial, false);
  assert.equal(plan.label, 'Premium');
  assert.equal(plan.priceLabel, '20 € im Monat');
  assert.equal(plan.trialUntil, undefined);
});

ok('Premium (kostenlos) und Ausnahme beim Limit', () => {
  const plan = planOf(shop({ premiumUntil: '2027-12-31', complimentary: true }), '2026-10-08');
  assert.equal(plan.label, 'Premium (kostenlos)');
  assert.equal(plan.priceLabel, 'kostenlos');
  assert.equal(planOf(shop({ memberLimitOverride: 5 }), '2026-10-08').memberLimit, 5);
});

ok('Datum in Berliner Zeit: kurz nach Mitternacht ist schon der neue Tag', () => {
  // 22:30 UTC am 7.10. = 0:30 Uhr am 8.10. in Berlin (Sommerzeit)
  assert.equal(todayIn('Europe/Berlin', new Date('2026-10-07T22:30:00.000Z')), '2026-10-08');
});

const member = (
  id: string,
  joinedAt: string,
  slot: number,
  role: MemberInfo['role'] = 'member',
): MemberInfo => ({
  id,
  role,
  displayName: id,
  slot,
  joinedAt,
});

ok('Schreibrecht: Inhaber immer, Mitarbeiter in Beitrittsreihenfolge bis zum Limit', () => {
  const members = [
    member('ali', '2026-10-02T10:00:00.000Z', 1),
    member('bilal', '2026-10-01T10:00:00.000Z', 0, 'owner'),
    member('can', '2026-10-03T10:00:00.000Z', 2),
  ];
  assert.deepEqual([...writerIds(members, 0)], ['bilal']);
  assert.deepEqual([...writerIds(members, 1)].sort(), ['ali', 'bilal']);
  assert.deepEqual([...writerIds(members, 3)].sort(), ['ali', 'bilal', 'can']);
});

ok('Gleicher Beitrittszeitpunkt: der Slot entscheidet (wie auf dem Server)', () => {
  const at = '2026-10-02T10:00:00.000Z';
  const members = [member('zweiter', at, 2), member('erster', at, 1)];
  assert.deepEqual([...writerIds(members, 1)], ['erster']);
});

console.log('Aktivitätstexte');

const activity = (kind: string, summary: Record<string, unknown>): Activity => ({
  seq: 1,
  actorName: 'Ali',
  kind,
  summary,
  createdAt: '2026-10-08T10:00:00.000Z',
});

ok('Verkauf', () => {
  const text = describeActivity(
    activity('stock.adjust', { name: 'Cola 0,5', reason: 'verkauf', delta: -1, after: 7 }),
  );
  assert.deepEqual(text, {
    actor: 'Ali',
    text: 'Cola 0,5 −1 (Verkauf)',
    detail: 'Bestand jetzt 7',
  });
});

ok('Bestellung und Lieferung', () => {
  assert.equal(
    describeActivity(activity('order.create', { supplier: 'Metro', positions: 5 })).text,
    'hat bei Metro bestellt (5 Positionen)',
  );
  assert.equal(
    describeActivity(activity('order.receive', { supplier: 'Metro', positions: 5 })).text,
    'hat die Lieferung von Metro gebucht',
  );
});

ok('Zählung mit Details', () => {
  const text = describeActivity(
    activity('count.finish', {
      changed: 2,
      items: [
        { name: 'Cola', delta: 3 },
        { name: 'Wasser', delta: -1 },
      ],
    }),
  );
  assert.equal(text.text, 'hat gezählt: 2 Bestände korrigiert');
  assert.equal(text.detail, 'Cola +3, Wasser −1');
});

ok('Beitritt nennt den Neuen, Unbekanntes bleibt verständlich', () => {
  assert.equal(describeActivity(activity('member.joined', { name: 'Can' })).actor, 'Can');
  assert.equal(describeActivity(activity('irgendwas.neues', {})).text, 'hat etwas geändert');
});

console.log(`\n${n} Prüfungen bestanden.`);

import { useSession } from './cloud/session';
import { planOf, writerIds } from './planRules';

export {
  FREE_MEMBER_LIMIT,
  type Plan,
  planOf,
  PREMIUM_MEMBER_LIMIT,
  PREMIUM_PRICE,
  todayIn,
  writerIds,
} from './planRules';

/** Darf dieses Gerät gerade schreiben? (Server prüft es ohnehin noch einmal.) */
export function canWrite(): boolean {
  const { status, shop, me, members } = useSession.getState();
  if (status !== 'ready' || !me) return false;
  if (me.role === 'owner') return true;
  const all = members.some((member) => member.id === me.id) ? members : [...members, me];
  return writerIds(all, planOf(shop).memberLimit).has(me.id);
}

export function usePlan(): ReturnType<typeof planOf> {
  const shop = useSession((state) => state.shop);
  return planOf(shop);
}

export function useCanWrite(): boolean {
  const status = useSession((state) => state.status);
  const shop = useSession((state) => state.shop);
  const me = useSession((state) => state.me);
  const members = useSession((state) => state.members);
  if (status !== 'ready' || !me) return false;
  if (me.role === 'owner') return true;
  const all = members.some((member) => member.id === me.id) ? members : [...members, me];
  return writerIds(all, planOf(shop).memberLimit).has(me.id);
}

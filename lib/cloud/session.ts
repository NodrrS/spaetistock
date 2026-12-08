import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { SUPPLIERS } from '../catalog';
import type { MemberInfo, ShopInfo } from './protocol';
import { callRpc, errorCode, isNetworkError, supabase } from './supabase';

/**
 * Anmeldung, Laden und Team dieses Geräts.
 *
 *   loading   – Speicher wird gelesen
 *   signedOut – keine Anmeldung: Willkommen (Inhaber / Mitarbeiter)
 *   noShop    – Inhaber angemeldet, aber noch kein Laden
 *   ready     – Laden bekannt, App läuft (auch offline mit dem gemerkten Laden)
 *   removed   – das Mitglied wurde vom Inhaber entfernt
 */
export type SessionStatus = 'loading' | 'signedOut' | 'noShop' | 'ready' | 'removed';

export type Me = MemberInfo & { lastSeenSeq: number };

type SessionState = {
  status: SessionStatus;
  userId: string | null;
  email: string | null;
  isAnonymous: boolean;
  shop: ShopInfo | null;
  me: Me | null;
  members: MemberInfo[];

  init: () => Promise<void>;
  /** Liest Mitgliedschaft, Laden und Team neu vom Server (bei App-Start und Fokus). */
  refresh: () => Promise<void>;
  /**
   * Inhaber-Konto anlegen. 'confirm': Supabase hat einen Bestätigungscode an die E-Mail
   * geschickt – weiter mit verifySignup. 'done': angemeldet (Bestätigung ausgeschaltet).
   */
  signUpOwner: (
    email: string,
    password: string,
    captchaToken?: string,
  ) => Promise<'done' | 'confirm'>;
  /** Code aus der Bestätigungsmail eingeben; danach ist das Konto angemeldet. */
  verifySignup: (email: string, code: string) => Promise<void>;
  resendSignupCode: (email: string, captchaToken?: string) => Promise<void>;
  signInOwner: (email: string, password: string, captchaToken?: string) => Promise<void>;
  /** „Passwort vergessen“: schickt einen Code an die E-Mail. */
  requestPasswordReset: (email: string, captchaToken?: string) => Promise<void>;
  /** Code aus der Mail plus neues Passwort; danach ist das Konto angemeldet. */
  resetPassword: (email: string, code: string, password: string) => Promise<void>;
  createShop: (name: string, displayName: string) => Promise<string>;
  joinWithCode: (code: string, name: string, captchaToken?: string) => Promise<void>;
  signOut: () => Promise<void>;

  /** Neuere Angaben aus Snapshot oder Protokoll übernehmen. */
  updateShop: (shop: ShopInfo) => void;
  updateMembers: (members: MemberInfo[]) => void;
  setMe: (me: Me) => void;
  markRemoved: () => void;
};

type MemberRow = {
  id: string;
  shop_id: string;
  role: 'owner' | 'member';
  display_name: string;
  slot: number;
  joined_at: string;
  removed_at: string | null;
  last_seen_seq: number;
};

type ShopRow = {
  id: string;
  name: string;
  timezone: string;
  premium_until: string | null;
  trial_until: string | null;
  complimentary: boolean;
  member_limit_override: number | null;
  created_at: string;
};

const MEMBER_COLUMNS =
  'id, shop_id, role, display_name, slot, joined_at, removed_at, last_seen_seq';

function memberFrom(row: MemberRow): MemberInfo {
  return {
    id: row.id,
    role: row.role,
    displayName: row.display_name,
    slot: row.slot,
    joinedAt: row.joined_at,
    removedAt: row.removed_at ?? undefined,
  };
}

function shopFrom(row: ShopRow): ShopInfo {
  return {
    id: row.id,
    name: row.name,
    timezone: row.timezone,
    premiumUntil: row.premium_until ?? undefined,
    trialUntil: row.trial_until ?? undefined,
    complimentary: row.complimentary,
    memberLimitOverride: row.member_limit_override ?? undefined,
    createdAt: row.created_at,
  };
}

function isAnonymousSession(session: Session | null): boolean {
  return Boolean(session?.user?.is_anonymous);
}

export const useSession = create<SessionState>()(
  persist(
    (set, get) => ({
      status: 'loading',
      userId: null,
      email: null,
      isAnonymous: false,
      shop: null,
      me: null,
      members: [],

      init: async () => {
        const { data } = await supabase.auth.getSession();
        const session = data.session;
        if (!session) {
          set({
            status: 'signedOut',
            userId: null,
            email: null,
            shop: null,
            me: null,
            members: [],
          });
          return;
        }
        set({
          userId: session.user.id,
          email: session.user.email ?? null,
          isAnonymous: isAnonymousSession(session),
        });
        // Offline-Start: Der gemerkte Laden reicht, um sofort zu arbeiten.
        const { shop, me } = get();
        if (shop && me && get().status !== 'removed') set({ status: 'ready' });
        await get().refresh();
      },

      refresh: async () => {
        const { data: sessionData } = await supabase.auth.getSession();
        const user = sessionData.session?.user;
        if (!user) {
          set({ status: 'signedOut', userId: null, shop: null, me: null, members: [] });
          return;
        }
        set({
          userId: user.id,
          email: user.email ?? null,
          isAnonymous: Boolean(user.is_anonymous),
        });

        const { data: mine, error } = await supabase
          .from('members')
          .select(MEMBER_COLUMNS)
          .eq('user_id', user.id)
          .is('removed_at', null)
          .maybeSingle<MemberRow>();
        if (error) {
          // Offline: beim gemerkten Stand bleiben.
          if (isNetworkError(error)) return;
          throw new Error(errorCode(error));
        }

        if (!mine) {
          const previous = get().me;
          if (previous) {
            set({ status: 'removed' });
          } else if (user.is_anonymous) {
            // Abgebrochener Beitritt: ein anonymes Konto ohne Laden hat keinen Zweck.
            await supabase.auth.signOut();
            set({ status: 'signedOut', userId: null, shop: null, me: null, members: [] });
          } else {
            set({ status: 'noShop', shop: null, me: null, members: [] });
          }
          return;
        }

        const [{ data: shopRow }, { data: memberRows }] = await Promise.all([
          supabase.from('shops').select('*').eq('id', mine.shop_id).maybeSingle<ShopRow>(),
          supabase
            .from('members')
            .select(MEMBER_COLUMNS)
            .eq('shop_id', mine.shop_id)
            .is('removed_at', null)
            .order('joined_at')
            .returns<MemberRow[]>(),
        ]);
        if (!shopRow) return;

        set({
          status: 'ready',
          userId: user.id,
          email: user.email ?? null,
          isAnonymous: Boolean(user.is_anonymous),
          shop: shopFrom(shopRow),
          me: {
            ...memberFrom(mine),
            lastSeenSeq: Math.max(mine.last_seen_seq, get().me?.lastSeenSeq ?? 0),
          },
          members: (memberRows ?? []).map(memberFrom),
        });
      },

      signUpOwner: async (email, password, captchaToken) => {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { captchaToken },
        });
        if (error) throw new Error(errorCode(error));
        if (!data.session) return 'confirm';
        set({
          userId: data.session.user.id,
          email: data.session.user.email ?? null,
          isAnonymous: false,
        });
        await get().refresh();
        return 'done';
      },

      verifySignup: async (email, code) => {
        const { error } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: code.replace(/\s/g, ''),
          type: 'signup',
        });
        if (error) throw new Error(errorCode(error));
        await get().refresh();
      },

      resendSignupCode: async (email, captchaToken) => {
        const { error } = await supabase.auth.resend({
          type: 'signup',
          email: email.trim(),
          options: { captchaToken },
        });
        if (error) throw new Error(errorCode(error));
      },

      signInOwner: async (email, password, captchaToken) => {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
          options: { captchaToken },
        });
        if (error) throw new Error(errorCode(error));
        await get().refresh();
      },

      requestPasswordReset: async (email, captchaToken) => {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { captchaToken });
        if (error) throw new Error(errorCode(error));
      },

      resetPassword: async (email, code, password) => {
        // Der Code meldet an (wie ein Link in der Mail, nur ohne Safari-Umweg auf dem iPhone);
        // danach wird das neue Passwort gesetzt.
        const verified = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: code.replace(/\s/g, ''),
          type: 'recovery',
        });
        if (verified.error) throw new Error(errorCode(verified.error));
        const updated = await supabase.auth.updateUser({ password });
        if (updated.error) throw new Error(errorCode(updated.error));
        await get().refresh();
      },

      createShop: async (name, displayName) => {
        const { shopId } = await callRpc<{ shopId: string }>('create_shop', {
          p_name: name.trim(),
          p_display_name: displayName.trim(),
          p_suppliers: [...SUPPLIERS],
        });
        // Bewusst ohne refresh: Der Bildschirm übernimmt erst die alten Daten und prüft sie,
        // dann ruft er refresh() – sonst stünde schon die (leere) App da.
        return shopId;
      },

      joinWithCode: async (code, name, captchaToken) => {
        const { data: sessionData } = await supabase.auth.getSession();
        let createdAnonymous = false;
        if (!sessionData.session) {
          const { error } = await supabase.auth.signInAnonymously({ options: { captchaToken } });
          if (error) throw new Error(errorCode(error));
          createdAnonymous = true;
        }
        try {
          await callRpc('accept_invite', { p_code: code, p_name: name.trim() });
        } catch (error) {
          if (createdAnonymous) await supabase.auth.signOut();
          throw error;
        }
        await get().refresh();
      },

      signOut: async () => {
        await supabase.auth.signOut();
        set({
          status: 'signedOut',
          userId: null,
          email: null,
          isAnonymous: false,
          shop: null,
          me: null,
          members: [],
        });
      },

      updateShop: (shop) => set({ shop }),

      updateMembers: (changed) =>
        set((state) => {
          let members = state.members;
          let me = state.me;
          for (const member of changed) {
            const active = !member.removedAt;
            const known = members.some((entry) => entry.id === member.id);
            if (!active) members = members.filter((entry) => entry.id !== member.id);
            else if (known)
              members = members.map((entry) => (entry.id === member.id ? member : entry));
            else members = [...members, member];
            if (me && member.id === me.id) {
              if (!active) return { members, status: 'removed' as const };
              me = { ...me, ...member };
            }
          }
          return { members, me };
        }),

      setMe: (me) => set({ me }),

      markRemoved: () => set({ status: 'removed' }),
    }),
    {
      name: 'spaeti-sitzung',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      // Der Laden wird gemerkt, damit die App auch offline startet. Die Anmeldung selbst
      // speichert supabase-js.
      partialize: (state) => ({ shop: state.shop, me: state.me, members: state.members }),
    },
  ),
);

/** Wartet, bis der gemerkte Stand gelesen ist, und prüft dann die Anmeldung. */
export async function startSession(): Promise<void> {
  if (!useSession.persist.hasHydrated()) {
    await new Promise<void>((resolve) => {
      const unsubscribe = useSession.persist.onFinishHydration(() => {
        unsubscribe();
        resolve();
      });
    });
  }
  try {
    await useSession.getState().init();
  } catch {
    // Offline oder Server weg: mit dem gemerkten Laden weiterarbeiten, sonst Willkommen.
    const { shop, me } = useSession.getState();
    useSession.setState({ status: shop && me ? 'ready' : 'signedOut' });
  }
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') {
    useSession.setState({
      status: 'signedOut',
      userId: null,
      email: null,
      isAnonymous: false,
      shop: null,
      me: null,
      members: [],
    });
  }
});

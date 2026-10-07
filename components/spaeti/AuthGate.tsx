import { type ReactNode, useEffect, useState } from 'react';
import { ActivityToaster } from '@/components/spaeti/ActivityToaster';
import { CreateShopScreen } from '@/components/spaeti/auth/CreateShopScreen';
import { inviteCodeFromUrl, JoinScreen } from '@/components/spaeti/auth/JoinScreen';
import { OwnerAuthScreen } from '@/components/spaeti/auth/OwnerAuthScreen';
import { RemovedScreen } from '@/components/spaeti/auth/RemovedScreen';
import { WelcomeScreen } from '@/components/spaeti/auth/WelcomeScreen';
import { startSession, useSession } from '@/lib/cloud/session';
import { startSync, stopSync } from '@/lib/cloud/sync';
import { useInventoryStore } from '@/lib/store';

type Screen = 'welcome' | 'owner' | 'join';

/**
 * Vor der App: Anmeldung, Laden anlegen, Beitritt. Erst mit Laden läuft die App – und mit
 * ihr der Abgleich. Ist der Laden einmal bekannt, startet die App auch offline.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const status = useSession((state) => state.status);
  const shopId = useSession((state) => state.shop?.id);
  const hydrated = useInventoryStore((state) => state.hydrated);
  // Über den Einladungslink geöffnet (…/beitreten?code=…): gleich zum Beitritt.
  const [urlCode] = useState(inviteCodeFromUrl);
  const [screen, setScreen] = useState<Screen>(urlCode ? 'join' : 'welcome');

  useEffect(() => {
    void startSession();
  }, []);

  useEffect(() => {
    if (status === 'ready' && shopId) startSync(shopId);
    else stopSync();
  }, [status, shopId]);

  if (status === 'loading' || !hydrated) return null;

  if (status === 'signedOut') {
    if (screen === 'owner') return <OwnerAuthScreen onBack={() => setScreen('welcome')} />;
    if (screen === 'join') {
      return <JoinScreen onBack={() => setScreen('welcome')} initialCode={urlCode} />;
    }
    return <WelcomeScreen onOwner={() => setScreen('owner')} onJoin={() => setScreen('join')} />;
  }

  if (status === 'noShop') return <CreateShopScreen />;
  if (status === 'removed') return <RemovedScreen />;

  return (
    <>
      {children}
      <ActivityToaster />
    </>
  );
}

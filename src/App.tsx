import {useCallback, useEffect, useState} from 'react';
import {onAuthStateChanged, signOut} from 'firebase/auth';
import {Coins, RefreshCw, ShieldCheck, WifiOff} from 'lucide-react';
import {CeoDashboard} from './components/CeoDashboard';
import {ErrorBoundary} from './components/ErrorBoundary';
import {InstallPage} from './components/InstallPage';
import {IntroGate} from './components/IntroGate';
import {PointageScanPage} from './components/PointageScanPage';
import {PosWorkspace} from './components/PosWorkspace';
import {VerifyHashPage} from './components/VerifyHashPage';
import {auth} from './firebase';
import {useInactivityLock} from './hooks/useInactivityLock';
import {useOnlineStatus} from './hooks/useOnlineStatus';
import {applyWorkspaceManifest} from './hooks/usePWAInstall';
import {useTauxChange} from './hooks/useTauxChange';
import {LockedPosMeta, getLockedPosMeta} from './services/jlkApi';
import {JLK_BRAND, UserSession} from './types/jlk';
import {formatCurrencyFC} from './utils/kinshasaTime';
import {checkMidnightReset, initPermanentBrandImages} from './utils/permanentStorage';

function parsePointagePosId(pathname: string): string | null {
  const match = pathname.match(/^\/pointage\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function parseVerifyHash(pathname: string): string | null {
  const match = pathname.match(/^\/verify\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function AppInner() {
  const isOnline = useOnlineStatus();
  const [verifyHash] = useState<string | null>(() =>
    parseVerifyHash(window.location.pathname)
  );
  const [pointagePosId] = useState<string | null>(() =>
    parsePointagePosId(window.location.pathname)
  );
  const [isInstallRoute, setIsInstallRoute] = useState<boolean>(() =>
    window.location.pathname.startsWith('/install')
  );
  const [lockedPos, setLockedPos] = useState<LockedPosMeta | null>(() => getLockedPosMeta());
  const [session, setSession] = useState<UserSession | null>(null);
  const [isSoftLocked, setIsSoftLocked] = useState<boolean>(false);
  const [inspectedPosId, setInspectedPosId] = useState<string | null>(null);

  const {
    tauxChange,
    tauxRate,
    isRateConfigured,
    loadingRate,
    savingRate,
    rateError,
    saveTauxChange,
    refreshTauxChange,
  } = useTauxChange(session, isOnline);

  const [initialRateInput, setInitialRateInput] = useState('2800');
  const [initialRateSubmitError, setInitialRateSubmitError] = useState<string | null>(null);

  // Sync dynamic PWA manifest & icon when terminal is locked to a POS
  useEffect(() => {
    if (lockedPos) {
      applyWorkspaceManifest(lockedPos.posId, lockedPos.typeActivite);
    } else {
      applyWorkspaceManifest();
    }
  }, [lockedPos]);

  // Initialize permanent 10-year brand images (IndexedDB + localStorage) and Africa/Kinshasa midnight reset
  useEffect(() => {
    void initPermanentBrandImages();
    checkMidnightReset();
    const id = window.setInterval(() => {
      checkMidnightReset();
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Restore Firebase Google Auth session (if CEO) unless device is locked to a Gérant POS
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser && !lockedPos && fbUser.email?.toLowerCase() === JLK_BRAND.ceoEmail.toLowerCase()) {
        setSession((prev) => {
          if (prev && prev.authMode === 'firebase-google' && prev.uid === fbUser.uid) {
            return prev;
          }
          return {
            uid: fbUser.uid,
            email: fbUser.email || JLK_BRAND.ceoEmail,
            role: 'CEO',
            posId: 'ALL',
            typeActivite: 'ALL',
            displayName: fbUser.displayName || 'CEO JLK Services',
            authMode: 'firebase-google',
          };
        });
      }
    });
    return () => unsub();
  }, [lockedPos]);

  // 3-minute inactivity soft lock: returns softly to IntroGate without logging out
  const handleSoftLock = useCallback(() => {
    setIsSoftLocked(true);
  }, []);

  useInactivityLock(
    Boolean(session) && !isSoftLocked && !isInstallRoute && !pointagePosId && !verifyHash,
    handleSoftLock
  );

  const handleSignOut = async () => {
    if (session?.authMode === 'firebase-google') {
      await signOut(auth).catch(() => {});
    }
    setSession(null);
    setInspectedPosId(null);
    setIsSoftLocked(false);
  };

  const handleInitialRateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(initialRateInput);
    if (!Number.isFinite(val) || val <= 0) {
      setInitialRateSubmitError('Veuillez saisir un taux valide supérieur à 0 FC.');
      return;
    }
    setInitialRateSubmitError(null);
    try {
      await saveTauxChange(val);
    } catch (err) {
      setInitialRateSubmitError(
        err instanceof Error ? err.message : 'Erreur configuration du taux de change.'
      );
    }
  };

  if (verifyHash) {
    return <VerifyHashPage hashGlobal={verifyHash} />;
  }

  if (pointagePosId) {
    return <PointageScanPage posId={pointagePosId} />;
  }

  if (isInstallRoute) {
    return (
      <InstallPage
        onActivationComplete={() => {
          setLockedPos(getLockedPosMeta());
          window.history.replaceState({}, '', '/');
          setIsInstallRoute(false);
        }}
      />
    );
  }

  const showIntro = !session || isSoftLocked;
  const showBlockingRateModal = Boolean(session && !isSoftLocked && !loadingRate && !isRateConfigured);

  return (
    <>
      {showIntro ? (
        <IntroGate
          lockedPos={lockedPos}
          existingSession={session}
          isSoftLocked={isSoftLocked}
          onUnlockExisting={() => setIsSoftLocked(false)}
          onAuthenticated={(newSession) => {
            setSession(newSession);
            setIsSoftLocked(false);
            setInspectedPosId(null);
          }}
        />
      ) : session.role === 'GERANT' ? (
        // Strict workspace isolation for Gérant: locked to session.posId only
        <PosWorkspace
          session={session}
          posId={session.posId}
          isOnline={isOnline}
          tauxChange={tauxChange}
          tauxRate={tauxRate}
          onRefreshTauxChange={refreshTauxChange}
          onSoftLock={handleSoftLock}
          onSignOut={() => void handleSignOut()}
        />
      ) : inspectedPosId ? (
        <PosWorkspace
          session={session}
          posId={inspectedPosId}
          isOnline={isOnline}
          tauxChange={tauxChange}
          tauxRate={tauxRate}
          onRefreshTauxChange={refreshTauxChange}
          onSoftLock={handleSoftLock}
          onSignOut={() => void handleSignOut()}
          onBackToCeo={() => setInspectedPosId(null)}
        />
      ) : (
        <CeoDashboard
          session={session}
          isOnline={isOnline}
          tauxChange={tauxChange}
          tauxRate={tauxRate}
          savingRate={savingRate}
          onSaveTauxChange={saveTauxChange}
          onRefreshTauxChange={refreshTauxChange}
          onInspectPos={(posId) => setInspectedPosId(posId)}
          onSoftLock={handleSoftLock}
          onSignOut={() => void handleSignOut()}
        />
      )}

      {/* Blocking First-Launch Global Exchange Rate Modal */}
      {showBlockingRateModal && session && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-4"
        >
          {session.role === 'CEO' ? (
            <form
              onSubmit={handleInitialRateSubmit}
              className="jlk-glass max-w-md w-full rounded-2xl p-6 sm:p-7 space-y-5 border border-[#D4AF37]/50"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/15 flex items-center justify-center shrink-0">
                  <Coins className="w-5 h-5 text-[#D4AF37]" />
                </div>
                <div>
                  <h2 className="font-display text-xl text-[#D4AF37]">
                    Configuration Taux de Change Global
                  </h2>
                  <p className="text-xs text-[#FAF7F2]/65">
                    Requis avant d’activer les ventes bi-devises (FC / USD)
                  </p>
                </div>
              </div>

              <p className="text-xs text-[#FAF7F2]/80 leading-relaxed">
                Définissez le taux de change officiel JLK Services pour tous vos points de vente à
                Kinshasa. Ce taux s’applique immédiatement aux ventes en USD et en FC.
              </p>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#D4AF37]">
                  1 USD = Combien de Francs Congolais (FC) ?
                </label>
                <div className="flex items-center gap-2">
                  <span className="rounded-xl border border-white/15 bg-black/70 px-3 py-2.5 text-xs font-mono text-[#FAF7F2]/75">
                    1 USD =
                  </span>
                  <input
                    type="number"
                    min="0.01"
                    step="any"
                    inputMode="decimal"
                    required
                    value={initialRateInput}
                    onChange={(e) => setInitialRateInput(e.target.value)}
                    className="flex-1 rounded-xl bg-black/80 border border-[#D4AF37]/50 px-4 py-2.5 text-base font-mono font-bold text-[#D4AF37] focus:outline-none focus:border-[#D4AF37]"
                  />
                  <span className="rounded-xl border border-white/15 bg-black/70 px-3 py-2.5 text-xs font-mono text-[#FAF7F2]/75">
                    FC
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {[2800, 2850, 2900].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setInitialRateInput(String(preset))}
                      className="rounded-lg border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-2.5 py-1 text-[11px] font-mono text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
                    >
                      {formatCurrencyFC(preset)}
                    </button>
                  ))}
                </div>
              </div>

              {(initialRateSubmitError || rateError) && (
                <p className="text-xs text-red-300 bg-red-950/50 border border-red-500/40 rounded-lg px-3 py-2">
                  {initialRateSubmitError || rateError}
                </p>
              )}

              <button
                type="submit"
                disabled={savingRate}
                className="jlk-gold-btn w-full py-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {savingRate ? 'Activation en cours...' : 'Enregistrer le Taux & Déverrouiller'}
                </span>
              </button>
            </form>
          ) : (
            <div className="jlk-glass max-w-md w-full rounded-2xl p-6 space-y-4 border border-[#D4AF37]/40 text-center">
              <div className="w-12 h-12 mx-auto rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/15 flex items-center justify-center">
                <Coins className="w-6 h-6 text-[#D4AF37]" />
              </div>
              <h2 className="font-display text-xl text-[#FAF7F2]">
                En attente du Taux de Change CEO
              </h2>
              <p className="text-xs text-[#FAF7F2]/75 leading-relaxed">
                Le taux de change global <strong>1 USD = X FC</strong> n’a pas encore été configuré
                par la Direction Générale. La caisse est bloquée jusqu’à validation par le CEO.
              </p>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void refreshTauxChange()}
                  className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Vérifier maintenant</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="rounded-xl border border-white/20 px-4 py-2.5 text-xs text-[#FAF7F2]/75 hover:bg-white/5 cursor-pointer"
                >
                  Déconnexion
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-[#D4AF37]/50 bg-[#0A0A0A]/95 px-3.5 py-2 text-xs font-medium text-[#D4AF37] shadow-lg">
          <WifiOff className="w-3.5 h-3.5" />
          <span>Mode Hors-Ligne — Cache Workspace Actif</span>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}

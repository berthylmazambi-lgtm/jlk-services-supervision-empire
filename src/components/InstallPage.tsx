import React, {useEffect, useState} from 'react';
import {CheckCircle2, Download, Lock, MapPin, Phone, ShieldAlert, ShieldCheck, Sparkles} from 'lucide-react';
import {usePermanentLogoEsthetique} from '../hooks/usePermanentImage';
import {applyWorkspaceManifest, usePWAInstall} from '../hooks/usePWAInstall';
import {jlkApi, setLockedPosMeta} from '../services/jlkApi';
import {
  ActivityType,
  JLK_BRAND,
  UNIFIED_ACTIVITY_TYPE,
  formatActivityLabel,
} from '../types/jlk';
import {
  markPermanentGerantLinkInstalled,
  readPosFromLocalDb,
  verifyPermanentGerantLinkLocal,
} from '../utils/permanentStorage';

interface VerifiedPosInfo {
  posId: string;
  nom: string;
  typeActivite: ActivityType;
  adresse: string;
  reference: string;
  telephone: string;
  gerantUsername: string;
}

interface InstallPageProps {
  onActivationComplete: () => void;
}

export const InstallPage: React.FC<InstallPageProps> = ({onActivationComplete}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const permanentLogo = usePermanentLogoEsthetique();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [installRole, setInstallRole] = useState<'ceo' | 'gerant'>('gerant');
  const [ceoEmailParam, setCeoEmailParam] = useState('');
  const [posInfo, setPosInfo] = useState<VerifiedPosInfo | null>(null);
  const [token, setToken] = useState('');
  const [activated, setActivated] = useState(false);
  const [showFallbackGuide, setShowFallbackGuide] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roleParam = (params.get('role') || '').toLowerCase();
    const emailParam = (params.get('email') || '').trim().toLowerCase();
    const urlToken =
      params.get('token') ||
      window.location.pathname.replace(/^\/install\/?/, '').trim() ||
      '';
    const urlPosId = params.get('posId') || params.get('pos') || '';
    setToken(urlToken);

    const verify = async () => {
      // Case 1: CEO Secure Install Link (?role=ceo&token=JLK_CEO_...&email=berthyl.mazambi@caratgroupe.cd)
      if (roleParam === 'ceo') {
        setInstallRole('ceo');
        if (emailParam !== JLK_BRAND.ceoEmail.toLowerCase()) {
          setErrorMsg(
            "Accès CEO non autorisé - Contactez l'administrateur JLK au +243 972 425 604"
          );
          setLoading(false);
          return;
        }
        if (!urlToken.startsWith('JLK_CEO_') || urlToken.length < 20) {
          setErrorMsg('Jeton CEO sécurisé invalide.');
          setLoading(false);
          return;
        }
        setCeoEmailParam(emailParam);
        applyWorkspaceManifest();
        setLoading(false);
        return;
      }

      // Case 2: Gérant Permanent 10-Year Install Link
      setInstallRole('gerant');
      if (!urlToken) {
        setErrorMsg('Aucun jeton d’installation détecté dans ce lien.');
        setLoading(false);
        return;
      }

      // Pure client-side invite verification (store + 10-year localStorage fallback)
      try {
        const data = await jlkApi.verifyInvite(urlToken, urlPosId);
        if (data.valid && data.pos) {
          setPosInfo(data.pos);
          setLockedPosMeta({
            posId: data.pos.posId,
            nom: data.pos.nom,
            typeActivite: data.pos.typeActivite,
            adresse: data.pos.adresse,
            reference: data.pos.reference,
            gerantUsername: data.pos.gerantUsername,
          });
          applyWorkspaceManifest(data.pos.posId, data.pos.typeActivite);
          setLoading(false);
          return;
        }

        // Fallback: Check permanent 10-year localStorage link DB & JLK_POS_DB (for permanent JLK_GERANT_* tokens)
        const localLink = verifyPermanentGerantLinkLocal(urlPosId, urlToken);
        if (localLink) {
          const localPosDb = readPosFromLocalDb();
          const matchedPos = localPosDb[localLink.posId];
          const resolvedPos: VerifiedPosInfo = {
            posId: localLink.posId,
            nom: matchedPos?.nom || localLink.posNom || `POS ${localLink.posId}`,
            typeActivite: matchedPos?.typeActivite || UNIFIED_ACTIVITY_TYPE,
            adresse: matchedPos?.adresse || 'Kinshasa, RDC',
            reference: matchedPos?.reference || localLink.posReference || localLink.posId,
            telephone: matchedPos?.telephone || JLK_BRAND.phones[0],
            gerantUsername: matchedPos?.gerantUsername || localLink.gerantUsername || 'gerant',
          };
          setPosInfo(resolvedPos);
          setLockedPosMeta({
            posId: resolvedPos.posId,
            nom: resolvedPos.nom,
            typeActivite: resolvedPos.typeActivite,
            adresse: resolvedPos.adresse,
            reference: resolvedPos.reference,
            gerantUsername: resolvedPos.gerantUsername,
          });
          applyWorkspaceManifest(resolvedPos.posId, resolvedPos.typeActivite);
          setLoading(false);
          return;
        }

        if (urlToken.startsWith('JLK_GERANT_') && urlPosId) {
          const localPosDb = readPosFromLocalDb();
          const matchedPos = localPosDb[urlPosId];
          const resolvedPos: VerifiedPosInfo = {
            posId: urlPosId,
            nom: matchedPos?.nom || `Point de Vente ${urlPosId}`,
            typeActivite: matchedPos?.typeActivite || UNIFIED_ACTIVITY_TYPE,
            adresse: matchedPos?.adresse || 'Kinshasa, RDC',
            reference: matchedPos?.reference || urlPosId,
            telephone: matchedPos?.telephone || JLK_BRAND.phones[0],
            gerantUsername: matchedPos?.gerantUsername || `gerant-${urlPosId.toLowerCase()}`,
          };
          setPosInfo(resolvedPos);
          setLockedPosMeta({
            posId: resolvedPos.posId,
            nom: resolvedPos.nom,
            typeActivite: resolvedPos.typeActivite,
            adresse: resolvedPos.adresse,
            reference: resolvedPos.reference,
            gerantUsername: resolvedPos.gerantUsername,
          });
          applyWorkspaceManifest(resolvedPos.posId, resolvedPos.typeActivite);
          setLoading(false);
          return;
        }

        setErrorMsg(data.reason || 'Ce lien d’installation est invalide ou a expiré.');
      } catch {
        const localLink = verifyPermanentGerantLinkLocal(urlPosId, urlToken);
        if (localLink || (urlToken.startsWith('JLK_GERANT_') && urlPosId)) {
          const posIdResolved = localLink?.posId || urlPosId;
          const localPosDb = readPosFromLocalDb();
          const matchedPos = localPosDb[posIdResolved];
          const resolvedPos: VerifiedPosInfo = {
            posId: posIdResolved,
            nom: matchedPos?.nom || localLink?.posNom || `Point de Vente ${posIdResolved}`,
            typeActivite: matchedPos?.typeActivite || UNIFIED_ACTIVITY_TYPE,
            adresse: matchedPos?.adresse || 'Kinshasa, RDC',
            reference: matchedPos?.reference || localLink?.posReference || posIdResolved,
            telephone: matchedPos?.telephone || JLK_BRAND.phones[0],
            gerantUsername:
              matchedPos?.gerantUsername || localLink?.gerantUsername || 'gerant',
          };
          setPosInfo(resolvedPos);
          setLockedPosMeta({
            posId: resolvedPos.posId,
            nom: resolvedPos.nom,
            typeActivite: resolvedPos.typeActivite,
            adresse: resolvedPos.adresse,
            reference: resolvedPos.reference,
            gerantUsername: resolvedPos.gerantUsername,
          });
          applyWorkspaceManifest(resolvedPos.posId, resolvedPos.typeActivite);
        } else {
          setErrorMsg('Ce lien d’installation est invalide ou expiré.');
        }
      } finally {
        setLoading(false);
      }
    };

    void verify();
  }, []);

  const consumeInviteToken = async () => {
    if (posInfo) {
      markPermanentGerantLinkInstalled(posInfo.posId, token);
    }
    if (!token || token.startsWith('JLK_CEO_') || token.startsWith('JLK_GERANT_')) return;
    try {
      await jlkApi.consumeInvite(token);
    } catch {
      // Ignore if already consumed
    }
  };

  const handleOneClickInstall = async () => {
    if (installRole === 'gerant' && !posInfo) return;
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        await consumeInviteToken();
        setActivated(true);
        return;
      }
    }
    await consumeInviteToken();
    setActivated(true);
    setShowFallbackGuide(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] text-[#FAF7F2] flex items-center justify-center p-6">
        <div className="jlk-glass max-w-md w-full rounded-2xl p-8 space-y-4">
          <div className="h-16 w-16 mx-auto rounded-full bg-[#D4AF37]/20 animate-pulse" />
          <div className="h-6 w-2/3 mx-auto rounded bg-white/10 animate-pulse" />
          <div className="h-4 w-full rounded bg-white/5 animate-pulse" />
          <div className="h-12 w-full rounded-xl bg-[#D4AF37]/15 animate-pulse" />
        </div>
      </div>
    );
  }

  if (errorMsg || (installRole === 'gerant' && !posInfo)) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] text-[#FAF7F2] flex items-center justify-center p-6">
        <div className="jlk-glass max-w-md w-full rounded-2xl p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-full bg-red-950/60 border border-red-500/40 flex items-center justify-center text-red-400">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="font-display text-2xl text-[#FAF7F2]">Lien d’installation refusé</h1>
          <p className="text-sm text-[#FAF7F2]/75 leading-relaxed">{errorMsg}</p>
          <p className="text-xs text-[#FAF7F2]/50">
            Si l’application est déjà installée sur votre poste, connectez-vous directement avec
            votre identifiant/POS et mot de passe.
          </p>
          <button
            type="button"
            onClick={onActivationComplete}
            className="w-full py-2.5 px-4 rounded-xl border border-[#D4AF37]/40 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 cursor-pointer"
          >
            Retour à la connexion JLK
          </button>
        </div>
      </div>
    );
  }

  if (installRole === 'ceo') {
    return (
      <div className="min-h-screen flex flex-col justify-between p-6 bg-gradient-to-br from-[#14110A] via-[#0A0A0A] to-[#0A0A0A] text-[#FAF7F2]">
        <header className="max-w-3xl w-full mx-auto flex items-center justify-between py-2 border-b border-[#D4AF37]/20">
          <span className="font-display text-lg text-[#D4AF37]">JLK Services · Direction CEO</span>
          <span className="text-xs text-[#FAF7F2]/65">Console Supervision Empire</span>
        </header>

        <main className="flex-1 flex items-center justify-center py-8">
          <div className="w-full max-w-xl rounded-3xl p-7 sm:p-10 text-center space-y-6 jlk-glass">
            <div className="relative mx-auto w-32 h-32">
              <img
                src={permanentLogo}
                alt="JLK Services CEO"
                referrerPolicy="no-referrer"
                className="jlk-pulse-gold w-32 h-32 rounded-full object-cover border-2 border-[#D4AF37]"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs tracking-widest uppercase text-[#D4AF37] font-semibold">
                Direction Générale · Accès Whitelisté
              </p>
              <h1 className="font-display text-3xl sm:text-4xl text-[#FAF7F2]">
                JLK Empire — App CEO
              </h1>
              <p className="text-xs font-mono text-[#D4AF37]">{ceoEmailParam}</p>
            </div>

            {!activated && !isInstalled ? (
              <button
                type="button"
                onClick={handleOneClickInstall}
                className="jlk-gold-btn w-full py-4 px-6 rounded-2xl text-sm sm:text-base font-bold flex items-center justify-center gap-3 cursor-pointer"
              >
                <Download className="w-5 h-5" />
                <span>INSTALLER MON APP CEO EN 1 CLIC</span>
              </button>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/35 p-4 text-left space-y-2">
                  <div className="flex items-center gap-2 text-emerald-300 text-sm font-semibold">
                    <ShieldCheck className="w-5 h-5 shrink-0" />
                    <span>Console CEO prête</span>
                  </div>
                  {showFallbackGuide && (
                    <p className="text-[11px] text-[#D4AF37]">
                      {isIOS
                        ? 'Sur iPhone/iPad : touchez Partager puis « Sur l’écran d’accueil ».'
                        : 'Dans Chrome/Edge : cliquez sur l’icône Installer dans la barre d’adresse.'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onActivationComplete}
                  className="jlk-gold-btn w-full py-3.5 px-6 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Ouvrir la Console Direction CEO</span>
                </button>
              </div>
            )}
          </div>
        </main>

        <footer className="max-w-3xl w-full mx-auto text-center text-xs text-[#FAF7F2]/45 py-2">
          Direction JLK Services · {JLK_BRAND.phones[0]} / {JLK_BRAND.phones[1]}
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col justify-between p-6 bg-gradient-to-br from-[#14110A] via-[#0A0A0A] to-[#0A0A0A] text-[#FAF7F2]">
      <header className="max-w-3xl w-full mx-auto flex items-center justify-between py-2 border-b border-[#D4AF37]/20">
        <span className="font-display text-lg text-[#D4AF37]">JLK Services · Kinshasa</span>
        <span className="text-xs text-[#FAF7F2]/65">Installation Permanente (Validité 10 ans)</span>
      </header>

      <main className="flex-1 flex items-center justify-center py-8">
        <div className="w-full max-w-xl rounded-3xl p-7 sm:p-10 text-center space-y-6 jlk-glass">
          <div className="relative mx-auto w-32 h-32">
            <img
              src={permanentLogo}
              alt={posInfo!.nom}
              referrerPolicy="no-referrer"
              className="jlk-pulse-gold w-32 h-32 rounded-full object-cover border-2 border-[#D4AF37]"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs tracking-widest uppercase text-[#D4AF37] font-semibold">
              {formatActivityLabel(posInfo!.typeActivite)} · {posInfo!.reference}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl text-[#FAF7F2]">{posInfo!.nom}</h1>
          </div>

          <div className="rounded-2xl bg-black/50 border border-[#D4AF37]/20 p-4 text-left space-y-2.5 text-xs text-[#FAF7F2]/80">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
              <span>{posInfo!.adresse}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Phone className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span className="tabular-nums">{posInfo!.telephone}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-[#D4AF37] shrink-0" />
              <span>
                Compte Gérant assigné : <strong className="text-[#FAF7F2]">{posInfo!.gerantUsername}</strong>{' '}
                (Après cette installation unique, connectez-vous chaque jour avec votre identifiant/POS + mot de passe)
              </span>
            </div>
          </div>

          {!activated && !isInstalled ? (
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleOneClickInstall}
                className="jlk-gold-btn w-full py-4 px-6 rounded-2xl text-sm sm:text-base font-bold flex items-center justify-center gap-3 cursor-pointer"
              >
                <Download className="w-5 h-5" />
                <span>INSTALLER JLK EN 1 CLIC SUR MON POSTE</span>
              </button>
              <p className="text-[11px] text-[#FAF7F2]/60">
                Installation unique : votre appareil restera lié à{' '}
                <strong className="text-[#FAF7F2]">{posInfo!.posId}</strong> pendant plusieurs
                années sans jamais redemander de lien.
              </p>
            </div>
          ) : (
            <div className="space-y-4 pt-2">
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/35 p-4 text-left space-y-2">
                <div className="flex items-center gap-2 text-emerald-300 text-sm font-semibold">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>Poste configuré & verrouillé avec succès (Permanent)</span>
                </div>
                <p className="text-xs text-[#FAF7F2]/80 leading-relaxed">
                  Votre application est maintenant liée à <strong>{posInfo!.nom}</strong>. Vous
                  n’avez plus besoin de lien : connectez-vous directement avec votre identifiant{' '}
                  <strong>{posInfo!.gerantUsername}</strong> (ou code POS{' '}
                  <strong>{posInfo!.posId}</strong>) et votre mot de passe.
                </p>
                {showFallbackGuide && (
                  <p className="text-[11px] text-[#D4AF37] pt-1">
                    {isIOS
                      ? 'Sur iPhone/iPad : touchez Partager puis « Sur l’écran d’accueil » pour placer l’icône JLK.'
                      : 'Pour créer le raccourci bureau sans barre navigateur : cliquez sur l’icône Installer dans la barre d’adresse de Chrome/Edge (Menu ⋮ → Installer l’application).'}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onActivationComplete}
                className="jlk-gold-btn w-full py-3.5 px-6 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Accéder à la connexion Gérant</span>
              </button>
            </div>
          )}
        </div>
      </main>

      <footer className="max-w-3xl w-full mx-auto text-center text-xs text-[#FAF7F2]/45 py-2">
        Direction JLK Services · {JLK_BRAND.phones[0]} / {JLK_BRAND.phones[1]}
      </footer>
    </div>
  );
};

import React, {useEffect, useRef, useState} from 'react';
import {signInWithPopup} from 'firebase/auth';
import {ArrowRight, ExternalLink, Lock, MapPin, ShieldCheck, Smartphone, UserCheck, X} from 'lucide-react';
import {auth, googleProvider} from '../firebase';
import {usePermanentLogoEsthetique} from '../hooks/usePermanentImage';
import {LockedPosMeta, jlkApi} from '../services/jlkApi';
import {JLK_BRAND, UserSession, formatActivityLabel} from '../types/jlk';
import {buildGoogleMapsUrl} from '../utils/gps';
import {getKinshasaTimeDisplay} from '../utils/kinshasaTime';
import {loadPermanentImage} from '../utils/permanentStorage';
import {CeoQuickContactActions} from './CeoQuickContactActions';

interface IntroGateProps {
  lockedPos: LockedPosMeta | null;
  existingSession: UserSession | null;
  isSoftLocked: boolean;
  onUnlockExisting: () => void;
  onAuthenticated: (session: UserSession) => void;
}

export const IntroGate: React.FC<IntroGateProps> = ({
  lockedPos,
  existingSession,
  isSoftLocked,
  onUnlockExisting,
  onAuthenticated,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [authPanelOpen, setAuthPanelOpen] = useState(false);
  const [authTab, setAuthTab] = useState<'ceo' | 'gerant'>(lockedPos ? 'gerant' : 'ceo');
  const [username, setUsername] = useState(lockedPos?.gerantUsername || '');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [kinshasaClock, setKinshasaClock] = useState(() => getKinshasaTimeDisplay());

  // Live Kinshasa clock
  useEffect(() => {
    const id = window.setInterval(() => {
      setKinshasaClock(getKinshasaTimeDisplay());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // 60fps Champagne Gold Particle Field
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const particles = Array.from({length: 54}, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.7 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 0.24,
      vy: -0.12 - Math.random() * 0.3,
      alpha: 0.2 + Math.random() * 0.55,
    }));

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        if (!prefersReduced) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.y < -10) {
            p.y = height + 10;
            p.x = Math.random() * width;
          }
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(212, 175, 55, ${p.alpha})`;
        ctx.fill();
      }
      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      window.removeEventListener('resize', handleResize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const permanentLogo = usePermanentLogoEsthetique();
  const [showcaseSources, setShowcaseSources] = useState<string[]>(() =>
    JLK_BRAND.showcaseMedia.map((m) => m.src)
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await Promise.all(
        JLK_BRAND.showcaseMedia.map((m, idx) => loadPermanentImage(`JLK_SHOWCASE_${idx}`, m.src))
      );
      if (!cancelled) {
        setShowcaseSources(loaded.map((src, i) => src || JLK_BRAND.showcaseMedia[i].src));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeLogo = permanentLogo;

  const handleLogoButtonClick = () => {
    setErrorMsg(null);
    if (isSoftLocked && existingSession) {
      onUnlockExisting();
      return;
    }
    setAuthPanelOpen(true);
  };

  const handleCeoGoogleSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      const email = (user.email || '').toLowerCase();

      if (email !== JLK_BRAND.ceoEmail.toLowerCase()) {
        setErrorMsg(
          "Accès CEO non autorisé - Contactez l'administrateur JLK au +243 972 425 604"
        );
        setLoading(false);
        return;
      }

      onAuthenticated({
        uid: user.uid,
        email: user.email || JLK_BRAND.ceoEmail,
        role: 'CEO',
        posId: 'ALL',
        typeActivite: 'ALL',
        displayName: user.displayName || 'CEO JLK Services',
        authMode: 'firebase-google',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connexion Google annulée.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleGerantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await jlkApi.loginGerant({
        username: username.trim(),
        password,
        posId: lockedPos?.posId || '',
      });
      onAuthenticated(data.session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur d’authentification.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden flex flex-col justify-between bg-[#0A0A0A] text-[#FAF7F2]">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 opacity-85"
      />

      {/* Subtle top luxury bar */}
      <header className="relative z-10 flex items-center justify-between gap-6 px-6 md:px-12 py-5 border-b border-[#D4AF37]/15">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-lg md:text-xl tracking-wide text-[#D4AF37] whitespace-nowrap">
            {lockedPos ? lockedPos.nom : 'JLK Services'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 text-xs text-[#FAF7F2]/70 tabular-nums">
          <span className="whitespace-nowrap font-mono text-[#D4AF37]">
            Africa/Kinshasa · {kinshasaClock}
          </span>
          <div className="hidden md:flex items-center gap-2">
            <CeoQuickContactActions compact showNumberLabel />
          </div>
        </div>
      </header>

      {/* Main Focal Anchor: Rotating Gold Star Rings + Logo Button */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-10">
        {isSoftLocked && existingSession && (
          <div className="mb-6 flex items-center gap-2.5 text-xs tracking-wider text-[#D4AF37]">
            <Lock className="w-3.5 h-3.5" />
            <span>Session mise en veille après 3 minutes d’inactivité</span>
          </div>
        )}

        {lockedPos && (
          <p className="mb-4 text-xs tracking-widest uppercase text-[#D4AF37]/90 text-center">
            {formatActivityLabel(lockedPos.typeActivite)} · Réf. {lockedPos.reference}
          </p>
        )}

        {/* Interactive Pulsing Logo Button */}
        <div className="relative flex items-center justify-center my-4">
          {/* Outer Rotating Star Ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 320 320"
            className="jlk-spin-slow pointer-events-none absolute w-[290px] h-[290px] sm:w-[340px] sm:h-[340px]"
          >
            <circle
              cx="160"
              cy="160"
              r="152"
              fill="none"
              stroke="rgba(212, 175, 55, 0.35)"
              strokeWidth="1"
              strokeDasharray="3 10"
            />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const cx = 160 + 152 * Math.cos(rad);
              const cy = 160 + 152 * Math.sin(rad);
              return (
                <path
                  key={deg}
                  d={`M ${cx} ${cy - 5} L ${cx + 1.5} ${cy - 1.5} L ${cx + 5} ${cy} L ${cx + 1.5} ${
                    cy + 1.5
                  } L ${cx} ${cy + 5} L ${cx - 1.5} ${cy + 1.5} L ${cx - 5} ${cy} L ${cx - 1.5} ${
                    cy - 1.5
                  } Z`}
                  fill="#D4AF37"
                  opacity={deg % 90 === 0 ? 0.95 : 0.55}
                />
              );
            })}
          </svg>

          {/* Inner Counter-Rotating Halo */}
          <svg
            aria-hidden="true"
            viewBox="0 0 280 280"
            className="jlk-spin-reverse pointer-events-none absolute w-[248px] h-[248px] sm:w-[292px] sm:h-[292px]"
          >
            <circle
              cx="140"
              cy="140"
              r="134"
              fill="none"
              stroke="rgba(212, 175, 55, 0.25)"
              strokeWidth="1"
              strokeDasharray="24 14 4 14"
            />
          </svg>

          <button
            type="button"
            onClick={handleLogoButtonClick}
            aria-label={
              isSoftLocked ? 'Déverrouiller votre espace JLK' : 'Entrer dans JLK Services'
            }
            className="jlk-pulse-gold relative z-10 group w-48 h-48 sm:w-56 sm:h-56 rounded-full overflow-hidden border border-[#D4AF37]/70 bg-[#0A0A0A] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37] focus-visible:ring-offset-4 focus-visible:ring-offset-[#0A0A0A] transition-transform duration-200 hover:scale-[1.03]"
          >
            <img
              src={activeLogo}
              alt={lockedPos ? `Logo ${lockedPos.nom}` : 'Logo JLK Services Esthétique'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <span className="sr-only">
              {isSoftLocked ? 'Déverrouiller' : 'Se connecter'}
            </span>
          </button>
        </div>

        <div className="mt-8 text-center max-w-2xl space-y-3">
          <h1
            className="font-display text-3xl sm:text-5xl font-semibold tracking-tight text-[#FAF7F2]"
            style={{textWrap: 'balance'}}
          >
            {lockedPos
              ? `${lockedPos.nom}`
              : 'JLK Services — Votre Empire, Sous Contrôle.'}
          </h1>
          <p className="text-sm sm:text-base text-[#FAF7F2]/70 max-w-xl mx-auto">
            {lockedPos
              ? `${lockedPos.adresse} · Touchez le blason JLK ci-dessus pour accéder à votre espace de travail isolé.`
              : 'Supervision temps réel multi-points de vente · Coiffure Homme & Enfant · Mode, Téléphonie & Parfumerie.'}
          </p>
          {lockedPos && (lockedPos.googleMapsUrl || buildGoogleMapsUrl(lockedPos.lat, lockedPos.lng)) && (
            <div className="flex justify-center pt-1">
              <a
                href={lockedPos.googleMapsUrl || buildGoogleMapsUrl(lockedPos.lat, lockedPos.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-[#D4AF37] hover:underline"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span>Voir la position du POS sur Google Maps</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>
          )}

          <div className="pt-3 flex items-center justify-center">
            <button
              type="button"
              onClick={handleLogoButtonClick}
              className="jlk-gold-btn inline-flex items-center gap-2.5 rounded-full px-7 py-3 text-sm font-semibold tracking-wide cursor-pointer"
            >
              <span>
                {isSoftLocked && existingSession
                  ? `Déverrouiller (${existingSession.displayName})`
                  : lockedPos
                    ? 'Ouvrir mon Point de Vente'
                    : 'Accéder à la Direction / POS'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrolling Brand Showcase Strip */}
        {!lockedPos && (
          <div className="mt-12 w-full max-w-6xl overflow-hidden border-y border-[#D4AF37]/15 py-5">
            <div className="jlk-marquee-track flex gap-5 w-max">
              {[...JLK_BRAND.showcaseMedia, ...JLK_BRAND.showcaseMedia].map((item, idx) => {
                const resolvedSrc =
                  showcaseSources[idx % JLK_BRAND.showcaseMedia.length] || item.src;
                return (
                <div
                  key={`${item.title}-${idx}`}
                  className="w-56 shrink-0 rounded-xl overflow-hidden border border-[#D4AF37]/20 bg-[#121214]"
                >
                  <div className="h-32 w-full overflow-hidden bg-[#0A0A0A]">
                    <img
                      src={resolvedSrc}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-90"
                    />
                  </div>
                  <div className="p-3">
                    <p className="text-xs font-semibold text-[#FAF7F2] truncate">{item.title}</p>
                    <p className="text-[11px] text-[#FAF7F2]/60 truncate mt-0.5">{item.subtitle}</p>
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        )}
      </main>

      <footer className="relative z-10 px-6 md:px-12 py-4 border-t border-[#D4AF37]/10 flex flex-wrap items-center justify-between gap-4 text-xs text-[#FAF7F2]/50">
        <span>JLK Services · Kinshasa, République Démocratique du Congo ({JLK_BRAND.phones[0]})</span>
        <CeoQuickContactActions compact showNumberLabel />
      </footer>

      {/* Auth Modal triggered by clicking the Logo or CTA */}
      {authPanelOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Authentification JLK Services"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
        >
          <div className="jlk-glass w-full max-w-md rounded-2xl p-6 sm:p-8 relative">
            <button
              type="button"
              onClick={() => setAuthPanelOpen(false)}
              aria-label="Fermer"
              className="absolute right-4 top-4 p-2 rounded-lg text-[#FAF7F2]/60 hover:text-[#FAF7F2] hover:bg-white/5 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3.5 mb-6">
              <img
                src={activeLogo}
                alt="JLK Logo"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full border border-[#D4AF37]/60 object-cover"
              />
              <div>
                <h2 className="font-display text-xl text-[#FAF7F2]">
                  {lockedPos ? lockedPos.nom : 'Connexion Sécurisée'}
                </h2>
                <p className="text-xs text-[#FAF7F2]/60">
                  {lockedPos
                    ? `Poste verrouillé · ${lockedPos.reference}`
                    : 'Choisissez votre profil d’accès JLK'}
                </p>
              </div>
            </div>

            {!lockedPos && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/50 border border-[#D4AF37]/20 mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('ceo');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    authTab === 'ceo'
                      ? 'bg-[#D4AF37] text-[#0A0A0A]'
                      : 'text-[#FAF7F2]/70 hover:text-[#FAF7F2]'
                  }`}
                >
                  Direction CEO
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('gerant');
                    setErrorMsg(null);
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    authTab === 'gerant'
                      ? 'bg-[#D4AF37] text-[#0A0A0A]'
                      : 'text-[#FAF7F2]/70 hover:text-[#FAF7F2]'
                  }`}
                >
                  Gérant POS
                </button>
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-3 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            {!lockedPos && authTab === 'ceo' ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#D4AF37]/20 bg-black/40 p-4 text-xs text-[#FAF7F2]/80 space-y-2">
                  <div className="flex items-center gap-2 text-[#D4AF37] font-semibold">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Supervision Globale Temps Réel</span>
                  </div>
                  <p className="leading-relaxed text-[#FAF7F2]/70">
                    Connectez-vous avec votre compte Google Direction ({JLK_BRAND.ceoEmail}) pour
                    superviser tous vos points de vente à Kinshasa et générer les liens
                    d’installation one-click.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleCeoGoogleSignIn}
                  className="jlk-gold-btn w-full py-3 px-5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{loading ? 'Authentification...' : 'Connexion CEO via Google'}</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleGerantSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                    Email / Identifiant Gérant / Code POS
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="ex. gerant-lemba ou email ou JLK-EMPIRE-LEMBA-001"
                    className="w-full rounded-xl bg-black/60 border border-[#D4AF37]/30 px-4 py-2.5 text-sm text-[#FAF7F2] placeholder:text-[#FAF7F2]/35 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#FAF7F2]/80 mb-1.5">
                    Mot de passe
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl bg-black/60 border border-[#D4AF37]/30 px-4 py-2.5 text-sm text-[#FAF7F2] placeholder:text-[#FAF7F2]/35 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div className="flex items-center gap-2 text-[11px] text-[#FAF7F2]/55">
                  <Smartphone className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>
                    Espace isolé : accès restreint uniquement à votre Point de Vente attribué.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="jlk-gold-btn w-full py-3 px-5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{loading ? 'Vérification...' : 'Ouvrir mon Workspace POS'}</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

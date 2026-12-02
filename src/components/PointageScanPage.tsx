import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  RefreshCw,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {jlkApi} from '../services/jlkApi';
import {JLK_BRAND, PointageRecord} from '../types/jlk';
import {buildGoogleMapsUrl, requestBrowserGps} from '../utils/gps';
import {
  formatKinshasaTimeHHMMSS,
  getKinshasaFullDateDisplay,
  isLateArrivalKinshasa,
} from '../utils/kinshasaTime';
import {CeoQuickContactActions} from './CeoQuickContactActions';

interface PointageScanPageProps {
  posId: string;
}

interface PublicPosAgent {
  id: string;
  posId: string;
  nomComplet: string;
  fonction: string;
}

export const PointageScanPage: React.FC<PointageScanPageProps> = ({posId}) => {
  const qrToken = useMemo(
    () => new URLSearchParams(window.location.search).get('qr') || '',
    []
  );

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [posInfo, setPosInfo] = useState<{
    posId: string;
    nom: string;
    reference: string;
    adresse: string;
    lat?: number;
    lng?: number;
    googleMapsUrl?: string;
  } | null>(null);
  const [agents, setAgents] = useState<PublicPosAgent[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState('');

  const [coords, setCoords] = useState<{lat: number; lng: number; accuracy?: number} | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [gpsError, setGpsError] = useState<string | null>(null);

  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<{
    pointage: PointageRecord;
    messagePointage: string;
    waMeUrl: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now() + clockOffsetMs), 1000);
    return () => window.clearInterval(timer);
  }, [clockOffsetMs]);

  const captureGps = useCallback(() => {
    setGpsStatus('loading');
    setGpsError(null);
    requestBrowserGps()
      .then((res) => {
        setCoords({
          lat: res.lat,
          lng: res.lng,
          accuracy: res.accuracy,
        });
        setGpsStatus('ready');
      })
      .catch((err) => {
        setGpsStatus('error');
        setGpsError(err instanceof Error ? err.message : 'Position GPS indisponible.');
      });
  }, []);

  useEffect(() => {
    captureGps();
  }, [captureGps]);

  useEffect(() => {
    const loadInfo = async () => {
      if (!qrToken) {
        setLoadError('Jeton QR manquant dans l’URL. Scannez à nouveau le QR Code affiché au POS.');
        setLoading(false);
        return;
      }
      try {
        const res = await jlkApi.fetchPublicPointageInfo(posId, qrToken);
        setPosInfo(res.pos);
        setAgents(res.agents);
        if (typeof res.serverTimestampMs === 'number' && Number.isFinite(res.serverTimestampMs)) {
          const offset = res.serverTimestampMs - Date.now();
          setClockOffsetMs(offset);
          setNowMs(Date.now() + offset);
        }
        if (res.agents.length === 1) {
          setSelectedAgentId(res.agents[0].id);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'QR Code invalide ou Point de Vente indisponible.'
        );
      } finally {
        setLoading(false);
      }
    };
    void loadInfo();
  }, [posId, qrToken]);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedAgentId) || null,
    [agents, selectedAgentId]
  );

  const heureLive = formatKinshasaTimeHHMMSS(nowMs);
  const dateLive = getKinshasaFullDateDisplay(nowMs);
  const latePreview = isLateArrivalKinshasa(nowMs, 8, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgentId) {
      setSubmitError('Sélectionnez votre nom dans la liste de l’équipe.');
      return;
    }
    if (!coords) {
      setSubmitError('La position GPS est requise pour valider votre pointage.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await jlkApi.submitPublicPointage(posId, {
        qrToken,
        agentId: selectedAgentId,
        lat: coords.lat,
        lng: coords.lng,
        accuracy: coords.accuracy,
      });
      setConfirmed({
        pointage: res.pointage,
        messagePointage: res.messagePointage,
        waMeUrl: res.waMeUrl,
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Échec de l’enregistrement du pointage.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] text-[#FAF7F2] flex items-center justify-center p-6">
        <div className="jlk-glass max-w-md w-full rounded-2xl p-8 space-y-4">
          <div className="h-14 w-14 mx-auto rounded-full bg-[#D4AF37]/20 animate-pulse" />
          <div className="h-5 w-3/4 mx-auto rounded bg-white/10 animate-pulse" />
          <div className="h-24 w-full rounded-xl bg-white/5 animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError || !posInfo) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] text-[#FAF7F2] flex items-center justify-center p-6">
        <div className="jlk-glass max-w-md w-full rounded-2xl p-7 text-center space-y-4 border border-red-500/35">
          <div className="w-14 h-14 mx-auto rounded-full bg-red-950/60 border border-red-500/40 flex items-center justify-center text-red-400">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <h1 className="font-display text-2xl text-[#FAF7F2]">Pointage QR Refusé</h1>
          <p className="text-xs text-[#FAF7F2]/75 leading-relaxed">{loadError}</p>
          <p className="text-[11px] text-[#FAF7F2]/50">
            Contactez la Direction JLK Services si le QR Code du POS doit être renouvelé.
          </p>
          <div className="pt-2 flex justify-center">
            <CeoQuickContactActions compact showNumberLabel />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#14110A] via-[#0A0A0A] to-[#0A0A0A] text-[#FAF7F2] flex flex-col justify-between p-4 sm:p-6">
      <header className="max-w-xl w-full mx-auto flex flex-wrap items-center justify-between gap-2 py-2 border-b border-[#D4AF37]/25">
        <div className="flex items-center gap-2.5">
          <img
            src={JLK_BRAND.logos.esthetique}
            alt="JLK Services"
            className="w-9 h-9 rounded-full object-cover border border-[#D4AF37]"
          />
          <div>
            <p className="font-display text-base text-[#D4AF37] leading-tight">JLK Services</p>
            <p className="text-[11px] text-[#FAF7F2]/60">Pointage Présence QR · Africa/Kinshasa</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-[#D4AF37]/40 bg-black/60 px-2.5 py-1 text-xs font-mono font-bold text-[#D4AF37] tabular-nums">
            {heureLive}
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center py-6">
        <div className="jlk-glass max-w-xl w-full rounded-3xl p-6 sm:p-8 space-y-6 border border-[#D4AF37]/35">
          <div className="space-y-1.5 text-center">
            <p className="text-[11px] uppercase tracking-widest text-[#D4AF37] font-semibold">
              {posInfo.reference}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl text-[#FAF7F2]">
              Bienvenue au POS {posInfo.nom} - Sélectionnez votre nom
            </h1>
            <p className="text-xs text-[#FAF7F2]/65">{posInfo.adresse}</p>
            {(posInfo.googleMapsUrl || buildGoogleMapsUrl(posInfo.lat, posInfo.lng)) && (
              <div className="pt-1">
                <a
                  href={posInfo.googleMapsUrl || buildGoogleMapsUrl(posInfo.lat, posInfo.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#D4AF37] hover:underline"
                >
                  <MapPin className="w-3 h-3" />
                  <span>Localisation du POS sur Google Maps</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-black/55 border border-[#D4AF37]/20 p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[#D4AF37] font-semibold">
                <Clock className="w-3.5 h-3.5" />
                <span>Heure Kinshasa (Africa/Kinshasa)</span>
              </div>
              <p className="text-2xl font-mono font-bold text-[#FAF7F2] tabular-nums tracking-wider">
                {heureLive}
              </p>
              <p className="text-[11px] text-[#FAF7F2]/60 capitalize">{dateLive}</p>
              <p
                className={`text-[11px] font-semibold ${
                  latePreview ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {latePreview ? 'Attention : Retard (> 08:00)' : "Statut : À l'heure (<= 08:00)"}
              </p>
            </div>

            <div className="rounded-xl bg-black/55 border border-[#D4AF37]/20 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[#D4AF37] font-semibold">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Position GPS</span>
                </span>
                <button
                  type="button"
                  onClick={captureGps}
                  className="inline-flex items-center gap-1 text-[11px] text-[#D4AF37] hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Actualiser GPS</span>
                </button>
              </div>
              {gpsStatus === 'loading' && (
                <p className="text-xs text-[#FAF7F2]/70">Acquisition GPS en cours...</p>
              )}
              {gpsStatus === 'ready' && coords && (
                <div className="space-y-1">
                  <p className="text-xs font-mono text-emerald-300 tabular-nums">
                    {coords.lat.toFixed(6)}, {coords.lng.toFixed(6)}
                    {typeof coords.accuracy === 'number'
                      ? ` (±${Math.round(coords.accuracy)} m)`
                      : ''}
                  </p>
                  <a
                    href={`https://www.google.com/maps?q=${coords.lat},${coords.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[#D4AF37] underline"
                  >
                    <span>
                      Voir sur Google Maps - {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                    </span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
              {gpsStatus === 'error' && (
                <p className="text-[11px] text-red-300 leading-snug">{gpsError}</p>
              )}
            </div>
          </div>

          {confirmed ? (
            <div className="space-y-4">
              <div
                className={`rounded-2xl border p-5 space-y-3 ${
                  confirmed.pointage.enRetard
                    ? 'border-red-500/45 bg-red-950/30'
                    : 'border-emerald-500/45 bg-emerald-950/30'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {confirmed.pointage.enRetard ? (
                    <AlertTriangle className="w-6 h-6 text-red-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                  )}
                  <div>
                    <h2 className="font-display text-xl text-[#FAF7F2]">
                      Pointage enregistré · {confirmed.pointage.statut}
                    </h2>
                    <p className="text-xs text-[#FAF7F2]/75">
                      {confirmed.pointage.agentNom} ({confirmed.pointage.fonction}) —{' '}
                      {confirmed.pointage.heureKinshasa} Kinshasa
                    </p>
                  </div>
                </div>

                <pre className="whitespace-pre-wrap rounded-xl bg-black/60 border border-white/10 p-3 text-[11px] font-mono text-[#FAF7F2]/85">
                  {confirmed.messagePointage}
                </pre>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  <a
                    href={confirmed.waMeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="jlk-gold-btn flex-1 py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Envoyer Alerte WhatsApp au CEO (+243 972 425 604)</span>
                  </a>
                  <a
                    href={`https://www.google.com/maps?q=${confirmed.pointage.lat},${confirmed.pointage.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl border border-[#D4AF37]/40 px-4 py-3 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 flex items-center justify-center gap-1.5"
                  >
                    <MapPin className="w-4 h-4" />
                    <span>Voir sur Google Maps</span>
                  </a>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setConfirmed(null);
                  setSelectedAgentId('');
                  captureGps();
                }}
                className="w-full py-2.5 rounded-xl border border-white/15 text-xs text-[#FAF7F2]/75 hover:bg-white/5 cursor-pointer"
              >
                Pointer un autre agent sur ce POS
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#D4AF37] mb-1.5">
                  Votre Nom (Équipe du POS) *
                </label>
                {agents.length === 0 ? (
                  <p className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
                    Aucun agent actif enregistré sur ce Point de Vente. Demandez au CEO d’ajouter
                    votre profil dans Équipe & Pointage QR.
                  </p>
                ) : (
                  <select
                    required
                    value={selectedAgentId}
                    onChange={(e) => setSelectedAgentId(e.target.value)}
                    className="w-full rounded-xl bg-black/75 border border-[#D4AF37]/40 px-4 py-3 text-sm text-[#FAF7F2] focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="">-- Sélectionnez votre nom --</option>
                    {agents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {agent.nomComplet}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#FAF7F2]/75 mb-1.5">
                  Fonction (remplie automatiquement)
                </label>
                <input
                  type="text"
                  readOnly
                  value={selectedAgent ? selectedAgent.fonction : 'Sélectionnez un agent ci-dessus'}
                  className="w-full rounded-xl bg-black/45 border border-white/15 px-4 py-2.5 text-sm text-[#D4AF37] font-semibold"
                />
              </div>

              {submitError && (
                <p className="rounded-xl border border-red-500/40 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
                  {submitError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedAgentId || gpsStatus !== 'ready'}
                className="jlk-gold-btn w-full py-3.5 px-5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <UserCheck className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Validation du pointage...'
                    : gpsStatus !== 'ready'
                      ? 'En attente de la position GPS...'
                      : 'Pointer mon Arrivée'}
                </span>
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="max-w-xl w-full mx-auto flex flex-col items-center gap-2 text-center text-[11px] text-[#FAF7F2]/55 py-2">
        <span>JLK Empire · Supervision Direction</span>
        <CeoQuickContactActions compact showNumberLabel />
      </footer>
    </div>
  );
};

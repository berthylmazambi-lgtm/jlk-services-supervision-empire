import React, {useEffect, useMemo, useRef} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {Activity, BellRing, Crown, ExternalLink, MapPin, TrendingUp} from 'lucide-react';
import {PointDeVente} from '../types/jlk';
import {formatCurrencyFC, formatCurrencyUSD} from '../utils/kinshasaTime';

export interface PosHeatmapMetric {
  pos: PointDeVente;
  caJourFC: number;
  caJourUSD: number;
  depJourFC: number;
  netJourFC: number;
  ventesCount: number;
  moyenne7jFC: number;
  perfRatio: number;
  lastSaleFlash?: {
    amountFC: number;
    label: string;
    heureKinshasa: string;
    ts: number;
  } | null;
}

export interface LivePushToast {
  id: string;
  posId: string;
  posNom: string;
  text: string;
  kind: 'SALE' | 'FRAUD' | 'POINTAGE' | 'SMS';
  ts: number;
}

interface CeoBloombergMapProps {
  metrics: PosHeatmapMetric[];
  tauxRate: number;
  empireTotalFC: number;
  empireTotalUSD: number;
  hourlyCurve24h: Array<{hour: string; totalFC: number}>;
  liveFeed: LivePushToast[];
  onInspectPos: (posId: string) => void;
}

const KINSHASA_CENTER: [number, number] = [-4.3317, 15.3139];

const KINSHASA_DISTRICT_COORDS: Array<{keywords: string[]; coords: [number, number]}> = [
  {keywords: ['lemba', 'super', 'unilu'], coords: [-4.402, 15.324]},
  {keywords: ['matete'], coords: [-4.391, 15.349]},
  {keywords: ['gombe', 'centre'], coords: [-4.304, 15.299]},
  {keywords: ['ngaliema', 'binza', 'kitambo'], coords: [-4.342, 15.249]},
  {keywords: ['bandal', 'bandalungwa'], coords: [-4.343, 15.276]},
  {keywords: ['limete'], coords: [-4.359, 15.337]},
  {keywords: ['kalamu', 'matonge', 'victoire'], coords: [-4.341, 15.308]},
  {keywords: ['masina', 'ndjili', 'kimbanseke'], coords: [-4.384, 15.392]},
  {keywords: ['lingwala', 'kinshasa', 'barumbu'], coords: [-4.321, 15.303]},
  {keywords: ['ngaba', 'makala', 'selembao'], coords: [-4.379, 15.306]},
  {keywords: ['mont-ngafula', 'mont ngafula'], coords: [-4.432, 15.291]},
];

export function resolvePosCoords(pos: PointDeVente, index: number): [number, number] {
  if (
    typeof pos.lat === 'number' &&
    typeof pos.lng === 'number' &&
    Number.isFinite(pos.lat) &&
    Number.isFinite(pos.lng) &&
    (Math.abs(pos.lat) > 0.001 || Math.abs(pos.lng) > 0.001)
  ) {
    return [pos.lat, pos.lng];
  }
  const haystack = `${pos.nom} ${pos.reference} ${pos.adresse}`.toLowerCase();
  for (const district of KINSHASA_DISTRICT_COORDS) {
    if (district.keywords.some((kw) => haystack.includes(kw))) {
      return [
        district.coords[0] + (index % 3) * 0.0025,
        district.coords[1] + (index % 2) * 0.0025,
      ];
    }
  }
  // Deterministic spread around Kinshasa center
  const angle = (index * 137.5 * Math.PI) / 180;
  const radius = 0.018 + (index % 4) * 0.008;
  return [
    KINSHASA_CENTER[0] + Math.sin(angle) * radius,
    KINSHASA_CENTER[1] + Math.cos(angle) * radius,
  ];
}

export const CeoBloombergMap: React.FC<CeoBloombergMapProps> = ({
  metrics,
  tauxRate,
  empireTotalFC,
  empireTotalUSD,
  hourlyCurve24h,
  liveFeed,
  onInspectPos,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const rankedMetrics = useMemo(() => {
    return [...metrics].sort((a, b) => b.caJourFC - a.caJourFC);
  }, [metrics]);

  const total7dDailyAvgFC = useMemo(
    () => metrics.reduce((sum, m) => sum + m.moyenne7jFC, 0),
    [metrics]
  );

  const monthProjectionFC = useMemo(() => {
    const baseDaily = total7dDailyAvgFC > 0 ? total7dDailyAvgFC : empireTotalFC;
    return Math.round(baseDaily * 30);
  }, [total7dDailyAvgFC, empireTotalFC]);

  const monthProjectionUSD = useMemo(
    () => (tauxRate > 0 ? Math.round((monthProjectionFC / tauxRate) * 100) / 100 : 0),
    [monthProjectionFC, tauxRate]
  );

  const activeFlashSales = useMemo(
    () => metrics.filter((m) => Boolean(m.lastSaleFlash)),
    [metrics]
  );

  // Initialize free OpenStreetMap Leaflet map once
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapInstanceRef.current) return;

    const map = L.map(container, {
      center: KINSHASA_CENTER,
      zoom: 12,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Update Heatmap Circles whenever metrics or live pulses change
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const maxCa = Math.max(1, ...metrics.map((m) => m.caJourFC));
    const bounds: Array<[number, number]> = [];

    metrics.forEach((item, idx) => {
      const coords = resolvePosCoords(item.pos, idx);
      bounds.push(coords);
      const isPulsing = Boolean(item.lastSaleFlash);
      const isAboveAvg = item.moyenne7jFC > 0 && item.caJourFC > item.moyenne7jFC;
      const isUnder50Pct = item.moyenne7jFC > 0 && item.caJourFC < item.moyenne7jFC * 0.5;

      const strokeColor = isPulsing
        ? '#FACC15'
        : isAboveAvg
          ? '#22C55E'
          : isUnder50Pct
            ? '#EF4444'
            : '#D4AF37';

      const fillColor = isPulsing
        ? '#D4AF37'
        : isAboveAvg
          ? '#16A34A'
          : isUnder50Pct
            ? '#DC2626'
            : '#0A0A0A';

      const radiusPx = 12 + Math.round((item.caJourFC / maxCa) * 20);

      // Outer halo when pulsing (2s flash) or high performance
      L.circleMarker(coords, {
        radius: isPulsing ? radiusPx + 12 : radiusPx + 4,
        color: strokeColor,
        weight: isPulsing ? 3 : 1.5,
        opacity: isPulsing ? 0.95 : 0.45,
        fillColor: isPulsing ? '#D4AF37' : fillColor,
        fillOpacity: isPulsing ? 0.42 : 0.16,
        className: isPulsing ? 'jlk-heatmap-pulse' : undefined,
      }).addTo(group);

      const core = L.circleMarker(coords, {
        radius: radiusPx,
        color: strokeColor,
        weight: isPulsing ? 3 : 2.5,
        opacity: 1,
        fillColor,
        fillOpacity: isAboveAvg || isUnder50Pct ? 0.68 : 0.88,
        className: isPulsing ? 'jlk-heatmap-pulse' : undefined,
      });

      const statusText = isAboveAvg
        ? 'Au-dessus moyenne 7j'
        : isUnder50Pct
          ? 'Alerte < 50% moyenne 7j'
          : 'Régime nominal';

      const popupHtml = `
        <div class="text-xs font-sans text-[#0A0A0A] min-w-[190px]">
          <div class="font-bold text-sm">${item.pos.nom}</div>
          <div class="text-[11px] opacity-75 mb-1">${item.pos.reference}</div>
          <div><strong>CA Jour :</strong> ${formatCurrencyFC(item.caJourFC)}</div>
          <div><strong>Équiv. USD :</strong> ${formatCurrencyUSD(item.caJourUSD)}</div>
          <div><strong>Moyenne 7j :</strong> ${formatCurrencyFC(item.moyenne7jFC)}</div>
          <div class="mt-1 font-semibold">${statusText}</div>
        </div>
      `;
      core.bindPopup(popupHtml);
      core.on('click', () => {
        // Tooltip opens automatically; user can also inspect from panel
      });
      core.addTo(group);

      if (item.lastSaleFlash) {
        const badgeIcon = L.divIcon({
          className: 'jlk-map-flash-badge',
          html: `<div class="rounded-full bg-[#D4AF37] text-[#0A0A0A] px-2.5 py-0.5 text-[11px] font-mono font-extrabold shadow-lg whitespace-nowrap border border-[#0A0A0A]">+${formatCurrencyFC(
            item.lastSaleFlash.amountFC
          )}</div>`,
          iconSize: [120, 24],
          iconAnchor: [60, 28],
        });
        L.marker(coords, {icon: badgeIcon, interactive: false}).addTo(group);
      }
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 13, {animate: false});
    } else if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds).pad(0.25), {animate: false, maxZoom: 14});
    }
  }, [metrics]);

  // 24h Curve SVG Coordinates
  const curveGeometry = useMemo(() => {
    const pts = hourlyCurve24h.length === 24 ? hourlyCurve24h : [];
    const maxVal = Math.max(1, ...pts.map((p) => p.totalFC));
    const width = 480;
    const height = 110;
    const padX = 10;
    const padY = 12;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;

    const coords = pts.map((p, idx) => {
      const x = padX + (idx / Math.max(1, pts.length - 1)) * innerW;
      const y = padY + innerH - (p.totalFC / maxVal) * innerH;
      return {x, y, hour: p.hour, totalFC: p.totalFC};
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      coords.length > 0
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padY + innerH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padY + innerH).toFixed(1)} Z`
        : '';

    return {coords, linePath, areaPath, maxVal, width, height};
  }, [hourlyCurve24h]);

  return (
    <section className="jlk-card-accent rounded-2xl p-4 sm:p-6 space-y-5">
      {/* Bloomberg Top Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D4AF37]/20 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/15 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5 text-[#D4AF37]" />
          </div>
          <div>
            <h2 className="font-display text-xl text-[#D4AF37]">
              Heatmap CEO Kinshasa — Bloomberg Noir &amp; Or
            </h2>
            <p className="text-xs text-[#FAF7F2]/65">
              Carte OpenStreetMap temps réel (0 $ API) · Vert &gt; moyenne 7j · Rouge &lt; 50% ·
              Clignotement Or à chaque vente live
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="rounded-xl border border-[#D4AF37]/30 bg-black/70 px-3.5 py-2 text-right">
            <p className="text-[10px] uppercase tracking-wider text-[#FAF7F2]/60">
              CA Empire Jour
            </p>
            <p className="font-mono text-sm font-bold text-[#D4AF37] tabular-nums">
              {formatCurrencyFC(empireTotalFC)}
            </p>
            <p className="font-mono text-[11px] text-[#FAF7F2]/75 tabular-nums">
              ≈ {formatCurrencyUSD(empireTotalUSD)}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-3.5 py-2 text-right">
            <p className="text-[10px] uppercase tracking-wider text-emerald-300/80">
              Projection Fin de Mois (Moy. 7j × 30)
            </p>
            <p className="font-mono text-sm font-bold text-emerald-300 tabular-nums">
              {formatCurrencyFC(monthProjectionFC)}
            </p>
            <p className="font-mono text-[11px] text-emerald-200/80 tabular-nums">
              ≈ {formatCurrencyUSD(monthProjectionUSD)}
            </p>
          </div>
        </div>
      </div>

      {/* Live Pulse Banner when a POS just sold */}
      {activeFlashSales.length > 0 && (
        <div className="jlk-heatmap-pulse rounded-xl border border-[#D4AF37] bg-[#D4AF37]/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          {activeFlashSales.map((m) => (
            <div key={m.pos.posId} className="flex items-center gap-2 text-xs font-bold text-[#D4AF37]">
              <BellRing className="w-4 h-4 shrink-0" />
              <span>
                {m.pos.nom} vient de vendre +{formatCurrencyFC(m.lastSaleFlash?.amountFC || 0)} (
                {m.lastSaleFlash?.label}) à {m.lastSaleFlash?.heureKinshasa}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Map + Bloomberg Ranking & 24h Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Leaflet OpenStreetMap Heatmap */}
        <div className="lg:col-span-7 space-y-3">
          <div className="relative rounded-2xl overflow-hidden border border-[#D4AF37]/35 bg-[#0A0A0A]">
            <div ref={mapContainerRef} className="jlk-leaflet-dark" />
            <div className="px-3 py-2 bg-[#0A0A0A]/95 border-t border-[#D4AF37]/20 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  <span>&gt; Moyenne 7j</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#D4AF37]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D4AF37] inline-block" />
                  <span>Nominal / Pulse Vente</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-red-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />
                  <span>&lt; 50% Moyenne 7j</span>
                </span>
              </div>
              <span className="text-[#FAF7F2]/55">Kinshasa, RDC · Leaflet + OSM</span>
            </div>
          </div>

          {/* 24h Hourly Curve */}
          <div className="rounded-2xl border border-[#D4AF37]/25 bg-black/60 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#D4AF37]">
                <TrendingUp className="w-4 h-4" />
                <span>Courbe Horaire CA Empire (24h Kinshasa)</span>
              </div>
              <span className="text-[11px] font-mono text-[#FAF7F2]/60 tabular-nums">
                Pic : {formatCurrencyFC(curveGeometry.maxVal)}
              </span>
            </div>
            <svg
              viewBox={`0 0 ${curveGeometry.width} ${curveGeometry.height}`}
              className="w-full h-28 overflow-visible"
              role="img"
              aria-label="Courbe horaire chiffre d'affaires 24h"
            >
              <defs>
                <linearGradient id="jlkGoldArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#D4AF37" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#D4AF37" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {curveGeometry.areaPath && (
                <path d={curveGeometry.areaPath} fill="url(#jlkGoldArea)" />
              )}
              {curveGeometry.linePath && (
                <path
                  d={curveGeometry.linePath}
                  fill="none"
                  stroke="#D4AF37"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {curveGeometry.coords.map((pt) =>
                pt.totalFC > 0 ? (
                  <circle key={pt.hour} cx={pt.x} cy={pt.y} r="3" fill="#FAF7F2" stroke="#D4AF37" />
                ) : null
              )}
            </svg>
            <div className="flex items-center justify-between text-[10px] font-mono text-[#FAF7F2]/50">
              <span>00h</span>
              <span>06h</span>
              <span>12h</span>
              <span>18h</span>
              <span>23h</span>
            </div>
          </div>
        </div>

        {/* Right: Classement POS Jour + Live Push Feed */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl border border-[#D4AF37]/30 bg-black/65 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                <Crown className="w-4 h-4" />
                <span>Classement POS Jour</span>
              </div>
              <span className="text-[11px] font-mono text-[#FAF7F2]/60">
                {rankedMetrics.length} POS
              </span>
            </div>

            {rankedMetrics.length === 0 ? (
              <p className="text-xs text-[#FAF7F2]/60 py-6 text-center">
                Aucun Point de Vente actif.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {rankedMetrics.map((m, idx) => {
                  const isPulsing = Boolean(m.lastSaleFlash);
                  const isAboveAvg = m.moyenne7jFC > 0 && m.caJourFC >= m.moyenne7jFC;
                  const isLow = m.moyenne7jFC > 0 && m.caJourFC < m.moyenne7jFC * 0.5;
                  const mapsUrl =
                    m.pos.googleMapsUrl ||
                    (typeof m.pos.lat === 'number' && typeof m.pos.lng === 'number'
                      ? `https://www.google.com/maps?q=${m.pos.lat},${m.pos.lng}`
                      : `https://www.google.com/maps?q=${resolvePosCoords(m.pos, idx).join(',')}`);
                  return (
                    <div
                      key={m.pos.posId}
                      className={`rounded-xl border p-3 transition-all ${
                        isPulsing
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15 jlk-heatmap-pulse'
                          : isAboveAvg
                            ? 'border-emerald-500/40 bg-emerald-950/20'
                            : isLow
                              ? 'border-red-500/45 bg-red-950/25'
                              : 'border-white/10 bg-black/50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-bold text-[#D4AF37]">
                              #{idx + 1}
                            </span>
                            <p className="text-xs font-semibold text-[#FAF7F2] truncate">
                              {m.pos.nom}
                            </p>
                          </div>
                          <p className="text-[10px] font-mono text-[#FAF7F2]/55 truncate">
                            {m.pos.reference} · Moy 7j: {formatCurrencyFC(m.moyenne7jFC)}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-xs font-bold text-[#D4AF37] tabular-nums">
                            {formatCurrencyFC(m.caJourFC)}
                          </p>
                          <p className="font-mono text-[10px] text-[#FAF7F2]/65 tabular-nums">
                            {m.ventesCount} vente{m.ventesCount > 1 ? 's' : ''}
                          </p>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
                        >
                          <MapPin className="w-3 h-3" />
                          <span>Google Maps</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onInspectPos(m.pos.posId)}
                          className="text-[#D4AF37] hover:underline font-semibold cursor-pointer"
                        >
                          Superviser →
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Live Notifications Feed */}
          <div className="rounded-2xl border border-[#D4AF37]/25 bg-black/65 p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#FAF7F2]/85 flex items-center gap-2">
                <BellRing className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Flux Temps Réel Empire</span>
              </span>
              <span className="text-[10px] font-mono text-emerald-300">SSE LIVE</span>
            </div>
            {liveFeed.length === 0 ? (
              <p className="text-[11px] text-[#FAF7F2]/55 py-3">
                En attente d’événements en direct (ventes, alertes IA, SMS, pointages)...
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {liveFeed.map((ev) => (
                  <div
                    key={ev.id}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                      ev.kind === 'FRAUD'
                        ? 'border-red-500/45 bg-red-950/40 text-red-200'
                        : ev.kind === 'SMS'
                          ? 'border-amber-500/45 bg-amber-950/30 text-amber-200'
                          : 'border-[#D4AF37]/30 bg-[#D4AF37]/10 text-[#FAF7F2]/90'
                    }`}
                  >
                    {ev.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

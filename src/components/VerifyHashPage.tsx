import React, {useEffect, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {JLK_BRAND, VerifyHashResponse} from '../types/jlk';
import {usePermanentLogoEsthetique} from '../hooks/usePermanentImage';
import {verifyPublicHashClient} from '../utils/clientInnovations';
import {formatCurrencyFC, formatCurrencyUSD} from '../utils/kinshasaTime';
import {generateFiscalReportPdf} from '../utils/pdfFiscalReport';

interface VerifyHashPageProps {
  hashGlobal: string;
}

export const VerifyHashPage: React.FC<VerifyHashPageProps> = ({hashGlobal}) => {
  const permanentLogo = usePermanentLogoEsthetique();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VerifyHashResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setLoading(true);
    setErrorMsg(null);
    const localMatch = verifyPublicHashClient(hashGlobal);
    if (localMatch) {
      setResult(localMatch);
    } else {
      setResult({
        found: false,
        verified: false,
        kind: 'UNKNOWN',
        hash: hashGlobal,
        badgeLabel: 'ALERTE INTÉGRITÉ — EMPREINTE NON RECONNUE',
      });
    }
    setLoading(false);
  }, [hashGlobal]);

  const handleDownloadFiscalPdf = async () => {
    if (!result?.rapportFiscal) return;
    setDownloading(true);
    try {
      await generateFiscalReportPdf(result.rapportFiscal);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-[#FAF7F2] flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-2xl jlk-card-accent rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-[#D4AF37]/25 pb-4">
          <div className="flex items-center gap-3">
            <img
              src={permanentLogo}
              alt="JLK Services"
              className="w-12 h-12 rounded-full border border-[#D4AF37] object-cover"
            />
            <div>
              <h1 className="font-display text-2xl text-[#D4AF37]">
                Vérification Cryptographique JLK Empire
              </h1>
              <p className="text-xs text-[#FAF7F2]/65">
                Registre Anti-Altération SHA-256 · {JLK_BRAND.city}
              </p>
            </div>
          </div>

          <a
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/40 px-3 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/15"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Accueil</span>
          </a>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/60 p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-[#FAF7F2]/55 mb-1">
            Empreinte SHA-256 Soumise
          </p>
          <p className="font-mono text-xs text-[#D4AF37] break-all">{hashGlobal}</p>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-[#FAF7F2]/70">
            Recalcul et vérification mathématique SHA-256 en cours...
          </div>
        ) : errorMsg ? (
          <div className="rounded-2xl border border-red-500/50 bg-red-950/40 p-5 text-xs text-red-200 flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : result?.found && result.verified ? (
          <div className="space-y-5">
            <div className="rounded-2xl border border-emerald-500/50 bg-emerald-950/35 p-5 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-emerald-300">{result.badgeLabel}</p>
                <p className="text-xs text-emerald-100/85">
                  Document certifié inviolable — L’empreinte SHA-256 enregistrée correspond
                  exactement aux transactions et écritures de JLK Services Kinshasa.
                </p>
              </div>
            </div>

            {result.kind === 'RAPPORT_FISCAL' && result.rapportFiscal && (
              <div className="rounded-2xl border border-[#D4AF37]/30 bg-black/70 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-[#D4AF37] font-semibold uppercase">
                      Rapport Fiscal Mensuel Certifié
                    </p>
                    <h2 className="font-display text-xl text-[#FAF7F2]">
                      {result.rapportFiscal.posNom} ({result.rapportFiscal.mois})
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={downloading}
                    onClick={() => void handleDownloadFiscalPdf()}
                    className="jlk-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{downloading ? 'PDF...' : 'Télécharger Rapport Fiscal'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl border border-white/10 bg-black/50 p-3">
                    <p className="text-[#FAF7F2]/55">CA Total</p>
                    <p className="font-mono font-bold text-[#D4AF37] tabular-nums mt-1">
                      {formatCurrencyFC(result.rapportFiscal.totalVentesFC)}
                    </p>
                    <p className="font-mono text-[11px] text-[#FAF7F2]/70 tabular-nums">
                      ≈ {formatCurrencyUSD(result.rapportFiscal.totalVentesUSD)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/50 p-3">
                    <p className="text-[#FAF7F2]/55">Dépenses</p>
                    <p className="font-mono font-bold text-amber-300 tabular-nums mt-1">
                      {formatCurrencyFC(result.rapportFiscal.totalDepensesFC)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/50 p-3">
                    <p className="text-[#FAF7F2]/55">Résultat Net</p>
                    <p className="font-mono font-bold text-emerald-300 tabular-nums mt-1">
                      {formatCurrencyFC(result.rapportFiscal.netFC)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-black/50 p-3">
                    <p className="text-[#FAF7F2]/55">Factures Chaînées</p>
                    <p className="font-mono font-bold text-[#FAF7F2] tabular-nums mt-1">
                      {result.rapportFiscal.nombreFactures}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {result.kind === 'FACTURE_VENTE' && result.facture && (
              <div className="rounded-2xl border border-[#D4AF37]/30 bg-black/70 p-5 space-y-3 text-xs">
                <div className="flex items-center gap-2 text-[#D4AF37] font-bold">
                  <FileCheck2 className="w-4 h-4" />
                  <span>Facture Authentifiée : {result.facture.numero}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <span className="text-[#FAF7F2]/55">Point de Vente : </span>
                    <strong className="text-[#FAF7F2]">
                      {result.posNom} ({result.posReference})
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#FAF7F2]/55">Date Kinshasa : </span>
                    <strong className="text-[#FAF7F2]">{result.dateAffichee}</strong>
                  </div>
                  <div>
                    <span className="text-[#FAF7F2]/55">Prestation / Article : </span>
                    <strong className="text-[#FAF7F2]">{result.facture.articleNom}</strong>
                  </div>
                  <div>
                    <span className="text-[#FAF7F2]/55">Montant Exact : </span>
                    <strong className="font-mono text-[#D4AF37] tabular-nums">
                      {formatCurrencyFC(result.montantFC ?? result.facture.montantTotal)}
                    </strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[#FAF7F2]/55">Index Chaîne Jour : </span>
                    <strong className="font-mono text-[#FAF7F2]">
                      #{result.chainIndex || 1} (Précédent: {(result.previousHash || '').slice(0, 18)}...)
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-red-500/60 bg-red-950/45 p-5 flex items-start gap-3">
            <ShieldAlert className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-red-300">
                {result?.badgeLabel || 'ALERTE INTÉGRITÉ — EMPREINTE NON RECONNUE'}
              </p>
              <p className="text-xs text-red-100/85">
                Ce hash SHA-256 est introuvable ou ne correspond pas au recalcul mathématique de la
                chaîne JLK Services. Contactez la Direction Générale : {JLK_BRAND.phones[0]} /{' '}
                {JLK_BRAND.phones[1]}.
              </p>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-[#D4AF37]/15 flex items-center justify-between text-[11px] text-[#FAF7F2]/55">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>JLK Services · {JLK_BRAND.slogan}</span>
          </span>
          <span>{JLK_BRAND.phones[1]}</span>
        </div>
      </div>
    </div>
  );
};

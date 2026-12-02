import React, {useEffect, useMemo, useRef, useState} from 'react';
import QRCode from 'qrcode';
import {Download, Printer, Receipt, X} from 'lucide-react';
import {
  Facture,
  JLK_BRAND,
  PointDeVente,
  UNIFIED_ACTIVITY_LABEL,
} from '../types/jlk';
import {formatCurrencyFC, formatCurrencyUSD} from '../utils/kinshasaTime';
import {generateInvoicePdf, resolveInvoiceView} from '../utils/pdfInvoice';

export type PrintFormatMode = 'a5' | '80mm' | '58mm';

interface InvoicePreviewModalProps {
  facture: Facture | null;
  pos: PointDeVente;
  onClose: () => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildInvoicePrintHtml(
  facture: Facture,
  pos: PointDeVente,
  mode: PrintFormatMode,
  qrDataUrl: string | null
): string {
  const view = resolveInvoiceView(facture);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const logoEsth = `${origin}${JLK_BRAND.logos.esthetique}`;
  const logoHab = `${origin}${JLK_BRAND.logos.habillement}`;

  const isThermal = mode === '80mm' || mode === '58mm';
  const bodyClass =
    mode === 'a5' ? 'facture-a5' : mode === '80mm' ? 'ticket-80mm' : 'ticket-58mm';

  const pageCss =
    mode === 'a5'
      ? `@page { size: A5 portrait; margin: 4mm; }`
      : mode === '80mm'
        ? `@page { size: 80mm auto; margin: 0; }`
        : `@page { size: 58mm auto; margin: 0; }`;

  const variantLine = [facture.marque, facture.taille, facture.couleur]
    .filter(Boolean)
    .join(' · ');
  const consLine =
    facture.consommablesUtilises && facture.consommablesUtilises.length > 0
      ? facture.consommablesUtilises.map((c) => `${c.quantite}x ${c.nom}`).join(', ')
      : '';

  const watermarkTileSvg = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><text x="60" y="65" fill="rgba(5,5,5,0.05)" font-family="Inter, sans-serif" font-size="22" font-weight="300" text-anchor="middle" transform="rotate(-45 60 60)">JLK</text></svg>`
  );

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(view.numero)}</title>
<style>
  ${pageCss}
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: ${isThermal ? '#FFFFFF' : '#F5F3EF'};
    color: #050505;
    font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .facture-a5 {
    position: relative;
    width: 140mm;
    margin: 0 auto;
    padding: 4mm;
    font-size: 9.5pt;
    line-height: 1.35;
    background-color: #F5F3EF;
    background-image: url("data:image/svg+xml,${watermarkTileSvg}");
    background-repeat: repeat;
  }
  .ticket-80mm {
    position: relative;
    width: 72mm;
    margin: 0 auto;
    padding: 2mm;
    font-family: 'Inter', sans-serif;
    font-size: 8pt;
    line-height: 1.25;
    background-color: #FFFFFF;
    background-image: url("data:image/svg+xml,${watermarkTileSvg}");
    background-repeat: repeat;
  }
  .ticket-58mm {
    position: relative;
    width: 48mm;
    margin: 0 auto;
    padding: 1.5mm;
    font-family: 'Inter', sans-serif;
    font-size: 8pt;
    line-height: 1.2;
    background-color: #FFFFFF;
    background-image: url("data:image/svg+xml,${watermarkTileSvg}");
    background-repeat: repeat;
  }
  .header-dark {
    background: #050505;
    color: #F5F3EF;
    padding: ${isThermal ? '6px 6px' : '12px 14px'};
    border-radius: ${isThermal ? '4px' : '8px'};
    text-align: center;
    border-bottom: 1.5px solid #D4AF37;
  }
  .logos-row {
    display: flex;
    align-items: center;
    justify-content: ${isThermal ? 'center' : 'space-between'};
    gap: 8px;
    margin-bottom: 6px;
  }
  .logo-img {
    width: ${mode === '58mm' ? '26px' : isThermal ? '32px' : '46px'};
    height: ${mode === '58mm' ? '26px' : isThermal ? '32px' : '46px'};
    border-radius: 9999px;
    border: 1px solid #D4AF37;
    object-fit: cover;
    background: #050505;
  }
  .brand-title {
    font-family: ${isThermal ? "'Inter', sans-serif" : "'Editorial New', 'Canela', 'Cormorant Garamond', Georgia, serif"};
    font-size: ${isThermal ? '8pt' : '17pt'};
    font-weight: ${isThermal ? '700' : '200'};
    color: #D4AF37;
    margin: 0;
    letter-spacing: 0.05em;
  }
  .brand-sub {
    font-family: 'Inter', sans-serif;
    font-size: ${isThermal ? '8pt' : '7.5pt'};
    color: #F5F3EF;
    margin: 2px 0 0;
    font-weight: 600;
  }
  .pos-meta {
    font-family: 'Inter', sans-serif;
    font-size: ${isThermal ? '8pt' : '7.5pt'};
    color: #D6D0C4;
    margin: 3px 0 0;
  }
  .double-gold {
    border-top: 0.5px solid #D4AF37;
    border-bottom: 0.5px solid #D4AF37;
    height: 3px;
    margin: 6px 0;
  }
  .meta-box {
    display: flex;
    flex-direction: column;
    gap: 4px;
    background: rgba(245, 243, 239, 0.92);
    border: 1px solid #D4AF37;
    border-radius: 6px;
    padding: ${isThermal ? '6px' : '9px 11px'};
    margin-bottom: 8px;
  }
  .meta-label {
    font-family: 'Inter', sans-serif;
    font-size: ${isThermal ? '8pt' : '7.5pt'};
    font-weight: 700;
    color: #050505;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .meta-num {
    font-family: ${isThermal ? "'Inter', sans-serif" : "'SF Mono', 'JetBrains Mono', ui-monospace, monospace"};
    font-size: ${isThermal ? '8pt' : '10pt'};
    font-weight: 700;
    color: #050505;
    word-break: break-all;
    overflow-wrap: anywhere;
  }
  .meta-line {
    font-family: 'Inter', sans-serif;
    font-size: ${isThermal ? '8pt' : '8.8pt'};
    color: #050505;
  }
  table.items {
    width: 100%;
    border-collapse: collapse;
    margin: 6px 0 8px;
  }
  table.items th {
    background: #050505;
    color: #D4AF37;
    font-family: 'Inter', sans-serif;
    font-size: ${isThermal ? '8pt' : '7.5pt'};
    text-align: left;
    padding: ${isThermal ? '4px 3px' : '6px 7px'};
    border-bottom: 1px solid #D4AF37;
  }
  table.items th.num, table.items td.num {
    text-align: right;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  table.items td {
    padding: ${isThermal ? '5px 3px' : '7px'};
    border-bottom: 0.5px solid rgba(212, 175, 55, 0.45);
    vertical-align: top;
    font-family: 'Inter', sans-serif;
    font-size: ${isThermal ? '8pt' : '8.8pt'};
  }
  .sub-detail {
    font-size: ${isThermal ? '8pt' : '7.5pt'};
    color: #444;
    margin-top: 2px;
  }
  .totals-card {
    background: #050505;
    color: #F5F3EF;
    border: 1px solid #D4AF37;
    border-radius: 6px;
    padding: ${isThermal ? '6px 7px' : '10px 12px'};
    margin-bottom: 8px;
  }
  .tot-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 6px;
    margin: 2px 0;
    font-family: ${isThermal ? "'Inter', sans-serif" : "'SF Mono', 'JetBrains Mono', ui-monospace, monospace"};
    font-variant-numeric: tabular-nums;
  }
  .tot-main {
    font-size: ${isThermal ? '8pt' : '12.5pt'};
    font-weight: 700;
    color: #D4AF37;
  }
  .tot-sub {
    font-size: ${isThermal ? '8pt' : '8.5pt'};
    color: #E6E0D4;
  }
  .tot-change {
    font-size: ${isThermal ? '8pt' : '9pt'};
    font-weight: 700;
    color: #86EFAC;
  }
  .qr-wrap {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    border-top: 0.5px dashed #D4AF37;
    padding-top: 6px;
    margin-top: 6px;
  }
  .qr-img {
    width: ${mode === '58mm' ? '44px' : isThermal ? '52px' : '64px'};
    height: ${mode === '58mm' ? '44px' : isThermal ? '52px' : '64px'};
    border: 1px solid #D4AF37;
    padding: 2px;
    background: #FFF;
  }
  .footer-thanks {
    text-align: center;
    font-family: 'Inter', sans-serif;
    font-size: ${isThermal ? '8pt' : '8pt'};
    margin-top: 6px;
  }
  .slogan {
    font-style: italic;
    color: #050505;
    border-bottom: 0.5px solid #D4AF37;
    display: inline-block;
    padding-bottom: 1px;
    font-weight: 500;
    margin: 2px 0;
  }
</style>
</head>
<body>
  <div class="${bodyClass}">
    <div class="header-dark">
      <div class="logos-row">
        <img src="${logoEsth}" alt="JLK Esthétique" class="logo-img" />
        <div>
          <h1 class="brand-title">JLK SERVICES</h1>
          <p class="brand-sub">${
            view.isService
              ? 'JLK ESTHÉTIQUE — COIFFURE HOMME & ENFANT'
              : 'JLK HABILLEMENT — MODE & PRESTIGE'
          }</p>
        </div>
        <img src="${logoHab}" alt="JLK Habillement" class="logo-img" />
      </div>
      <p class="pos-meta"><strong>${escapeHtml(pos.nom)}</strong> (${escapeHtml(pos.reference)})</p>
      <p class="pos-meta">${escapeHtml(pos.adresse)}</p>
      <p class="pos-meta">Tél : +243 897 094 806 / +243 972 425 604</p>
    </div>

    <div class="double-gold"></div>

    <div class="meta-box">
      <div>
        <div class="meta-label">N° FACTURE</div>
        <div class="meta-num">${escapeHtml(view.numero)}</div>
      </div>
      <div class="meta-line"><strong>DATE & HEURE KINSHASA :</strong> ${escapeHtml(view.dateAffichee)}</div>
      <div class="meta-line"><strong>CLIENT :</strong> ${escapeHtml(facture.clientNom || 'Client Comptoir')}</div>
      <div class="meta-line" style="font-size:${isThermal ? '8pt' : '7pt'};color:#555;">${escapeHtml(UNIFIED_ACTIVITY_LABEL)}</div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th>DÉSIGNATION</th>
          <th class="num">QTÉ</th>
          <th class="num">TARIF</th>
          <th class="num">MONTANT</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <strong>${escapeHtml(facture.articleNom)}</strong>
            ${variantLine ? `<div class="sub-detail">${escapeHtml(variantLine)}</div>` : ''}
            ${facture.variantSku ? `<div class="sub-detail">SKU : ${escapeHtml(facture.variantSku)}</div>` : ''}
            ${consLine ? `<div class="sub-detail">Charges : ${escapeHtml(consLine)}</div>` : ''}
          </td>
          <td class="num">${escapeHtml(String(facture.quantite))}</td>
          <td class="num">${escapeHtml(view.tarifDisplayText)}</td>
          <td class="num"><strong>${escapeHtml(formatCurrencyFC(view.totalFC))}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals-card">
      <div class="tot-row">
        <span>TOTAL À PAYER</span>
        <span class="tot-main">${escapeHtml(formatCurrencyFC(view.totalFC))}</span>
      </div>
      ${
        view.totalUSD != null
          ? `<div class="tot-row tot-sub">
              <span>Équivalent USD${view.tauxUtilise ? ` (1 USD = ${escapeHtml(formatCurrencyFC(view.tauxUtilise))})` : ''}</span>
              <span>${escapeHtml(formatCurrencyUSD(view.totalUSD))}</span>
            </div>`
          : ''
      }
      <div class="tot-row tot-sub">
        <span>Montant Payé (${escapeHtml(view.deviseSaisie)})</span>
        <span><strong>${escapeHtml(view.mainReceivedText)}</strong> (${escapeHtml(formatCurrencyFC(view.montantPayeFC))})</span>
      </div>
      <div class="tot-row tot-change">
        <span>Monnaie Rendue</span>
        <span>${
          view.monnaieRendueFC > 0
            ? `${escapeHtml(formatCurrencyFC(view.monnaieRendueFC))} (${escapeHtml(formatCurrencyUSD(view.monnaieRendueUSD))})`
            : '0 FC'
        }</span>
      </div>
    </div>

    <div class="qr-wrap">
      <div style="font-size:${isThermal ? '8pt' : '7.5pt'};color:#050505;">
        <div><strong>Facture Certifiée JLK Empire</strong></div>
        <div><strong>Certificat SHA-256 :</strong> ${escapeHtml(
          facture.hash ? `${facture.hash.slice(0, 10)}...` : 'En attente sync'
        )}</div>
        <div>WhatsApp Direction : +243 972 425 604</div>
        <div>Tél POS : ${escapeHtml(pos.telephone)}</div>
      </div>
      ${qrDataUrl ? `<img src="${qrDataUrl}" alt="QR Facture" class="qr-img" />` : ''}
    </div>

    <div class="footer-thanks">
      <div><strong>Merci de votre confiance chez JLK Services !</strong></div>
      <div class="slogan">${escapeHtml(JLK_BRAND.slogan)}</div>
      <div style="font-size:${isThermal ? '8pt' : '7pt'};color:#444;">Tel +243 897 094 806 · WhatsApp +243 972 425 604</div>
    </div>
  </div>
</body>
</html>`;
}

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  facture,
  pos,
  onClose,
}) => {
  const [formatMode, setFormatMode] = useState<PrintFormatMode>('80mm');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pendingPrint, setPendingPrint] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const view = useMemo(() => (facture ? resolveInvoiceView(facture) : null), [facture]);

  useEffect(() => {
    if (!facture || !view) return;
    let active = true;
    const qrPayload = facture.hash
      ? `${JLK_BRAND.hostingUrl}/verify/${facture.hash}`
      : `${view.numero} | ${pos.reference} | ${view.totalFC} FC | ${view.dateAffichee}`;
    QRCode.toDataURL(qrPayload, {width: 180, margin: 1})
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [facture, view, pos.reference]);

  const html = useMemo(() => {
    if (!facture) return '';
    return buildInvoicePrintHtml(facture, pos, formatMode, qrDataUrl);
  }, [facture, pos, formatMode, qrDataUrl]);

  const triggerIframePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    } else {
      window.print();
    }
  };

  const handlePrintMode = (targetMode: PrintFormatMode) => {
    if (targetMode === formatMode) {
      triggerIframePrint();
    } else {
      setPendingPrint(true);
      setFormatMode(targetMode);
    }
  };

  const handleDownloadPdfA5 = async () => {
    if (!facture) return;
    setDownloadingPdf(true);
    try {
      await generateInvoicePdf(facture, pos);
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (!facture || !view) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Aperçu avant impression Facture JLK"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#050505]/95 p-3 sm:p-5"
    >
      <div className="jlk-card w-full max-w-4xl rounded-2xl border border-[#D4AF37]/45 overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#D4AF37]/25 bg-[#050505]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full border border-[#D4AF37]/60 bg-[#D4AF37]/10 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-lg text-[#D4AF37]">
                Aperçu Facture avant Impression
              </h3>
              <p className="text-xs font-mono text-[#FAF7F2]/80 break-all">
                {view.numero} · Kinshasa {view.dateAffichee}
                {facture.hash ? ` · Certificat SHA-256 : ${facture.hash.slice(0, 10)}...` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer aperçu facture"
            className="p-2 rounded-lg text-[#FAF7F2]/70 hover:text-[#FAF7F2] hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Format Selector & Print Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 bg-[#050505] border-b border-[#D4AF37]/20">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {id: 'a5', label: 'Aperçu A5 (148mm)'},
                {id: '80mm', label: 'Ticket 80mm TP1100'},
                {id: '58mm', label: 'Ticket 58mm'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormatMode(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  formatMode === opt.id
                    ? 'bg-[#D4AF37] text-[#050505]'
                    : 'border border-[#D4AF37]/30 text-[#FAF7F2]/80 hover:border-[#D4AF37]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handlePrintMode('a5')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Imprimer A5</span>
            </button>
            <button
              type="button"
              onClick={() => handlePrintMode('80mm')}
              className="jlk-gold-btn inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Ticket 80mm TP1100</span>
            </button>
            <button
              type="button"
              onClick={() => handlePrintMode('58mm')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/5 px-3 py-1.5 text-xs font-semibold text-[#FAF7F2] hover:bg-white/10 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Ticket 58mm</span>
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdfA5()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/60 bg-[#050505] px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/15 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloadingPdf ? 'PDF...' : 'Télécharger PDF A5'}</span>
            </button>
          </div>
        </div>

        {/* Live Iframe Preview */}
        <div className="flex-1 overflow-auto bg-[#050505] p-4 flex justify-center">
          <iframe
            ref={iframeRef}
            srcDoc={html}
            title={`Aperçu Facture ${view.numero}`}
            onLoad={() => {
              if (pendingPrint) {
                setPendingPrint(false);
                window.setTimeout(() => {
                  triggerIframePrint();
                }, 80);
              }
            }}
            className={`bg-[#F5F3EF] rounded-xl shadow-2xl border border-[#D4AF37]/40 transition-all ${
              formatMode === 'a5'
                ? 'w-full max-w-[620px] h-[720px]'
                : formatMode === '80mm'
                  ? 'w-[340px] h-[640px]'
                  : 'w-[260px] h-[620px]'
            }`}
          />
        </div>
      </div>
    </div>
  );
};

import {jsPDF} from 'jspdf';
import QRCode from 'qrcode';
import {
  Facture,
  JLK_BRAND,
  PointDeVente,
  UNIFIED_ACTIVITY_LABEL,
} from '../types/jlk';
import {
  formatCurrencyFC,
  formatCurrencyUSD,
  getKinshasaDateDDMMYYYY,
  getKinshasaTimeHHMM,
} from './kinshasaTime';

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface ResolvedInvoiceView {
  numero: string;
  dateString: string;
  heureKinshasa: string;
  dateAffichee: string;
  isService: boolean;
  deviseSaisie: 'FC' | 'USD';
  tauxUtilise: number | null;
  totalFC: number;
  totalUSD: number | null;
  montantPayeFC: number;
  montantSaisi: number;
  monnaieRendueFC: number;
  monnaieRendueUSD: number;
  mainReceivedText: string;
  tarifDisplayText: string;
}

export function resolveInvoiceView(facture: Facture): ResolvedInvoiceView {
  const numero = facture.numeroFacture || facture.numero;
  const dateString = facture.dateString || getKinshasaDateDDMMYYYY(facture.createdAtMs);
  const heureKinshasa = facture.heureKinshasa || getKinshasaTimeHHMM(facture.createdAtMs);
  const dateAffichee = facture.dateAffichee || `${dateString} ${heureKinshasa}`;
  const isService = Boolean(facture.isServiceSale || facture.typeVente === 'SALON');
  const deviseSaisie: 'FC' | 'USD' = facture.deviseSaisie === 'USD' ? 'USD' : 'FC';
  const tauxUtilise =
    typeof facture.tauxUtilise === 'number' && facture.tauxUtilise > 0
      ? facture.tauxUtilise
      : null;
  const totalFC =
    typeof facture.montantEquivFC === 'number' && facture.montantEquivFC > 0
      ? facture.montantEquivFC
      : facture.montantTotal;
  const totalUSD =
    typeof facture.montantEquivUSD === 'number' && facture.montantEquivUSD > 0
      ? facture.montantEquivUSD
      : tauxUtilise
        ? Math.round((totalFC / tauxUtilise) * 100) / 100
        : null;
  const montantPayeFC =
    typeof facture.montantPaye === 'number' && facture.montantPaye > 0
      ? facture.montantPaye
      : totalFC;
  const montantSaisi =
    typeof facture.montantSaisi === 'number' && facture.montantSaisi > 0
      ? facture.montantSaisi
      : deviseSaisie === 'USD' && totalUSD != null
        ? totalUSD
        : montantPayeFC;
  const monnaieRendueFC =
    typeof facture.monnaieRendueFC === 'number' && facture.monnaieRendueFC >= 0
      ? facture.monnaieRendueFC
      : Math.max(0, montantPayeFC - totalFC);
  const monnaieRendueUSD =
    typeof facture.monnaieRendueUSD === 'number' && facture.monnaieRendueUSD >= 0
      ? facture.monnaieRendueUSD
      : tauxUtilise && monnaieRendueFC > 0
        ? Math.round((monnaieRendueFC / tauxUtilise) * 100) / 100
        : 0;
  const mainReceivedText =
    deviseSaisie === 'USD' ? formatCurrencyUSD(montantSaisi) : formatCurrencyFC(montantSaisi);
  const tarifDisplayText = isService ? '........................' : formatCurrencyFC(facture.prixUnitaire);

  return {
    numero,
    dateString,
    heureKinshasa,
    dateAffichee,
    isService,
    deviseSaisie,
    tauxUtilise,
    totalFC,
    totalUSD,
    montantPayeFC,
    montantSaisi,
    monnaieRendueFC,
    monnaieRendueUSD,
    mainReceivedText,
    tarifDisplayText,
  };
}

export async function generateInvoicePdf(facture: Facture, pos: PointDeVente): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a5',
  });

  const view = resolveInvoiceView(facture);

  const qrPayload = facture.hash
    ? `${JLK_BRAND.hostingUrl}/verify/${facture.hash}`
    : `${view.numero} | ${pos.reference} | ${view.totalFC} FC | ${view.dateAffichee}`;

  const [logoEsthDataUrl, logoHabDataUrl, qrDataUrl] = await Promise.all([
    loadImageAsDataUrl(JLK_BRAND.logos.esthetique),
    loadImageAsDataUrl(JLK_BRAND.logos.habillement),
    QRCode.toDataURL(qrPayload, {width: 180, margin: 1}).catch(() => null),
  ]);

  // A5 Luxe Paper background (#F5F3EF)
  doc.setFillColor(245, 243, 239);
  doc.rect(0, 0, 148, 210, 'F');

  // Subtle 5% diagonal anti-photocopy watermark "JLK" at 45deg
  doc.setTextColor(227, 224, 217);
  doc.setFont('times', 'normal');
  doc.setFontSize(28);
  for (let y = 55; y <= 195; y += 34) {
    for (let x = 18; x <= 130; x += 38) {
      doc.text('JLK', x, y, {angle: 45, align: 'center'});
    }
  }

  // Header Noir Absolu #050505
  doc.setFillColor(5, 5, 5);
  doc.rect(0, 0, 148, 36, 'F');

  // Fine gold hairlines
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.5);
  doc.line(8, 36, 140, 36);
  doc.setLineWidth(0.2);
  doc.line(8, 37.5, 140, 37.5);

  if (logoEsthDataUrl) {
    doc.addImage(logoEsthDataUrl, 'JPEG', 10, 7, 20, 20);
  }
  if (logoHabDataUrl) {
    doc.addImage(logoHabDataUrl, 'JPEG', 118, 7, 20, 20);
  }

  doc.setTextColor(212, 175, 55);
  doc.setFont('times', 'normal');
  doc.setFontSize(15);
  doc.text('JLK SERVICES', 74, 13, {align: 'center'});

  doc.setTextColor(245, 243, 239);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(
    view.isService ? 'JLK ESTHÉTIQUE — COIFFURE HOMME & ENFANT' : 'JLK HABILLEMENT — MODE & PRESTIGE',
    74,
    18.5,
    {align: 'center'}
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(215, 210, 200);
  doc.text(`${pos.nom} (${pos.reference})`, 74, 23.5, {align: 'center'});
  doc.text(`${pos.adresse}`.slice(0, 56), 74, 28, {align: 'center'});
  doc.text(`Tél : ${JLK_BRAND.phones[0]} / ${JLK_BRAND.phones[1]}`, 74, 32.5, {align: 'center'});

  // Section header
  doc.setTextColor(5, 5, 5);
  doc.setFont('times', 'normal');
  doc.setFontSize(12);
  doc.text('FACTURE OFFICIELLE', 10, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(90, 82, 65);
  doc.text(UNIFIED_ACTIVITY_LABEL.slice(0, 56), 10, 48.5);

  // Metadata Box
  doc.setFillColor(245, 243, 239);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.35);
  doc.roundedRect(10, 51, 102, 24, 2, 2, 'FD');

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(5, 5, 5);
  doc.text(`N° FACTURE : ${view.numero}`, 13, 57, {maxWidth: 96});

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(45, 45, 45);
  doc.text(`DATE & HEURE KINSHASA : ${view.dateAffichee}`, 13, 64.5);

  doc.setFont('helvetica', 'normal');
  doc.text(`CLIENT : ${(facture.clientNom || 'Client Comptoir').slice(0, 36)}`, 13, 70.5);

  if (qrDataUrl) {
    doc.setDrawColor(212, 175, 55);
    doc.rect(115, 51, 23, 23);
    doc.addImage(qrDataUrl, 'PNG', 116, 52, 21, 21);
  }

  // Table Header (#050505 + thin gold border, zero Bordeaux)
  const tableTop = 80;
  doc.setFillColor(5, 5, 5);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.35);
  doc.rect(10, tableTop, 128, 8, 'FD');
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('DÉSIGNATION', 13, tableTop + 5.2);
  doc.text('QTÉ', 78, tableTop + 5.2, {align: 'right'});
  doc.text('TARIF', 105, tableTop + 5.2, {align: 'right'});
  doc.text('MONTANT', 135, tableTop + 5.2, {align: 'right'});

  const hasVariant = Boolean(facture.marque || facture.taille || facture.couleur || facture.variantSku);
  const hasCons = Boolean(facture.consommablesUtilises && facture.consommablesUtilises.length > 0);
  const rowHeight = hasVariant || hasCons ? 22 : 14;
  const rowTop = tableTop + 8;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.2);
  doc.rect(10, rowTop, 128, rowHeight, 'FD');

  doc.setTextColor(5, 5, 5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(facture.articleNom.slice(0, 34), 13, rowTop + 6);

  if (hasVariant) {
    const metaStr = [facture.marque, facture.taille, facture.couleur].filter(Boolean).join(' · ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(80, 75, 70);
    doc.text(metaStr.slice(0, 48), 13, rowTop + 12);
    if (facture.variantSku) {
      doc.setFontSize(6.5);
      doc.text(`SKU : ${facture.variantSku}`, 13, rowTop + 17.5);
    }
  } else if (hasCons && facture.consommablesUtilises) {
    const consTxt = facture.consommablesUtilises
      .map((c) => `${c.quantite}x ${c.nom}`)
      .join(', ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(80, 75, 70);
    doc.text(`Charges : ${consTxt}`.slice(0, 56), 13, rowTop + 13);
  }

  doc.setTextColor(5, 5, 5);
  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.text(String(facture.quantite), 78, rowTop + 6, {align: 'right'});
  doc.text(view.tarifDisplayText, 105, rowTop + 6, {align: 'right'});
  doc.setFont('courier', 'bold');
  doc.text(formatCurrencyFC(view.totalFC), 135, rowTop + 6, {align: 'right'});

  // Bi-Devise Totals Box (#050505 + 0.35mm gold hairline)
  const totalTop = rowTop + rowHeight + 8;
  doc.setFillColor(5, 5, 5);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.35);
  doc.roundedRect(10, totalTop, 128, 36, 2, 2, 'FD');

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('TOTAL À PAYER', 15, totalTop + 7.5);
  doc.setTextColor(212, 175, 55);
  doc.setFont('courier', 'bold');
  doc.setFontSize(12);
  doc.text(formatCurrencyFC(view.totalFC), 133, totalTop + 8, {align: 'right'});

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(225, 220, 210);
  if (view.totalUSD != null) {
    doc.text(
      `Équivalent USD : ${formatCurrencyUSD(view.totalUSD)}${
        view.tauxUtilise ? ` (1 USD = ${formatCurrencyFC(view.tauxUtilise)})` : ''
      }`,
      133,
      totalTop + 14.5,
      {align: 'right'}
    );
  }

  doc.setTextColor(225, 220, 210);
  doc.text(`Montant Payé (${view.deviseSaisie}) :`, 15, totalTop + 22.5);
  doc.setFont('courier', 'bold');
  doc.text(
    `${view.mainReceivedText} (${formatCurrencyFC(view.montantPayeFC)})`,
    133,
    totalTop + 22.5,
    {align: 'right'}
  );

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(160, 230, 180);
  doc.text('Monnaie Rendue :', 15, totalTop + 29.5);
  doc.setFont('courier', 'bold');
  doc.text(
    view.monnaieRendueFC > 0
      ? `${formatCurrencyFC(view.monnaieRendueFC)} (${formatCurrencyUSD(view.monnaieRendueUSD)})`
      : '0 FC',
    133,
    totalTop + 29.5,
    {align: 'right'}
  );

  // Footer
  const footerY = 183;
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.35);
  doc.line(10, footerY, 138, footerY);

  doc.setTextColor(5, 5, 5);
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.text('Merci de votre confiance chez JLK Services !', 74, footerY + 6, {align: 'center'});

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(95, 80, 40);
  doc.text(JLK_BRAND.slogan, 74, footerY + 11, {align: 'center'});

  const certShort = facture.hash ? `${facture.hash.slice(0, 10)}...` : 'HORS-LIGNE (EN ATTENTE)';
  doc.setFont('courier', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(40, 35, 20);
  doc.text(
    `Certificat SHA-256 : ${certShort}  |  Chaîne #${facture.chainIndex || 1}`,
    74,
    footerY + 15.5,
    {align: 'center'}
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(90, 85, 80);
  doc.text(
    `WhatsApp Direction : +243 972 425 604  |  Tél : ${JLK_BRAND.phones[0]}`,
    74,
    footerY + 20,
    {align: 'center'}
  );

  doc.save(`${view.numero}.pdf`);
}

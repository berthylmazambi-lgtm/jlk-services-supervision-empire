import {jsPDF} from 'jspdf';
import QRCode from 'qrcode';
import {JLK_BRAND, PointDeVente, RapportFiscalRecord} from '../types/jlk';
import {formatCurrencyFC, formatCurrencyUSD, getKinshasaDateDDMMYYYY} from './kinshasaTime';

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

export async function generateFiscalReportPdf(
  report: RapportFiscalRecord,
  pos?: PointDeVente
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const verifyUrl = report.qrCodeUrl || `${JLK_BRAND.hostingUrl}/verify/${report.hashGlobal}`;
  const [logoDataUrl, qrDataUrl] = await Promise.all([
    loadImageAsDataUrl(JLK_BRAND.logos.esthetique),
    QRCode.toDataURL(verifyUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'H',
    }).catch(() => null),
  ]);

  // Paper Background #F5F3EF
  doc.setFillColor(245, 243, 239);
  doc.rect(0, 0, 210, 297, 'F');

  // Subtle diagonal watermark
  doc.setTextColor(229, 226, 218);
  doc.setFont('times', 'normal');
  doc.setFontSize(34);
  for (let y = 70; y <= 270; y += 50) {
    for (let x = 25; x <= 185; x += 55) {
      doc.text('JLK EMPIRE', x, y, {angle: 45, align: 'center'});
    }
  }

  // Dark Header #0A0A0A
  doc.setFillColor(10, 10, 10);
  doc.rect(0, 0, 210, 42, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.7);
  doc.line(12, 42, 198, 42);

  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'JPEG', 14, 9, 24, 24);
  }

  doc.setTextColor(212, 175, 55);
  doc.setFont('times', 'normal');
  doc.setFontSize(20);
  doc.text('Rapport Fiscal JLK Empire', 105, 17, {align: 'center'});

  doc.setTextColor(250, 247, 242);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('DOCUMENT CERTIFIÉ INVIOLABLE — CHAÎNE CRYPTOGRAPHIQUE SHA-256', 105, 25, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(214, 208, 196);
  doc.text(
    `${JLK_BRAND.companyName} · ${JLK_BRAND.city} · Tél: ${JLK_BRAND.phones[0]} / ${JLK_BRAND.phones[1]}`,
    105,
    33,
    {align: 'center'}
  );

  // Metadata + QR Section
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.roundedRect(14, 50, 134, 42, 2.5, 2.5, 'FD');

  doc.setTextColor(10, 10, 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`PÉRIODE FISCALE : ${report.mois}`, 19, 59);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Point de Vente : ${report.posNom} (${report.posReference})`, 19, 66);
  if (pos?.adresse) {
    doc.text(`Adresse : ${pos.adresse.slice(0, 60)}`, 19, 72);
  }
  doc.text(
    `Généré le : ${getKinshasaDateDDMMYYYY(report.createdAtMs)} · Mode : ${
      report.autoScheduled ? 'Clôture Automatique 23:59' : 'Clôture Manuelle CEO'
    }`,
    19,
    78
  );

  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(40, 35, 20);
  doc.text(`HASH GLOBAL : ${report.hashGlobal.slice(0, 32)}`, 19, 85);
  doc.text(`              ${report.hashGlobal.slice(32)}`, 19, 89);

  if (qrDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(212, 175, 55);
    doc.roundedRect(154, 50, 42, 42, 2, 2, 'FD');
    doc.addImage(qrDataUrl, 'PNG', 157, 52, 36, 36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6);
    doc.setTextColor(10, 10, 10);
    doc.text('SCANNER POUR VÉRIFIER', 175, 90.5, {align: 'center'});
  }

  // Summary KPI Box
  doc.setFillColor(10, 10, 10);
  doc.setDrawColor(212, 175, 55);
  doc.roundedRect(14, 98, 182, 30, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(212, 175, 55);
  doc.text('CA TOTAL MOIS', 20, 106);
  doc.text('DÉPENSES TOTALES', 72, 106);
  doc.text('RÉSULTAT NET', 124, 106);
  doc.text('FACTURES CHAÎNÉES', 166, 106);

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(250, 247, 242);
  doc.text(formatCurrencyFC(report.totalVentesFC), 20, 114);
  doc.text(formatCurrencyFC(report.totalDepensesFC), 72, 114);
  doc.setTextColor(212, 175, 55);
  doc.text(formatCurrencyFC(report.netFC), 124, 114);
  doc.setTextColor(250, 247, 242);
  doc.text(String(report.nombreFactures), 166, 114);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(210, 205, 195);
  doc.text(`≈ ${formatCurrencyUSD(report.totalVentesUSD)}`, 20, 121);
  doc.text(`≈ ${formatCurrencyUSD(report.totalDepensesUSD)}`, 72, 121);
  doc.text(`≈ ${formatCurrencyUSD(report.netUSD)}`, 124, 121);
  doc.text('SHA-256 Vérifié', 166, 121);

  // Daily Breakdown Table
  let y = 136;
  doc.setFillColor(10, 10, 10);
  doc.rect(14, y, 182, 8, 'F');
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('DATE KINSHASA', 18, y + 5.5);
  doc.text('FACTURES', 68, y + 5.5, {align: 'right'});
  doc.text('CA JOUR (FC)', 110, y + 5.5, {align: 'right'});
  doc.text('DÉPENSES (FC)', 152, y + 5.5, {align: 'right'});
  doc.text('NET JOUR (FC)', 192, y + 5.5, {align: 'right'});
  y += 8;

  const rows = report.dailyBreakdown.slice(0, 22);
  if (rows.length === 0) {
    doc.setFillColor(255, 255, 255);
    doc.rect(14, y, 182, 10, 'FD');
    doc.setTextColor(80, 80, 80);
    doc.setFont('helvetica', 'italic');
    doc.text('Aucune écriture enregistrée pour ce mois.', 105, y + 6.5, {align: 'center'});
    y += 10;
  } else {
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (i % 2 === 0) {
        doc.setFillColor(255, 255, 255);
      } else {
        doc.setFillColor(248, 246, 240);
      }
      doc.setDrawColor(212, 175, 55);
      doc.setLineWidth(0.15);
      doc.rect(14, y, 182, 5.5, 'FD');

      doc.setTextColor(15, 15, 15);
      doc.setFont('courier', 'normal');
      doc.setFontSize(7.5);
      doc.text(r.dateKey, 18, y + 3.9);
      doc.text(String(r.nombreFactures), 68, y + 3.9, {align: 'right'});
      doc.text(formatCurrencyFC(r.ventesFC), 110, y + 3.9, {align: 'right'});
      doc.text(formatCurrencyFC(r.depensesFC), 152, y + 3.9, {align: 'right'});
      doc.setFont('courier', 'bold');
      doc.text(formatCurrencyFC(r.netFC), 192, y + 3.9, {align: 'right'});
      y += 5.5;
    }
  }

  // Certification Seal & CEO Signature Footer
  const sigY = Math.max(y + 10, 252);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.line(14, sigY, 196, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(10, 10, 10);
  doc.text('ATTESTATION D’INTÉGRITÉ : Document certifié inviolable', 14, sigY + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(70, 65, 55);
  doc.text(`Vérification publique en ligne : ${verifyUrl}`, 14, sigY + 13, {maxWidth: 120});
  doc.text(`WhatsApp Direction : ${JLK_BRAND.phones[1]}`, 14, sigY + 19);

  doc.setDrawColor(10, 10, 10);
  doc.rect(142, sigY + 4, 54, 24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Signature Direction / CEO', 169, sigY + 9, {align: 'center'});
  doc.setFont('times', 'italic');
  doc.setFontSize(9);
  doc.text(JLK_BRAND.ceoEmail, 169, sigY + 23, {align: 'center'});

  doc.save(`Rapport-Fiscal-JLK-${report.posReference}-${report.mois}.pdf`);
}

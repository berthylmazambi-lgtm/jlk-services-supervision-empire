import React from 'react';
import {MessageCircle, Phone} from 'lucide-react';
import {WHATSAPP_CEO_NUMBER, WHATSAPP_CEO_WA_DIGITS} from '../types/jlk';

interface CeoQuickContactActionsProps {
  compact?: boolean;
  whatsappText?: string;
  showNumberLabel?: boolean;
  className?: string;
}

export const CeoQuickContactActions: React.FC<CeoQuickContactActionsProps> = ({
  compact = false,
  whatsappText,
  showNumberLabel = true,
  className = '',
}) => {
  const waHref = whatsappText
    ? `https://wa.me/${WHATSAPP_CEO_WA_DIGITS}?text=${encodeURIComponent(whatsappText)}`
    : `https://wa.me/${WHATSAPP_CEO_WA_DIGITS}`;

  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      {showNumberLabel && (
        <span className="text-[11px] font-mono text-[#D4AF37] tabular-nums mr-0.5">
          +243 972 425 604
        </span>
      )}
      <a
        href={`tel:${WHATSAPP_CEO_NUMBER}`}
        title="Appeler Direction JLK (+243 972 425 604)"
        className={`inline-flex items-center gap-1 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 text-[#D4AF37] hover:bg-[#D4AF37]/20 transition-colors font-semibold whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        <Phone className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
        <span>Appeler</span>
      </a>
      <a
        href={waHref}
        target="_blank"
        rel="noopener noreferrer"
        title="Contacter sur WhatsApp (+243 972 425 604)"
        className={`inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 transition-colors font-semibold whitespace-nowrap ${
          compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs'
        }`}
      >
        <MessageCircle className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
        <span>WhatsApp</span>
      </a>
    </div>
  );
};

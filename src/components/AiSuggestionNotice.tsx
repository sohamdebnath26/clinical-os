import React from 'react';
import { Sparkles } from 'lucide-react';

// Shown on every AI result: the doctor must check it; it is not a diagnosis.
export const AiSuggestionNotice: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    role="note"
    className={`flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-900 ${className}`}
  >
    <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
    <span>
      <strong>AI suggestion, not a diagnosis.</strong> It can be wrong. Check it yourself before using it in care or
      sharing it with the patient.
    </span>
  </div>
);

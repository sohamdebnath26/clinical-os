import React, { useState, useMemo, useEffect } from 'react';
import {
  Patient,
  Doctor,
  PrescriptionItem,
  Consultation,
  AIImageAnalysisResult,
  ProgressionAnalysisResult
} from '../types';
import { api } from '../lib/api';
import {
  cleanPhoneNumber,
  launchWhatsAppSynchronously,
  getPreferredWhatsAppChannel,
  formatWhatsAppClinicalReport,
  formatWhatsAppPrescription,
  formatWhatsAppConsultationSummary,
  formatWhatsAppProgressionReport,
  formatWhatsAppPatientSummary
} from '../lib/whatsappUtils';
import { WhatsAppMessageRenderer } from './WhatsAppMessageRenderer';
import {
  X,
  Send,
  Phone,
  AlertCircle,
  CheckCircle2,
  FileText,
  Download
} from 'lucide-react';
import { motion, useReducedMotion, getModalVariants } from '../lib/motion';

type PdfReport = ReturnType<
  typeof import('../utils/generatePatientAiReportPdf').generatePatientMedicalReportPdf
>;

export type WhatsAppReportType =
  | 'clinical_image_report'
  | 'prescription'
  | 'consultation_summary'
  | 'progression_report'
  | 'patient_summary';

interface WhatsAppShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  patient: Patient | null;
  doctor: Doctor | null;
  reportType: WhatsAppReportType;
  data: {
    analysis?: AIImageAnalysisResult;
    prescriptions?: PrescriptionItem[];
    consultation?: Consultation;
    progression?: ProgressionAnalysisResult;
    anatomicalSite?: string;
    activePrescriptions?: PrescriptionItem[];
    defaultSendAsPdf?: boolean;
  };
  onSentSuccess?: () => void;
}

const COUNTRY_CODES = [
  { code: '91', label: '+91 (IN)' },
  { code: '1', label: '+1 (US/CA)' },
  { code: '44', label: '+44 (UK)' },
  { code: '971', label: '+971 (UAE)' },
  { code: '61', label: '+61 (AU)' },
  { code: '65', label: '+65 (SG)' },
  { code: '49', label: '+49 (DE)' },
  { code: '966', label: '+966 (SA)' }
];

export const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.885-9.888 9.885m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  isOpen,
  onClose,
  patient,
  doctor,
  reportType,
  data,
  onSentSuccess
}) => {
  const initialMobile = patient?.mobile ? patient.mobile.replace(/\D/g, '') : '';
  const initialCode =
    initialMobile.length > 10 ? initialMobile.slice(0, initialMobile.length - 10) : '91';
  const initialNumber =
    initialMobile.length >= 10 ? initialMobile.slice(-10) : initialMobile;

  const [countryCode, setCountryCode] = useState(initialCode || '91');
  const [phoneNumber, setPhoneNumber] = useState(initialNumber);
  const [customNote, setCustomNote] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fullRawPhone = `${countryCode}${phoneNumber}`;
  const cleanedRecipient = cleanPhoneNumber(fullRawPhone, countryCode);

  useEffect(() => {
    if (!isOpen) {
      setStatusMessage(null);
      setErrorMessage(null);
    } else {
      const digits = patient?.mobile ? patient.mobile.replace(/\D/g, '') : '';
      const resolvedDigits = digits.length >= 10 ? digits.slice(-10) : digits;
      setPhoneNumber(resolvedDigits);
    }
  }, [isOpen, patient]);

  const getReportTitle = () => {
    switch (reportType) {
      case 'clinical_image_report':
        return 'Clinical Diagnostic Report';
      case 'prescription':
        return 'Prescription (Rx)';
      case 'consultation_summary':
        return 'Consultation Summary';
      case 'progression_report':
        return 'Lesion Progression Report';
      case 'patient_summary':
      default:
        return 'Patient Medical Report';
    }
  };

  const [generatedPdfReport, setGeneratedPdfReport] = useState<PdfReport | null>(null);
  useEffect(() => {
    if (!isOpen || !patient) {
      setGeneratedPdfReport(null);
      return;
    }
    let cancelled = false;
    import('../utils/generatePatientAiReportPdf')
      .then(({ generatePatientMedicalReportPdf }) => {
        if (cancelled) return;
        const report = generatePatientMedicalReportPdf({
          patient,
          doctor,
          consultation: data.consultation || null,
          prescriptions:
            data.activePrescriptions ||
            data.prescriptions ||
            data.consultation?.prescriptions ||
            [],
          customNote,
          reportTitle: getReportTitle()
        });
        setGeneratedPdfReport(report);
      })
      .catch(() => {
        if (!cancelled) setGeneratedPdfReport(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, patient, doctor, data, customNote, reportType]);

  const messageText = useMemo(() => {
    const opts = {
      includeHeader: true,
      includeDoctorContact: true,
      customNote
    };

    let baseText = '';
    switch (reportType) {
      case 'clinical_image_report':
        if (!data.analysis) return '';
        baseText = formatWhatsAppClinicalReport({
          doctor,
          patient,
          analysis: data.analysis,
          anatomicalSite: data.anatomicalSite,
          options: opts
        });
        break;
      case 'prescription':
        if (!patient || !doctor) return '';
        baseText = formatWhatsAppPrescription({
          doctor,
          patient,
          prescriptions: data.prescriptions || [],
          options: opts
        });
        break;
      case 'consultation_summary':
        if (!patient || !data.consultation) return '';
        baseText = formatWhatsAppConsultationSummary({
          doctor,
          patient,
          consultation: data.consultation,
          options: opts
        });
        break;
      case 'progression_report':
        if (!patient || !data.progression) return '';
        baseText = formatWhatsAppProgressionReport({
          doctor,
          patient,
          progression: data.progression,
          options: opts
        });
        break;
      case 'patient_summary':
      default:
        if (!patient) return '';
        baseText = formatWhatsAppPatientSummary({
          doctor,
          patient,
          activePrescriptions: data.activePrescriptions || data.prescriptions || [],
          recentConsultation: data.consultation,
          options: opts
        });
        break;
    }

    if (generatedPdfReport) {
      return [
        baseText,
        '',
        `📄 *Attached PDF:* ${generatedPdfReport.filename} (${generatedPdfReport.sizeLabel})`
      ].join('\n');
    }

    return baseText;
  }, [reportType, data, doctor, patient, customNote, generatedPdfReport]);

  const reduced = Boolean(useReducedMotion());
  const modalVars = getModalVariants(reduced);

  if (!isOpen) return null;

  const handleDownloadPdf = () => {
    if (!generatedPdfReport) return;
    generatedPdfReport.triggerDownload();
  };

  const handleSendWhatsApp = async () => {
    setErrorMessage(null);

    const cleanTenDigits = phoneNumber.replace(/\D/g, '').slice(0, 10);
    if (cleanTenDigits.length < 10 || !cleanedRecipient || cleanedRecipient.length < 10) {
      setErrorMessage('Please enter a valid 10-digit patient mobile number.');
      return;
    }

    setIsSending(true);
    try {
      let pdfToAttach = generatedPdfReport;
      if (!pdfToAttach && patient) {
        const { generatePatientMedicalReportPdf } = await import(
          '../utils/generatePatientAiReportPdf'
        );
        pdfToAttach = generatePatientMedicalReportPdf({
          patient,
          doctor,
          consultation: data.consultation || null,
          prescriptions:
            data.activePrescriptions ||
            data.prescriptions ||
            data.consultation?.prescriptions ||
            [],
          customNote,
          reportTitle: getReportTitle()
        });
        setGeneratedPdfReport(pdfToAttach);
      }

      if (patient && cleanTenDigits && !patient.mobile) {
        api.patients.update(patient.id, { mobile: cleanTenDigits }).catch(() => {});
      }

      const sendRes = await api.whatsapp.send({
        patientId: patient?.id,
        patientName: patient?.fullName || 'Patient',
        recipientMobile: cleanedRecipient,
        clinicPhone: doctor?.phone || '',
        reportType: pdfToAttach ? `${reportType}_pdf` : reportType,
        messageText,
        note: customNote.trim() || undefined,
        pdfAttachment: pdfToAttach
          ? {
              filename: pdfToAttach.filename,
              reportId: pdfToAttach.reportId,
              sizeLabel: pdfToAttach.sizeLabel,
              generatedAt: pdfToAttach.generatedAt,
              summaryPoints: pdfToAttach.summaryPoints,
              pdfDataUrl: pdfToAttach.pdfDataUrl
            }
          : undefined
      });

      // When Cloud API is not connected, open WhatsApp and download the PDF so it can be attached
      if (sendRes?.dispatch?.deliveryMode !== 'cloud_api') {
        if (pdfToAttach) {
          pdfToAttach.triggerDownload();
        }
        const preferredChannel = getPreferredWhatsAppChannel();
        launchWhatsAppSynchronously(cleanedRecipient, messageText, preferredChannel);
      }

      setStatusMessage(`Sent to +${cleanedRecipient}`);
      if (onSentSuccess) {
        onSentSuccess();
      }
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send PDF';
      setErrorMessage(msg);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        variants={modalVars}
        initial="initial"
        animate="animate"
        exit="exit"
        className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#115E56] text-white flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                Send {getReportTitle()} PDF
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {patient?.fullName || 'Patient'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {statusMessage && (
          <div className="bg-emerald-50 dark:bg-emerald-950/50 px-5 py-2.5 border-b border-emerald-200 dark:border-emerald-800 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="bg-rose-50 dark:bg-rose-950/50 px-5 py-2.5 border-b border-rose-200 dark:border-rose-800 flex items-center gap-2 text-xs text-rose-800 dark:text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {/* 1. Patient Phone Number */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Patient WhatsApp number
            </label>
            <div className="flex gap-2">
              <select
                value={countryCode}
                onChange={e => setCountryCode(e.target.value)}
                className="w-28 px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30"
              >
                {COUNTRY_CODES.map(cc => (
                  <option key={cc.code} value={cc.code}>
                    {cc.label}
                  </option>
                ))}
              </select>

              <div className="relative flex-1">
                <Phone className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="10-digit mobile number"
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/30 font-mono"
                />
              </div>
            </div>
          </div>

          {/* 2. PDF File Row */}
          {generatedPdfReport && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#115E56] text-white flex items-center justify-center shrink-0 font-bold text-[10px]">
                  PDF
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {generatedPdfReport.filename}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {generatedPdfReport.sizeLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-700 hover:bg-slate-100 dark:hover:bg-slate-600 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-100 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          )}

          {/* 3. Optional Note */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Note to patient (optional)
            </label>
            <textarea
              rows={2}
              placeholder="Add any extra instructions..."
              value={customNote}
              onChange={e => setCustomNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-teal-600/30 resize-none"
            />
          </div>

          {/* 4. Compact Message Preview */}
          <div>
            <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Preview
            </span>
            <div className="bg-[#efeae2] dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800 max-h-48 overflow-y-auto">
              <div className="bg-white dark:bg-slate-900 rounded-xl p-3 text-xs shadow-2xs">
                <WhatsAppMessageRenderer text={messageText} />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSendWhatsApp}
            disabled={isSending || !cleanedRecipient || phoneNumber.replace(/\D/g, '').length < 10}
            className="px-4 py-2 rounded-xl bg-[#3B82F6] hover:brightness-110 active:scale-95 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isSending ? 'Sending...' : 'Send PDF'}</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

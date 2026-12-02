import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Send,
  Paperclip,
  CheckCheck,
  FileText,
  Download,
  MoreHorizontal,
  Plus,
  X,
  ArrowLeft,
  AlertCircle,
  Sparkles,
  Bell,
  Settings,
  MessageSquare
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Patient, Consultation, PrescriptionItem } from '../types';
import { api } from '../lib/api';
import {
  cleanPhoneNumber,
  launchWhatsAppSynchronously,
  getPreferredWhatsAppChannel
} from '../lib/whatsappUtils';
import { WhatsAppShareModal, WhatsAppIcon } from './WhatsAppShareModal';
import { WhatsAppTemplatePicker } from './WhatsAppTemplatePicker';
import { WhatsAppSettingsCard } from './WhatsAppSettingsCard';
import { WhatsAppMessageRenderer } from './WhatsAppMessageRenderer';

interface ChatMessageAttachmentPdf {
  filename: string;
  reportId: string;
  sizeLabel: string;
  generatedAt: string;
  summaryPoints?: string[];
  pdfDataUrl?: string;
}

interface ChatMessage {
  id: string;
  sender: 'me' | 'them';
  text: string;
  time: string;
  isAiDraft?: boolean;
  status?: 'sent' | 'delivered' | 'read' | 'failed';
  error?: string;
  whatsappDispatched?: boolean;
  pdfAttachment?: ChatMessageAttachmentPdf;
  imageUrl?: string;
  imageCaption?: string;
}

interface Thread {
  id: string;
  patientId?: string;
  name: string;
  subtitle: string;
  phone: string;
  avatar: string;
  time: string;
  unread: boolean;
  tag: string;
  tagColor: 'amber' | 'rose' | 'indigo' | 'teal' | 'emerald';
  category: 'triage' | 'refills' | 'postop' | 'general';
  clinicalContext: string;
  aiDraftReply: string;
  lastInboundAt?: string;
  optedOut?: boolean;
  messages: ChatMessage[];
}

interface PendingAttachment {
  type: 'image' | 'pdf';
  name: string;
  sizeLabel: string;
  dataUrl: string;
}

const getInitials = (name: string): string => {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
};

export const MessagesView: React.FC = () => {
  const { doctor } = useAuth();

  const [threads, setThreads] = useState<Thread[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [mobileChatOpen, setMobileChatOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [customReply, setCustomReply] = useState<string>('');
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Per-doctor WhatsApp Business Account status
  const [waConnected, setWaConnected] = useState<boolean>(false);
  const [waAccountPhone, setWaAccountPhone] = useState<string>('');

  // Header "More" (⋯) menu & modals
  const [moreMenuOpen, setMoreMenuOpen] = useState<boolean>(false);
  const [templatePicker, setTemplatePicker] = useState<{ draftText: string } | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [showNewMessageModal, setShowNewMessageModal] = useState<boolean>(false);
  const [showWhatsAppReportModal, setShowWhatsAppReportModal] = useState<boolean>(false);
  const [selectedPatientForReport, setSelectedPatientForReport] = useState<Patient | null>(null);
  const [reportModalData, setReportModalData] = useState<{
    consultation?: Consultation;
    activePrescriptions?: PrescriptionItem[];
  }>({});
  const [previewImageModalUrl, setPreviewImageModalUrl] = useState<string | null>(null);

  // Real clinic patients from EHR
  const [realPatients, setRealPatients] = useState<Patient[]>([]);
  const [isLoadingPatients, setIsLoadingPatients] = useState<boolean>(false);

  // Action loading states
  const [isGeneratingAiReply, setIsGeneratingAiReply] = useState<boolean>(false);
  const [isSendingReminders, setIsSendingReminders] = useState<boolean>(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const clinicPhone = waAccountPhone || doctor?.phone || '';

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(prev => (prev === msg ? null : prev));
    }, 3800);
  };

  const refreshWaAccountStatus = () => {
    api.whatsapp
      .getConfig()
      .then(res => {
        setWaConnected(Boolean(res?.whatsapp?.connected));
        setWaAccountPhone(res?.whatsapp?.displayPhone || '');
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshWaAccountStatus();
  }, []);

  // Load real patients from clinic database
  useEffect(() => {
    let mounted = true;
    setIsLoadingPatients(true);
    api.patients
      .list()
      .then(res => {
        if (mounted && Array.isArray(res?.patients)) {
          setRealPatients(res.patients);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setIsLoadingPatients(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Poll persisted WhatsApp threads from server
  useEffect(() => {
    let active = true;
    const fetchServerThreads = async () => {
      try {
        const res = await api.whatsapp.threads();
        if (!active || !res?.threads || !Array.isArray(res.threads)) return;
        const serverThreads = res.threads as Thread[];
        setThreads(prev => {
          const byId = new Map<string, Thread>();
          for (const st of serverThreads) {
            byId.set(st.id, {
              ...st,
              avatar: st.avatar || getInitials(st.name)
            });
          }
          // Preserve any newly opened empty local thread before its first message is sent
          for (const lt of prev) {
            if (!byId.has(lt.id) && lt.messages.length === 0) {
              byId.set(lt.id, lt);
            }
          }
          return Array.from(byId.values());
        });
      } catch {
        // Keep current threads if offline
      }
    };

    fetchServerThreads();
    const interval = setInterval(fetchServerThreads, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  // Ensure a valid thread is selected when threads arrive
  useEffect(() => {
    if (threads.length > 0 && (!selectedId || !threads.some(t => t.id === selectedId))) {
      setSelectedId(threads[0].id);
    }
  }, [threads, selectedId]);

  // Close the "More" menu when clicking outside
  useEffect(() => {
    if (!moreMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [moreMenuOpen]);

  const activeThread = threads.find(t => t.id === selectedId) || threads[0] || null;

  // Scroll to bottom when switching threads or receiving new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.id, activeThread?.messages.length]);

  // Reset composer height when customReply becomes empty
  useEffect(() => {
    if (!customReply && composerInputRef.current) {
      composerInputRef.current.style.height = 'auto';
    }
  }, [customReply]);

  const totalUnreadCount = threads.filter(t => t.unread).length;

  const filteredThreads = threads.filter(t => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const lastMsg = t.messages[t.messages.length - 1]?.text || '';
    return (
      t.name.toLowerCase().includes(q) ||
      (t.phone || '').toLowerCase().includes(q) ||
      (t.subtitle || '').toLowerCase().includes(q) ||
      lastMsg.toLowerCase().includes(q)
    );
  });

  // Determine whether the 24-hour WhatsApp customer service window has closed
  const lastInboundMs = activeThread?.lastInboundAt
    ? new Date(activeThread.lastInboundAt).getTime()
    : 0;
  const windowClosesAt = lastInboundMs ? lastInboundMs + 24 * 60 * 60 * 1000 : 0;
  const is24hWindowClosed = Boolean(
    activeThread &&
      !activeThread.optedOut &&
      ((waConnected && !(windowClosesAt > Date.now())) ||
        (lastInboundMs > 0 && windowClosesAt <= Date.now()))
  );

  const handleSelectThread = (threadId: string) => {
    setSelectedId(threadId);
    setMobileChatOpen(true);
    setMoreMenuOpen(false);
    setThreads(prev =>
      prev.map(t => (t.id === threadId ? { ...t, unread: false } : t))
    );
  };

  const handleSelectPatientForMessaging = (patient: Patient) => {
    const threadId = `p-thread-${patient.id}`;
    const existing = threads.find(
      t => t.id === threadId || (t.patientId && t.patientId === patient.id)
    );
    if (existing) {
      handleSelectThread(existing.id);
      setShowNewMessageModal(false);
      return;
    }

    const subtitleParts = [
      patient.age ? `${patient.age}y` : '',
      patient.gender || '',
      patient.patientCode || ''
    ].filter(Boolean);

    const newThread: Thread = {
      id: threadId,
      patientId: patient.id,
      name: patient.fullName,
      subtitle: subtitleParts.join(' · '),
      phone: patient.mobile || '',
      avatar: getInitials(patient.fullName),
      time: 'Now',
      unread: false,
      tag: 'Patient',
      tagColor: 'teal',
      category: 'general',
      clinicalContext: '',
      aiDraftReply: '',
      messages: []
    };

    setThreads(prev => [newThread, ...prev]);
    setSelectedId(newThread.id);
    setMobileChatOpen(true);
    setShowNewMessageModal(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isImage = file.type.startsWith('image/');
    if (!isPdf && !isImage) {
      showToast('Please select a photo or PDF file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = ev => {
      const dataUrl = ev.target?.result as string;
      if (!dataUrl) return;
      setPendingAttachment({
        type: isPdf ? 'pdf' : 'image',
        name: file.name,
        sizeLabel: formatFileSize(file.size),
        dataUrl
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSendMessage = async () => {
    if (!activeThread) return;
    if (activeThread.optedOut) {
      showToast('Patient has opted out with STOP.');
      return;
    }

    const textToSend =
      customReply.trim() ||
      (pendingAttachment
        ? pendingAttachment.type === 'pdf'
          ? `Shared PDF: ${pendingAttachment.name}`
          : `Shared photo: ${pendingAttachment.name}`
        : '');

    if (!textToSend) return;

    const attachmentToSend = pendingAttachment;
    const nowTime = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });

    const pdfPayload: ChatMessageAttachmentPdf | undefined =
      attachmentToSend?.type === 'pdf'
        ? {
            filename: attachmentToSend.name,
            reportId: `DOC-${Date.now().toString(36).toUpperCase()}`,
            sizeLabel: attachmentToSend.sizeLabel,
            generatedAt: nowTime,
            pdfDataUrl: attachmentToSend.dataUrl
          }
        : undefined;

    const newMsg: ChatMessage = {
      id: `m-${Date.now()}`,
      sender: 'me',
      text: textToSend,
      time: nowTime,
      status: 'sent',
      whatsappDispatched: true,
      imageUrl: attachmentToSend?.type === 'image' ? attachmentToSend.dataUrl : undefined,
      imageCaption:
        attachmentToSend?.type === 'image' && customReply.trim()
          ? customReply.trim()
          : undefined,
      pdfAttachment: pdfPayload
    };

    // Optimistic UI update + reset textarea to 1 line
    setThreads(prev =>
      prev.map(t =>
        t.id === activeThread.id
          ? {
              ...t,
              unread: false,
              time: 'Just now',
              messages: [...t.messages, newMsg]
            }
          : t
      )
    );
    setCustomReply('');
    setPendingAttachment(null);
    if (composerInputRef.current) {
      composerInputRef.current.style.height = 'auto';
    }

    const cleanPhone = cleanPhoneNumber(activeThread.phone) || '';

    // When Cloud API isn't connected, respect the doctor's preferred desktop/web channel if set
    const preferredChannel = getPreferredWhatsAppChannel();
    if (!waConnected && cleanPhone.length >= 10 && preferredChannel !== 'background') {
      launchWhatsAppSynchronously(cleanPhone, textToSend, preferredChannel);
    }

    try {
      const res = await api.whatsapp.send({
        threadId: activeThread.id,
        patientId: activeThread.patientId || activeThread.id,
        patientName: activeThread.name,
        recipientMobile: cleanPhone,
        clinicPhone,
        reportType: pdfPayload ? 'clinical_pdf_report' : 'inbox_direct_reply',
        messageText: textToSend,
        pdfAttachment: pdfPayload
      });
      if (res?.threads && Array.isArray(res.threads)) {
        setThreads(res.threads);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to send message';
      if (/24-hour|template/i.test(msg)) {
        setTemplatePicker({ draftText: textToSend });
      } else {
        showToast(msg);
      }
    }
  };

  const handleDraftAiReply = async () => {
    setMoreMenuOpen(false);
    if (!activeThread || isGeneratingAiReply) return;

    setIsGeneratingAiReply(true);
    try {
      const lastPatientMessages = activeThread.messages
        .slice(-4)
        .map(m => `${m.sender === 'them' ? activeThread.name : 'Doctor'}: ${m.text}`)
        .join('\n');

      const prompt = [
        `Patient Name: ${activeThread.name}`,
        activeThread.subtitle ? `Patient Info: ${activeThread.subtitle}` : '',
        activeThread.clinicalContext ? `Clinical Context: ${activeThread.clinicalContext}` : '',
        lastPatientMessages ? `Recent Conversation:\n${lastPatientMessages}` : '',
        `Write a concise, empathetic 2-sentence WhatsApp reply from Dr. ${doctor?.name || 'Doctor'}. Output only the message text.`
      ]
        .filter(Boolean)
        .join('\n\n');

      const response = await api.ai.chat({
        question: prompt,
        patientId: activeThread.patientId,
        contextType: 'followup'
      });

      if (response?.answer) {
        const cleaned = response.answer.trim().replace(/^["']|["']$/g, '');
        setCustomReply(cleaned);
        setTimeout(() => {
          if (composerInputRef.current) {
            composerInputRef.current.focus();
            composerInputRef.current.style.height = 'auto';
            composerInputRef.current.style.height = `${composerInputRef.current.scrollHeight}px`;
          }
        }, 0);
      } else {
        showToast('Could not generate an AI reply right now.');
      }
    } catch {
      showToast('AI reply service is currently unavailable.');
    } finally {
      setIsGeneratingAiReply(false);
    }
  };

  const handleOpenSharePdfModal = () => {
    setMoreMenuOpen(false);
    if (!activeThread) return;

    const matchedPatient =
      realPatients.find(
        p =>
          (activeThread.patientId && p.id === activeThread.patientId) ||
          p.fullName.toLowerCase() === activeThread.name.toLowerCase()
      ) || null;

    const patientObj: Patient = matchedPatient || {
      id: activeThread.patientId || activeThread.id,
      patientCode: '',
      fullName: activeThread.name,
      age: 0,
      gender: 'Other',
      mobile: (activeThread.phone || '').replace(/\D/g, '').slice(-10),
      allergies: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setSelectedPatientForReport(patientObj);
    setReportModalData({});
    setShowWhatsAppReportModal(true);

    if (matchedPatient?.id) {
      Promise.all([
        api.patients.getConsultations(matchedPatient.id).catch(() => ({ consultations: [] })),
        api.patients.getPrescriptions(matchedPatient.id).catch(() => ({ prescriptions: [] }))
      ]).then(([cRes, rxRes]) => {
        const consultations = Array.isArray(cRes?.consultations) ? cRes.consultations : [];
        const latestSigned =
          consultations.find(c => c.status === 'signed') || consultations[0] || undefined;
        const prescriptions = Array.isArray(rxRes?.prescriptions) ? rxRes.prescriptions : [];
        setReportModalData({
          consultation: latestSigned,
          activePrescriptions: prescriptions
        });
      });
    }
  };

  const handleSendAppointmentReminder = async () => {
    setMoreMenuOpen(false);
    if (isSendingReminders) return;
    setIsSendingReminders(true);
    try {
      const res = await api.appointments.sendReminders();
      if (res && typeof res.dispatchedCount === 'number') {
        showToast(
          res.dispatchedCount > 0
            ? `Sent ${res.dispatchedCount} appointment reminder${res.dispatchedCount === 1 ? '' : 's'}.`
            : 'No pending appointment reminders for tomorrow.'
        );
      } else {
        showToast('Appointment reminders checked.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not send appointment reminders.';
      showToast(msg);
    } finally {
      setIsSendingReminders(false);
    }
  };

  const handleDownloadAttachedPdf = async (pdf: ChatMessageAttachmentPdf) => {
    if (pdf.pdfDataUrl) {
      const link = document.createElement('a');
      link.href = pdf.pdfDataUrl;
      link.download = pdf.filename || 'Medical_Report.pdf';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
    if (!activeThread) return;
    try {
      const { generatePatientAiReportPdf } = await import(
        '../utils/generatePatientAiReportPdf'
      );
      const generated = generatePatientAiReportPdf({
        patientName: activeThread.name,
        patientSubtitle: activeThread.subtitle,
        patientPhone: activeThread.phone,
        clinicPhone,
        doctorName: doctor?.name || 'Doctor',
        clinicName: doctor?.clinicName,
        aiSummary: activeThread.clinicalContext || '',
        recommendedPlan: (pdf.summaryPoints && pdf.summaryPoints[0]) || ''
      });
      generated.triggerDownload();
    } catch {
      showToast('Unable to download PDF.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto h-[calc(100vh-7.5rem)] min-h-[560px] flex flex-col">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 dark:bg-slate-800 text-white px-4 py-2.5 rounded-xl shadow-lg border border-slate-700 flex items-center gap-2.5 text-xs font-medium">
          <WhatsAppIcon className="w-4 h-4 fill-[#25D366] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Main Two-Column WhatsApp Layout */}
      <div className="flex-1 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden flex min-h-0">
        {/* LEFT PANE: Patient List */}
        <div
          className={`w-full lg:w-80 xl:w-96 border-r border-slate-200 dark:border-slate-800 flex flex-col bg-white dark:bg-slate-900 shrink-0 ${
            mobileChatOpen && activeThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Left Header: Title, Unread Count & New Chat Button */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900">
            <div className="flex items-center gap-2 min-w-0">
              <WhatsAppIcon className="w-5 h-5 fill-[#25D366] shrink-0" />
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                WhatsApp
              </h1>
              {totalUnreadCount > 0 && (
                <span
                  className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#25D366] text-white"
                  aria-label={`${totalUnreadCount} unread`}
                >
                  {totalUnreadCount}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowNewMessageModal(true)}
              title="New chat"
              aria-label="New chat"
              className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Search Box */}
          <div className="p-2.5 border-b border-slate-100 dark:border-slate-800/80">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search patients or messages..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 bg-slate-100 dark:bg-slate-800/90 rounded-lg text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:bg-white dark:focus:bg-slate-800 transition-all"
              />
            </div>
          </div>

          {/* Patient Thread List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
            {filteredThreads.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {searchQuery.trim()
                    ? 'No matching chats found.'
                    : 'No WhatsApp chats yet.'}
                </p>
                {!searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setShowNewMessageModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#115E56] hover:bg-[#0d4a44] text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Start a chat</span>
                  </button>
                )}
              </div>
            ) : (
              filteredThreads.map(thread => {
                const isSelected = activeThread?.id === thread.id;
                const lastMessage = thread.messages[thread.messages.length - 1];
                const lastPreview = lastMessage
                  ? `${lastMessage.sender === 'me' ? 'You: ' : ''}${lastMessage.text}`
                  : 'No messages yet';

                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => handleSelectThread(thread.id)}
                    className={`w-full px-3.5 py-3 text-left transition-colors flex items-start gap-3 cursor-pointer ${
                      isSelected
                        ? 'bg-teal-50/70 dark:bg-slate-800/90'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-[#115E56] text-white font-bold text-xs flex items-center justify-center shrink-0">
                      {thread.avatar || getInitials(thread.name)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-sm truncate ${
                            thread.unread
                              ? 'font-bold text-slate-900 dark:text-white'
                              : 'font-semibold text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {thread.name}
                        </span>
                        <span
                          className={`text-[11px] shrink-0 ${
                            thread.unread
                              ? 'font-semibold text-[#25D366]'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {thread.time}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p
                          className={`text-xs truncate ${
                            thread.unread
                              ? 'font-semibold text-slate-800 dark:text-slate-200'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {lastPreview}
                        </p>

                        {thread.optedOut ? (
                          <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                            STOP
                          </span>
                        ) : thread.unread ? (
                          <span
                            className="w-2.5 h-2.5 rounded-full bg-[#25D366] shrink-0"
                            aria-label="Unread"
                          />
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANE: Open Chat */}
        <div
          className={`flex-1 flex flex-col bg-[#efeae2] dark:bg-slate-950 min-w-0 ${
            !mobileChatOpen && activeThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {activeThread ? (
            <>
              {/* Chat Header */}
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileChatOpen(false)}
                    aria-label="Back to patient list"
                    className="lg:hidden p-1.5 -ml-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  <div className="w-9 h-9 rounded-full bg-[#115E56] text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {activeThread.avatar || getInitials(activeThread.name)}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {activeThread.name}
                      </h2>
                      {activeThread.optedOut && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          Opted out (STOP)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {[
                        activeThread.phone,
                        activeThread.subtitle,
                        clinicPhone ? `Clinic: ${clinicPhone}` : ''
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'No phone number recorded'}
                    </p>
                  </div>
                </div>

                {/* Single "More" (⋯) Menu */}
                <div className="relative" ref={moreMenuRef}>
                  <button
                    type="button"
                    onClick={() => setMoreMenuOpen(prev => !prev)}
                    aria-label="More"
                    aria-expanded={moreMenuOpen}
                    title="More"
                    className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="w-5 h-5" />
                  </button>

                  {moreMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 z-30 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setTemplatePicker({ draftText: customReply.trim() });
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>Choose template</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleOpenSharePdfModal}
                        className="w-full px-3.5 py-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>Share report or prescription PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleSendAppointmentReminder}
                        disabled={isSendingReminders}
                        className="w-full px-3.5 py-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 disabled:opacity-50 cursor-pointer"
                      >
                        <Bell className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>
                          {isSendingReminders
                            ? 'Sending reminders...'
                            : 'Send appointment reminders'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDraftAiReply}
                        disabled={isGeneratingAiReply}
                        className="w-full px-3.5 py-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 disabled:opacity-50 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>
                          {isGeneratingAiReply ? 'Drafting AI reply...' : 'Draft AI reply'}
                        </span>
                      </button>

                      <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setShowSettingsModal(true);
                        }}
                        className="w-full px-3.5 py-2.5 text-left text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Settings className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>WhatsApp settings</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Scrollable Messages Area */}
              <div className="flex-1 p-4 overflow-y-auto space-y-3">
                {activeThread.messages.length === 0 ? (
                  <div className="h-full flex items-center justify-center">
                    <p className="text-xs text-slate-500 dark:text-slate-400 bg-white/80 dark:bg-slate-900/80 px-4 py-2 rounded-lg">
                      No messages in this conversation yet.
                    </p>
                  </div>
                ) : (
                  activeThread.messages.map(msg => {
                    const isMe = msg.sender === 'me';
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-lg rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs ${
                            isMe
                              ? 'bg-[#d9fdd3] dark:bg-teal-900/80 text-slate-900 dark:text-slate-100 rounded-br-none'
                              : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-bl-none'
                          }`}
                        >
                          {/* Image Attachment */}
                          {msg.imageUrl && (
                            <div className="mb-2 rounded-xl overflow-hidden border border-slate-200/80 dark:border-slate-700 bg-slate-900/5">
                              <img
                                src={msg.imageUrl}
                                alt={msg.imageCaption || 'Attached photo'}
                                onClick={() => setPreviewImageModalUrl(msg.imageUrl || null)}
                                className="max-h-56 w-full object-cover cursor-pointer hover:opacity-95 transition"
                              />
                            </div>
                          )}

                          {/* PDF Attachment */}
                          {msg.pdfAttachment && (
                            <div className="mb-2 p-2.5 rounded-xl bg-white/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-8 h-8 rounded-lg bg-[#115E56] text-white flex items-center justify-center shrink-0 font-bold text-[10px]">
                                  PDF
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-xs text-slate-900 dark:text-slate-100 truncate">
                                    {msg.pdfAttachment.filename}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400">
                                    {msg.pdfAttachment.sizeLabel}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  msg.pdfAttachment &&
                                  handleDownloadAttachedPdf(msg.pdfAttachment)
                                }
                                className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span>Download</span>
                              </button>
                            </div>
                          )}

                          {/* Formatted Message Body */}
                          <WhatsAppMessageRenderer text={msg.text} />

                          {/* Timestamp & Delivery Ticks */}
                          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                            <span>{msg.time}</span>
                            {isMe && (
                              <span
                                className="inline-flex items-center"
                                title={
                                  msg.status === 'failed'
                                    ? `Not delivered${msg.error ? `: ${msg.error}` : ''}`
                                    : msg.status || 'sent'
                                }
                              >
                                {msg.status === 'failed' ? (
                                  <span className="text-rose-600 font-semibold">
                                    ⚠ {msg.error ? msg.error.slice(0, 40) : 'failed'}
                                  </span>
                                ) : msg.status === 'read' ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                                ) : msg.status === 'delivered' ? (
                                  <CheckCheck className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                                ) : (
                                  <span>✓</span>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Bottom Composer / Opt-Out Notice / 24-Hour Window Closed Banner */}
              <div className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 shrink-0">
                {activeThread.optedOut ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>
                      Patient replied STOP · messaging paused until they send START
                    </span>
                  </div>
                ) : is24hWindowClosed ? (
                  <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3">
                    <span>
                      Patient hasn&apos;t messaged in 24 hours. Send a template to restart the chat.
                    </span>
                    <button
                      type="button"
                      onClick={() => setTemplatePicker({ draftText: customReply.trim() })}
                      className="px-3.5 py-1.5 rounded-lg bg-[#115E56] hover:bg-[#0d4a44] text-white font-semibold text-xs cursor-pointer shrink-0"
                    >
                      Choose template
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {/* Pending Attachment Preview Chip */}
                    {pendingAttachment && (
                      <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                        <FileText className="w-3.5 h-3.5 text-[#115E56] shrink-0" />
                        <span className="font-medium truncate max-w-xs">
                          {pendingAttachment.name}
                        </span>
                        <span className="text-slate-400">({pendingAttachment.sizeLabel})</span>
                        <button
                          type="button"
                          onClick={() => setPendingAttachment(null)}
                          aria-label="Remove attachment"
                          className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* Input Row: Attach Button + Auto-Growing Textarea + Send Button */}
                    <div className="flex items-end gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleFileSelect}
                        className="hidden"
                      />

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        title="Attach photo or PDF"
                        aria-label="Attach photo or PDF"
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                      >
                        <Paperclip className="w-4 h-4" />
                      </button>

                      <textarea
                        ref={composerInputRef}
                        rows={1}
                        placeholder="Type a message..."
                        value={customReply}
                        onChange={e => {
                          setCustomReply(e.target.value);
                          const el = e.currentTarget;
                          el.style.height = 'auto';
                          el.style.height = el.scrollHeight + 'px';
                        }}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault();
                            handleSendMessage();
                          }
                        }}
                        style={{ maxHeight: '160px' }}
                        className="flex-1 px-3.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:bg-white dark:focus:bg-slate-800 resize-none overflow-y-auto leading-5"
                      />

                      <button
                        type="button"
                        onClick={handleSendMessage}
                        disabled={!customReply.trim() && !pendingAttachment}
                        className="px-4 py-2.5 bg-clinical-accent hover:bg-clinical-accent-hover text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <WhatsAppIcon className="w-10 h-10 fill-[#25D366] mb-3 opacity-80" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Select a patient chat
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Choose a conversation on the left or start a new chat with a registered patient.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Modal: Approved WhatsApp Template Picker */}
      {templatePicker && activeThread && (
        <WhatsAppTemplatePicker
          patientName={activeThread.name}
          clinicName={doctor?.clinicName || doctor?.name || ''}
          draftText={templatePicker.draftText}
          onClose={() => setTemplatePicker(null)}
          onSend={async tpl => {
            const cleanPhone = cleanPhoneNumber(activeThread.phone) || '';
            const res = await api.whatsapp.send({
              threadId: activeThread.id,
              patientId: activeThread.patientId || activeThread.id,
              patientName: activeThread.name,
              recipientMobile: cleanPhone,
              clinicPhone,
              reportType: 'template',
              messageText: tpl.previewText,
              template: tpl
            });
            if (res?.threads && Array.isArray(res.threads)) {
              setThreads(res.threads);
            }
            setTemplatePicker(null);
            setCustomReply('');
            if (composerInputRef.current) {
              composerInputRef.current.style.height = 'auto';
            }
            showToast(`Template sent to ${activeThread.name}`);
          }}
        />
      )}

      {/* Modal: Start Chat with Registered Clinic Patient */}
      {showNewMessageModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setShowNewMessageModal(false);
          }}
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  New WhatsApp Chat
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select a registered patient from your clinic
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewMessageModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {isLoadingPatients ? (
                <div className="p-6 text-center text-xs text-slate-500">Loading patients...</div>
              ) : realPatients.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No registered patients found.
                </div>
              ) : (
                realPatients.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectPatientForMessaging(p)}
                    className="w-full p-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors rounded-xl cursor-pointer flex items-center justify-between gap-3 text-left"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {p.fullName}
                        </span>
                        {p.patientCode && (
                          <span className="font-mono text-slate-500">{p.patientCode}</span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {[
                          p.age ? `${p.age}y` : '',
                          p.gender,
                          p.mobile || 'No phone number'
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <span className="px-3 py-1.5 bg-[#115E56] text-white rounded-lg text-xs font-semibold shrink-0">
                      Open chat
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Share Medical Report or Prescription PDF */}
      {showWhatsAppReportModal && selectedPatientForReport && (
        <WhatsAppShareModal
          isOpen={showWhatsAppReportModal}
          onClose={() => setShowWhatsAppReportModal(false)}
          patient={selectedPatientForReport}
          doctor={doctor}
          reportType="patient_summary"
          data={reportModalData}
          onSentSuccess={() => {
            api.whatsapp
              .threads()
              .then(res => {
                if (res?.threads && Array.isArray(res.threads)) {
                  setThreads(res.threads);
                }
              })
              .catch(() => {});
            showToast(`PDF sent to ${selectedPatientForReport.fullName}`);
          }}
        />
      )}

      {/* Modal: Per-Clinic WhatsApp Settings */}
      {showSettingsModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) {
              setShowSettingsModal(false);
              refreshWaAccountStatus();
            }
          }}
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                WhatsApp Settings
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowSettingsModal(false);
                  refreshWaAccountStatus();
                }}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <WhatsAppSettingsCard />
          </div>
        </div>
      )}

      {/* Full-Screen Photo Preview Modal */}
      {previewImageModalUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setPreviewImageModalUrl(null)}
        >
          <div className="relative max-w-2xl max-h-[85vh] flex items-center justify-center">
            <img
              src={previewImageModalUrl}
              alt="Patient clinical photo"
              className="max-w-full max-h-[82vh] rounded-xl object-contain shadow-2xl"
            />
            <button
              type="button"
              onClick={() => setPreviewImageModalUrl(null)}
              className="absolute -top-10 right-0 text-white bg-white/20 hover:bg-white/30 rounded-full p-2 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

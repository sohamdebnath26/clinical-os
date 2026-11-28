import React, { useEffect, useMemo, useState } from 'react';
import { X, Loader2, FileText, AlertTriangle } from 'lucide-react';
import { api, WhatsAppTemplate } from '../lib/api';

interface Props {
  patientName: string;
  clinicName: string;
  draftText: string;
  reason?: string;
  onClose: () => void;
  onSend: (template: { name: string; language: string; bodyParams: string[]; previewText: string }) => Promise<void>;
}

function renderBody(body: string, params: string[]): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, n) => params[Number(n) - 1] || `{{${n}}}`);
}

/**
 * WhatsApp only allows free text within 24h of the patient's last message.
 * Outside that window a Meta-approved template must be used to (re)start the conversation.
 */
export const WhatsAppTemplatePicker: React.FC<Props> = ({ patientName, clinicName, draftText, reason, onClose, onSend }) => {
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);
  const [pending, setPending] = useState<WhatsAppTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<WhatsAppTemplate | null>(null);
  const [params, setParams] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = () => {
    setLoading(true);
    setError(null);
    api.whatsapp
      .templates()
      .then(res => {
        setTemplates(res.templates || []);
        setPending(res.pending || []);
        const preferred = (res.templates || []).find(t => t.name === 'clinic_message') || res.templates?.[0] || null;
        if (preferred) pick(preferred);
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Could not load templates'))
      .finally(() => setLoading(false));
  };

  const pick = (t: WhatsAppTemplate) => {
    setSelected(t);
    // Sensible defaults: {{1}} patient, {{2}} clinic, {{3}} your message
    const defaults = [patientName, clinicName, draftText];
    setParams(Array.from({ length: t.paramCount }, (_, i) => defaults[i] || ''));
  };

  useEffect(load, []);

  const preview = useMemo(() => (selected?.body ? renderBody(selected.body, params) : ''), [selected, params]);

  const createRecommended = async () => {
    setCreating(true);
    try {
      const res = await api.whatsapp.createRecommendedTemplates();
      const failed = res.results.filter(r => !r.ok);
      setError(
        failed.length
          ? failed.map(f => `${f.name}: ${f.message}`).join(' · ')
          : 'Templates submitted to Meta. Approval usually takes a few minutes to a few hours.'
      );
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create templates');
    } finally {
      setCreating(false);
    }
  };

  const submit = async () => {
    if (!selected) return;
    setSending(true);
    setError(null);
    try {
      await onSend({ name: selected.name, language: selected.language, bodyParams: params, previewText: preview });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sending failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div
        className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-label="Send a WhatsApp template"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Send an approved WhatsApp template</h3>
            <p className="text-[11.5px] text-slate-500 mt-0.5">
              {reason || `${patientName} hasn't messaged in the last 24 hours, so WhatsApp requires a template.`}
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100" aria-label="Close">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {loading ? (
            <div className="flex items-center gap-2 text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading templates…
            </div>
          ) : templates.length === 0 ? (
            <div className="space-y-3">
              <p className="text-slate-600">
                No approved templates yet.
                {pending.length > 0 && ` ${pending.length} waiting for Meta approval: ${pending.map(p => p.name).join(', ')}.`}
              </p>
              <button
                type="button"
                onClick={createRecommended}
                disabled={creating}
                className="px-3.5 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-semibold disabled:opacity-60"
              >
                {creating ? 'Submitting…' : 'Create recommended clinic templates'}
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {templates.map(t => (
                  <button
                    key={`${t.name}-${t.language}`}
                    type="button"
                    onClick={() => pick(t)}
                    className={`px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 ${
                      selected?.name === t.name && selected.language === t.language
                        ? 'border-teal-700 bg-teal-50 text-teal-900'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {t.name} <span className="text-slate-400 font-normal">({t.language})</span>
                  </button>
                ))}
              </div>

              {selected && (
                <div className="space-y-2">
                  {params.map((value, i) => (
                    <label key={i} className="block">
                      <span className="text-[11px] font-semibold text-slate-500">Field {`{{${i + 1}}}`}</span>
                      <input
                        value={value}
                        onChange={e => setParams(prev => prev.map((p, j) => (j === i ? e.target.value : p)))}
                        className="mt-0.5 w-full px-3 py-2 rounded-lg border border-slate-300"
                      />
                    </label>
                  ))}
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-slate-800 whitespace-pre-wrap">
                    {preview}
                  </div>
                </div>
              )}
            </>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-3.5 py-2 border border-slate-300 rounded-xl font-semibold text-xs">
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!selected || sending || params.some(p => !p.trim())}
            className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-semibold text-xs disabled:opacity-60"
          >
            {sending ? 'Sending…' : 'Send template'}
          </button>
        </div>
      </div>
    </div>
  );
};

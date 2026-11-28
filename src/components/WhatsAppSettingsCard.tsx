import React, { useEffect, useState } from 'react';
import { CheckCircle2, Copy, Loader2, AlertTriangle, MessageCircle, ExternalLink } from 'lucide-react';
import { api, ClinicWhatsAppStatus } from '../lib/api';

/**
 * Settings → WhatsApp: connect the clinic's own WhatsApp Business number (Meta Cloud API).
 * Once connected, messages are sent from this number and patient replies arrive in the Inbox.
 */
export const WhatsAppSettingsCard: React.FC = () => {
  const [status, setStatus] = useState<ClinicWhatsAppStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [form, setForm] = useState({ phoneNumberId: '', wabaId: '', accessToken: '', appSecret: '' });
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    api.whatsapp
      .getConfig()
      .then(res => {
        setStatus(res.whatsapp);
        setForm(f => ({ ...f, phoneNumberId: res.whatsapp.phoneNumberId || '', wabaId: res.whatsapp.wabaId || '' }));
      })
      .catch(err => setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not load WhatsApp settings' }))
      .finally(() => setLoading(false));
  }, []);

  const copy = (label: string, value?: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(null), 1500);
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await api.whatsapp.saveConfig({
        phoneNumberId: form.phoneNumberId.trim(),
        wabaId: form.wabaId.trim() || undefined,
        accessToken: form.accessToken.trim() || undefined,
        appSecret: form.appSecret.trim() || undefined
      });
      setStatus(res.whatsapp);
      setForm(f => ({ ...f, accessToken: '', appSecret: '' }));
      setMessage({ kind: 'ok', text: `Connected ${res.whatsapp.displayPhone || ''} (${res.whatsapp.verifiedName || 'verified'}).` });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not connect' });
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm('Disconnect the clinic WhatsApp number? Messages will open in WhatsApp for manual sending instead.')) return;
    setSaving(true);
    try {
      const res = await api.whatsapp.disconnect();
      setStatus(res.whatsapp);
      setMessage({ kind: 'ok', text: 'WhatsApp number disconnected.' });
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not disconnect' });
    } finally {
      setSaving(false);
    }
  };

  const createTemplates = async () => {
    setSaving(true);
    try {
      const res = await api.whatsapp.createRecommendedTemplates();
      const failed = res.results.filter(r => !r.ok);
      setMessage(
        failed.length
          ? { kind: 'error', text: failed.map(f => `${f.name}: ${f.message}`).join(' · ') }
          : { kind: 'ok', text: 'Templates submitted to Meta (clinic_message, appointment_reminder, report_ready). Approval usually takes minutes to hours.' }
      );
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Could not create templates' });
    } finally {
      setSaving(false);
    }
  };

  const field = 'mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs';

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-2xs space-y-4">
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
          <MessageCircle className="w-4 h-4 text-teal-700" />
          WhatsApp (clinic number)
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          Send messages, reminders and reports from your clinic&apos;s own WhatsApp Business number, and receive patient replies
          (text, photos, documents) directly in the Inbox.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading…
        </div>
      ) : (
        <>
          {status?.connected ? (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">
                    {status.displayPhone} · {status.verifiedName}
                  </div>
                  <div className="text-emerald-800/80">
                    Connected{status.qualityRating ? ` · quality ${status.qualityRating}` : ''}
                    {status.hasOwnToken ? ' · clinic token' : ' · platform token'}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={createTemplates} disabled={saving || !status.wabaId} className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 font-semibold disabled:opacity-50" title={status.wabaId ? '' : 'Add the WhatsApp Business Account ID first'}>
                  Create message templates
                </button>
                <button type="button" onClick={disconnect} disabled={saving} className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-700 font-semibold">
                  Disconnect
                </button>
              </div>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              Not connected. Until you connect a number, messages open in WhatsApp for staff to send by hand.
            </div>
          )}

          <details className="text-xs text-slate-600" open={!status?.connected}>
            <summary className="cursor-pointer font-semibold text-slate-800">How to get these details (one-time, ~15 minutes)</summary>
            <ol className="list-decimal pl-5 mt-2 space-y-1">
              <li>
                In{' '}
                <a className="text-teal-700 underline inline-flex items-center gap-0.5" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">
                  Meta for Developers <ExternalLink className="w-3 h-3" />
                </a>{' '}
                create an app (type <b>Business</b>) and add the <b>WhatsApp</b> product.
              </li>
              <li>
                Under <b>WhatsApp → API Setup</b>, add your clinic phone number and verify it by SMS/call. A number used on this
                API cannot be used in the normal WhatsApp app at the same time.
              </li>
              <li>
                Copy the <b>Phone number ID</b> and <b>WhatsApp Business Account ID</b> from that page.
              </li>
              <li>
                Create a permanent token: Business Settings → <b>System users</b> → add one with <b>whatsapp_business_messaging</b> and{' '}
                <b>whatsapp_business_management</b> permissions → Generate token.
              </li>
              <li>
                Under <b>WhatsApp → Configuration</b>, set the webhook below, then subscribe to the <b>messages</b> field. Copy the
                <b> App secret</b> from App settings → Basic.
              </li>
            </ol>
          </details>

          {(status?.webhookUrl || status?.verifyToken) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="font-bold text-slate-700 uppercase tracking-wide">Webhook callback URL</span>
                <button type="button" onClick={() => copy('url', status?.webhookUrl)} className="mt-1 w-full text-left px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono truncate flex items-center justify-between gap-2">
                  <span className="truncate">{status?.webhookUrl}</span>
                  <Copy className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                </button>
                {copied === 'url' && <span className="text-emerald-700">Copied</span>}
              </div>
              {status?.verifyToken && (
                <div>
                  <span className="font-bold text-slate-700 uppercase tracking-wide">Webhook verify token</span>
                  <button type="button" onClick={() => copy('token', status?.verifyToken)} className="mt-1 w-full text-left px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 font-mono truncate flex items-center justify-between gap-2">
                    <span className="truncate">{status?.verifyToken}</span>
                    <Copy className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  </button>
                  {copied === 'token' && <span className="text-emerald-700">Copied</span>}
                </div>
              )}
            </div>
          )}

          <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="font-bold text-slate-700 uppercase tracking-wide">Phone number ID</span>
              <input className={field} inputMode="numeric" required value={form.phoneNumberId} onChange={e => setForm({ ...form, phoneNumberId: e.target.value })} placeholder="e.g. 106540352242922" />
            </label>
            <label className="block">
              <span className="font-bold text-slate-700 uppercase tracking-wide">WhatsApp Business Account ID</span>
              <input className={field} inputMode="numeric" value={form.wabaId} onChange={e => setForm({ ...form, wabaId: e.target.value })} placeholder="needed for templates" />
            </label>
            <label className="block">
              <span className="font-bold text-slate-700 uppercase tracking-wide">Access token</span>
              <input
                className={field}
                type="password"
                autoComplete="off"
                value={form.accessToken}
                onChange={e => setForm({ ...form, accessToken: e.target.value })}
                placeholder={status?.hasOwnToken ? 'Saved · leave blank to keep' : status?.platformTokenAvailable ? 'Optional (platform token available)' : 'Permanent System User token'}
              />
            </label>
            <label className="block">
              <span className="font-bold text-slate-700 uppercase tracking-wide">App secret</span>
              <input
                className={field}
                type="password"
                autoComplete="off"
                value={form.appSecret}
                onChange={e => setForm({ ...form, appSecret: e.target.value })}
                placeholder={status?.hasOwnAppSecret ? 'Saved · leave blank to keep' : 'Verifies incoming webhooks'}
              />
            </label>
            <div className="sm:col-span-2 flex items-center justify-between gap-3 flex-wrap">
              <span className="text-[11px] text-slate-400">Token and secret are stored encrypted and never shown again.</span>
              <button type="submit" disabled={saving} className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-semibold disabled:opacity-60">
                {saving ? 'Checking with Meta…' : status?.connected ? 'Update connection' : 'Connect number'}
              </button>
            </div>
          </form>

          {message && (
            <div
              className={`p-2.5 rounded-lg text-xs flex gap-2 ${
                message.kind === 'ok' ? 'bg-emerald-50 border border-emerald-200 text-emerald-900' : 'bg-amber-50 border border-amber-200 text-amber-900'
              }`}
            >
              {message.kind === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
              <span>{message.text}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
};

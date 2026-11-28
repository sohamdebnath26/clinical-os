/**
 * WhatsApp Cloud API (Meta) integration — one WhatsApp Business number per clinic.
 *
 * Each clinic connects its own number in Settings (phone number ID, WhatsApp Business Account ID,
 * access token, app secret). Tokens/secrets are stored encrypted. Incoming webhooks are routed to
 * the clinic that owns the receiving phone_number_id.
 */
import crypto from 'crypto';

export interface WhatsAppClinicConfig {
  clinicId: string; // effective clinic owner doctor id
  phoneNumberId: string;
  wabaId?: string;
  displayPhone?: string;
  verifiedName?: string;
  qualityRating?: string;
  accessTokenEnc?: string; // empty → use platform token (WHATSAPP_ACCESS_TOKEN)
  appSecretEnc?: string; // empty → use platform secret (WHATSAPP_APP_SECRET)
  verifyToken: string; // per-clinic webhook verify token
  status: 'connected' | 'error';
  lastError?: string;
  connectedAt: string;
  updatedAt: string;
}

export interface WhatsAppPublicConfig {
  connected: boolean;
  phoneNumberId?: string;
  wabaId?: string;
  displayPhone?: string;
  verifiedName?: string;
  qualityRating?: string;
  status?: string;
  lastError?: string;
  hasOwnToken?: boolean;
  hasOwnAppSecret?: boolean;
  verifyToken?: string;
  webhookPath: string;
  connectedAt?: string;
  platformTokenAvailable: boolean;
}

export interface GraphError {
  code?: number;
  subcode?: number;
  message: string;
}

export interface SendResult {
  ok: boolean;
  messageId?: string;
  error?: GraphError;
}

export type OutgoingPayload =
  | { type: 'text'; text: string }
  | { type: 'document'; mediaId: string; filename: string; caption?: string }
  | { type: 'image'; mediaId: string; caption?: string }
  | {
      type: 'template';
      name: string;
      language: string;
      bodyParams?: string[];
    };

export const WINDOW_MS = 24 * 60 * 60 * 1000;

function graphBase(): string {
  const base = (process.env.WHATSAPP_GRAPH_BASE || 'https://graph.facebook.com').replace(/\/+$/, '');
  const version = process.env.WHATSAPP_GRAPH_VERSION || 'v21.0';
  return `${base}/${version}`;
}

// ---------- secrets at rest ----------

function encryptionKey(): Buffer {
  const material = process.env.WHATSAPP_TOKEN_KEY || process.env.SESSION_SECRET || '';
  if (!material) {
    throw new Error('Set SESSION_SECRET (or WHATSAPP_TOKEN_KEY) before saving WhatsApp credentials.');
  }
  return crypto.createHash('sha256').update(`clinical-os-whatsapp:${material}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return `v1.${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${enc.toString('base64url')}`;
}

export function decryptSecret(blob?: string): string {
  if (!blob) return '';
  try {
    const [v, iv, tag, data] = blob.split('.');
    if (v !== 'v1') return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function accessTokenFor(config: WhatsAppClinicConfig): string {
  return decryptSecret(config.accessTokenEnc) || (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_API_TOKEN || '').trim();
}

export function appSecretFor(config?: WhatsAppClinicConfig): string {
  return (config && decryptSecret(config.appSecretEnc)) || (process.env.WHATSAPP_APP_SECRET || '').trim();
}

export function toPublicConfig(config?: WhatsAppClinicConfig): WhatsAppPublicConfig {
  const platformTokenAvailable = Boolean(process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_API_TOKEN);
  if (!config) {
    return { connected: false, webhookPath: '/api/whatsapp/webhook', platformTokenAvailable };
  }
  return {
    connected: config.status === 'connected',
    phoneNumberId: config.phoneNumberId,
    wabaId: config.wabaId,
    displayPhone: config.displayPhone,
    verifiedName: config.verifiedName,
    qualityRating: config.qualityRating,
    status: config.status,
    lastError: config.lastError,
    hasOwnToken: Boolean(config.accessTokenEnc),
    hasOwnAppSecret: Boolean(config.appSecretEnc),
    verifyToken: config.verifyToken,
    webhookPath: '/api/whatsapp/webhook',
    connectedAt: config.connectedAt,
    platformTokenAvailable
  };
}

// ---------- phone numbers ----------

/** Digits only, with country code. 10-digit numbers are assumed local (default country code 91 = India). */
export function normalizePhone(raw: string, defaultCountryCode = process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || '91'): string {
  let digits = String(raw || '').replace(/\D/g, '').replace(/^00/, '');
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `${defaultCountryCode}${digits}`;
  return digits;
}

export function samePhone(a: string, b: string): boolean {
  const da = normalizePhone(a);
  const dbb = normalizePhone(b);
  return Boolean(da) && da === dbb;
}

// ---------- Graph API ----------

async function graph<T>(
  token: string,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  body?: unknown
): Promise<{ ok: true; data: T } | { ok: false; error: GraphError }> {
  if (!token) return { ok: false, error: { message: 'No WhatsApp access token configured for this clinic.' } };
  try {
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    const res = await fetch(`${graphBase()}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {})
      },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      signal: AbortSignal.timeout(20000)
    });
    const json = (await res.json().catch(() => ({}))) as { error?: { code?: number; error_subcode?: number; message?: string; error_user_msg?: string } } & T;
    if (!res.ok || json.error) {
      return {
        ok: false,
        error: {
          code: json.error?.code,
          subcode: json.error?.error_subcode,
          message: json.error?.error_user_msg || json.error?.message || `WhatsApp API error (HTTP ${res.status})`
        }
      };
    }
    return { ok: true, data: json };
  } catch (err) {
    return { ok: false, error: { message: err instanceof Error ? err.message : 'WhatsApp API request failed' } };
  }
}

/** Human-readable explanation for the most common Cloud API errors. */
export function explainGraphError(err?: GraphError): string {
  if (!err) return 'Unknown WhatsApp error';
  switch (err.code) {
    case 131047:
    case 131026:
      return 'This patient has not messaged the clinic in the last 24 hours. Send an approved template instead.';
    case 131030:
      return 'This phone number is not on the allowed test-recipient list for your WhatsApp number.';
    case 132001:
      return 'Template not found or not approved yet for this language.';
    case 131056:
      return 'Too many messages to this number in a short time. Try again in a minute.';
    case 190:
      return 'The WhatsApp access token is invalid or expired. Reconnect WhatsApp in Settings.';
    case 100:
      return `WhatsApp rejected the request: ${err.message}`;
    default:
      return err.message;
  }
}

export async function fetchNumberProfile(phoneNumberId: string, token: string) {
  return graph<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
    token,
    'GET',
    `/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating`
  );
}

export async function sendMessage(config: WhatsAppClinicConfig, to: string, payload: OutgoingPayload): Promise<SendResult> {
  const base: Record<string, unknown> = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizePhone(to)
  };
  if (payload.type === 'text') {
    Object.assign(base, { type: 'text', text: { preview_url: true, body: payload.text.slice(0, 4096) } });
  } else if (payload.type === 'document') {
    Object.assign(base, {
      type: 'document',
      document: { id: payload.mediaId, filename: payload.filename, ...(payload.caption ? { caption: payload.caption.slice(0, 1024) } : {}) }
    });
  } else if (payload.type === 'image') {
    Object.assign(base, { type: 'image', image: { id: payload.mediaId, ...(payload.caption ? { caption: payload.caption.slice(0, 1024) } : {}) } });
  } else {
    Object.assign(base, {
      type: 'template',
      template: {
        name: payload.name,
        language: { code: payload.language || 'en' },
        ...(payload.bodyParams && payload.bodyParams.length
          ? {
              components: [
                {
                  type: 'body',
                  parameters: payload.bodyParams.map(t => ({ type: 'text', text: String(t).slice(0, 1000) || '-' }))
                }
              ]
            }
          : {})
      }
    });
  }
  const r = await graph<{ messages?: Array<{ id?: string }> }>(
    accessTokenFor(config),
    'POST',
    `/${encodeURIComponent(config.phoneNumberId)}/messages`,
    base
  );
  if (!r.ok) return { ok: false, error: r.error };
  return { ok: true, messageId: r.data.messages?.[0]?.id };
}

export async function markAsRead(config: WhatsAppClinicConfig, messageId: string): Promise<void> {
  await graph(accessTokenFor(config), 'POST', `/${encodeURIComponent(config.phoneNumberId)}/messages`, {
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: messageId
  });
}

export async function uploadMedia(
  config: WhatsAppClinicConfig,
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<{ ok: true; id: string } | { ok: false; error: GraphError }> {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);
  const r = await graph<{ id?: string }>(accessTokenFor(config), 'POST', `/${encodeURIComponent(config.phoneNumberId)}/media`, form);
  if (!r.ok) return r;
  if (!r.data.id) return { ok: false, error: { message: 'WhatsApp did not return a media id' } };
  return { ok: true, id: r.data.id };
}

export async function downloadMedia(
  config: WhatsAppClinicConfig,
  mediaId: string
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const token = accessTokenFor(config);
  const meta = await graph<{ url?: string; mime_type?: string; file_size?: number }>(token, 'GET', `/${encodeURIComponent(mediaId)}`);
  if (!meta.ok || !meta.data.url) return null;
  if ((meta.data.file_size || 0) > 25 * 1024 * 1024) return null;
  try {
    const res = await fetch(meta.data.url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) return null;
    return { buffer: Buffer.from(await res.arrayBuffer()), mimeType: meta.data.mime_type || res.headers.get('content-type') || 'application/octet-stream' };
  } catch {
    return null;
  }
}

export interface TemplateSummary {
  name: string;
  language: string;
  status: string;
  category?: string;
  body?: string;
  paramCount: number;
}

export async function listTemplates(config: WhatsAppClinicConfig): Promise<{ ok: true; templates: TemplateSummary[] } | { ok: false; error: GraphError }> {
  if (!config.wabaId) return { ok: false, error: { message: 'Add the WhatsApp Business Account ID in Settings to use templates.' } };
  const r = await graph<{ data?: Array<{ name: string; language: string; status: string; category?: string; components?: Array<{ type: string; text?: string }> }> }>(
    accessTokenFor(config),
    'GET',
    `/${encodeURIComponent(config.wabaId)}/message_templates?fields=name,language,status,category,components&limit=200`
  );
  if (!r.ok) return r;
  const templates = (r.data.data || []).map(t => {
    const body = t.components?.find(c => c.type === 'BODY')?.text || '';
    const paramCount = new Set(body.match(/\{\{\d+\}\}/g) || []).size;
    return { name: t.name, language: t.language, status: t.status, category: t.category, body, paramCount };
  });
  return { ok: true, templates };
}

/** Utility templates every clinic needs. {{1}} patient name, then message-specific fields. */
export const RECOMMENDED_TEMPLATES: Array<{ name: string; body: string; example: string[] }> = [
  {
    name: 'clinic_message',
    body: 'Hello {{1}}, you have a new message from {{2}}: {{3}}\n\nReply here to continue the conversation.',
    example: ['Asha', 'Sunrise Skin Clinic', 'Your test results are ready to discuss.']
  },
  {
    name: 'appointment_reminder',
    body: 'Hello {{1}}, this is a reminder of your appointment at {{2}} on {{3}}.\n\nReply CONFIRM to confirm or CANCEL to cancel.',
    example: ['Asha', 'Sunrise Skin Clinic', '12 Dec 2026 at 10:30 AM']
  },
  {
    name: 'report_ready',
    body: 'Hello {{1}}, your {{2}} from {{3}} is ready. Reply here and we will send it to you.',
    example: ['Asha', 'prescription', 'Sunrise Skin Clinic']
  }
];

export async function createRecommendedTemplates(config: WhatsAppClinicConfig) {
  if (!config.wabaId) return [{ name: '*', ok: false, message: 'WhatsApp Business Account ID is missing.' }];
  const results: Array<{ name: string; ok: boolean; message: string }> = [];
  for (const t of RECOMMENDED_TEMPLATES) {
    const r = await graph<{ id?: string; status?: string }>(accessTokenFor(config), 'POST', `/${encodeURIComponent(config.wabaId)}/message_templates`, {
      name: t.name,
      language: 'en',
      category: 'UTILITY',
      components: [{ type: 'BODY', text: t.body, example: { body_text: [t.example] } }]
    });
    results.push(
      r.ok
        ? { name: t.name, ok: true, message: `Submitted (${r.data.status || 'PENDING'})` }
        : { name: t.name, ok: false, message: r.error.message }
    );
  }
  return results;
}

// ---------- webhooks ----------

export function verifySignature(rawBody: Buffer, header: string | undefined, secret: string): boolean {
  if (!secret || !header || !header.startsWith('sha256=')) return false;
  const expected = Buffer.from(`sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`);
  const given = Buffer.from(header);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

export interface IncomingMessageEvent {
  kind: 'message';
  phoneNumberId: string;
  waMessageId: string;
  from: string;
  profileName?: string;
  timestamp: number;
  type: string;
  text: string;
  media?: { id: string; mimeType?: string; filename?: string; kind: 'image' | 'document' | 'audio' | 'video' | 'sticker' };
}

export interface StatusEvent {
  kind: 'status';
  phoneNumberId: string;
  waMessageId: string;
  recipient: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  errorText?: string;
}

type AnyRecord = Record<string, any>;

export function parseWebhook(body: AnyRecord): Array<IncomingMessageEvent | StatusEvent> {
  const events: Array<IncomingMessageEvent | StatusEvent> = [];
  if (body?.object !== 'whatsapp_business_account' || !Array.isArray(body.entry)) return events;
  for (const entry of body.entry) {
    for (const change of entry?.changes || []) {
      const value: AnyRecord = change?.value || {};
      const phoneNumberId = String(value.metadata?.phone_number_id || '');
      if (!phoneNumberId) continue;
      const names = new Map<string, string>();
      for (const c of value.contacts || []) if (c?.wa_id) names.set(String(c.wa_id), c.profile?.name);

      for (const m of value.messages || []) {
        const type = String(m.type || 'unknown');
        let text = '';
        let media: IncomingMessageEvent['media'];
        switch (type) {
          case 'text':
            text = m.text?.body || '';
            break;
          case 'button':
            text = m.button?.text || m.button?.payload || '';
            break;
          case 'interactive':
            text = m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || '';
            break;
          case 'image':
          case 'document':
          case 'audio':
          case 'video':
          case 'sticker': {
            const part = m[type] || {};
            media = { id: String(part.id || ''), mimeType: part.mime_type, filename: part.filename, kind: type };
            text = part.caption || '';
            break;
          }
          case 'location':
            text = `📍 Location: ${m.location?.name ? `${m.location.name}, ` : ''}${m.location?.latitude}, ${m.location?.longitude}`;
            break;
          case 'reaction':
            text = m.reaction?.emoji ? `Reacted ${m.reaction.emoji}` : '';
            break;
          case 'contacts':
            text = '👤 Shared a contact card';
            break;
          default:
            text = `[Unsupported message type: ${type}]`;
        }
        events.push({
          kind: 'message',
          phoneNumberId,
          waMessageId: String(m.id || ''),
          from: String(m.from || ''),
          profileName: names.get(String(m.from || '')),
          timestamp: Number(m.timestamp || 0) * 1000 || Date.now(),
          type,
          text,
          media: media && media.id ? media : undefined
        });
      }

      for (const s of value.statuses || []) {
        const st = String(s.status || '').toLowerCase();
        if (!['sent', 'delivered', 'read', 'failed'].includes(st)) continue;
        events.push({
          kind: 'status',
          phoneNumberId,
          waMessageId: String(s.id || ''),
          recipient: String(s.recipient_id || ''),
          status: st as StatusEvent['status'],
          errorText: s.errors?.[0] ? explainGraphError({ code: s.errors[0].code, message: s.errors[0].title || s.errors[0].message || 'Delivery failed' }) : undefined
        });
      }
    }
  }
  return events;
}

/** Phone number IDs referenced in a webhook body (used to pick the right app secret). */
export function webhookPhoneNumberIds(body: AnyRecord): string[] {
  const ids = new Set<string>();
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      const id = change?.value?.metadata?.phone_number_id;
      if (id) ids.add(String(id));
    }
  }
  return [...ids];
}

export function isOptOut(text: string): boolean {
  return /^\s*(stop|unsubscribe|stop all|opt ?out)\s*$/i.test(text);
}

export function isOptIn(text: string): boolean {
  return /^\s*(start|unstop|subscribe|opt ?in)\s*$/i.test(text);
}

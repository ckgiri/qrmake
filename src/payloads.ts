// Builders for the text formats phone cameras recognise.

/** Backslash-escape the characters that are special in WIFI: and MECARD: strings. */
const escapeField = (value: string): string => value.replace(/([\\;,:"])/g, '\\$1');

export type WifiSecurity = 'WPA' | 'WEP' | 'SAE' | 'nopass';

export interface WifiOptions {
  ssid: string;
  /** Leave out for an open network. */
  password?: string;
  /** `'WPA'` covers WPA/WPA2 personal; `'SAE'` is WPA3-only. Default `'WPA'` with a password, `'nopass'` without. */
  security?: WifiSecurity;
  /** The network does not broadcast its SSID. */
  hidden?: boolean;
}

/** Join a Wi-Fi network: `WIFI:T:WPA;S:MyNet;P:secret;;`. */
export function wifi(options: WifiOptions): string {
  const { ssid, password, hidden } = options;
  if (typeof ssid !== 'string' || ssid === '') throw new TypeError('wifi: ssid must be a non-empty string');
  const security = options.security ?? (password ? 'WPA' : 'nopass');
  if (security !== 'nopass' && !password) throw new TypeError(`wifi: a password is required for ${security}`);
  let out = `WIFI:T:${security};S:${escapeField(ssid)};`;
  if (security !== 'nopass') out += `P:${escapeField(password!)};`;
  if (hidden) out += 'H:true;';
  return out + ';';
}

export interface EmailOptions {
  subject?: string;
  body?: string;
  cc?: string | string[];
  bcc?: string | string[];
}

const list = (v: string | string[]): string =>
  (Array.isArray(v) ? v : [v]).map((a) => encodeURIComponent(a).replace(/%40/g, '@')).join(',');

/** Compose an email: `mailto:` URL with optional subject, body, cc and bcc. */
export function email(to: string | string[], options: EmailOptions = {}): string {
  const params: string[] = [];
  if (options.cc) params.push('cc=' + list(options.cc));
  if (options.bcc) params.push('bcc=' + list(options.bcc));
  if (options.subject) params.push('subject=' + encodeURIComponent(options.subject));
  if (options.body) params.push('body=' + encodeURIComponent(options.body));
  return `mailto:${list(to)}${params.length ? '?' + params.join('&') : ''}`;
}

const phone = (number: string): string => {
  const cleaned = String(number).replace(/[\s().-]/g, '');
  if (!/^\+?[0-9*#,;pw]+$/i.test(cleaned)) throw new TypeError(`Invalid phone number: ${JSON.stringify(number)}`);
  return cleaned;
};

/** Call a number: `tel:+15551234567`. Spaces, dashes, dots and brackets are removed. */
export function tel(number: string): string {
  return 'tel:' + phone(number);
}

/** Send a text message: `SMSTO:+15551234567:Hello`. */
export function sms(number: string, message?: string): string {
  return `SMSTO:${phone(number)}${message ? ':' + message : ''}`;
}

/** A map location: `geo:48.8584,2.2945`. */
export function geo(latitude: number, longitude: number, altitude?: number): string {
  const check = (v: number, max: number, name: string) => {
    if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > max) throw new RangeError(`geo: invalid ${name} ${String(v)}`);
    return String(v);
  };
  let out = `geo:${check(latitude, 90, 'latitude')},${check(longitude, 180, 'longitude')}`;
  if (altitude !== undefined) out += ',' + check(altitude, Infinity, 'altitude');
  return out;
}

/** A link. Adds `https://` when there is no scheme. */
export function url(link: string): string {
  const trimmed = String(link).trim();
  if (!trimmed) throw new TypeError('url: link must be a non-empty string');
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : 'https://' + trimmed;
}

export interface ContactOptions {
  /** Full name, e.g. `'Jane Doe'`. */
  name: string;
  phone?: string | string[];
  email?: string | string[];
  url?: string;
  org?: string;
  title?: string;
  /** Postal address as one line. */
  address?: string;
  note?: string;
  /** `YYYY-MM-DD`. */
  birthday?: string;
}

const many = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

/** A contact card in MECARD format (compact; read by iOS and Android cameras). */
export function mecard(contact: ContactOptions): string {
  if (!contact?.name) throw new TypeError('mecard: name is required');
  const fields: string[] = [`N:${escapeField(contact.name)}`];
  if (contact.org) fields.push(`ORG:${escapeField(contact.org)}`);
  for (const p of many(contact.phone)) fields.push(`TEL:${escapeField(phone(p))}`);
  for (const e of many(contact.email)) fields.push(`EMAIL:${escapeField(e)}`);
  if (contact.url) fields.push(`URL:${escapeField(contact.url)}`);
  if (contact.address) fields.push(`ADR:${escapeField(contact.address)}`);
  if (contact.birthday) fields.push(`BDAY:${contact.birthday.replace(/-/g, '')}`);
  if (contact.note) fields.push(`NOTE:${escapeField(contact.note)}`);
  return `MECARD:${fields.join(';')};;`;
}

const escapeVCard = (value: string): string => value.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');

/** A contact card in vCard 3.0 format (more fields than MECARD, slightly larger). */
export function vcard(contact: ContactOptions): string {
  if (!contact?.name) throw new TypeError('vcard: name is required');
  const parts = contact.name.trim().split(/\s+/);
  const family = parts.length > 1 ? parts.pop()! : '';
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${escapeVCard(family)};${escapeVCard(parts.join(' '))};;;`, `FN:${escapeVCard(contact.name)}`];
  if (contact.org) lines.push(`ORG:${escapeVCard(contact.org)}`);
  if (contact.title) lines.push(`TITLE:${escapeVCard(contact.title)}`);
  for (const p of many(contact.phone)) lines.push(`TEL:${phone(p)}`);
  for (const e of many(contact.email)) lines.push(`EMAIL:${e}`);
  if (contact.url) lines.push(`URL:${contact.url}`);
  if (contact.address) lines.push(`ADR:;;${escapeVCard(contact.address)};;;;`);
  if (contact.birthday) lines.push(`BDAY:${contact.birthday}`);
  if (contact.note) lines.push(`NOTE:${escapeVCard(contact.note)}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

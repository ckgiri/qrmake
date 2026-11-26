import {
  encode, capacity, isQRCode, QRError,
  type QRCode, type QRInput, type QROptions,
} from './encoder';
import { toSVG, toPNG, toDataURL, toTerminal, toText } from './render';
import { wifi, email, tel, sms, geo, url, mecard, vcard } from './payloads';

export {
  encode, capacity, isQRCode, QRError,
  type QRCode, type QRInput, type QROptions, type Segment, type SegmentInfo, type Capacity,
  type ErrorCorrectionLevel, type Mode, type MaskPattern,
} from './encoder';
export {
  toSVG, toPNG, toDataURL, toTerminal, toText,
  type RenderInput, type SVGOptions, type PNGOptions, type DataURLOptions, type TerminalOptions, type TextOptions,
} from './render';
export {
  wifi, email, tel, sms, geo, url, mecard, vcard,
  type WifiOptions, type WifiSecurity, type EmailOptions, type ContactOptions,
} from './payloads';

export interface QRMake {
  /** Encode text, bytes or segments as a QR code matrix. */
  (input: QRInput, options?: QROptions): QRCode;
  encode: typeof encode;
  capacity: typeof capacity;
  isQRCode: typeof isQRCode;
  toSVG: typeof toSVG;
  toPNG: typeof toPNG;
  toDataURL: typeof toDataURL;
  toTerminal: typeof toTerminal;
  toText: typeof toText;
  wifi: typeof wifi;
  email: typeof email;
  tel: typeof tel;
  sms: typeof sms;
  geo: typeof geo;
  url: typeof url;
  mecard: typeof mecard;
  vcard: typeof vcard;
  QRError: typeof QRError;
}

/** Encode text, bytes or segments as a QR code. Same as `encode`, with every other export attached. */
const qrmake = ((input: QRInput, options?: QROptions) => encode(input, options)) as QRMake;

Object.assign(qrmake, {
  encode, capacity, isQRCode, toSVG, toPNG, toDataURL, toTerminal, toText,
  wifi, email, tel, sms, geo, url, mecard, vcard, QRError,
});

export { qrmake };
export default qrmake;

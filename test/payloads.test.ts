import { describe, expect, it } from 'vitest';
import qrmake, { email, geo, mecard, sms, tel, url, vcard, wifi } from '../src/index';
import { read } from './reader';

describe('wifi', () => {
  it('builds the WIFI: string', () => {
    expect(wifi({ ssid: 'Home', password: 'secret' })).toBe('WIFI:T:WPA;S:Home;P:secret;;');
    expect(wifi({ ssid: 'Cafe' })).toBe('WIFI:T:nopass;S:Cafe;;');
    expect(wifi({ ssid: 'Old', password: 'abcde', security: 'WEP', hidden: true })).toBe('WIFI:T:WEP;S:Old;P:abcde;H:true;;');
    expect(wifi({ ssid: 'New', password: 'pw', security: 'SAE' })).toBe('WIFI:T:SAE;S:New;P:pw;;');
  });

  it('escapes special characters', () => {
    expect(wifi({ ssid: 'My;Net,"x":y\\z', password: 'p;a:s,s"\\' })).toBe(String.raw`WIFI:T:WPA;S:My\;Net\,\"x\"\:y\\z;P:p\;a\:s\,s\"\\;;`);
  });

  it('validates', () => {
    expect(() => wifi({ ssid: '' })).toThrow(/ssid/);
    expect(() => wifi({ ssid: 'x', security: 'WPA' })).toThrow(/password is required/);
  });

  it('encodes', () => {
    const text = wifi({ ssid: 'Home', password: 'secret' });
    const qr = qrmake(text);
    expect(new TextDecoder().decode(read(qr.modules, qr.size).bytes)).toBe(text);
  });
});

describe('email', () => {
  it('builds mailto: URLs', () => {
    expect(email('a@b.co')).toBe('mailto:a@b.co');
    expect(email('a@b.co', { subject: 'Hi there', body: 'Line 1\nA&B' })).toBe('mailto:a@b.co?subject=Hi%20there&body=Line%201%0AA%26B');
    expect(email(['a@b.co', 'c@d.co'], { cc: 'e@f.co', bcc: ['g@h.co'] })).toBe('mailto:a@b.co,c@d.co?cc=e@f.co&bcc=g@h.co');
    expect(email('odd?name@b.co')).toBe('mailto:odd%3Fname@b.co');
  });
});

describe('tel, sms', () => {
  it('cleans numbers', () => {
    expect(tel('+1 (555) 010-0199')).toBe('tel:+15550100199');
    expect(tel('555.0100')).toBe('tel:5550100');
    expect(sms('+1 555 0100')).toBe('SMSTO:+15550100');
    expect(sms('+1 555 0100', 'On my way: 5 min')).toBe('SMSTO:+15550100:On my way: 5 min');
    expect(() => tel('call me')).toThrow(/Invalid phone number/);
  });
});

describe('geo', () => {
  it('builds geo: URIs', () => {
    expect(geo(48.8584, 2.2945)).toBe('geo:48.8584,2.2945');
    expect(geo(-33.85, 151.2, 30)).toBe('geo:-33.85,151.2,30');
    expect(() => geo(91, 0)).toThrow(/latitude/);
    expect(() => geo(0, NaN)).toThrow(/longitude/);
  });
});

describe('url', () => {
  it('adds https:// when missing', () => {
    expect(url('example.com')).toBe('https://example.com');
    expect(url(' http://x.y ')).toBe('http://x.y');
    expect(url('mailto:a@b.c')).toBe('mailto:a@b.c');
    expect(() => url('  ')).toThrow();
  });
});

describe('mecard, vcard', () => {
  const contact = {
    name: 'Jane Q. Doe',
    phone: ['+1 555 0100', '555-0101'],
    email: 'jane@example.com',
    url: 'https://jane.example',
    org: 'Acme; Inc',
    title: 'CTO',
    address: '1 Main St, Springfield',
    note: 'Line 1\nLine 2',
    birthday: '1990-02-03',
  };

  it('MECARD', () => {
    expect(mecard(contact)).toBe(
      String.raw`MECARD:N:Jane Q. Doe;ORG:Acme\; Inc;TEL:+15550100;TEL:5550101;EMAIL:jane@example.com;URL:https\://jane.example;ADR:1 Main St\, Springfield;BDAY:19900203;NOTE:Line 1` + '\nLine 2;;',
    );
    expect(mecard({ name: 'A' })).toBe('MECARD:N:A;;');
    expect(() => mecard({} as never)).toThrow(/name/);
  });

  it('vCard 3.0', () => {
    expect(vcard(contact).split('\r\n')).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Doe;Jane Q.;;;',
      'FN:Jane Q. Doe',
      String.raw`ORG:Acme\; Inc`,
      'TITLE:CTO',
      'TEL:+15550100',
      'TEL:5550101',
      'EMAIL:jane@example.com',
      'URL:https://jane.example',
      'ADR:;;1 Main St\\, Springfield;;;;',
      'BDAY:1990-02-03',
      'NOTE:Line 1\\nLine 2',
      'END:VCARD',
    ]);
    expect(vcard({ name: 'Cher' })).toContain('N:;Cher;;;');
    expect(() => vcard({ name: '' })).toThrow(/name/);
  });
});

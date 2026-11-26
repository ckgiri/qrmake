# Changelog

All notable changes to this package are documented here. This project follows [Semantic Versioning](https://semver.org/).

## 1.2.0 - Unreleased

Package metadata only. No code or behavior changes.
- Package metadata: author, funding link, homepage, repository and issue tracker in `package.json`, and the copyright holder in `LICENSE`.

## 1.0.0 - 2026-11-26

First release.

- `qrmake()` / `encode()`: a from-scratch ISO/IEC 18004 QR encoder. Versions 1-40, error correction L/M/Q/H, Reed-Solomon over GF(256), all 8 mask patterns with penalty scoring, BCH-coded format and version information.
- Automatic smallest version, and optimal splitting of text into numeric, alphanumeric and byte segments. Optional kanji mode (`kanji: true`) and UTF-8 ECI header (`eci: true`).
- Options to force `version`, `mask`, `mode` and `ecl`, limit `minVersion`/`maxVersion`, or raise the level for free with `boostEcl`.
- Input as a string (UTF-8), a `Uint8Array` of raw bytes, or an array of explicit segments.
- Returns a `QRCode` matrix with `version`, `size`, `ecl`, `mask`, `segments`, `modules`, `get(x, y)` and `toArray()`.
- `toSVG()`: one compact `<path>`, colours, transparent background, margin, scale or size, rounded modules (`radius`), accessible `title`, XML-escaped attributes.
- `toPNG()`: synchronous 1-bit PNG with a built-in deflate encoder; no zlib, canvas or `Buffer`. Hex colours with alpha, exact `size` in pixels.
- `toDataURL()` (PNG or SVG), `toTerminal()` (half-block, `invert`, `small`, `ansi`), `toText()`.
- Payload helpers with proper escaping: `wifi()`, `email()`, `sms()`, `tel()`, `geo()`, `url()`, `mecard()`, `vcard()`.
- `capacity()` for the characters that fit per mode, `isQRCode()`, `QRError`.
- `qrmake` CLI: print to the terminal or write `.svg`, `.png` and `.txt` files; reads stdin.
- ESM + CommonJS, TypeScript types, zero dependencies.

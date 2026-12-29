# Royal Chess — الشطرنج الملكي

A mobile-first, bilingual (Arabic RTL / English LTR), offline-capable Chess web application built with Vite and vanilla JavaScript (ES modules).

**Author:** Zein Ali (زين علي)

## Status

Step 1 of 4 complete:
- Design system with obsidian/charcoal surfaces and gold/amber accents
- Bilingual EN/AR i18n with instant RTL/LTR switching and persistence
- Native Web Crypto local encryption layer (`secureStorage`)
- Hash-based router (`#/splash`, `#/menu`, `#/game`, `#/learn`, `#/about`) with Android back-button support
- Animated Splash screen, Main Menu (with AI setup sheet and reserved Resume slot), placeholder Game & Learn screens, and About/Settings panel
- Synthesized Web Audio SFX and haptic feedback
- PWA manifest & Workbox service worker (`vite-plugin-pwa`)
- GitHub Pages deploy workflow

Upcoming steps add the interactive chessboard & offline AI (Step 2), Learn & Tactics (Step 3), and final deployment polish (Step 4).

## Scripts

```bash
npm install        # Install dependencies
npm run dev        # Start Vite dev server
npm run build      # Build production bundle into dist/
npm run preview    # Preview the production build locally
npm run check:i18n # Verify EN/AR dictionary key parity and non-empty strings
npm run test:crypto# Run Web Crypto tests (Node 20+)
npm run make:icons # Regenerate PNG app icons in public/icons/
```

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`, which runs `npm ci`, builds with `base: './'`, and deploys `dist/` to GitHub Pages. `package-lock.json` is committed and must remain tracked for `npm ci`.

## Local Encryption Threat Model

`src/security/crypto.js` uses only the native Web Crypto API (AES-GCM-256, PBKDF2-SHA-256 with 310,000 iterations, SHA-256) and stores a random, non-extractable device key in IndexedDB.

- **What it protects against:** casual inspection of `localStorage` and naive tampering (AES-GCM authentication tags reject modified ciphertexts).
- **What it does NOT protect against:** an attacker who can read the client source code, run JavaScript in the same origin (XSS), or inspect/control the device and browser profile. Client-side encryption is not unbreakable and is not a substitute for server-side security.
- **Graceful fallback:** when Web Crypto or IndexedDB is unavailable (for example, insecure HTTP or restricted browser modes), `secureStorage` runs in plain mode with an explicit marker and never claims plain data is encrypted.

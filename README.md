# Royal Chess — الشطرنج الملكي

A mobile-first, bilingual (Arabic RTL / English LTR), offline-capable Chess Progressive Web App (PWA) built with Vite, vanilla JavaScript (ES modules), and `chess.js`.

**Author:** Zein Ali (زين علي)

## Features (Phase 1 Complete)

- **Design System & Bilingual UI**: Obsidian/charcoal surfaces with gold/amber accents, 3 board themes (`Obsidian Gold`, `Classic Walnut`, `Slate Blue`), CSS logical properties everywhere, 48px+ touch targets, safe-area insets, landscape layout, and `prefers-reduced-motion` support. Instant EN (LTR) / AR (RTL) switching while keeping the chessboard, coordinates, and SAN history strictly `dir="ltr"`.
- **Full Chess Game & Offline AI**: Complete `chess.js` rules (check, checkmate, stalemate, castling, en passant, promotion picker, threefold repetition, 50-move rule, insufficient material). 5-level iterative-deepening alpha-beta minimax AI with quiescence search running in a dedicated ES module Web Worker, move history drawer, captured pieces with material advantage, undo (player + AI reply), restart/resign confirms, synthesized Web Audio SFX, haptics, and automatic encrypted game saving with **Resume Game**.
- **Learn & Tactics**: 3 progressive tiers (22 validated items) — Piece Movement (`6`), Special Rules (`4`), and Tactics & Puzzles (`3` Forks, `3` Pins, `3` Skewers, `3` Mate in 1) — with 2-tap hints, reset, instant feedback, explanations, and persistent progress.
- **Navigation & PWA**: Hash-based router (`#/splash`, `#/menu`, `#/game`, `#/learn`, `#/about`) with Android/browser Back-button support, Web App Manifest, and Workbox offline precaching (`vite-plugin-pwa`).

## AI Difficulty Levels

| Level | Name | Approx. Strength | Opening Book | Behavior |
| --- | --- | --- | --- | --- |
| L1 | Beginner | ~600 | First 6 plies | Depth 2 + qdepth 2, wide safety margin (`400cp`), human opening bonuses, soft randomness (`temp 110`, `10%` slip inside safe moves), finds mate in 1 ~95% of the time. Avoids hanging queen/rook for free. |
| L2 | Casual | ~900 | First 8 plies | Depth 2 + qdepth 2, safety margin (`250cp`), human opening bonuses, moderate randomness (`temp 70`, `6%` slip inside safe moves), always finds mate in 1. |
| L3 | Intermediate | ~1250 | First 10 plies | Depth 3 + qdepth 1, tight safety margin (`150cp`), human opening bonuses, low randomness (`temp 40`, `3%` slip), always finds mate in 1. |
| L4 | Advanced | ~1600 | Full book lines | Depth 3–4 (~1s cap), strict safety margin (`80cp`), small randomness (`temp 18`, `0%` slip), no opening bias bonuses. |
| L5 | Master | ~2000+ | Full book lines | Depth 4+ (~1.5s cap), always selects the strongest evaluated move (`temp 0`), realistic win conversion (avoids stalemate/repetition when clearly winning). |

## Scripts

```bash
npm ci                   # Clean install from package-lock.json (used in CI)
npm run dev              # Start Vite dev server
npm run build            # Build production bundle into dist/
npm run preview          # Preview the production build locally
npm run check:i18n       # Verify EN/AR dictionary key parity and non-empty strings
npm run test:crypto      # Run Web Crypto tests (Node 20+)
npm run test:ai          # Run AI legality, time-cap, and full-game tests
npm run validate:puzzles # Validate all lesson/puzzle FENs, solutions, mates, and i18n keys
npm run make:icons       # Regenerate PNG app icons in public/icons/
```

## Build & Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`, which runs `npm ci`, builds with `base: './'` (so assets and the AI worker resolve under GitHub Pages sub-paths), and deploys `dist/` to GitHub Pages via `actions/deploy-pages`.

- `package-lock.json` is committed and must remain tracked for `npm ci`.
- On a new repository, enable Pages in **Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Local Encryption Threat Model

`src/security/crypto.js` uses only the native Web Crypto API (AES-GCM-256, PBKDF2-SHA-256 with 310,000 iterations, SHA-256) and stores a random, non-extractable device key in IndexedDB.

- **What it protects against:** casual inspection of `localStorage` and naive tampering (AES-GCM authentication tags reject modified ciphertexts).
- **What it does NOT protect against:** an attacker who can read the client source code, run JavaScript in the same origin (XSS), or inspect/control the device and browser profile. Client-side encryption is not unbreakable and is not a substitute for server-side security.
- **Graceful fallback:** when Web Crypto or IndexedDB is unavailable (for example, insecure HTTP or restricted browser modes), `secureStorage` runs in plain mode with an explicit marker and never claims plain data is encrypted.

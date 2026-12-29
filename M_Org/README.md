# M-ORG Standalone (FastAPI + SQLite + React + Wireframe 3D Brain)

A local-first, installable web app for organizing projects, notes, meetings, calendar deadlines, Kanban to-dos, and Gemini-powered project agents — with full multi-user accounts, Google Sign-In, and username-based project sharing (`View only` & `Can edit`).

## Quick Start (Local Computer + Phone on Wi-Fi)

1. **Copy environment config and add your Gemini API key** (optional — you can also paste your personal Gemini key inside the Account menu after signing in):
   ```bash
   cp .env.example .env
   # Edit .env and set GEMINI_API_KEY=your-key-here
   ```
2. **Start the app**:
   - **macOS / Linux**: `./start.sh`
   - **Windows**: `start.bat`
3. **Open in your browser**:
   - On your computer: `http://localhost:8000`
   - On your phone (same Wi-Fi): `http://<your-computer-lan-ip>:8000` — then tap **Share → Add to Home Screen** (iOS) or **Install app** (Android) to use M-ORG like a native app.

## Accounts & Team Sharing

- **Username / Email + Password**: Works immediately out of the box (scrypt salted password hashing + HTTP-only session cookies).
- **Sign in with Google**: Create a Web OAuth Client ID in Google Cloud Console, add `http://localhost:8000` to **Authorized JavaScript origins**, and set `GOOGLE_CLIENT_ID=...` in `.env`.
- **Sharing by `@username`**: Open any project you own → click **Share** → enter a teammate's `@username` and choose **View only** (`view`) or **Can edit** (`edit`). View-only collaborators can browse everything in the project, while all edit/delete/AI-mutation actions are blocked on both UI and server (`403 Forbidden`).

### Pre-seeded Local Demo Accounts (password: `demo1234`)
- `@alex` — Owner of **Website Redesign**, **Acme Connect 2027**, and **Q1 Mobile Onboarding**
- `@sarah` — **Can edit** on *Website Redesign*, **View only** on *Acme Connect 2027*
- `@marcus` — **View only** on *Website Redesign*, **Can edit** on *Acme Connect 2027*

## Gemini AI Setup

M-ORG defaults to **Google Gemini** (`gemini-2.5-flash`). You can either:
- Set `GEMINI_API_KEY=...` in `.env` (shared across local accounts), **or**
- Open the **Account menu** (top-right) and click **Set key** under **Gemini AI Key** to store your personal key.

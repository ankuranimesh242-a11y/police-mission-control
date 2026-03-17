# Police Mission Control

Mission-control prototype for an AI-assisted police first-responder badge.

This project was built as part of the Human-Centered AI / Human-Centered Design for AI group assignment. The prototype focuses on how wearable AI, mission-control software, and companion devices can support first responders in high-pressure situations through better situational awareness, hands-free communication, translation support, and safer information flow.

## Project overview

The system simulates a police response environment where a badge worn by officers connects to a central command interface and, when needed, a companion phone device. The design goal is not full production deployment. It is a realistic interactive prototype showing how multiple AI-assisted components can work together in one workflow.

Core idea:
- officer badge collects signals and supports field interaction
- command dashboard aggregates the situation in real time
- companion device supports field capture tasks such as ID scanning
- AI helps with speech, translation, transcription, and operator support

## What the prototype demonstrates

- Tactical mission-control dashboard for active incidents
- Live officer overview with status, position, and communication context
- Hands-free voice workflow for field interaction
- Translation support for multilingual encounters
- OCR-based Swedish ID / license-card scanning flow
- Companion device workflow for photo capture and field-side interaction
- Alerting, transcript history, and debrief support
- Error-handling and fallback-oriented design for unreliable real-world conditions

## Main features

### 1) Command dashboard
The main React dashboard presents a map-based mission view, officer panels, alerts, communications, transcription feed, and debrief flow. It supports scenario-driven police operations and acts as the central operator interface.

### 2) Hands-free interaction
The project includes a hands-free workflow for voice-triggered interaction. It supports browser-based speech handling and backend-assisted audio processing paths, designed for field conditions where manual interaction should be minimized.

### 3) Translation support
A dedicated translation flow detects and processes multilingual speech segments, then surfaces transcript and translated output for the operator. This is especially useful in encounters where officers and civilians do not share the same language.

### 4) ID scanning and lookup
The prototype includes OCR-based document scanning for Swedish identity / driving-license style cards. Images can be captured, processed, parsed, corrected manually, and surfaced in the UI.

### 5) Companion device flow
A separate companion web app supports mobile-side workflows such as capture requests, scan history, live follow-up, and mirrored UI state.

### 6) Responsible AI and fallback logic
The project is designed as a human-centered prototype, not an autonomous policing system. The operator remains in control. The system emphasizes assistive support, transparency, manual override, and practical fallback behavior.

## Tech stack

### Frontend
- React
- TypeScript
- Vite
- Tailwind CSS
- React Router
- Vitest

### Backend / companion services
- FastAPI
- Python
- faster-whisper
- Google Cloud Speech-to-Text
- Google Cloud Translation
- Tesseract / OCR-related preprocessing

### Prototype / integration areas
- speech-to-text
- translation
- OCR / ID parsing
- map-based incident visualization
- event streaming / SSE
- mobile companion workflow

## Repository structure

```text
.
├── src/                      # Main mission-control frontend
├── companion/                # Companion device web app
├── handsfree_companion/      # Python backend for speech/OCR/translator flows
├── docs/handbook/            # Feature and operational docs
├── public/                   # Static assets
├── scripts/                  # Validation and local test scripts
├── deploy/                   # Deployment notes / service files
├── PROJECT_INDEX.md          # Runtime endpoints and project notes
└── DEVLOG.md                 # Development history
```

## Local development

### 1) Frontend
```bash
npm install
npm run dev
```

Runs the main UI on:
- `http://127.0.0.1:3002/police-mission-control/`

### 2) Python backend
Create a virtual environment inside `handsfree_companion/` and install dependencies:

```bash
cd handsfree_companion
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Then start the backend from the project root:

```bash
handsfree_companion/.venv/bin/python -m uvicorn handsfree_companion.server:app --host 127.0.0.1 --port 3003
```

### 3) Companion app
In a separate terminal:

```bash
npm --prefix companion install
npm --prefix companion run dev
```

Runs on:
- `http://127.0.0.1:3004/police-companion/`

## Build

```bash
npm run build
npm run preview
```

## Tests

Frontend:
```bash
npm test
```

Backend tests are located under:
- `handsfree_companion/tests/`

## Public GitHub note

Before pushing this project to a public repository, review and sanitize:
- hardcoded hostnames
- internal Tailscale URLs
- project-specific cloud identifiers
- deployment notes containing local paths
- any docs that expose internal runtime details

Do not commit:
- `.env` files
- service-account JSON files
- local OCR fixtures
- runtime-generated transcripts or state files

## Why this project matters

This prototype explores a difficult human-centered AI problem: how to assist first responders without overloading them, replacing them, or hiding uncertainty. The project treats AI as a support layer for perception, communication, and coordination rather than an autonomous decision-maker.

## Credits

Built as a group project for Human-Centered AI / Human-Centered Design for AI.

Group members:
- Ankur Animesh
- Carl Jarving
- Maja Sellén
- Sigvard Widmark
- Rebecka Tärby

## Suggested portfolio subtitle

AI-assisted mission-control and badge prototype for first responders, combining transcription, translation, document scanning, companion-device workflows, and human-centered dashboard design.

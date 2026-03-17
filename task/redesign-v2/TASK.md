# TASK: AIDA Dashboard Redesign v2

**Priority:** HIGH  
**Type:** UI Redesign + Feature Addition  
**Repo:** `/home/sigge/.openclaw/workspace-eitri-dev1-senior-engineer-architect/repos/police-mission-control`  
**Port:** 3001  
**Reference images:** `task/redesign-v2/references/ref-1-sigge.png`, `ref-2-sigge.png`, `ref-3-sigge.png`  
**External references:**
- SAAB SAFE Police: https://www.saab.com/products/integrated-command-and-control-for-police
- Motorola CommandCentral CAD: https://www.motorolasolutions.com/en_us/products/command-center-software/public-safety-software/voice-and-computer-aided-dispatch/commandcentral-cad.html

---

## SCENARIO

The demo scenario is: **Domestic disturbance / close relationship violence.**

Police respond to a call about a woman being hit in an apartment. The man speaks some Arabic. Police separate the people. Possible knife involved. Pace is calm/methodical, NOT fast-paced action.

ALL mock data (transcripts, alerts, officer status, comms) must be coherent with this ONE scenario.

---

## CHANGES (numbered to match Sigge's feedback)

### 1. Live Transcription Feed (`TranscriptionFeed.tsx`)
- **Replace ALL example transcripts** with the domestic disturbance scenario
- Generate realistic radio transcript examples:
  - Dispatch assigns units to address
  - Officers arrive, describe scene (woman crying, man agitated)
  - Man speaks some Arabic — officer requests interpreter support
  - Officers separate the couple into different rooms
  - One officer reports possible knife on kitchen counter
  - Situation de-escalated, man detained, ambulance requested for woman
- Transcripts should be **slower paced** (not rapid-fire updates)
- Keep timestamp format, but space them out (30s–2min between entries)

### 2. GPS/Tactical Map (`TacticalMap.tsx`)

#### 2a. Apartment View (Default)
- Replace current drifting/panning map with a **static bird's-eye apartment floor plan**
- Generate a **3-bedroom apartment layout**: living room, kitchen, 3 bedrooms, bathroom, hallway
- Officers (2-3 dots) move within the apartment
- Map does NOT drift or pan — it stays centered and static
- Furniture outlines (couch, table, bed) for realism

#### 2b. City Map View (Toggle Button)
- Add a **toggle button** to switch between Apartment View ↔ City View
- City map: shows a wider area with **multiple active situations**:
  - Gun sighting (north side)
  - Ongoing assault (downtown)
  - Robbery in progress (east)
  - The current domestic call (marked as primary)
- Show GPS dots for **police cars** (car icon) and **officers on foot** (person icon)
- Larger map = smaller icons (proper scaling)
- Style: dark theme, similar to reference images (CommandCentral CAD style)

#### 2c. Fullscreen Expand
- Add an **expand arrow/button** between panels that makes the map fill the entire window
- Should be a clean toggle (expand ↔ collapse back to panel)

### 3. Communications Panel (`CommsPanel.tsx`) — Walkie-Talkie Demo

**This is the key demo feature.**

- Each officer has a **push-to-talk button**
- **Press and hold** → starts recording from Mac's microphone
  - Show **recording state**: red indicator, waveform visualization, timer
  - Visual indicator on the officer's avatar/card AND on the GPS map (pulsing ring)
- **Release** → immediately plays back through Mac speakers
  - Small delay before playback (to prevent feedback/echo — "rönngång")
  - Show playback state briefly
- **Technical:** Use Web Audio API + `getUserMedia()` for mic access
- Must be configurable for input/output devices (see #3b)

#### 3b. Demo Config Menu
- Add a **settings/config panel** (gear icon, accessible from top bar or comms panel)
- Options:
  - Select audio input device (microphone)
  - Select audio output device (speakers)
  - Playback delay (ms slider, default ~500ms)
  - Demo mode toggles (apartment/city scenario)
- This is for **demonstration setup** — not end-user facing

### 4. Top Bar Cleanup (`TopBar.tsx`)
- **Remove "AI Accuracy"** indicator entirely
- Keep: incident info, time, officer count, status indicators
- Refer to reference images for cleaner top bar style

### 5. ID Lookup (`IDLookup.tsx`) — Driver's License OCR
- When pressing "ID Lookup" button, open a **modal dialog**
- Modal allows **uploading an image** of a driver's license
- Auto-transcribe/extract fields:
  - Full name
  - Date of birth
  - License number
  - Address
  - License class
  - Expiry date
  - Photo (display it)
- Use basic OCR simulation (mock data is fine for demo — extract from filename or show pre-filled data)
- Display extracted data in a clean card layout

### 6. Alerts & Threats (`AlertsPanel.tsx`)
- **Match the domestic disturbance scenario:**
  - "Possible weapon (knife) reported at scene"
  - "Subject has prior domestic violence record"
  - "Interpreter needed — Arabic speaker"
  - "Ambulance dispatched to location"
  - "Children potentially present — welfare check"
- Threat level indicators (color-coded: red/amber/yellow)
- Remove any generic/unrelated alerts

### 7. Panel Expand Fix (`PanelExpand.tsx`)
- **Critical UX bug:** Expand buttons currently hover over and block text content
- Fix: position expand controls in a **fixed corner** (top-right of each panel)
- They should NOT overlap or obscure any panel content
- Make them subtle but accessible (small icon, appears on panel hover)

### 8. Visual Design Overhaul
- **Color scheme:** Adopt darker, more professional palette inspired by reference images
  - Dark navy/charcoal backgrounds
  - Accent colors: blue for active, amber for warnings, red for critical
  - White/light text on dark backgrounds
  - Subtle borders, no harsh contrasts
- **Layout:** Reference the CommandCentral CAD and SAAB SAFE screenshots
  - Clean grid layout
  - Professional, not gamified
  - Information-dense but organized

---

## REFERENCE IMAGES (in task/redesign-v2/references/)

- `ref-1-sigge.png` — Sigge's reference for city map layout (CAD-style dark theme with incident markers)
- `ref-2-sigge.png` — Additional reference layout
- `ref-3-sigge.png` — Additional reference layout
- Study these carefully for color palette, density, and layout inspiration

---

## TECHNICAL NOTES

- **Port:** 3001 (configured in vite.config.ts)
- **Framework:** React + Vite + Tailwind + shadcn/ui
- **Audio:** Use Web Audio API + MediaDevices API for walkie-talkie
- **No backend required** — all data is mock/client-side
- **Must work in Chrome on macOS** (primary demo device)

---

## WORKFLOW

1. Do NOT commit or push without approval
2. When ready, post to Discord #agent-requests (1476168129993506905):
   - Files changed summary
   - Proposed commit message
   - What to test
3. Wait for Sigge's approval before any git operations

---

## ACCEPTANCE CRITERIA

- [ ] All transcript data matches domestic disturbance scenario
- [ ] Apartment floor plan (3 bedroom) renders as static bird's-eye view
- [ ] City map toggle works with multiple incident types
- [ ] Map expand to fullscreen works
- [ ] Walkie-talkie push-to-talk records mic + plays back with delay
- [ ] Audio device config menu accessible
- [ ] Visual indicators for transmitting (both in comms panel and on map)
- [ ] ID Lookup modal with license upload + field extraction
- [ ] Alerts match scenario
- [ ] Panel expand buttons don't block text
- [ ] Color scheme matches reference style (dark, professional)
- [ ] AI Accuracy removed from top bar
- [ ] Runs on port 3001, works in Chrome on macOS

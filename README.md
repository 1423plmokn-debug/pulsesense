# PulseSense AI — Real-Time Biomedical PPG Monitoring & Grounded Cloud AI Platform

[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React + TypeScript](https://img.shields.io/badge/React%20%2B%20TypeScript-18.3%20%7C%205.7-61DAFB?logo=react&logoColor=111827)](https://react.dev/)
[![Arduino Nano](https://img.shields.io/badge/Hardware-Arduino%20Nano%20V3%20(CH340)-00979D?logo=arduino&logoColor=white)](https://docs.arduino.cc/hardware/nano/)
[![MAX30102](https://img.shields.io/badge/Sensor-MAX30102%20Optical%20PPG-E11D48)](https://www.analog.com/en/products/max30102.html)
[![Gemini 3.5 Flash](https://img.shields.io/badge/AI-Gemini%203.5%20Flash-4285F4?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![SQLite WAL](https://img.shields.io/badge/Database-SQLite%20(WAL%20Mode)-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/wal.html)

**PulseSense AI** is an end-to-end educational and experimental biomedical engineering platform that captures raw **100 Hz** optical fingertip photoplethysmography (PPG) signals from a **MAX30102** sensor via an **Arduino Nano**, processes them in real time through a deterministic **SciPy/NumPy DSP engine**, persists session telemetry in **SQLite (WAL mode)**, delivers **grounded Gemini 3.5 Flash** analytical insights, generates **A4 PDF & Excel-ready CSV reports**, and renders an interactive **2.5D React + TypeScript** web dashboard.

> [!NOTE]
> PulseSense AI is built for **educational and experimental biomedical engineering**. All SpO2 values are experimental estimates gated by signal quality, and the platform is **not** a certified medical device.

---

## Table of Contents

1. [Academic Team & Affiliation](#1-academic-team--affiliation)
2. [End-to-End System Architecture](#2-end-to-end-system-architecture)
3. [Hardware Design & Direct 4-Wire Wiring](#3-hardware-design--direct-4-wire-wiring)
4. [Unified Serial Frame Protocol](#4-unified-serial-frame-protocol)
5. [Biomedical Signal Processing (DSP Engine)](#5-biomedical-signal-processing-dsp-engine)
6. [Database Schema (SQLite with WAL Mode)](#6-database-schema-sqlite-with-wal-mode)
7. [Grounded Cloud AI Integration (Gemini 3.5 Flash)](#7-grounded-cloud-ai-integration-gemini-35-flash)
8. [Web Dashboard & Platform Features](#8-web-dashboard--platform-features)
9. [Project Folder Structure & Complete Windows Setup Guide](#9-project-folder-structure--complete-windows-setup-guide)
10. [Educational & Non-Medical Safety Disclaimer](#10-educational--non-medical-safety-disclaimer)

---

## 1. Academic Team & Affiliation

- **University:** Middle Technical University
- **Department:** Department of Electronic & Artificial Intelligence Engineering Technologies
- **Group:** Section 5

| # | Team Member |
| :-: | :--- |
| 1 | **Al-Mahdi Qusay Ghadhban** |
| 2 | **Mohammed Basheer Mohammed** |
| 3 | **Ahmed Ammar Faseeh** |
| 4 | **Sarah Samer Mahdi** |
| 5 | **Fatima Mohammed Abdul-Moneim** |

---

## 2. End-to-End System Architecture

```text
+-----------------------------------------------------------------------------------+
|                          1. OPTICAL ACQUISITION LAYER                             |
|  [MAX30102 Red (660nm) + IR (880nm) PPG Sensor]                                   |
|     |-- 400 Hz internal sampling / 4x hardware averaging -> 100 Hz 18-bit ADC     |
|     v  I2C (100 kHz Standard Mode, SDA=A4, SCL=A5, 4-wire direct)                 |
|  [Arduino Nano V3 (ATmega328P / CH340)]                                           |
|     |-- Disables ATmega328P internal 5V I2C pull-ups                              |
|     |-- Frames ASCII packets: $PPG,<timestamp_ms>,<red>,<ir>*<XX>\n               |
+-----------------------------------------------------------------------------------+
                                        |
                                        | USB-C Serial (115200 baud)
                                        v
+-----------------------------------------------------------------------------------+
|                        2. FASTAPI BACKEND & DSP ENGINE                            |
|  [SerialManager / Simulator] ---> [Protocol Parser & XOR Checksum Validator]      |
|                                          |                                        |
|                                          v                                        |
|  [DSP Pipeline (backend/app/dsp/)]                                                |
|     |-- 3rd-Order Zero-Phase Butterworth SOS Bandpass (0.5 - 4.0 Hz)              |
|     |-- Beer-Lambert Absorption Inversion                                         |
|     |-- Systolic Peak Detection + MAD/Median Outlier Rejection -> BPM & IBI       |
|     |-- Time-Domain HRV (RMSSD, SDNN in ms)                                       |
|     |-- 5-Factor Signal Quality Index (SQI 0-100) + Safety Gating                 |
|     |-- Experimental Ratio-of-Ratios SpO2 (Maxim Empirical Quadratic Curve)       |
|                                          |                                        |
|          +-------------------------------+-------------------------------+        |
|          |                               |                               |        |
|          v                               v                               v        |
|  [WebSocket /ws/live]        [SQLite (WAL Mode, 8 Tables)]     [ReportLab + MPL]  |
|   Real-time 100Hz/10Hz        sessions, metrics_timeseries,     A4 PDF & UTF-8    |
|   telemetry broadcast         zlib-compressed raw_ppg_chunks    BOM CSV exports   |
|                                          |                                        |
|                                          v                                        |
|                        [Grounded Gemini 3.5 Flash Service]                        |
|                         Structured SQLite summaries only                          |
|                         Zero-hallucination & strict error reporting               |
+-----------------------------------------------------------------------------------+
                                        |
                                        | REST API + WebSocket (JSON)
                                        v
+-----------------------------------------------------------------------------------+
|                     3. REACT + TYPESCRIPT 2.5D WEB DASHBOARD                      |
|  [Main 2.5D Dashboard]  [Live Monitor]  [History & Analytics]  [AI Center & Chat] |
|  [Reports (PDF / CSV)]  [Device & Settings (COM Scanner)]      [EN (LTR) / AR(RTL)]|
+-----------------------------------------------------------------------------------+
```

---

## 3. Hardware Design & Direct 4-Wire Wiring

PulseSense AI uses a clean **4-wire direct connection** between an Arduino Nano V3 and a MAX30102 breakout module without an external BSS138 level shifter.

### Bill of Materials

- **Arduino Nano V3** (ATmega328P, CH340 USB-Serial, USB-C, 5V logic)
- **MAX30102 Optical PPG Breakout Module** (must include onboard 3.3V & 1.8V LDO voltage regulators and onboard I2C pull-ups)
- **400-Point Solderless Breadboard**
- **4× Male-to-Female Jumper Wires** (20–30 cm)
- **USB-C Data Cable**
- **Custom Project Enclosure** (Arduino Nano seated inside on the breadboard; MAX30102 sensor flush-mounted externally on the top cover with strain-relief cabling to minimize motion artifacts)

### Exact 4-Wire Pinout Table

| MAX30102 Pin | Arduino Nano Pin | Function |
| :--- | :--- | :--- |
| **VIN** | **5V** | 5V supply input to the breakout's onboard 3.3V / 1.8V regulators |
| **GND** | **GND** | Common ground reference |
| **SDA** | **A4** | I2C Data line |
| **SCL** | **A5** | I2C Clock line (`100 kHz` Standard Mode) |

*(Leave `INT`, `IRD`, and `RD` unconnected.)*

> [!IMPORTANT]
> **I2C Bus Safety Note:** Standard ATmega328P `Wire.begin()` enables internal pull-up resistors toward `5V`, which can stress or corrupt a `3.3V`/`1.8V` MAX30102 I2C bus. The firmware ([pulsesense_nano.ino](file:///c:/Users/NomoorPC/OneDrive/Desktop/pulsesense/firmware/pulsesense_nano/pulsesense_nano.ino)) explicitly calls `digitalWrite(SDA, LOW); digitalWrite(SCL, LOW);` after `Wire.begin()` and `particleSensor.begin()` to **disable internal 5V pull-ups** and configures the I2C clock to **`100 kHz` (`I2C_CLOCK_HZ = 100000UL`)** for reliable signal integrity across 20–30 cm external jumper wires.

---

## 4. Unified Serial Frame Protocol

All communication between the Arduino Nano and the FastAPI backend (`backend/app/hardware/protocol.py`) uses a checksum-verified ASCII line protocol over **115200 baud** USB Serial.

- **Data Frame Format:**
  ```text
  $PPG,<timestamp_ms>,<red>,<ir>*<XX>\n
  ```
  - Example: `$PPG,12345,84210,91050*3A`
- **Hardware Error Frame Format:**
  ```text
  $ERR,MAX30102_NOT_FOUND*<XX>\n
  ```
- **Acquisition Parameters:**
  - **Effective Sampling Rate:** `100 Hz` (MAX30102 configured at `400 Hz` internal sample rate with `4x` hardware FIFO averaging).
  - **ADC Resolution:** `18-bit` (`411 µs` pulse width, `16384` ADC range, valid values clamped to `[0 .. 262143]`).
  - **LED Drive:** Red + IR dual-LED mode (`ledMode = 2`, balanced drive `0x32` / ~10 mA to avoid optical saturation).
  - **Checksum Validation:** 8-bit XOR checksum of all characters strictly between `$` and `*`, formatted as 2-digit uppercase hexadecimal (`*XX`). Frames failing checksum or range validation are safely discarded and logged.

---

## 5. Biomedical Signal Processing (DSP Engine)

Every stage of the deterministic DSP pipeline resides in `backend/app/dsp/` and operates on a rolling **8.0-second** window (`800` samples at `100 Hz`, minimum `3.0` seconds for initial estimates, metrics updated every `10` samples / `10 Hz`):

1. **Zero-Phase Bandpass Filtering & Beer-Lambert Inversion (`filters.py`):**
   - Subtracts the median DC baseline and applies a **zero-phase 3rd-order Butterworth SOS bandpass filter** (`sosfiltfilt`, `0.5–4.0 Hz`, corresponding to `30–240 BPM`).
   - Inverts the optical PPG waveform in accordance with the **Beer-Lambert law** (higher arterial blood volume during systole absorbs more light, producing a downward raw optical dip that maps to an upward systolic pulse peak).
2. **Heart Rate & IBI Estimation (`heart_rate.py`):**
   - Detects systolic peaks (`scipy.signal.find_peaks`) with adaptive prominence and physiological minimum peak spacing (`35–220 BPM`).
   - Applies physiological Inter-Beat Interval (IBI) bounds and **MAD / median outlier rejection** to suppress ectopic/artifact spikes and compute stable **BPM** and valid IBIs.
3. **Heart Rate Variability (`hrv.py`):**
   - Computes time-domain HRV metrics from `>= 4` validated IBIs (capped against non-physiological artifacts `> 300 ms`):
     - **RMSSD (ms):** Root mean square of successive IBI differences.
     - **SDNN (ms):** Standard deviation of normal-to-normal IBIs.
4. **Experimental SpO2 Estimation (`spo2.py`):**
   - Computes the Red/IR **Ratio-of-Ratios**:
     $$R = \frac{AC_{\text{Red}} / DC_{\text{Red}}}{AC_{\text{IR}} / DC_{\text{IR}}}$$
   - Applies Maxim's empirical quadratic calibration curve (`-45.060 * R² + 30.354 * R + 94.845`, clamped to `[70.0, 100.0]`, valid `R` in `[0.2, 2.2]`).
5. **5-Factor Signal Quality Index & Safety Gating (`signal_quality.py`):**
   - Evaluates **SQI (0–100)** across five deterministic factors:
     1. **Finger Presence Threshold:** `DC_IR >= 25,000` (otherwise `no_finger`, SQI = `0`).
     2. **ADC Saturation / Rail Check:** Flags samples near `0` (`<= 100`) or `18-bit` saturation (`>= 258,000`).
     3. **Perfusion Index (PI %):** `(AC_ptp / DC) * 100`, penalizing low perfusion (`< 0.15%`) and extreme motion spikes (`> 15.0%`).
     4. **High-Frequency Motion Noise & Crest Factor:** Compares `5–20 Hz` motion-band energy against `0.5–4.0 Hz` cardiac-band energy.
     5. **Rhythm Regularity:** Evaluates beat-detection valid ratio and IBI coefficient of variation.
   - **Strict Safety Suppression:** Suppresses `BPM` when `SQI < 50` and strictly suppresses experimental `SpO2` (`null`) whenever `SQI < 65` so noisy readings are never presented as valid biometrics.

---

## 6. Database Schema (SQLite with WAL Mode)

Local persistence (`backend/app/db/database.py` & `models.py`) uses **SQLite** configured with `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;`, `PRAGMA synchronous=NORMAL;`, and `PRAGMA busy_timeout=5000;`.

### 8 Normalized Tables

| Table | Purpose |
| :--- | :--- |
| `sessions` | Recording session metadata, duration, status, device source, and aggregated summary metrics (avg/min/max BPM, RMSSD, SDNN, SpO2, PI, SQI). |
| `metrics_timeseries` | 1 Hz / 10 Hz downsampled physiological telemetry points (`bpm`, `spo2`, `rmssd`, `sdnn`, `sqi`, `perfusion_index`, `signal_state`) for fast charting. |
| `raw_ppg_chunks` | **zlib-compressed** binary chunks of raw 100 Hz Red/IR/Filtered PPG waveforms for lossless historical replay without database bloat. |
| `ai_analyses` | Grounded Gemini 3.5 Flash analysis records (`session_summary`, `anomaly_review`, `baseline_comparison`), model ID, language, and structured JSON payloads. |
| `ai_chat_messages` | Multi-turn conversation history for the context-aware AI Assistant. |
| `reports` | Generated A4 PDF and UTF-8 CSV report registry with file paths and metadata. |
| `device_logs` | Timestamped hardware connection, COM port, checksum, and sensor diagnostic events. |
| `app_settings` | Persisted application preferences (UI language, default mode, serial baud rate, AI configuration). |

**Why WAL Mode + Hybrid Chunked Storage?**  
SQLite WAL (Write-Ahead Logging) allows concurrent reads from the REST API, WebSocket broadcaster, and report generator while live session writes occur at 100 Hz without `database is locked` errors. Storing raw 100 Hz waveforms in `zlib`-compressed `raw_ppg_chunks` while keeping `metrics_timeseries` lightweight ensures fast analytics queries and minimal disk footprint.

---

## 7. Grounded Cloud AI Integration (Gemini 3.5 Flash)

The AI layer (`backend/app/services/ai_service.py`, `ai_feature_builder.py`, `ai_provider.py`) integrates **Google Gemini 3.5 Flash** (`google-genai` SDK) with strict engineering guardrails:

### 4 AI Capabilities
1. **Session Summary:** Structured physiological overview of a completed recording (HR range, HRV stability, SQI quality distribution, and experimental SpO2 availability).
2. **Motion-Artifact vs. Physiological Shift Review:** Distinguishes genuine heart-rate/HRV shifts from low-SQI motion artifacts or low-perfusion intervals.
3. **7-Session Personal Baseline Comparison:** Compares a target session against the user's rolling 7-session historical baseline.
4. **Context-Aware Grounded AI Assistant:** Interactive multi-turn Q&A grounded in selected session summaries or personal trends.

### Zero-Hallucination & Zero-Fake-Fallback Policy
- **Structured Summaries Only:** Only compact, deterministic JSON feature summaries computed from SQLite are sent to Gemini—never raw 100 Hz sample arrays.
- **No Fabricated Values:** If a metric such as `SpO2` is `null` due to low SQI suppression, the prompt enforces explicitly explaining that it was suppressed rather than inventing a number.
- **Local Secrets Only:** `GEMINI_API_KEY` is stored strictly in `backend/.env` (excluded via `.gitignore`) and never exposed to the frontend or committed to Git.
- **Zero Fake Fallbacks:** Missing API keys, invalid configurations, or upstream Gemini errors return explicit, structured HTTP errors rather than silent mock responses.

---

## 8. Web Dashboard & Platform Features

The React + TypeScript + Tailwind CSS frontend (`frontend/src/`) provides **7 top-level navigation sections** covering all **9 functional views**, with full **bilingual English (LTR) & Arabic (RTL)** support:

1. **Main 2.5D Dashboard:** Transparent BPM-synced 3D anatomical heart visualization, **60 FPS HTML5 Canvas** PPG oscilloscope, 56-dot SQI quality matrix, mini biometric cards, rhythm stability card, AI insight preview, and a Sessions Timeline calendar.
2. **Live Monitor:** Dedicated real-time streaming view with start/stop session recording controls, live Red/IR & filtered PPG traces, signal-state badges, and instant metric readouts.
3. **History & Analytics:** Browse saved sessions, inspect full-resolution **PPG waveform replay** from `raw_ppg_chunks`, and run **2–5 session side-by-side comparisons**.
4. **AI Center:** Trigger and browse grounded Gemini 3.5 Flash analyses (Session Summary, Motion-Artifact Review, 7-Session Baseline Comparison).
5. **AI Assistant:** Multi-turn grounded conversational interface linked to your recorded sessions.
6. **Reports:** Generate and download **A4 PDF** reports (built with **ReportLab** + **Matplotlib** waveform/trend charts) and **Excel-ready UTF-8 BOM CSV** exports.
7. **Device & Settings:** Windows **COM Port Scanner** with automatic **CH340** USB-Serial detection, baud rate & simulator controls, **Gemini Live Connection Tester**, and language/theme preferences.

---

## 9. Project Folder Structure & Complete Windows Setup Guide

### Folder Structure

```text
pulsesense/
├── .gitignore
├── README.md
├── firmware/
│   ├── WIRING_GUIDE.md
│   └── pulsesense_nano/
│       └── pulsesense_nano.ino       # Arduino Nano + MAX30102 100 Hz acquisition firmware
├── backend/
│   ├── .env.example                  # Environment template (copy to .env locally)
│   ├── pytest.ini
│   ├── requirements.txt
│   ├── data/                         # Local SQLite DB & WAL files (gitignored)
│   ├── exports/                      # Generated PDF & CSV reports (gitignored)
│   ├── tests/                        # 24 automated pytest verification tests
│   └── app/
│       ├── main.py                   # FastAPI entrypoint & lifespan manager
│       ├── api/                      # REST routes & WebSocket /ws/live
│       ├── core/                     # Config, logging, runtime state
│       ├── db/                       # SQLite WAL engine, 8 ORM models, seed
│       ├── dsp/                      # Filters, BPM, HRV, SpO2, 5-factor SQI
│       ├── hardware/                 # SerialManager, protocol parser, simulator
│       ├── schemas/                  # Pydantic v2 request/response schemas
│       └── services/                 # Sessions, analytics, Gemini AI, PDF/CSV reports
└── frontend/
    ├── index.html
    ├── package.json
    ├── tailwind.config.js
    ├── vite.config.ts
    ├── public/assets/
    └── src/
        ├── App.tsx
        ├── components/               # 2.5D Dashboard, History, Common UI
        ├── hooks/                    # WebSocket live stream hook
        ├── i18n/                     # English (LTR) & Arabic (RTL) context
        ├── pages/                    # Live, History, AI Center, Assistant, Reports, Settings
        ├── services/                 # Typed REST API client
        └── types/                    # TypeScript domain interfaces
```

### Complete Windows Setup Guide

#### Step A: Upload Arduino Firmware
1. Install the **WCH CH341SER** USB-Serial driver if your Arduino Nano CH340 does not appear under **Device Manager → Ports (COM & LPT)**.
2. Open **Arduino IDE** → **Sketch → Include Library → Manage Libraries...**, search for **`SparkFun MAX3010x`**, and install **SparkFun MAX3010x Pulse and Proximity Sensor Library**.
3. Open [pulsesense_nano.ino](file:///c:/Users/NomoorPC/OneDrive/Desktop/pulsesense/firmware/pulsesense_nano/pulsesense_nano.ino).
4. Select **Tools → Board → Arduino Nano**, **Processor → ATmega328P (Old Bootloader)** *(or **ATmega328P** depending on your board)*, and your **COMx** port.
5. Click **Upload**, then **close the Arduino Serial Monitor** so the COM port is free for the Python backend.

#### Step B: Configure `backend/.env`
Copy `backend/.env.example` to `backend/.env` and set your Gemini API key:
```powershell
cd backend
Copy-Item .env.example .env
```
Edit `backend/.env` and set:
```ini
GEMINI_API_KEY=your_api_key_here
GEMINI_MODEL=gemini-3.5-flash
```

#### Step C: Install & Start the FastAPI Backend (Windows PowerShell)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

#### Step D: Install & Start the React Vite Frontend (New PowerShell Terminal)
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser, navigate to **Device & Settings**, click **Scan COM Ports**, select your `COMx` (**CH340 Detected**), and click **Connect Arduino**.

#### Step E: Run the Full 24-Test Automated Verification Suite
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pytest
```

---

## 10. Educational & Non-Medical Safety Disclaimer

**PulseSense AI** is developed exclusively as an **educational and experimental biomedical engineering project** at Middle Technical University.

- All **SpO2** readings are **experimental estimates** derived from an uncalibrated empirical Ratio-of-Ratios curve and are strictly suppressed whenever Signal Quality Index (SQI < 65) indicates instability.
- PulseSense AI is **not** a medical device and must **not** be used for clinical diagnosis, patient monitoring, triage, or treatment decisions.

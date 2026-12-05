# PulseSense AI — Hardware Wiring & Arduino Upload Guide

> **Educational & Experimental Platform:** Not a certified medical device.

---

## 1. Direct 4-Wire Connection (No BSS138 Level Shifter)

This setup connects an **Arduino Nano V3 (ATmega328P / CH340, 5V)** seated on a 400-point breadboard directly to a **MAX30102 Breakout Module** via **20–30 cm Male-to-Female jumper wires**.

> [!IMPORTANT]
> **Pre-Power Safety Check:** Before connecting `VIN` to `5V`, inspect the back/front of your MAX30102 breakout PCB to verify it has **onboard voltage regulators** (typically two small 5-pin/6-pin black SMD chips providing `3.3V` and `1.8V` to the MAX30102 IC, such as the standard purple MH-ET LIVE or red/green GY-MAX30102 breakout boards).
> The accompanying firmware (`pulsesense_nano.ino`) explicitly disables the ATmega328P's internal 5V I2C pull-up resistors (`digitalWrite(SDA, LOW); digitalWrite(SCL, LOW);`) and runs Standard Mode `100 kHz` I2C for clean communication over 20–30 cm external wires.

### Pin Mapping Table

| MAX30102 Pin | Arduino Nano Pin | Wire Color Suggestion | Function |
| :--- | :--- | :--- | :--- |
| **VIN** | **5V** | Red | Regulated 5V supply to onboard 3.3V/1.8V LDOs |
| **GND** | **GND** | Black | Common ground reference |
| **SDA** | **A4** | Blue / Green | I2C Data (ATmega328P internal pull-up disabled in firmware) |
| **SCL** | **A5** | Yellow / White | I2C Clock (`100 kHz` Standard Mode) |

*(Leave `INT`, `IRD`, and `RD` unconnected.)*

### Enclosure & Cable Routing Tips
- Seat the Arduino Nano firmly across the center channel of your 400-point breadboard inside the project box.
- Route the 4 Male-to-Female jumper wires (20–30 cm) neatly out of the box to the fixed MAX30102 sensor pad.
- Add a **strain-relief cable tie** (or zip-tie/heat-shrink sleeve) where the 4 wires exit the enclosure and near the sensor header so finger placement never tugs on the breadboard pins.
- Avoid pressing directly on the exposed metal solder pads underneath the MAX30102 sensor; cover the back of the sensor pad with electrical tape or foam tape.

---

## 2. Arduino IDE Setup & Firmware Upload (Windows)

1. **Install CH340 USB-Serial Driver (if needed):**
   - Plug the Arduino Nano into a Windows USB port.
   - Open **Device Manager → Ports (COM & LPT)**. If you see `USB-SERIAL CH340 (COMx)`, the driver is ready. If an unknown USB2.0-Serial device appears with a yellow warning icon, install the official WCH `CH341SER` Windows driver.
2. **Install Required Library:**
   - Open **Arduino IDE** → **Sketch → Include Library → Manage Libraries...**
   - Search for **`SparkFun MAX3010x`** and install **"SparkFun MAX3010x Pulse and Proximity Sensor Library"** by SparkFun Electronics.
3. **Open the Sketch:**
   - Open `firmware/pulsesense_nano/pulsesense_nano.ino` in Arduino IDE.
4. **Select Board, Processor & Port:**
   - **Tools → Board → Arduino AVR Boards → Arduino Nano**
   - **Tools → Processor → ATmega328P (Old Bootloader)** *(if upload fails to sync, try **ATmega328P** depending on your Nano clone)*
   - **Tools → Port → COMx** *(your CH340 COM port)*
5. **Upload & Free the COM Port:**
   - Click **Upload (→)** and wait for `Done uploading.`
   - *(Optional quick check)*: Open **Serial Monitor** at **`115200` baud**; you should see frames like `$PPG,12345,84210,91050*XX` streaming at 100 Hz (or `$ERR,MAX30102_NOT_FOUND*XX` if a wire is loose).
   - **CRITICAL:** **Close Arduino Serial Monitor** (and Arduino IDE Serial Plotter) before connecting from PulseSense AI — Windows only allows one program to open a `COM` port at a time.

---

## 3. Connecting in the PulseSense AI Web App

1. Start the FastAPI backend and React frontend:
   ```powershell
   # Terminal 1 (Backend)
   cd c:\Users\NomoorPC\OneDrive\Desktop\pulsesense\backend
   .\.venv\Scripts\Activate.ps1
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

   # Terminal 2 (Frontend)
   cd c:\Users\NomoorPC\OneDrive\Desktop\pulsesense\frontend
   npm run dev
   ```
2. Open `http://localhost:5173` in your browser.
3. Go to **Device & Settings → Device Center**.
4. Click **Scan COM Ports**, select your `COMx` port (flagged with **CH340 Detected**), verify Baud Rate is **`115200`**, and click **Connect Arduino**.
5. Place your fingertip gently and steadily on the MAX30102 optical window (do not press too hard, as excessive pressure restricts capillary blood flow and lowers Perfusion Index).
6. Switch to **Dashboard** or **Live Monitor** to view your real-time PPG waveform, Heart Rate, HRV, SQI, and experimental SpO2 estimate, or start recording a session.

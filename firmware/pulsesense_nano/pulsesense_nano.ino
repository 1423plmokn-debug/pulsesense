/*
 * PulseSense AI — Arduino Nano (ATmega328P / CH340) + MAX30102 Firmware
 *
 * Educational & experimental biomedical PPG acquisition firmware.
 * Not a certified medical device.
 *
 * Direct 4-Wire Connection (NO BSS138):
 *   MAX30102 VIN -> Arduino Nano 5V  (only on breakout boards with onboard regulators)
 *   MAX30102 GND -> Arduino Nano GND
 *   MAX30102 SDA -> Arduino Nano A4
 *   MAX30102 SCL -> Arduino Nano A5
 *
 * Protocol Format (115200 baud, 100 Hz):
 *   $PPG,<millis_ms>,<red>,<ir>*<XX>\n
 *   $ERR,MAX30102_NOT_FOUND*<XX>\n
 */

#include <Wire.h>
#include <stdio.h>
#include "MAX30105.h"

static const uint32_t SERIAL_BAUD_RATE = 115200UL;
static const uint32_t I2C_CLOCK_HZ = 100000UL;
static const uint32_t MAX_ADC_18BIT = 262143UL;
static const uint32_t RETRY_INTERVAL_MS = 2000UL;
static const uint32_t LED_BLINK_ERROR_MS = 250UL;

MAX30105 particleSensor;

static bool sensorReady = false;
static uint32_t lastRetryMs = 0;
static uint32_t lastErrorBlinkMs = 0;
static bool ledState = false;
static uint16_t sampleCounter = 0;

static void enforceSafeI2CBus(void) {
  // Disable ATmega328P internal 5V pull-up resistors on SDA (A4) & SCL (A5)
  // so the MAX30102 breakout's onboard 3.3V/1.8V pull-ups define bus voltage.
  digitalWrite(SDA, LOW);
  digitalWrite(SCL, LOW);
  Wire.setClock(I2C_CLOCK_HZ);
}

static uint8_t computeXorChecksum(const char *payload) {
  uint8_t checksum = 0;
  for (size_t i = 0; payload[i] != '\0'; ++i) {
    checksum ^= static_cast<uint8_t>(payload[i]);
  }
  return checksum;
}

static void emitFramedPayload(const char *payload) {
  char frame[64];
  uint8_t checksum = computeXorChecksum(payload);
  snprintf(frame, sizeof(frame), "$%s*%02X\n", payload, static_cast<unsigned int>(checksum));
  Serial.print(frame);
}

static void configureMax30102(void) {
  // 400 Hz internal sample rate / 4x hardware averaging = 100 Hz clean PPG stream
  const byte ledBrightness = 50;   // 0x32 (~10 mA balanced LED drive, avoids saturation)
  const byte sampleAverage = 4;
  const byte ledMode = 2;          // Red + IR
  const int sampleRate = 400;
  const int pulseWidth = 411;      // 18-bit ADC resolution (0..262143)
  const int adcRange = 16384;

  particleSensor.setup(
    ledBrightness,
    sampleAverage,
    ledMode,
    sampleRate,
    pulseWidth,
    adcRange
  );
  particleSensor.clearFIFO();
}

static bool initSensor(void) {
  Wire.begin();
  enforceSafeI2CBus();

  if (!particleSensor.begin(Wire, I2C_SPEED_STANDARD)) {
    // Re-disable internal pull-ups because MAX30105::begin calls Wire.begin()
    enforceSafeI2CBus();
    return false;
  }

  // Re-disable internal 5V pull-ups after MAX30105::begin()
  enforceSafeI2CBus();
  configureMax30102();
  return true;
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);

  Serial.begin(SERIAL_BAUD_RATE);

  sensorReady = initSensor();
  if (!sensorReady) {
    lastRetryMs = millis();
    lastErrorBlinkMs = lastRetryMs;
    emitFramedPayload("ERR,MAX30102_NOT_FOUND");
  }
}

void loop() {
  const uint32_t nowMs = millis();

  if (!sensorReady) {
    if ((nowMs - lastErrorBlinkMs) >= LED_BLINK_ERROR_MS) {
      lastErrorBlinkMs = nowMs;
      ledState = !ledState;
      digitalWrite(LED_BUILTIN, ledState ? HIGH : LOW);
    }

    if ((nowMs - lastRetryMs) >= RETRY_INTERVAL_MS) {
      lastRetryMs = nowMs;
      sensorReady = initSensor();
      if (!sensorReady) {
        emitFramedPayload("ERR,MAX30102_NOT_FOUND");
      } else {
        sampleCounter = 0;
        digitalWrite(LED_BUILTIN, HIGH);
        ledState = true;
      }
    }
    return;
  }

  particleSensor.check();

  while (particleSensor.available()) {
    uint32_t red = particleSensor.getFIFORed();
    uint32_t ir = particleSensor.getFIFOIR();
    particleSensor.nextSample();

    if (red > MAX_ADC_18BIT) {
      red = MAX_ADC_18BIT;
    }
    if (ir > MAX_ADC_18BIT) {
      ir = MAX_ADC_18BIT;
    }

    char payload[48];
    const unsigned long tsMs = static_cast<unsigned long>(millis());
    snprintf(
      payload,
      sizeof(payload),
      "PPG,%lu,%lu,%lu",
      tsMs,
      static_cast<unsigned long>(red),
      static_cast<unsigned long>(ir)
    );
    emitFramedPayload(payload);

    // Heartbeat LED toggle every 50 samples (~0.5 s at 100 Hz)
    sampleCounter++;
    if (sampleCounter >= 50) {
      sampleCounter = 0;
      ledState = !ledState;
      digitalWrite(LED_BUILTIN, ledState ? HIGH : LOW);
    }
  }
}

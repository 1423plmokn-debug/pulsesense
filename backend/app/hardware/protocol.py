"""Unified NMEA-style ASCII serial frame protocol for MAX30102 PPG streaming."""

from __future__ import annotations

import re
from dataclasses import dataclass
from enum import Enum

MAX_ADC_VALUE = 262_143  # 18-bit MAX30102 ADC maximum (2^18 - 1)
_INT_PATTERN = re.compile(r"^-?\d+$")
_HEX2_PATTERN = re.compile(r"^[0-9A-Fa-f]{2}$")


@dataclass(frozen=True, slots=True)
class PPGFrame:
    """Single decoded MAX30102 sample frame."""

    timestamp_ms: int
    red: int
    ir: int


class ParseStatus(str, Enum):
    """Outcome codes returned by `parse_ppg_frame`."""

    OK = "OK"
    EMPTY = "EMPTY"
    MALFORMED = "MALFORMED"
    CHECKSUM_MISMATCH = "CHECKSUM_MISMATCH"
    OUT_OF_RANGE = "OUT_OF_RANGE"


@dataclass(frozen=True, slots=True)
class ParseResult:
    """Structured non-throwing parse result for incoming serial lines."""

    status: ParseStatus
    frame: PPGFrame | None = None
    error: str | None = None


def compute_xor_checksum(payload: str) -> str:
    """Compute 2-character uppercase hex XOR checksum of ASCII bytes in payload."""
    checksum = 0
    for byte in payload.encode("ascii"):
        checksum ^= byte
    return f"{checksum:02X}"


def encode_ppg_frame(timestamp_ms: int, red: int, ir: int) -> str:
    """Encode a PPG sample into `$PPG,<timestamp_ms>,<red>,<ir>*<XX>\\n`."""
    payload = f"PPG,{int(timestamp_ms)},{int(red)},{int(ir)}"
    checksum = compute_xor_checksum(payload)
    return f"${payload}*{checksum}\n"


def parse_ppg_frame(raw_line: str) -> ParseResult:
    """Parse and validate a single NMEA-style PPG serial frame without raising."""
    try:
        if not isinstance(raw_line, str):
            return ParseResult(
                status=ParseStatus.MALFORMED,
                error="Input line must be a string.",
            )

        line = raw_line.strip()
        if not line:
            return ParseResult(status=ParseStatus.EMPTY, error="Empty line.")

        if not line.startswith("$"):
            return ParseResult(
                status=ParseStatus.MALFORMED,
                error="Frame must start with '$'.",
            )

        star_idx = line.rfind("*")
        if star_idx <= 1:
            return ParseResult(
                status=ParseStatus.MALFORMED,
                error="Frame missing '*' checksum delimiter.",
            )

        payload = line[1:star_idx]
        checksum_str = line[star_idx + 1 :]

        if "$" in payload or "*" in payload:
            return ParseResult(
                status=ParseStatus.MALFORMED,
                error="Unexpected delimiter inside frame payload.",
            )

        if not _HEX2_PATTERN.fullmatch(checksum_str):
            return ParseResult(
                status=ParseStatus.MALFORMED,
                error="Checksum must be a 2-digit hexadecimal value.",
            )

        try:
            expected_checksum = compute_xor_checksum(payload)
        except UnicodeEncodeError:
            return ParseResult(
                status=ParseStatus.MALFORMED,
                error="Payload contains non-ASCII characters.",
            )

        if checksum_str.upper() != expected_checksum:
            return ParseResult(
                status=ParseStatus.CHECKSUM_MISMATCH,
                error=f"Checksum mismatch: got {checksum_str.upper()}, expected {expected_checksum}.",
            )

        parts = payload.split(",")
        if len(parts) != 4 or parts[0] != "PPG":
            return ParseResult(
                status=ParseStatus.MALFORMED,
                error="Payload must follow 'PPG,<timestamp_ms>,<red>,<ir>'.",
            )

        ts_str, red_str, ir_str = parts[1], parts[2], parts[3]
        if not (
            _INT_PATTERN.fullmatch(ts_str)
            and _INT_PATTERN.fullmatch(red_str)
            and _INT_PATTERN.fullmatch(ir_str)
        ):
            return ParseResult(
                status=ParseStatus.MALFORMED,
                error="Timestamp and ADC values must be integers.",
            )

        timestamp_ms = int(ts_str)
        red = int(red_str)
        ir = int(ir_str)

        if timestamp_ms < 0:
            return ParseResult(
                status=ParseStatus.OUT_OF_RANGE,
                error=f"timestamp_ms out of range: {timestamp_ms}",
            )
        if not (0 <= red <= MAX_ADC_VALUE) or not (0 <= ir <= MAX_ADC_VALUE):
            return ParseResult(
                status=ParseStatus.OUT_OF_RANGE,
                error=f"ADC value out of 18-bit range [0, {MAX_ADC_VALUE}]: red={red}, ir={ir}",
            )

        return ParseResult(
            status=ParseStatus.OK,
            frame=PPGFrame(timestamp_ms=timestamp_ms, red=red, ir=ir),
        )
    except Exception as exc:  # pragma: no cover - defensive guard
        return ParseResult(
            status=ParseStatus.MALFORMED,
            error=f"Unexpected parse failure: {exc}",
        )

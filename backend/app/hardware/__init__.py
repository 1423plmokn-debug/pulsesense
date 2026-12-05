"""Hardware protocol and PPG simulator modules."""

from app.hardware.protocol import (
    MAX_ADC_VALUE,
    PPGFrame,
    ParseResult,
    ParseStatus,
    compute_xor_checksum,
    encode_ppg_frame,
    parse_ppg_frame,
)
from app.hardware.simulator import PPGSimulator, SUPPORTED_SCENARIOS

__all__ = [
    "MAX_ADC_VALUE",
    "PPGFrame",
    "PPGSimulator",
    "ParseResult",
    "ParseStatus",
    "SUPPORTED_SCENARIOS",
    "compute_xor_checksum",
    "encode_ppg_frame",
    "parse_ppg_frame",
]

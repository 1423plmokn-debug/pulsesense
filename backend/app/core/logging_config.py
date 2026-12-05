"""Structured logging configuration for PulseSense AI."""

from __future__ import annotations

import logging
import sys


def setup_logging(app_env: str = "development") -> logging.Logger:
    """Configure root and application loggers with a clean, consistent format."""
    log_level = logging.DEBUG if app_env.lower() == "development" else logging.INFO

    formatter = logging.Formatter(
        fmt="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
        datefmt="%Y-%m-%dT%H:%M:%S",
    )

    root_logger = logging.getLogger()
    root_logger.setLevel(log_level)

    # Avoid adding duplicate stream handlers on repeated initialization
    if not any(isinstance(h, logging.StreamHandler) for h in root_logger.handlers):
        stream_handler = logging.StreamHandler(sys.stdout)
        stream_handler.setFormatter(formatter)
        root_logger.addHandler(stream_handler)
    else:
        for handler in root_logger.handlers:
            handler.setFormatter(formatter)

    # Reduce overly verbose third-party debug logs while keeping app logs clear
    logging.getLogger("sqlalchemy.engine").setLevel(logging.WARNING)
    logging.getLogger("uvicorn.access").setLevel(logging.INFO)

    app_logger = logging.getLogger("pulsesense")
    app_logger.setLevel(log_level)
    return app_logger

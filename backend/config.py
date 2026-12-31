"""Application configuration and filesystem paths."""
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOADS_DIR = BASE_DIR / "uploads"
DATA_DIR = BASE_DIR / "data"
CACHE_DIR = DATA_DIR / "cache"
DB_PATH = DATA_DIR / "status60.db"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"

DEFAULT_INR_TO_USD_RATE = 94.46
MAX_QUEUED_FILES = 6
HEADER_SCAN_ROWS = 10

# Ensure runtime directories exist
for _dir in (UPLOADS_DIR, DATA_DIR, CACHE_DIR):
    _dir.mkdir(parents=True, exist_ok=True)

import os
from pathlib import Path
from urllib.parse import urlsplit

import psycopg
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env", interpolate=False)
AUTH_URL = os.environ.get("NEON_AUTH_URL", "").strip().rstrip("/")
parsed = urlsplit(AUTH_URL)
if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
        or parsed.query or parsed.fragment or not parsed.path.endswith("/auth")):
    raise RuntimeError("Check NEON_AUTH_URL in backend/.env")
ORIGIN = f"https://{parsed.netloc}"
DATABASE = os.environ.get("DATABASE_URL", "")
if not DATABASE.startswith(("postgresql://", "postgres://")):
    raise RuntimeError("Check DATABASE_URL in backend/.env")


def connect():
    return psycopg.connect(DATABASE, connect_timeout=10, prepare_threshold=None)

from pathlib import Path
import secrets
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[1]


def normalize_database_url(raw_url: str) -> tuple[str, dict]:
    """Normalize Postgres URLs (e.g. Neon/Supabase/Render) for asyncpg + SSL."""
    url = raw_url.strip()
    if url.startswith('postgres://'):
        url = 'postgresql+asyncpg://' + url[len('postgres://'):]
    elif url.startswith('postgresql://'):
        url = 'postgresql+asyncpg://' + url[len('postgresql://'):]

    if not url.startswith('postgresql+asyncpg://'):
        return url, {}

    parts = urlsplit(url)
    params = dict(parse_qsl(parts.query, keep_blank_values=True))
    sslmode = params.pop('sslmode', '').lower()
    params.pop('channel_binding', None)

    connect_args: dict = {}
    if sslmode in {'require', 'verify-ca', 'verify-full', 'prefer'}:
        connect_args['ssl'] = True
    if parts.hostname and '-pooler.' in parts.hostname:
        connect_args['statement_cache_size'] = 0

    cleaned = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(params), parts.fragment))
    return cleaned, connect_args


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / '.env', extra='ignore')
    database_url: str = f'sqlite+aiosqlite:///{ROOT / "slipsnap.db"}'
    secret_key: str = ''
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 14
    cookie_secure: bool = False
    allowed_origin: str = 'http://localhost:5173'
    additional_origins: list[str] = []
    frontend_dist: str = ''
    upload_dir: Path = ROOT / 'uploads'
    ocr_languages: str = 'eng+tha'
    tesseract_cmd: str = ''
    smtp_host: str = ''
    smtp_port: int = 587
    smtp_username: str = ''
    smtp_password: str = ''
    smtp_from: str = ''
    smtp_starttls: bool = True
    smtp_ssl: bool = False
    public_url: str = 'http://localhost:5173'
    require_verified_email: bool = False
    google_client_id: str = ''


settings = Settings()
if not settings.secret_key:
    key_file = ROOT / '.dev-secret'
    if not key_file.exists():
        key_file.write_text(secrets.token_hex(32), encoding='utf-8')
    settings.secret_key = key_file.read_text(encoding='utf-8').strip()
settings.upload_dir.mkdir(parents=True, exist_ok=True)

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from dataclasses import dataclass
from pathlib import Path
from fastapi import Depends, HTTPException, Header
from sqlalchemy.orm import Session

from database import get_db
from models import Restaurant, StaffAccount

SECRET_FILE = Path(__file__).resolve().parent / ".zaica_secret"
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7

ALL_STAFF_ROLES = {
    "SUPER_ADMIN",
    "OWNER",
    "MANAGER",
    "WAITER",
    "CHEF",
    "CASHIER",
    "INVENTORY_MANAGER",
}


def _load_secret() -> bytes:
    env_secret = os.environ.get("ZAICA_SECRET_KEY")
    if env_secret:
        return env_secret.encode("utf-8")
    if SECRET_FILE.exists():
        return SECRET_FILE.read_text(encoding="utf-8").strip().encode("utf-8")
    generated = secrets.token_urlsafe(48)
    SECRET_FILE.write_text(generated, encoding="utf-8")
    return generated.encode("utf-8")


SECRET_KEY = _load_secret()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"pbkdf2_sha256${base64.b64encode(salt).decode()}${base64.b64encode(dk).decode()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, salt_b64, dk_b64 = stored_hash.split("$", 2)
        if scheme != "pbkdf2_sha256":
            return False
        salt = base64.b64decode(salt_b64.encode())
        expected = base64.b64decode(dk_b64.encode())
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    pad = "=" * ((4 - len(text) % 4) % 4)
    return base64.urlsafe_b64decode((text + pad).encode("ascii"))


def create_access_token(
    *,
    kind: str,
    subject_id: int,
    restaurant_id: int,
    slug: str,
    email: str,
    role: str,
    name: str,
    branch_id: int | None = None,
    station: str = "All",
    assigned_section: str = "All",
    token_version: int = 1,
    restaurant_token_version: int | None = None,
) -> str:
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = _b64url_encode(
        json.dumps(
            {
                "kind": kind,
                "sub": subject_id,
                "restaurant_id": restaurant_id,
                "branch_id": branch_id,
                "slug": slug,
                "email": email,
                "role": role,
                "name": name,
                "station": station,
                "section": assigned_section,
                "token_version": token_version,
                "restaurant_token_version": restaurant_token_version,
                "exp": int(time.time()) + TOKEN_TTL_SECONDS,
            }
        ).encode()
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(SECRET_KEY, signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            raise ValueError("Invalid token")
        header_b64, payload_b64, sig_b64 = parts
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected_sig = hmac.new(SECRET_KEY, signing_input, hashlib.sha256).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            raise ValueError("Signature mismatch")
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            raise ValueError("Token expired")
        return payload
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired session. Please sign in.")


@dataclass
class AuthActor:
    kind: str  # 'owner' | 'staff'
    role: str
    name: str
    email: str
    restaurant: Restaurant
    staff: StaffAccount | None = None
    branch_id: int | None = None
    station: str = "All"
    assigned_section: str = "All"


def get_current_actor(
    authorization: str | None = Header(default=None),
    db: Session = Depends(get_db),
) -> AuthActor:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required. Please sign in.")
    token = authorization.split(" ", 1)[1].strip()
    claims = decode_access_token(token)
    kind = claims.get("kind", "owner")
    if kind in {"staff", "super_admin"}:
        staff = db.get(StaffAccount, claims.get("sub"))
        if not staff or not staff.is_active:
            raise HTTPException(status_code=401, detail="Staff account is inactive or removed.")
        if claims.get("token_version") != staff.token_version:
            raise HTTPException(status_code=401, detail="Session revoked. Please sign in again.")
        if kind == "super_admin" and staff.role != "SUPER_ADMIN":
            raise HTTPException(status_code=401, detail="Invalid platform owner session.")
        if staff.role == "SUPER_ADMIN":
            restaurant = db.get(Restaurant, claims.get("restaurant_id"))
            if not restaurant and staff.restaurant_id is not None:
                restaurant = db.get(Restaurant, staff.restaurant_id)
            if not restaurant:
                restaurant = db.query(Restaurant).order_by(Restaurant.id).first()
            if not restaurant:
                raise HTTPException(status_code=401, detail="No restaurant workspace is available.")
            return AuthActor(
                kind="staff",
                role=staff.role,
                name=staff.full_name,
                email=staff.email,
                restaurant=restaurant,
                staff=staff,
                branch_id=staff.branch_id,
                station=staff.station or "All",
                assigned_section=staff.assigned_section or "All",
            )

        restaurant = db.get(Restaurant, claims.get("restaurant_id"))
        if not restaurant:
            raise HTTPException(status_code=401, detail="Restaurant workspace not found.")
        if staff.role != "SUPER_ADMIN":
            if not restaurant.is_active:
                raise HTTPException(
                    status_code=403,
                    detail="This restaurant account has been suspended by Zelvora App Owner",
                )
            if claims.get("restaurant_token_version") != restaurant.token_version:
                raise HTTPException(status_code=401, detail="Session revoked. Please sign in again.")
            if kind == "staff" and staff.restaurant_id != restaurant.id:
                raise HTTPException(status_code=401, detail="Invalid staff session.")
        return AuthActor(
            kind="staff",
            role=staff.role,
            name=staff.full_name,
            email=staff.email,
            restaurant=restaurant,
            staff=staff,
            branch_id=staff.branch_id,
            station=staff.station or "All",
            assigned_section=staff.assigned_section or "All",
        )

    restaurant = db.get(Restaurant, claims.get("restaurant_id"))
    if not restaurant:
        raise HTTPException(status_code=401, detail="Restaurant workspace not found.")
    if kind != "owner" or claims.get("sub") != restaurant.id:
        raise HTTPException(status_code=401, detail="Invalid owner session.")
    if not restaurant.is_active:
        raise HTTPException(
            status_code=403,
            detail="This restaurant account has been suspended by Zelvora App Owner",
        )
    if claims.get("token_version") != restaurant.token_version:
        raise HTTPException(status_code=401, detail="Session revoked. Please sign in again.")

    return AuthActor(
        kind="owner",
        role=claims.get("role", "OWNER"),
        name=restaurant.owner_name,
        email=restaurant.owner_email,
        restaurant=restaurant,
        staff=None,
        branch_id=claims.get("branch_id"),
        station="All",
        assigned_section="All",
    )


def require_restaurant_access(
    slug: str | None,
    actor: AuthActor,
    allowed_roles: set[str] | None = None,
    db: Session | None = None,
) -> Restaurant:
    if allowed_roles and actor.role not in allowed_roles:
        raise HTTPException(
            status_code=403,
            detail=f"Role '{actor.role}' is not permitted for this operation.",
        )
    if slug and actor.role != "SUPER_ADMIN":
        if actor.restaurant.slug != slug:
            raise HTTPException(status_code=403, detail="Cross-restaurant access denied.")
    if slug and actor.role == "SUPER_ADMIN" and db is not None:
        target = db.query(Restaurant).filter_by(slug=slug).first()
        if not target:
            raise HTTPException(status_code=404, detail=f"Restaurant '{slug}' not found.")
        return target
    return actor.restaurant

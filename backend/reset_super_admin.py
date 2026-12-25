import argparse
import sys

from sqlalchemy import func

from auth import hash_password
from database import SessionLocal
from main import ensure_schema, startup
from models import Restaurant, StaffAccount


def main() -> int:
    parser = argparse.ArgumentParser(description="Reset Zelvora SUPER_ADMIN email and/or password.")
    parser.add_argument("--email", help="Current SUPER_ADMIN email (optional)")
    parser.add_argument("--new-email", help="New SUPER_ADMIN login email (optional)")
    parser.add_argument("--password", required=True, help="New password (minimum 10 characters)")
    args = parser.parse_args()

    if len(args.password) < 10:
        parser.error("--password must contain at least 10 characters")

    ensure_schema()
    startup()

    db = SessionLocal()
    try:
        query = db.query(StaffAccount).filter(StaffAccount.role == "SUPER_ADMIN")
        if args.email:
            query = query.filter(func.lower(StaffAccount.email) == args.email.strip().lower())
        staff = query.first()
        if not staff:
            print("No SUPER_ADMIN account found.", file=sys.stderr)
            return 1

        if args.new_email:
            new_email = args.new_email.strip().lower()
            if "@" not in new_email or "." not in new_email.split("@")[-1]:
                print("Invalid --new-email format.", file=sys.stderr)
                return 1
            owner_conflict = db.query(Restaurant).filter(func.lower(Restaurant.owner_email) == new_email).first()
            staff_conflict = (
                db.query(StaffAccount)
                .filter(func.lower(StaffAccount.email) == new_email, StaffAccount.id != staff.id)
                .first()
            )
            if owner_conflict or staff_conflict:
                print(
                    f"Email '{new_email}' is already used by another restaurant/staff account. Use a unique email.",
                    file=sys.stderr,
                )
                return 1
            staff.email = new_email

        staff.password_hash = hash_password(args.password)
        staff.token_version = (staff.token_version or 1) + 1
        db.commit()
        print(f"Updated SUPER_ADMIN account: {staff.email} (old sessions revoked).")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
from fastapi import FastAPI, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import func, inspect, text
from datetime import datetime, date
import hmac
import json
import os
import random
import re
import secrets
from pathlib import Path

from database import Base, engine, get_db
from models import (
    Restaurant,
    Branch,
    StaffAccount,
    StaffAttendance,
    StaffSalaryPayment,
    Floor,
    DiningSection,
    DiningTable,
    TableSession,
    Reservation,
    MenuItem,
    InventoryItem,
    RecipeLine,
    StockMovement,
    SupplierPurchase,
    Order,
    PaymentTransaction,
    AmenityRequest,
    CustomerProfile,
    CustomerFeedback,
    AuditLog,
    Expense,
    DailyClosing,
    GameScore,
    Coupon,
)
from schemas import (
    RestaurantRegister,
    RestaurantLogin,
    SuperAdminRecovery,
    ChangePasswordRequest,
    RestaurantSettingsUpdate,
    BranchCreate,
    StaffCreate,
    StaffUpdate,
    OwnerVerification,
    RestaurantStatusUpdate,
    PlanTierUpdate,
    OwnerPasswordReset,
    AdminStaffToggle,
    RestaurantDeleteConfirm,
    FloorCreate,
    SectionCreate,
    TableCreate,
    TableStatusUpdate,
    TableSessionOpen,
    ReservationCreate,
    MenuCreate,
    MenuReorder,
    InventoryCreate,
    InventoryAdjust,
    RecipeLink,
    SupplierPurchaseCreate,
    OrderCreate,
    OrderModifyRequest,
    OrderItemStatusUpdate,
    StatusUpdate,
    PaymentCreate,
    AmenityCreate,
    AmenityUpdate,
    FeedbackCreate,
    ExpenseCreate,
    ClosingCreate,
    GameScoreCreate,
    CouponCreate,
    CouponUpdate,
    CouponValidateRequest,
)
from auth import (
    AuthActor,
    ALL_STAFF_ROLES,
    hash_password,
    verify_password,
    create_access_token,
    get_current_actor,
    require_restaurant_access,
)
from realtime import hub
from workflow import (
    append_audit,
    append_order_audit,
    deduct_recipe_inventory,
    validate_order_transition,
    validate_table_transition,
)
from analytics_ai import compute_full_analytics, generate_ai_insights
from ledger_hr import router as ledger_hr_router, serialize_staff


def ensure_schema():
    Base.metadata.create_all(bind=engine)
    is_sqlite = engine.dialect.name == "sqlite"
    bool_true = "1" if is_sqlite else "TRUE"
    bool_false = "0" if is_sqlite else "FALSE"
    migrations = {
        "restaurants": {
            "is_active": f"BOOLEAN NOT NULL DEFAULT {bool_true}",
            "suspended_reason": "VARCHAR(500) NOT NULL DEFAULT ''",
            "plan_tier": "VARCHAR(40) NOT NULL DEFAULT 'Pro'",
            "token_version": "INTEGER NOT NULL DEFAULT 1",
            "game_rewards_enabled": f"BOOLEAN NOT NULL DEFAULT {bool_false}",
        },
        "staff_accounts": {
            "token_version": "INTEGER NOT NULL DEFAULT 1",
            "employee_code": "VARCHAR(30) NOT NULL DEFAULT ''",
            "id_doc_type": "VARCHAR(40) NOT NULL DEFAULT 'Aadhaar'",
            "id_doc_number": "VARCHAR(80) NOT NULL DEFAULT ''",
            "joining_date": "VARCHAR(20) NOT NULL DEFAULT ''",
            "emergency_contact": "VARCHAR(80) NOT NULL DEFAULT ''",
            "address": "VARCHAR(240) NOT NULL DEFAULT ''",
            "salary_type": "VARCHAR(20) NOT NULL DEFAULT 'MONTHLY'",
            "base_salary": "FLOAT NOT NULL DEFAULT 18000.0",
            "salary_due_day": "INTEGER NOT NULL DEFAULT 1",
            "bank_upi": "VARCHAR(120) NOT NULL DEFAULT ''",
        },
        "dining_tables": {
            "is_active": f"BOOLEAN NOT NULL DEFAULT {bool_true}",
        },
        "orders": {
            "table_session_id": "INTEGER REFERENCES table_sessions(id)",
        },
        "expenses": {
            "expense_date": "VARCHAR(20) NOT NULL DEFAULT ''",
            "item_name": "VARCHAR(120) NOT NULL DEFAULT ''",
            "quantity": "FLOAT NOT NULL DEFAULT 1.0",
            "unit": "VARCHAR(20) NOT NULL DEFAULT 'pcs'",
            "supplier_name": "VARCHAR(120) NOT NULL DEFAULT ''",
            "invoice_number": "VARCHAR(60) NOT NULL DEFAULT ''",
            "payment_method": "VARCHAR(30) NOT NULL DEFAULT 'Cash'",
            "payment_status": "VARCHAR(20) NOT NULL DEFAULT 'PAID'",
            "notes": "TEXT NOT NULL DEFAULT ''",
            "recorded_by": "VARCHAR(100) NOT NULL DEFAULT ''",
            "inventory_item_id": "INTEGER",
        },
    }
    inspector = inspect(engine)
    with engine.begin() as conn:
        for table_name, columns in migrations.items():
            if table_name not in inspector.get_table_names():
                continue
            existing_columns = {column["name"] for column in inspector.get_columns(table_name)}
            for column_name, definition in columns.items():
                if column_name not in existing_columns:
                    conn.execute(
                        text(f'ALTER TABLE "{table_name}" ADD COLUMN "{column_name}" {definition}')
                    )
        if "restaurants" in inspector.get_table_names():
            conn.execute(text(f"UPDATE restaurants SET is_active = {bool_true} WHERE is_active IS NULL"))
            conn.execute(text(f"UPDATE restaurants SET game_rewards_enabled = {bool_false} WHERE game_rewards_enabled IS NULL"))
            conn.execute(
                text("UPDATE restaurants SET plan_tier = 'Pro' WHERE plan_tier IS NULL OR plan_tier = ''")
            )
            conn.execute(text("UPDATE restaurants SET token_version = 1 WHERE token_version IS NULL"))
        if "staff_accounts" in inspector.get_table_names():
            conn.execute(text("UPDATE staff_accounts SET token_version = 1 WHERE token_version IS NULL"))
            conn.execute(text("UPDATE staff_accounts SET salary_type = 'MONTHLY' WHERE salary_type IS NULL OR salary_type = ''"))
            conn.execute(text("UPDATE staff_accounts SET base_salary = 18000.0 WHERE base_salary IS NULL"))
            conn.execute(text("UPDATE staff_accounts SET salary_due_day = 1 WHERE salary_due_day IS NULL"))
            conn.execute(text("UPDATE staff_accounts SET id_doc_type = 'Aadhaar' WHERE id_doc_type IS NULL OR id_doc_type = ''"))
        if "expenses" in inspector.get_table_names():
            date_expr = "substr(created_at, 1, 10)" if is_sqlite else "to_char(created_at, 'YYYY-MM-DD')"
            conn.execute(text(f"UPDATE expenses SET expense_date = {date_expr} WHERE (expense_date IS NULL OR expense_date = '') AND created_at IS NOT NULL"))
            conn.execute(text("UPDATE expenses SET payment_method = 'Cash' WHERE payment_method IS NULL OR payment_method = ''"))
            conn.execute(text("UPDATE expenses SET payment_status = 'PAID' WHERE payment_status IS NULL OR payment_status = ''"))
            conn.execute(text("UPDATE expenses SET quantity = 1.0 WHERE quantity IS NULL"))
            conn.execute(text("UPDATE expenses SET unit = 'pcs' WHERE unit IS NULL OR unit = ''"))


def load_recovery_key() -> str:
    configured_key = os.environ.get("ZELVORA_RECOVERY_KEY")
    if configured_key:
        return configured_key

    key_path = Path(__file__).resolve().parent / ".zelvora_recovery_key"
    try:
        file_descriptor = os.open(
            str(key_path),
            os.O_CREAT | os.O_EXCL | os.O_WRONLY,
            0o600,
        )
    except FileExistsError:
        key = key_path.read_text(encoding="utf-8").strip()
        if not key:
            raise RuntimeError(f"Recovery key file is empty: {key_path}")
        return key

    key = secrets.token_urlsafe(48)
    with os.fdopen(file_descriptor, "w", encoding="utf-8") as key_file:
        key_file.write(key)
    return key


RECOVERY_KEY = load_recovery_key()


ensure_schema()

app = FastAPI(title="Zelvora Restaurant OS", version="3.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(ledger_hr_router)


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s or "restaurant"


def make_unique_slug(db: Session, name: str) -> str:
    base = slugify(name)
    slug = base
    idx = 2
    while db.query(Restaurant).filter_by(slug=slug).first():
        slug = f"{base}-{idx}"
        idx += 1
    return slug


def resolve_restaurant(db: Session, slug: str | None = None) -> Restaurant:
    if slug:
        r = db.query(Restaurant).filter_by(slug=slug).first()
        if not r:
            raise HTTPException(404, f"Restaurant '{slug}' not found")
        return r
    r = db.query(Restaurant).order_by(Restaurant.id).first()
    if not r:
        raise HTTPException(404, "No restaurants registered yet")
    return r


def serialize_restaurant(r: Restaurant, include_private: bool = True) -> dict:
    data = {
        "id": r.id,
        "name": r.name,
        "slug": r.slug,
        "cuisine_type": r.cuisine_type,
        "tagline": r.tagline,
        "owner_name": r.owner_name,
        "phone": r.phone,
        "address": r.address,
        "accent_color": r.accent_color,
        "gst_rate": r.gst_rate,
        "service_charge_rate": r.service_charge_rate,
        "currency_symbol": r.currency_symbol,
        "logo_emoji": r.logo_emoji,
        "allow_cancel_after_kitchen": r.allow_cancel_after_kitchen,
        "require_manager_clean_verify": r.require_manager_clean_verify,
        "game_rewards_enabled": bool(r.game_rewards_enabled),
        "is_active": bool(True if r.is_active is None else r.is_active),
        "plan_tier": r.plan_tier,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "is_demo": r.slug in ("the-olive-room", "saffron-and-silk"),
    }
    if include_private or data["is_demo"]:
        data["owner_email"] = r.owner_email
    return data


def serialize_actor(actor: AuthActor) -> dict:
    return {
        "kind": actor.kind,
        "role": actor.role,
        "name": actor.name,
        "email": actor.email,
        "branch_id": actor.branch_id,
        "station": actor.station,
        "assigned_section": actor.assigned_section,
        "restaurant_slug": actor.restaurant.slug,
    }


OLIVE_SAMPLE_MENU = [
    ("Truffle Mushroom Pizza", "Wood-Fired Pizza", "Wild forest mushrooms, charred mozzarella, white truffle oil & fresh thyme", "Hand-stretched 48-hour sourdough fermented with organic flour, roasted portobello & crimini mushrooms, aged fior di latte, and cold-pressed white truffle oil.", "Sourdough flour, wild mushrooms, mozzarella, white truffle oil, thyme", "Gluten, Dairy", 449, None, "380g", "Regular (10 inch)", "1-2 Guests", "https://images.unsplash.com/photo-1579751626657-72bc17010498?w=800", "Veg", "Mild", 14, 540, "Bakery", "Chef's Special", True),
    ("Classic Burrata Margherita", "Wood-Fired Pizza", "San Marzano tomato crush, creamy burrata, sweet basil & olive oil", "Blistered Neapolitan crust crowned with DOP San Marzano tomato passata, fresh Pugliese burrata, garden sweet basil, and finishing sea salt.", "Sourdough, San Marzano tomato, burrata cheese, basil, extra virgin olive oil", "Gluten, Dairy", 399, None, "360g", "Regular (10 inch)", "1-2 Guests", "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=800", "Veg", "Mild", 12, 480, "Bakery", "Bestseller", True),
    ("Charred Pepperoni & Hot Honey", "Wood-Fired Pizza", "Crisp artisan pepperoni, smoked provolone & wildflower chili honey", "Wood-fired crust layered with smoked provolone, crisped spiced pepperoni cups, and drizzled table-side with fermented chili wildflower honey.", "Sourdough, smoked pepperoni, provolone, chili honey", "Gluten, Dairy", 499, None, "400g", "Regular (10 inch)", "1-2 Guests", "https://images.unsplash.com/photo-1628840042765-356cda07504e?w=800", "Non-Veg", "Medium", 15, 620, "Bakery", "Hot Pick", False),
    ("Basil Pesto Tagliatelle", "Artisan Pasta", "House pine-nut basil pesto, aged parmesan snow & blistered cherry tomatoes", "Fresh bronze-die ribbon pasta tossed in mortar-pounded Genovese basil pesto, toasted pine nuts, and sweet roasted vine tomatoes.", "Egg pasta, Genovese basil, pine nuts, Parmigiano Reggiano, cherry tomato", "Gluten, Dairy, Tree Nuts", 389, None, "340g", "Classic Bowl", "1 Guest", "https://images.unsplash.com/photo-1473093295043-cdd812d0e601?w=800", "Veg", "Mild", 14, 510, "Main Course", "", False),
    ("Smoky Peri-Peri Paneer Bowl", "Signature Bowls", "Char-grilled cottage cheese, herb saffron rice, charred corn & tahini crema", "Flame-seared artisanal paneer glazed in smoked bird's-eye chili marinade over fragrant herb rice and roasted sesame tahini.", "Paneer, basmati rice, charred corn, peri-peri glaze, tahini", "Dairy, Sesame", 349, None, "410g", "Power Bowl", "1 Guest", "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800", "Veg", "Spicy", 13, 460, "Grill", "High Protein", True),
    ("Truffle Parmesan Fries", "Small Plates", "Hand-cut crispy potatoes tossed in rosemary salt & black truffle aioli", "Twice-cooked Yukon potatoes seasoned with crispy rosemary needles, aged parmesan shavings, and truffle garlic emulsion.", "Potatoes, rosemary, parmesan, black truffle aioli", "Dairy", 219, None, "220g", "Shareable", "2 Guests", "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=800", "Veg", "Mild", 9, 340, "Fry", "Quick Bite", False),
    ("Molten Chocolate Fondant", "Desserts", "Warm 70% dark Belgian chocolate cake with Madagascar vanilla bean gelato", "Baked-to-order single-origin dark chocolate soufflé cake with a warm flowing ganache center and artisanal vanilla gelato.", "Belgian dark chocolate, butter, farm eggs, Madagascar vanilla", "Dairy, Egg, Gluten", 279, None, "180g", "Single Plate", "1 Guest", "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=800", "Egg", "Mild", 11, 410, "Dessert", "Must Try", True),
    ("Yuzu Mint Sparkling Cooler", "Craft Drinks", "Japanese yuzu citrus, muddled garden mint, sea salt & chilled fizz", "Bright aromatic yuzu juice shaken over crushed ice with fresh garden mint leaves and sparkling mineral water.", "Yuzu citrus, mint, sparkling water, raw cane syrup", "None", 169, None, "300ml", "Tall Glass", "1 Guest", "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=800", "Vegan", "Mild", 5, 95, "Drinks", "Refreshing", False),
]

SAFFRON_SAMPLE_MENU = [
    ("Old Delhi Butter Chicken", "Royal Mains", "Tandoor-charred chicken simmered in velvety smoked tomato & fenugreek makhani", "Charcoal-roasted chicken tikka folded into slow-simmered vine tomato gravy enriched with white butter and roasted kasuri methi.", "Chicken, vine tomato, white butter, cream, fenugreek", "Dairy", 469, None, "390g", "Royal Handi", "1-2 Guests", "https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?w=800", "Non-Veg", "Medium", 18, 610, "Main Course", "Bestseller", True),
    ("Awadhi Dum Paneer Biryani", "Biryani & Rice", "Aged basmati layered with saffron, caramelized shallots, mint & paneer tikka", "Sealed dum-cooked long-grain saffron basmati perfumed with rosewater, green cardamom, and charred paneer cubes.", "Basmati rice, saffron, paneer, mint, caramelized onion, ghee", "Dairy", 399, None, "450g", "Clay Pot", "1-2 Guests", "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=800", "Veg", "Medium", 20, 560, "Main Course", "Chef's Special", True),
    ("Truffle Garlic Naan", "Tandoor Breads", "Blistered tandoori flatbread brushed with roasted garlic & black truffle butter", "Clay-oven baked leavened flatbread finished with roasted garlic confit and white truffle butter.", "Refined flour, yogurt, garlic, truffle butter", "Gluten, Dairy", 129, None, "140g", "1 Piece", "1 Guest", "https://images.unsplash.com/photo-1626074353765-517a681e40be?w=800", "Veg", "Mild", 7, 260, "Bakery", "", False),
    ("Smoked Dal Bukhara", "Royal Mains", "24-hour slow-simmered black urad lentils finished with white butter & cream", "Overnight charcoal-simmered black lentils velvety textured with tomato puree, ginger juliennes, and cultured butter.", "Black urad lentils, tomato, white butter, cream", "Dairy", 349, None, "360g", "Handi", "1-2 Guests", "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=800", "Veg", "Mild", 14, 490, "Main Course", "24h Slow Cook", True),
    ("Crispy Lotus Stem Honey Chili", "Small Plates", "Wok-tossed lotus crisps glazed in roasted sesame, Kashmiri chili & wild honey", "Crisp golden lotus stem chips wok-glazed in sweet-spicy Kashmiri chili reduction and toasted sesame seeds.", "Lotus stem, Kashmiri chili, wild honey, sesame", "Sesame", 299, None, "240g", "Shareable", "2 Guests", "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=800", "Vegan", "Spicy", 11, 310, "Fry", "Crispy", False),
    ("Saffron Pistachio Rasmalai", "Desserts", "Cloud-soft cottage cheese medallions steeped in cardamom saffron milk", "Poached chhena discs chilled in reduced saffron pistachio rabri milk.", "Milk solids, saffron, green cardamom, pistachio", "Dairy, Tree Nuts", 229, None, "170g", "2 Pieces", "1 Guest", "https://images.unsplash.com/photo-1551024601-bec78aea704b?w=800", "Veg", "Mild", 6, 320, "Dessert", "Signature", False),
    ("Rose & Cardamom Lassi", "Craft Drinks", "Churned artisanal yogurt blended with Damask rosewater & crushed pistachios", "Creamy hand-churned probiotic yogurt drink lightly sweetened with organic rosewater.", "Yogurt, rosewater, cardamom, pistachio", "Dairy, Tree Nuts", 179, None, "300ml", "Kulhad", "1 Guest", "https://images.unsplash.com/photo-1544145945-f90425340c7e?w=800", "Veg", "Mild", 5, 210, "Drinks", "", False),
]


def seed_restaurant_data(db: Session, restaurant: Restaurant, menu_rows: list, table_count: int = 8, seed_full: bool = False):
    branch = Branch(
        restaurant_id=restaurant.id,
        name="Flagship Dining House",
        code="MAIN",
        address=restaurant.address,
        phone=restaurant.phone,
        tax_rate=restaurant.gst_rate,
        service_charge_rate=restaurant.service_charge_rate,
        is_primary=True,
    )
    db.add(branch)
    db.flush()

    f1 = Floor(restaurant_id=restaurant.id, branch_id=branch.id, name="Ground Floor", level=0)
    f2 = Floor(restaurant_id=restaurant.id, branch_id=branch.id, name="Rooftop & Private", level=1)
    db.add_all([f1, f2])
    db.flush()

    s1 = DiningSection(restaurant_id=restaurant.id, floor_id=f1.id, name="Main Dining", section_type="Indoor")
    s2 = DiningSection(restaurant_id=restaurant.id, floor_id=f1.id, name="Garden Patio", section_type="Outdoor")
    s3 = DiningSection(restaurant_id=restaurant.id, floor_id=f2.id, name="Rooftop Lounge", section_type="Rooftop")
    db.add_all([s1, s2, s3])
    db.flush()

    # Seed role-based staff accounts on full demo venues
    waiter_staff = None
    seeded_staff = []
    if seed_full:
        today_str = date.today().isoformat()
        demo_staff = [
            ("Rohan Deshmukh", f"manager@{restaurant.slug}.zelvora", "MANAGER", "All", "All", "Full Day", 42000.0, "ZLV-001", "PAN", "ABCDE1234F"),
            ("Aanya Nair", f"waiter@{restaurant.slug}.zelvora", "WAITER", "All", "Main Dining", "Evening Service", 20000.0, "ZLV-002", "Aadhaar", "XXXX-XXXX-4512"),
            ("Chef Vikram Rao", f"chef@{restaurant.slug}.zelvora", "CHEF", "Main Course", "All", "Evening Service", 36000.0, "ZLV-003", "Aadhaar", "XXXX-XXXX-8821"),
            ("Siddharth Iyer", f"cashier@{restaurant.slug}.zelvora", "CASHIER", "All", "All", "Evening Service", 24000.0, "ZLV-004", "Aadhaar", "XXXX-XXXX-3109"),
            ("Meera Joshi", f"stock@{restaurant.slug}.zelvora", "INVENTORY_MANAGER", "All", "All", "Morning Prep", 22000.0, "ZLV-005", "Aadhaar", "XXXX-XXXX-6640"),
        ]
        for fname, email, role, station, sec, shift, sal, ecode, idt, idn in demo_staff:
            st = StaffAccount(
                restaurant_id=restaurant.id,
                branch_id=branch.id,
                full_name=fname,
                email=email,
                role=role,
                password_hash=hash_password("Staff@1234"),
                station=station,
                assigned_section=sec,
                shift_name=shift,
                on_shift=True,
                last_clock_in=datetime.now(),
                employee_code=ecode,
                id_doc_type=idt,
                id_doc_number=idn,
                joining_date=today_str,
                salary_type="MONTHLY",
                base_salary=sal,
            )
            db.add(st)
            seeded_staff.append(st)
            if role == "WAITER":
                waiter_staff = st
        db.flush()
        if waiter_staff:
            s1.assigned_waiter_id = waiter_staff.id
        for st in seeded_staff:
            db.add(
                StaffAttendance(
                    restaurant_id=restaurant.id,
                    staff_id=st.id,
                    work_date=today_str,
                    status="PRESENT",
                    check_in="10:00",
                    check_out="22:00",
                    overtime_hours=0.0,
                    marked_by="System Seed",
                )
            )

    created_items = []
    for idx, row in enumerate(menu_rows):
        (
            name,
            cat,
            desc,
            detailed,
            ing,
            allergens,
            price,
            disc,
            wt,
            portion,
            serving,
            img,
            dietary,
            spice,
            prep,
            cal,
            station,
            badge,
            featured,
        ) = row
        item = MenuItem(
            restaurant_id=restaurant.id,
            branch_id=branch.id,
            name=name,
            category=cat,
            description=desc,
            detailed_description=detailed,
            ingredients=ing,
            allergens=allergens,
            price=price,
            discounted_price=disc,
            weight=wt,
            portion_size=portion,
            serving_size=serving,
            image=img,
            available=True,
            active=True,
            dietary=dietary,
            spice_level=spice,
            prep_time=prep,
            calories=cal,
            kitchen_station=station,
            stock_qty=45,
            stock_threshold=6,
            badge=badge,
            is_featured=featured,
            sort_order=idx,
        )
        db.add(item)
        created_items.append(item)

    zones = [("Main Dining", f1.id, s1.id, "Standard"), ("Garden Patio", f1.id, s2.id, "Outdoor"), ("Rooftop Lounge", f2.id, s3.id, "VIP")]
    for i in range(1, table_count + 1):
        zname, fid, sid, ttype = zones[(i - 1) % len(zones)]
        db.add(
            DiningTable(
                restaurant_id=restaurant.id,
                branch_id=branch.id,
                floor_id=fid,
                section_id=sid,
                label=f"T{i:02}",
                seats=2 if i % 3 == 0 else (6 if i % 4 == 0 else 4),
                zone=zname,
                table_type=ttype,
                status="AVAILABLE",
                qr_token=secrets.token_hex(8),
                qr_enabled=True,
                is_active=True,
                assigned_waiter_id=waiter_staff.id if waiter_staff else None,
            )
        )
    db.flush()

    # Seed starter inventory items for EVERY restaurant so stock & recipe features work out-of-the-box
    inv_rows = [
        ("Artisanal Flour & Grains", "Raw Ingredient", "kg", 28.0, 6.0, 120.0, "Millhouse Organics"),
        ("Fresh Dairy & Cheese", "Raw Ingredient", "kg", 16.0, 4.0, 540.0, "Artisan Creamery"),
        ("Signature Tomato & Spice Base", "Raw Ingredient", "L", 22.0, 5.0, 290.0, "Chef Pantry"),
        ("Black Truffle & Finishing Oil", "Raw Ingredient", "L", 4.5, 1.5, 1850.0, "Gourmet Imports"),
        ("Eco Takeaway Packaging", "Packaging", "pcs", 180.0, 30.0, 18.0, "GreenPack"),
    ]
    invs = []
    for iname, icat, iunit, iqty, imin, icost, isup in inv_rows:
        inv = InventoryItem(
            restaurant_id=restaurant.id,
            branch_id=branch.id,
            name=iname,
            category=icat,
            unit=iunit,
            current_qty=iqty,
            min_threshold=imin,
            unit_cost=icost,
            supplier_name=isup,
            batch_code=f"B-{secrets.token_hex(2).upper()}",
        )
        db.add(inv)
        invs.append(inv)
    db.flush()

    if len(created_items) >= 2:
        db.add(RecipeLine(menu_item_id=created_items[0].id, inventory_item_id=invs[0].id, qty_per_unit=0.25))
        db.add(RecipeLine(menu_item_id=created_items[0].id, inventory_item_id=invs[1].id, qty_per_unit=0.15))
        db.add(RecipeLine(menu_item_id=created_items[0].id, inventory_item_id=invs[3].id, qty_per_unit=0.03))
        db.add(RecipeLine(menu_item_id=created_items[1].id, inventory_item_id=invs[1].id, qty_per_unit=0.18))
        db.add(RecipeLine(menu_item_id=created_items[1].id, inventory_item_id=invs[2].id, qty_per_unit=0.15))

    if seed_full and len(created_items) >= 4:

        # Active table session + realistic orders across workflow stages
        t2 = db.query(DiningTable).filter_by(restaurant_id=restaurant.id, label="T02").first()
        if t2:
            t2.status = "OCCUPIED"
            sess = TableSession(
                restaurant_id=restaurant.id,
                branch_id=branch.id,
                table_id=t2.id,
                table_label="T02",
                session_token=secrets.token_hex(12),
                customer_name="Aarav Mehta",
                guest_count=3,
                status="ACTIVE",
            )
            db.add(sess)
            db.flush()
            o1_lines = [
                {
                    "item_id": created_items[0].id,
                    "name": created_items[0].name,
                    "price": created_items[0].price,
                    "quantity": 1,
                    "line_total": created_items[0].price,
                    "dietary": created_items[0].dietary,
                    "station": created_items[0].kitchen_station,
                    "item_status": "PREPARING",
                }
            ]
            sub1 = created_items[0].price
            tax1 = round(sub1 * (restaurant.gst_rate / 100.0), 2)
            db.add(
                Order(
                    restaurant_id=restaurant.id,
                    branch_id=branch.id,
                    table_session_id=sess.id,
                    order_number=f"ZA-{restaurant.id}01-{datetime.now().strftime('%H%M')}",
                    table_label="T02",
                    customer="Aarav Mehta",
                    order_type="DINE_IN",
                    source="QR",
                    notes="Extra crispy crust please",
                    status="PREPARING",
                    payment_status="UNPAID",
                    subtotal=round(sub1, 2),
                    tax=tax1,
                    total=round(sub1 + tax1, 2),
                    estimated_mins=14,
                    assigned_waiter_name="Aanya Nair",
                    assigned_chef_name="Chef Vikram Rao",
                    items_json=json.dumps(o1_lines),
                )
            )

        # Fresh QR order awaiting Waiter Confirmation (ORDER_PLACED)
        t4 = db.query(DiningTable).filter_by(restaurant_id=restaurant.id, label="T04").first()
        if t4:
            t4.status = "OCCUPIED"
            sess4 = TableSession(
                restaurant_id=restaurant.id,
                branch_id=branch.id,
                table_id=t4.id,
                table_label="T04",
                session_token=secrets.token_hex(12),
                customer_name="Ananya Verma",
                guest_count=2,
                status="ACTIVE",
            )
            db.add(sess4)
            db.flush()
            o2_lines = [
                {
                    "item_id": created_items[1].id,
                    "name": created_items[1].name,
                    "price": created_items[1].price,
                    "quantity": 1,
                    "line_total": created_items[1].price,
                    "dietary": created_items[1].dietary,
                    "station": created_items[1].kitchen_station,
                    "item_status": "PENDING",
                }
            ]
            sub2 = created_items[1].price
            tax2 = round(sub2 * (restaurant.gst_rate / 100.0), 2)
            db.add(
                Order(
                    restaurant_id=restaurant.id,
                    branch_id=branch.id,
                    table_session_id=sess4.id,
                    order_number=f"ZA-{restaurant.id}02-{datetime.now().strftime('%H%M')}",
                    table_label="T04",
                    customer="Ananya Verma",
                    order_type="DINE_IN",
                    source="QR",
                    notes="Light olive oil drizzle",
                    status="ORDER_PLACED",
                    payment_status="UNPAID",
                    subtotal=round(sub2, 2),
                    tax=tax2,
                    total=round(sub2 + tax2, 2),
                    estimated_mins=12,
                    items_json=json.dumps(o2_lines),
                )
            )

        # Completed & Paid order for dashboard KPIs
        o3_lines = [
            {
                "item_id": created_items[3].id,
                "name": created_items[3].name,
                "price": created_items[3].price,
                "quantity": 2,
                "line_total": created_items[3].price * 2,
                "dietary": created_items[3].dietary,
                "station": created_items[3].kitchen_station,
                "item_status": "READY",
            }
        ]
        sub3 = created_items[3].price * 2
        tax3 = round(sub3 * (restaurant.gst_rate / 100.0), 2)
        tot3 = round(sub3 + tax3, 2)
        o3 = Order(
            restaurant_id=restaurant.id,
            branch_id=branch.id,
            order_number=f"ZA-{restaurant.id}03-{datetime.now().strftime('%H%M')}",
            table_label="T05",
            customer="Priya Sharma",
            order_type="DINE_IN",
            source="QR",
            status="PAYMENT_COMPLETED",
            payment_status="PAID",
            payment_method="UPI",
            subtotal=round(sub3, 2),
            tax=tax3,
            total=tot3,
            paid_amount=tot3,
            estimated_mins=14,
            assigned_waiter_name="Aanya Nair",
            assigned_chef_name="Chef Vikram Rao",
            items_json=json.dumps(o3_lines),
        )
        db.add(o3)
        db.flush()
        db.add(PaymentTransaction(restaurant_id=restaurant.id, order_id=o3.id, method="UPI", amount=tot3, status="VERIFIED", reference="UPI-DEMO-901", cashier_name="Siddharth Iyer"))
        db.add(AmenityRequest(restaurant_id=restaurant.id, branch_id=branch.id, table_label="T02", request_type="Chilled Water", priority="NORMAL", notes="Still water for 3 guests", status="OPEN"))
        db.add(CustomerProfile(restaurant_id=restaurant.id, name="Priya Sharma", phone="+91 98201 55410", tier="Gold", loyalty_points=420, total_visits=6, total_spent=4850))
        db.add(CustomerFeedback(restaurant_id=restaurant.id, order_number=o3.order_number, table_label="T05", customer_name="Priya Sharma", rating=5, category="Food", comment="Sublime pesto and warm table hospitality."))
        db.add(Expense(
            restaurant_id=restaurant.id,
            branch_id=branch.id,
            title="Fresh Artisan Mozzarella & Herbs",
            item_name="Artisan Mozzarella & Basil",
            category="Dairy & Pantry",
            quantity=6.0,
            unit="kg",
            supplier_name="Artisan Dairy Co.",
            invoice_number="INV-D-101",
            payment_method="UPI",
            payment_status="PAID",
            expense_date=date.today().isoformat(),
            recorded_by="Meera Joshi",
            amount=1450,
        ))
        db.add(GameScore(restaurant_id=restaurant.id, table_label="T05", player_name="Priya", game_name="Chef Catch", score=240, reward_code="ZELVORA10"))
        db.add_all([
            Coupon(
                restaurant_id=restaurant.id,
                code="ZELVORA10",
                title="10% Signature Privilege",
                discount_type="PERCENT",
                discount_value=10.0,
                max_discount=150.0,
                min_order_amount=300.0,
                is_active=True,
                is_game_reward=True,
                min_game_score=200,
            ),
            Coupon(
                restaurant_id=restaurant.id,
                code="CHEF50",
                title="Flat 50 Off Dining Reward",
                discount_type="FLAT",
                discount_value=50.0,
                max_discount=0.0,
                min_order_amount=250.0,
                is_active=True,
                is_game_reward=True,
                min_game_score=100,
            ),
        ])

    db.commit()


def seed(db: Session):
    if db.query(Restaurant).count() == 0:
        r1 = Restaurant(
            name="THE OLIVE ROOM",
            slug="the-olive-room",
            cuisine_type="Wood-Fired & Modern Bistro",
            tagline="Slow dough, wild herbs & warm table hospitality.",
            owner_name="Sohom Sen",
            owner_email="owner@theoliveroom.in",
            phone="+91 98200 11223",
            address="14 Indiranagar 100ft Rd, Bengaluru",
            password_hash=hash_password("Olive@1234"),
            accent_color="#C9824A",
            gst_rate=5.0,
            logo_emoji="O",
            game_rewards_enabled=True,
        )
        r2 = Restaurant(
            name="SAFFRON & SILK",
            slug="saffron-and-silk",
            cuisine_type="Royal Indian & Tandoor Craft",
            tagline="Heirloom recipes, charcoal tandoor & festive dining.",
            owner_name="Kabir Kapoor",
            owner_email="kabir@saffronandsilk.in",
            phone="+91 98111 44556",
            address="22 Khan Market, New Delhi",
            password_hash=hash_password("Saffron@1234"),
            accent_color="#D8B786",
            gst_rate=5.0,
            logo_emoji="S",
            game_rewards_enabled=True,
        )
        db.add_all([r1, r2])
        db.flush()
        seed_restaurant_data(db, r1, OLIVE_SAMPLE_MENU, table_count=10, seed_full=True)
        seed_restaurant_data(db, r2, SAFFRON_SAMPLE_MENU, table_count=8, seed_full=True)

        # Platform Super Admin Account (linked to primary tenant context for login)
        initial_sa_email = os.getenv("ZELVORA_SUPER_ADMIN_EMAIL", "admin@zelvora.io").strip().lower()
        initial_sa_password = os.getenv("ZELVORA_SUPER_ADMIN_PASSWORD", "Zelvora@Admin2026")
        db.add(
            StaffAccount(
                restaurant_id=r1.id,
                full_name="Zelvora Platform Super Admin",
                email=initial_sa_email,
                role="SUPER_ADMIN",
                password_hash=hash_password(initial_sa_password),
                station="All",
                assigned_section="All",
                shift_name="Global",
            )
        )
        db.commit()


@app.on_event("startup")
def startup():
    db = next(get_db())
    try:
        seed(db)
    finally:
        db.close()


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "Zelvora Restaurant OS", "version": "3.1.0"}


# -------------------- REAL-TIME WEBSOCKET HUB --------------------

@app.websocket("/ws/{slug}")
async def websocket_endpoint(ws: WebSocket, slug: str):
    await hub.connect(slug, ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        hub.disconnect(slug, ws)
    except Exception:
        hub.disconnect(slug, ws)


# -------------------- AUTHENTICATION & MULTI-ROLE ACCESS --------------------

@app.post("/api/auth/signup")
@app.post("/api/restaurants/register")
def register_restaurant(data: RestaurantRegister, db: Session = Depends(get_db)):
    email = data.owner_email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(400, "Please enter a valid owner email address.")
    if (
        db.query(Restaurant).filter(func.lower(Restaurant.owner_email) == email).first()
        or db.query(StaffAccount).filter(func.lower(StaffAccount.email) == email).first()
    ):
        raise HTTPException(409, "An account with this email already exists. Please sign in.")

    slug = make_unique_slug(db, data.name)
    r = Restaurant(
        name=data.name.strip().upper() if len(data.name.strip()) <= 28 else data.name.strip(),
        slug=slug,
        cuisine_type=data.cuisine_type.strip() or "Multi-Cuisine",
        tagline=data.tagline.strip() or "Crafted fresh, served with warmth.",
        owner_name=data.owner_name.strip(),
        owner_email=email,
        phone=data.phone.strip(),
        address=data.address.strip(),
        password_hash=hash_password(data.password),
        accent_color=data.accent_color or "#C9824A",
        gst_rate=data.gst_rate,
        service_charge_rate=data.service_charge_rate,
        currency_symbol=data.currency_symbol or "₹",
        logo_emoji=data.logo_emoji or "Z",
    )
    db.add(r)
    db.flush()
    sample = OLIVE_SAMPLE_MENU[:6] if data.seed_sample_menu else []
    seed_restaurant_data(db, r, sample, table_count=8, seed_full=False)

    token = create_access_token(
        kind="owner",
        subject_id=r.id,
        restaurant_id=r.id,
        slug=r.slug,
        email=r.owner_email,
        role="OWNER",
        name=r.owner_name,
        token_version=r.token_version,
        restaurant_token_version=r.token_version,
    )
    return {
        "token": token,
        "restaurant": serialize_restaurant(r),
        "actor": {"kind": "owner", "role": "OWNER", "name": r.owner_name, "email": r.owner_email, "restaurant_slug": r.slug},
    }


@app.post("/api/auth/login")
@app.post("/api/restaurants/login")
def login_account(data: RestaurantLogin, db: Session = Depends(get_db)):
    email = data.email.strip().lower()
    r = db.query(Restaurant).filter(func.lower(Restaurant.owner_email) == email).first()
    if r and verify_password(data.password, r.password_hash):
        if not r.is_active:
            raise HTTPException(403, "This restaurant account has been suspended by Zelvora App Owner")
        token = create_access_token(
            kind="owner",
            subject_id=r.id,
            restaurant_id=r.id,
            slug=r.slug,
            email=r.owner_email,
            role="OWNER",
            name=r.owner_name,
            token_version=r.token_version,
            restaurant_token_version=r.token_version,
        )
        append_audit(db, r.id, r.owner_name, "OWNER", "OWNER_LOGIN", "Restaurant", str(r.id))
        db.commit()
        return {
            "token": token,
            "restaurant": serialize_restaurant(r),
            "actor": {"kind": "owner", "role": "OWNER", "name": r.owner_name, "email": r.owner_email, "restaurant_slug": r.slug},
        }

    staff = db.query(StaffAccount).filter(func.lower(StaffAccount.email) == email).first()
    if staff and verify_password(data.password, staff.password_hash):
        if not staff.is_active:
            raise HTTPException(401, "Staff account is inactive or removed.")
        rest = db.get(Restaurant, staff.restaurant_id)
        if staff.role == "SUPER_ADMIN" and not rest:
            rest = db.query(Restaurant).order_by(Restaurant.id).first()
        if not rest:
            raise HTTPException(401, "Restaurant workspace not found.")
        if staff.role != "SUPER_ADMIN" and not rest.is_active:
            raise HTTPException(403, "This restaurant account has been suspended by Zelvora App Owner")
        staff.last_clock_in = datetime.now()
        append_audit(db, rest.id, staff.full_name, staff.role, "STAFF_LOGIN", "StaffAccount", str(staff.id))
        db.commit()
        token = create_access_token(
            kind="staff",
            subject_id=staff.id,
            restaurant_id=rest.id,
            slug=rest.slug,
            email=staff.email,
            role=staff.role,
            name=staff.full_name,
            branch_id=staff.branch_id,
            station=staff.station or "All",
            assigned_section=staff.assigned_section or "All",
            token_version=staff.token_version,
            restaurant_token_version=rest.token_version,
        )
        return {
            "token": token,
            "restaurant": serialize_restaurant(rest),
            "actor": {
                "kind": "staff",
                "role": staff.role,
                "name": staff.full_name,
                "email": staff.email,
                "branch_id": staff.branch_id,
                "station": staff.station,
                "assigned_section": staff.assigned_section,
                "restaurant_slug": rest.slug,
            },
        }

    raise HTTPException(401, "Invalid email or password.")


@app.post("/api/auth/super-admin/recover")
def recover_super_admin(data: SuperAdminRecovery, db: Session = Depends(get_db)):
    submitted_key = data.recovery_key.encode("utf-8")
    configured_key = RECOVERY_KEY.encode("utf-8")
    if not hmac.compare_digest(submitted_key, configured_key):
        raise HTTPException(403, "Recovery key is invalid.")

    staff_query = db.query(StaffAccount).filter(StaffAccount.role == "SUPER_ADMIN")
    if data.email:
        staff_query = staff_query.filter(
            func.lower(StaffAccount.email) == data.email.strip().lower()
        )
    staff = staff_query.order_by(StaffAccount.id).first()
    if not staff:
        raise HTTPException(403, "Recovery request could not be verified.")

    new_email = data.new_email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", new_email):
        raise HTTPException(400, "Enter a valid Super Admin email address.")
    owner_email_in_use = (
        db.query(Restaurant.id)
        .filter(func.lower(Restaurant.owner_email) == new_email)
        .first()
    )
    staff_email_in_use = (
        db.query(StaffAccount.id)
        .filter(
            func.lower(StaffAccount.email) == new_email,
            StaffAccount.id != staff.id,
        )
        .first()
    )
    if owner_email_in_use or staff_email_in_use:
        raise HTTPException(409, "That email address is already in use.")

    audit_restaurant = (
        db.get(Restaurant, staff.restaurant_id)
        if staff.restaurant_id is not None
        else None
    )
    if not audit_restaurant:
        audit_restaurant = db.query(Restaurant).order_by(Restaurant.id).first()
    if not audit_restaurant:
        raise HTTPException(409, "No restaurant workspace is available to record this recovery.")

    staff.email = new_email
    staff.password_hash = hash_password(data.new_password)
    staff.token_version += 1
    append_audit(
        db,
        audit_restaurant.id,
        "Super Admin recovery",
        "SYSTEM",
        "SUPER_ADMIN_CREDENTIALS_RECOVERED",
        "StaffAccount",
        str(staff.id),
        "Super Admin email and password updated.",
    )
    db.commit()
    return {
        "ok": True,
        "email": staff.email,
        "message": "Super Admin email and password updated. Please sign in with your new credentials.",
    }


@app.get("/api/auth/me")
def get_me(actor: AuthActor = Depends(get_current_actor)):
    rest = serialize_restaurant(actor.restaurant)
    rest["actor"] = serialize_actor(actor)
    return rest


@app.post("/api/auth/change-password")
def change_password(
    data: ChangePasswordRequest,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    if actor.kind == "staff" and actor.staff:
        if not verify_password(data.current_password, actor.staff.password_hash):
            raise HTTPException(400, "Current password is incorrect.")
        actor.staff.password_hash = hash_password(data.new_password)
        actor.staff.token_version += 1
    else:
        if not verify_password(data.current_password, actor.restaurant.password_hash):
            raise HTTPException(400, "Current password is incorrect.")
        actor.restaurant.password_hash = hash_password(data.new_password)
        actor.restaurant.token_version += 1
    db.commit()
    return {"ok": True}


# -------------------- SUPER ADMIN & MULTI-BRANCH --------------------

@app.get("/api/admin/platform-overview")
def platform_overview(actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    require_super_admin(actor)
    restaurants = db.query(Restaurant).all()
    staff_counts = dict(
        db.query(StaffAccount.restaurant_id, func.count(StaffAccount.id))
        .group_by(StaffAccount.restaurant_id)
        .all()
    )
    branch_counts = dict(
        db.query(Branch.restaurant_id, func.count(Branch.id))
        .group_by(Branch.restaurant_id)
        .all()
    )
    order_stats = {
        restaurant_id: (count, float(revenue or 0))
        for restaurant_id, count, revenue in db.query(
            Order.restaurant_id,
            func.count(Order.id),
            func.coalesce(func.sum(Order.paid_amount), 0),
        ).group_by(Order.restaurant_id).all()
    }
    platform_context_ids = {
        restaurant_id
        for (restaurant_id,) in db.query(StaffAccount.restaurant_id)
        .filter(StaffAccount.role == "SUPER_ADMIN")
        .distinct()
        .all()
    }
    summaries = []
    for r in restaurants:
        staff_count = int(staff_counts.get(r.id, 0) or 0)
        branch_count = int(branch_counts.get(r.id, 0) or 0)
        order_count, revenue = order_stats.get(r.id, (0, 0.0))
        summaries.append(
            {
                "id": r.id,
                "name": r.name,
                "slug": r.slug,
                "owner_name": r.owner_name,
                "owner_email": r.owner_email,
                "phone": r.phone,
                "address": r.address,
                "is_active": bool(True if r.is_active is None else r.is_active),
                "suspended_reason": r.suspended_reason or "",
                "plan_tier": r.plan_tier or "Pro",
                "currency_symbol": r.currency_symbol,
                "is_platform_context": r.id in platform_context_ids,
                "staff_count": staff_count,
                "branch_count": branch_count,
                "order_count": int(order_count or 0),
                "revenue": float(revenue or 0),
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "branches": branch_count,
                "staff": staff_count,
                "orders": order_count,
            }
        )
    total_staff = sum(item["staff_count"] for item in summaries)
    total_orders = sum(item["order_count"] for item in summaries)
    total_revenue = round(sum(item["revenue"] for item in summaries), 2)
    return {
        "total_restaurants": len(restaurants),
        "active_restaurants": sum(1 for r in restaurants if bool(True if r.is_active is None else r.is_active)),
        "suspended_restaurants": sum(1 for r in restaurants if not bool(True if r.is_active is None else r.is_active)),
        "total_staff": total_staff,
        "total_users": len(restaurants) + total_staff,
        "total_orders": total_orders,
        "gross_revenue": total_revenue,
        "total_revenue": total_revenue,
        "restaurants": summaries,
    }


def require_super_admin(actor: AuthActor):
    if actor.role != "SUPER_ADMIN":
        raise HTTPException(403, "Super Admin privilege required.")


@app.get("/api/admin/restaurants/{slug}/details")
def admin_restaurant_details(
    slug: str,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    restaurant = db.query(Restaurant).filter_by(slug=slug).first()
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    staff = db.query(StaffAccount).filter_by(restaurant_id=restaurant.id).order_by(StaffAccount.id).all()
    branches = db.query(Branch).filter_by(restaurant_id=restaurant.id).order_by(Branch.id).all()
    orders = (
        db.query(Order)
        .filter_by(restaurant_id=restaurant.id)
        .order_by(Order.created_at.desc())
        .limit(40)
        .all()
    )
    audit_logs = (
        db.query(AuditLog)
        .filter_by(restaurant_id=restaurant.id)
        .order_by(AuditLog.id.desc())
        .limit(60)
        .all()
    )
    return {
        "restaurant": serialize_restaurant(restaurant),
        "suspended_reason": restaurant.suspended_reason,
        "owner": {
            "name": restaurant.owner_name,
            "email": restaurant.owner_email,
            "phone": restaurant.phone,
            "address": restaurant.address,
        },
        "staff": [
            {
                "id": row.id,
                "full_name": row.full_name,
                "email": row.email,
                "phone": row.phone,
                "role": row.role,
                "branch_id": row.branch_id,
                "is_active": row.is_active,
                "on_shift": row.on_shift,
                "last_clock_in": row.last_clock_in.isoformat() if row.last_clock_in else None,
                "created_at": row.created_at.isoformat() if row.created_at else None,
            }
            for row in staff
        ],
        "branches": branches,
        "orders": orders,
        "audit_logs": audit_logs,
    }


@app.patch("/api/admin/restaurants/{slug}/status")
def admin_update_restaurant_status(
    slug: str,
    data: RestaurantStatusUpdate,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    restaurant = db.query(Restaurant).filter_by(slug=slug).first()
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    was_active = restaurant.is_active
    restaurant.is_active = data.is_active
    restaurant.suspended_reason = "" if data.is_active else data.suspended_reason.strip()
    if was_active and not data.is_active:
        restaurant.token_version += 1
    action = "RESTAURANT_ACTIVATED" if data.is_active else "RESTAURANT_SUSPENDED"
    append_audit(
        db,
        restaurant.id,
        actor.name,
        actor.role,
        action,
        "Restaurant",
        restaurant.slug,
        restaurant.suspended_reason,
    )
    db.commit()
    return {
        "ok": True,
        "slug": restaurant.slug,
        "is_active": restaurant.is_active,
        "suspended_reason": restaurant.suspended_reason,
        "token_version": restaurant.token_version,
    }


@app.patch("/api/admin/restaurants/{slug}/plan")
def admin_update_restaurant_plan(
    slug: str,
    data: PlanTierUpdate,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    restaurant = db.query(Restaurant).filter_by(slug=slug).first()
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    allowed_plans = {"Starter", "Pro", "Enterprise"}
    chosen_plan = data.plan_tier.strip()
    if chosen_plan not in allowed_plans:
        raise HTTPException(400, "Plan tier must be Starter, Pro, or Enterprise.")
    previous = restaurant.plan_tier or "Pro"
    restaurant.plan_tier = chosen_plan
    append_audit(
        db,
        restaurant.id,
        actor.name,
        actor.role,
        "PLAN_TIER_UPDATED",
        "Restaurant",
        restaurant.slug,
        f"Plan updated from {previous} to {chosen_plan}.",
    )
    db.commit()
    return {"ok": True, "slug": restaurant.slug, "plan_tier": restaurant.plan_tier}


@app.post("/api/admin/restaurants/{slug}/force-logout")
def admin_force_logout(
    slug: str,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    restaurant = db.query(Restaurant).filter_by(slug=slug).first()
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    staff_rows = db.query(StaffAccount).filter_by(restaurant_id=restaurant.id).all()
    restaurant.token_version += 1
    for staff in staff_rows:
        staff.token_version += 1
    append_audit(
        db,
        restaurant.id,
        actor.name,
        actor.role,
        "FORCE_LOGOUT",
        "Restaurant",
        restaurant.slug,
        f"Revoked owner and {len(staff_rows)} staff sessions.",
    )
    db.commit()
    return {"ok": True, "revoked_staff_sessions": len(staff_rows)}


@app.post("/api/admin/restaurants/{slug}/reset-owner-password")
def admin_reset_owner_password(
    slug: str,
    data: OwnerPasswordReset,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    restaurant = db.query(Restaurant).filter_by(slug=slug).first()
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    restaurant.password_hash = hash_password(data.new_password)
    restaurant.token_version += 1
    append_audit(
        db,
        restaurant.id,
        actor.name,
        actor.role,
        "OWNER_PASSWORD_RESET",
        "Restaurant",
        restaurant.slug,
        f"Owner password reset for {restaurant.owner_email}; previous sessions revoked.",
    )
    db.commit()
    return {"ok": True}


def delete_staff_account(db: Session, staff: StaffAccount, actor: AuthActor):
    if staff.role == "SUPER_ADMIN":
        raise HTTPException(403, "Platform Super Admin accounts cannot be disabled or deleted here.")
    restaurant = db.get(Restaurant, staff.restaurant_id)
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    db.query(DiningSection).filter_by(assigned_waiter_id=staff.id).update(
        {DiningSection.assigned_waiter_id: None}, synchronize_session=False
    )
    db.query(DiningTable).filter_by(assigned_waiter_id=staff.id).update(
        {DiningTable.assigned_waiter_id: None}, synchronize_session=False
    )
    append_audit(
        db,
        restaurant.id,
        actor.name,
        actor.role,
        "STAFF_DELETED",
        "StaffAccount",
        str(staff.id),
        f"{staff.full_name} ({staff.email}) permanently deleted.",
    )
    staff_id = staff.id
    db.delete(staff)
    db.commit()
    return {"ok": True, "deleted": True, "id": staff_id}


@app.patch("/api/admin/staff/{staff_id}/toggle")
def admin_toggle_staff(
    staff_id: int,
    data: AdminStaffToggle,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    staff = db.get(StaffAccount, staff_id)
    if not staff:
        raise HTTPException(404, "Staff account not found.")
    if staff.role == "SUPER_ADMIN":
        raise HTTPException(403, "Platform Super Admin accounts cannot be disabled or deleted here.")
    restaurant = db.get(Restaurant, staff.restaurant_id)
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    if data.delete:
        return delete_staff_account(db, staff, actor)
    if data.is_active is None:
        raise HTTPException(422, "Provide is_active or set delete=true.")
    staff.is_active = data.is_active
    staff.token_version += 1
    if not data.is_active:
        staff.on_shift = False
        staff.on_break = False
    append_audit(
        db,
        restaurant.id,
        actor.name,
        actor.role,
        "STAFF_ACTIVATED" if data.is_active else "STAFF_DEACTIVATED",
        "StaffAccount",
        str(staff.id),
        f"{staff.full_name} ({staff.email}); token version incremented.",
    )
    db.commit()
    return {"ok": True, "id": staff.id, "is_active": staff.is_active}


@app.delete("/api/admin/staff/{staff_id}")
def admin_delete_staff(
    staff_id: int,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    staff = db.get(StaffAccount, staff_id)
    if not staff:
        raise HTTPException(404, "Staff account not found.")
    return delete_staff_account(db, staff, actor)


@app.delete("/api/admin/restaurants/{slug}")
def admin_delete_restaurant(
    slug: str,
    data: RestaurantDeleteConfirm,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    restaurant = db.query(Restaurant).filter_by(slug=slug).first()
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    if data.confirmation_name.strip() != restaurant.name:
        raise HTTPException(400, "Confirmation name does not match the restaurant name.")

    super_admins = (
        db.query(StaffAccount)
        .filter_by(restaurant_id=restaurant.id, role="SUPER_ADMIN")
        .all()
    )
    surviving_restaurant = (
        db.query(Restaurant)
        .filter(Restaurant.id != restaurant.id)
        .order_by(Restaurant.id)
        .first()
    )
    if super_admins and not surviving_restaurant:
        raise HTTPException(
            409,
            "The last restaurant cannot be deleted while it is the Super Admin's only workspace.",
        )
    for platform_staff in super_admins:
        platform_staff.restaurant_id = surviving_restaurant.id
        platform_staff.branch_id = None
    if super_admins:
        db.flush()

    menu_ids = [
        row[0] for row in db.query(MenuItem.id).filter_by(restaurant_id=restaurant.id).all()
    ]
    inventory_ids = [
        row[0] for row in db.query(InventoryItem.id).filter_by(restaurant_id=restaurant.id).all()
    ]
    audit_restaurant = surviving_restaurant or (
        db.get(Restaurant, actor.staff.restaurant_id)
        if actor.staff and actor.staff.restaurant_id != restaurant.id
        else None
    )
    if audit_restaurant:
        append_audit(
            db,
            audit_restaurant.id,
            actor.name,
            actor.role,
            "RESTAURANT_DELETED",
            "Restaurant",
            restaurant.slug,
            f"{restaurant.name} ({restaurant.owner_email}) permanently removed.",
        )

    if menu_ids or inventory_ids:
        recipe_query = db.query(RecipeLine)
        if menu_ids and inventory_ids:
            recipe_query = recipe_query.filter(
                RecipeLine.menu_item_id.in_(menu_ids) | RecipeLine.inventory_item_id.in_(inventory_ids)
            )
        elif menu_ids:
            recipe_query = recipe_query.filter(RecipeLine.menu_item_id.in_(menu_ids))
        else:
            recipe_query = recipe_query.filter(RecipeLine.inventory_item_id.in_(inventory_ids))
        recipe_query.delete(synchronize_session=False)
    db.query(StockMovement).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(PaymentTransaction).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(AmenityRequest).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(Order).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(TableSession).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(Reservation).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(DiningTable).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(DiningSection).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(Floor).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(MenuItem).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(InventoryItem).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(SupplierPurchase).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(CustomerProfile).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(CustomerFeedback).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(AuditLog).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(Expense).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(DailyClosing).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(GameScore).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(Coupon).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(StaffAttendance).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(StaffSalaryPayment).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(StaffAccount).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.query(Branch).filter_by(restaurant_id=restaurant.id).delete(synchronize_session=False)
    db.delete(restaurant)
    db.commit()
    return {"ok": True, "slug": slug, "deleted": True}


@app.post("/api/admin/restaurants/{slug}/impersonate")
def admin_impersonate_restaurant(
    slug: str,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    restaurant = db.query(Restaurant).filter_by(slug=slug).first()
    if not restaurant:
        raise HTTPException(404, "Restaurant not found.")
    if not actor.staff:
        raise HTTPException(403, "Platform App Owner account required.")
    token = create_access_token(
        kind="super_admin",
        subject_id=actor.staff.id,
        restaurant_id=restaurant.id,
        slug=restaurant.slug,
        email=actor.email,
        role="SUPER_ADMIN",
        name=actor.name,
        token_version=actor.staff.token_version,
    )
    append_audit(
        db,
        restaurant.id,
        actor.name,
        actor.role,
        "RESTAURANT_IMPERSONATED",
        "Restaurant",
        restaurant.slug,
        "App Owner opened the restaurant management console.",
    )
    db.commit()
    return {
        "token": token,
        "restaurant": serialize_restaurant(restaurant),
        "actor": {
            "kind": "staff",
            "role": "SUPER_ADMIN",
            "name": actor.name,
            "email": actor.email,
            "restaurant_slug": restaurant.slug,
        },
    }


@app.get("/api/admin/activity-feed")
def admin_activity_feed(
    restaurant: str | None = None,
    role: str | None = None,
    slug: str | None = None,
    actor_role: str | None = None,
    action: str | None = None,
    limit: int = Query(default=100, ge=1, le=200),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    require_super_admin(actor)
    restaurant_filter = restaurant or slug
    role_filter = role or actor_role
    logs_query = db.query(AuditLog, Restaurant).join(Restaurant, AuditLog.restaurant_id == Restaurant.id)
    orders_query = db.query(Order, Restaurant).join(Restaurant, Order.restaurant_id == Restaurant.id)
    if restaurant_filter:
        logs_query = logs_query.filter(Restaurant.slug == restaurant_filter)
        orders_query = orders_query.filter(Restaurant.slug == restaurant_filter)
    if role_filter:
        logs_query = logs_query.filter(func.upper(AuditLog.actor_role) == role_filter.upper())
    logs = logs_query.order_by(AuditLog.id.desc()).limit(limit).all()
    orders = orders_query.order_by(Order.updated_at.desc()).limit(limit).all()
    events = []
    for log, restaurant in logs:
        events.append({
            "id": f"audit-{log.id}",
            "restaurant_name": restaurant.name,
            "restaurant_slug": restaurant.slug,
            "actor_name": log.actor_name,
            "actor_role": log.actor_role,
            "action": log.action,
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "details": log.details,
            "created_at": log.created_at.isoformat() if log.created_at else None,
        })
    for order, restaurant in orders:
        try:
            order_events = json.loads(order.audit_json or "[]")
        except json.JSONDecodeError:
            order_events = []
        order_events.append({
            "at": order.created_at.isoformat() if order.created_at else "",
            "actor": order.customer or "Guest",
            "role": "CUSTOMER" if order.source in {"QR", "TAKEAWAY_WEB"} else "STAFF",
            "event": "Order created",
        })
        for index, event in enumerate(order_events):
            event_role = str(event.get("role") or "SYSTEM")
            if role_filter and event_role.upper() != role_filter.upper():
                continue
            action_name = "ORDER_EVENT"
            details = f"{order.order_number}: {event.get('event', 'Order activity')}"
            if action and action.lower() not in f"{action_name} {details}".lower():
                continue
            events.append({
                "id": f"order-{order.id}-{index}",
                "restaurant_name": restaurant.name,
                "restaurant_slug": restaurant.slug,
                "actor_name": event.get("actor", "System"),
                "actor_role": event_role,
                "action": action_name,
                "entity_type": "Order",
                "entity_id": order.order_number,
                "details": details,
                "created_at": event.get("at") or (order.created_at.isoformat() if order.created_at else None),
            })
    if action:
        events = [
            event for event in events
            if action.lower() in f"{event['action']} {event['details']}".lower()
        ]
    events.sort(key=lambda event: event["created_at"] or "", reverse=True)
    return {"events": events[:limit]}


@app.get("/api/restaurants")
def list_restaurants(db: Session = Depends(get_db)):
    rows = db.query(Restaurant).filter_by(is_active=True).order_by(Restaurant.id).all()
    out = []
    for r in rows:
        item = serialize_restaurant(r, include_private=False)
        item["menu_count"] = db.query(MenuItem).filter_by(restaurant_id=r.id).count()
        item["table_count"] = db.query(DiningTable).filter_by(restaurant_id=r.id, is_active=True).count()
        out.append(item)
    return out


@app.get("/api/restaurants/{slug}")
def get_restaurant(slug: str, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    return serialize_restaurant(r, include_private=False)


@app.put("/api/restaurants/{slug}/settings")
def update_restaurant_settings(
    slug: str,
    data: RestaurantSettingsUpdate,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    for k, v in data.model_dump(exclude_none=True).items():
        setattr(r, k, v)
    append_audit(db, r.id, actor.name, actor.role, "SETTINGS_UPDATED", "Restaurant", str(r.id))
    db.commit()
    db.refresh(r)
    return serialize_restaurant(r)


@app.get("/api/r/{slug}/branches")
def get_branches(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, ALL_STAFF_ROLES, db)
    return db.query(Branch).filter_by(restaurant_id=r.id).order_by(Branch.id).all()


@app.post("/api/r/{slug}/branches")
def add_branch(slug: str, data: BranchCreate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER"}, db)
    code = data.code.strip().upper()
    if db.query(Branch).filter_by(restaurant_id=r.id, code=code).first():
        raise HTTPException(409, f"Branch code {code} already exists.")
    br = Branch(restaurant_id=r.id, name=data.name.strip(), code=code, address=data.address, phone=data.phone, tax_rate=data.tax_rate, service_charge_rate=data.service_charge_rate)
    db.add(br)
    db.commit()
    db.refresh(br)
    return br


# -------------------- STAFF MANAGEMENT & AUDIT LOGS --------------------

def verify_staff_owner_approval(
    restaurant: Restaurant,
    owner_email: str | None,
    owner_password: str | None,
    actor: AuthActor,
):
    if actor.role == "SUPER_ADMIN":
        return
    if (
        not owner_email
        or owner_email.strip().lower() != restaurant.owner_email.lower()
        or not owner_password
        or not verify_password(owner_password, restaurant.password_hash)
    ):
        raise HTTPException(403, "Owner verification failed. Check the owner email and password.")


MANAGEABLE_STAFF_ROLES = {"MANAGER", "WAITER", "CHEF", "CASHIER", "INVENTORY_MANAGER"}


@app.get("/api/r/{slug}/staff")
def get_staff(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"}, db)
    rows = (
        db.query(StaffAccount)
        .filter(StaffAccount.restaurant_id == r.id, StaffAccount.role != "SUPER_ADMIN")
        .order_by(StaffAccount.id)
        .all()
    )
    return [serialize_staff(s) for s in rows]


@app.post("/api/r/{slug}/staff")
def add_staff(slug: str, data: StaffCreate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER"}, db)
    verify_staff_owner_approval(r, data.owner_email, data.owner_password, actor)
    role = data.role.strip().upper()
    if role not in MANAGEABLE_STAFF_ROLES:
        raise HTTPException(403, f"Cannot assign role '{role}'.")
    email = data.email.strip().lower()
    if db.query(StaffAccount).filter(func.lower(StaffAccount.email) == email).first() or db.query(Restaurant).filter(func.lower(Restaurant.owner_email) == email).first():
        raise HTTPException(409, "Email already in use.")
    if data.branch_id is not None and not db.query(Branch).filter_by(id=data.branch_id, restaurant_id=r.id).first():
        raise HTTPException(404, "Branch not found in this restaurant.")
    st = StaffAccount(
        restaurant_id=r.id,
        branch_id=data.branch_id,
        full_name=data.full_name.strip(),
        email=email,
        phone=data.phone,
        role=role,
        password_hash=hash_password(data.password),
        station=data.station,
        assigned_section=data.assigned_section,
        shift_name=data.shift_name,
        employee_code=data.employee_code.strip() or f"ZLV-{secrets.randbelow(900) + 100}",
        id_doc_type=data.id_doc_type.strip() or "Aadhaar",
        id_doc_number=data.id_doc_number.strip(),
        joining_date=data.joining_date.strip() or date.today().isoformat(),
        emergency_contact=data.emergency_contact.strip(),
        address=data.address.strip(),
        salary_type=(data.salary_type or "MONTHLY").strip().upper(),
        base_salary=float(data.base_salary if data.base_salary is not None else 18000.0),
        salary_due_day=int(data.salary_due_day),
        bank_upi=data.bank_upi.strip(),
    )
    db.add(st)
    append_audit(
        db,
        r.id,
        actor.name,
        actor.role,
        "STAFF_CREATED",
        "StaffAccount",
        email,
        f"Role: {role}; owner verified: {r.owner_email}",
    )
    db.commit()
    db.refresh(st)
    return serialize_staff(st)


@app.patch("/api/r/{slug}/staff/{staff_id}")
def update_staff(slug: str, staff_id: int, data: StaffUpdate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER"}, db)
    verify_staff_owner_approval(r, data.owner_email, data.owner_password, actor)
    st = db.query(StaffAccount).filter_by(id=staff_id, restaurant_id=r.id).first()
    if not st:
        raise HTTPException(404, "Staff account not found.")
    changes = data.model_dump(exclude_unset=True)
    changes.pop("owner_email", None)
    changes.pop("owner_password", None)
    if "full_name" in changes:
        changes["full_name"] = changes["full_name"].strip()
    if changes.get("branch_id") is not None and not db.query(Branch).filter_by(
        id=changes["branch_id"], restaurant_id=r.id
    ).first():
        raise HTTPException(404, "Branch not found in this restaurant.")
    new_email = changes.get("email")
    if new_email is not None:
        new_email = new_email.strip().lower()
        if (
            db.query(StaffAccount).filter(func.lower(StaffAccount.email) == new_email, StaffAccount.id != st.id).first()
            or db.query(Restaurant).filter(func.lower(Restaurant.owner_email) == new_email).first()
        ):
            raise HTTPException(409, "Email already in use.")
        changes["email"] = new_email
    role = changes.get("role")
    if role is not None:
        role = role.strip().upper()
        if role not in MANAGEABLE_STAFF_ROLES:
            raise HTTPException(403, f"Cannot assign role '{role}'.")
        changes["role"] = role
    if "password" in changes:
        changes["password_hash"] = hash_password(changes.pop("password"))
    if {"email", "password_hash", "is_active"}.intersection(changes):
        st.token_version += 1
    changed_fields = sorted("password" if key == "password_hash" else key for key in changes)
    for key, value in changes.items():
        setattr(st, key, value)
    append_audit(
        db,
        r.id,
        actor.name,
        actor.role,
        "STAFF_UPDATED",
        "StaffAccount",
        str(st.id),
        f"Updated: {', '.join(changed_fields)}; owner verified: {r.owner_email}",
    )
    db.commit()
    return {"ok": True, "id": st.id, "email": st.email, "on_shift": st.on_shift, "on_break": st.on_break, "is_active": st.is_active}


@app.delete("/api/r/{slug}/staff/{staff_id}")
def remove_staff(
    slug: str,
    staff_id: int,
    data: OwnerVerification,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER"}, db)
    verify_staff_owner_approval(r, data.owner_email, data.owner_password, actor)
    st = db.query(StaffAccount).filter_by(id=staff_id, restaurant_id=r.id).first()
    if not st:
        raise HTTPException(404, "Staff account not found.")
    if st.is_active:
        st.is_active = False
        st.on_shift = False
        st.on_break = False
        append_audit(
            db,
            r.id,
            actor.name,
            actor.role,
            "STAFF_DEACTIVATED",
            "StaffAccount",
            str(st.id),
            f"{st.full_name} ({st.email}); owner verified: {r.owner_email}",
        )
        db.commit()
    return {"ok": True, "id": st.id, "is_active": st.is_active}


@app.get("/api/r/{slug}/audit-logs")
def get_audit_logs(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    return db.query(AuditLog).filter_by(restaurant_id=r.id).order_by(AuditLog.id.desc()).limit(60).all()


# -------------------- MENU MANAGEMENT --------------------

@app.get("/api/r/{slug}/menu")
@app.get("/api/menu")
def get_menu(slug: str | None = None, restaurant: str | None = Query(default=None), db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug or restaurant)
    return (
        db.query(MenuItem)
        .filter_by(restaurant_id=r.id)
        .order_by(MenuItem.sort_order.asc(), MenuItem.id.asc())
        .all()
    )


@app.post("/api/r/{slug}/menu")
@app.post("/api/menu")
def add_menu(
    data: MenuCreate,
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    max_order = db.query(func.max(MenuItem.sort_order)).filter_by(restaurant_id=r.id).scalar()
    payload = data.model_dump()
    if payload.get("sort_order", 0) == 0 and max_order is not None:
        payload["sort_order"] = max_order + 1
    item = MenuItem(restaurant_id=r.id, **payload)
    db.add(item)
    append_audit(db, r.id, actor.name, actor.role, "MENU_CREATED", "MenuItem", data.name)
    db.commit()
    db.refresh(item)
    return item


@app.put("/api/r/{slug}/menu/{item_id}")
@app.put("/api/menu/{item_id}")
def update_menu(
    item_id: int,
    data: MenuCreate,
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER"}, db)
    item = db.query(MenuItem).filter_by(id=item_id, restaurant_id=r.id).first()
    if not item:
        raise HTTPException(404, "Menu item not found")
    for k, v in data.model_dump().items():
        setattr(item, k, v)
    append_audit(db, r.id, actor.name, actor.role, "MENU_EDITED", "MenuItem", str(item.id), item.name)
    db.commit()
    db.refresh(item)
    return item


@app.patch("/api/r/{slug}/menu/{item_id}/toggle")
def toggle_menu_availability(
    item_id: int,
    slug: str,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CHEF", "INVENTORY_MANAGER"}, db)
    item = db.query(MenuItem).filter_by(id=item_id, restaurant_id=r.id).first()
    if not item:
        raise HTTPException(404, "Menu item not found")
    item.available = not item.available
    if item.available and item.stock_qty <= 0:
        item.stock_qty = 25
    append_audit(
        db,
        r.id,
        actor.name,
        actor.role,
        "MENU_AVAILABILITY",
        "MenuItem",
        str(item.id),
        f"{item.name}: {'available' if item.available else 'unavailable'}",
    )
    db.commit()
    db.refresh(item)
    return item


@app.patch("/api/r/{slug}/menu/reorder")
def reorder_menu(
    slug: str,
    data: MenuReorder,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    items = db.query(MenuItem).filter_by(restaurant_id=r.id).all()
    by_id = {x.id: x for x in items}
    for idx, item_id in enumerate(data.item_ids):
        if item_id in by_id:
            by_id[item_id].sort_order = idx
    db.commit()
    return db.query(MenuItem).filter_by(restaurant_id=r.id).order_by(MenuItem.sort_order.asc(), MenuItem.id.asc()).all()


@app.delete("/api/r/{slug}/menu/{item_id}")
@app.delete("/api/menu/{item_id}")
def delete_menu(
    item_id: int,
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    item = db.query(MenuItem).filter_by(id=item_id, restaurant_id=r.id).first()
    if not item:
        raise HTTPException(404, "Menu item not found")
    append_audit(db, r.id, actor.name, actor.role, "MENU_DELETED", "MenuItem", str(item.id), item.name)
    db.delete(item)
    db.commit()
    return {"ok": True}


# -------------------- FLOORS, SECTIONS, TABLES & SECURE QR SESSIONS --------------------

@app.get("/api/r/{slug}/floors")
def get_floors(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, ALL_STAFF_ROLES, db)
    floors = db.query(Floor).filter_by(restaurant_id=r.id).order_by(Floor.level).all()
    sections = db.query(DiningSection).filter_by(restaurant_id=r.id).all()
    return {"floors": floors, "sections": sections}


@app.post("/api/r/{slug}/floors")
def add_floor(slug: str, data: FloorCreate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    fl = Floor(restaurant_id=r.id, name=data.name.strip(), level=data.level)
    db.add(fl)
    db.commit()
    db.refresh(fl)
    return fl


@app.post("/api/r/{slug}/sections")
def add_section(slug: str, data: SectionCreate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    sec = DiningSection(restaurant_id=r.id, **data.model_dump())
    db.add(sec)
    db.commit()
    db.refresh(sec)
    return sec


@app.get("/api/r/{slug}/tables")
@app.get("/api/tables")
def get_tables(
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, ALL_STAFF_ROLES, db)
    return (
        db.query(DiningTable)
        .filter_by(restaurant_id=r.id, is_active=True)
        .order_by(DiningTable.id)
        .all()
    )


@app.post("/api/r/{slug}/tables")
@app.post("/api/tables")
def add_table(
    data: TableCreate,
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    label = data.label.strip().upper()
    existing = db.query(DiningTable).filter_by(restaurant_id=r.id, label=label).first()
    if existing and existing.is_active:
        raise HTTPException(409, f"Table {label} already exists")
    if existing:
        existing.seats = data.seats
        existing.zone = data.zone
        existing.table_type = data.table_type
        existing.floor_id = data.floor_id
        existing.section_id = data.section_id
        existing.branch_id = data.branch_id
        existing.status = "AVAILABLE"
        existing.qr_token = secrets.token_hex(8)
        existing.qr_enabled = True
        existing.is_active = True
        db.commit()
        db.refresh(existing)
        hub.emit_sync(r.slug, "table.updated", {"table": existing.label, "status": existing.status})
        return existing
    row = DiningTable(
        restaurant_id=r.id,
        label=label,
        seats=data.seats,
        zone=data.zone,
        table_type=data.table_type,
        floor_id=data.floor_id,
        section_id=data.section_id,
        branch_id=data.branch_id,
        status="AVAILABLE",
        qr_token=secrets.token_hex(8),
        qr_enabled=True,
        is_active=True,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    hub.emit_sync(r.slug, "table.updated", {"table": row.label, "status": row.status})
    return row


@app.patch("/api/r/{slug}/tables/{table_id}/status")
def update_table_status(
    slug: str,
    table_id: int,
    data: TableStatusUpdate,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CASHIER"}, db)
    next_st = data.status.strip().upper()
    row = db.query(DiningTable).filter_by(id=table_id, restaurant_id=r.id, is_active=True).first()
    if not row:
        raise HTTPException(404, "Table not found")
    validate_table_transition(row, next_st)
    if next_st == "AVAILABLE" and row.status == "CLEANED" and r.require_manager_clean_verify:
        if actor.role not in {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"}:
            raise HTTPException(403, "Authorized staff required to reopen cleaned table.")
    row.status = next_st
    append_audit(db, r.id, actor.name, actor.role, "TABLE_STATUS", "DiningTable", row.label, f"-> {next_st}")
    db.commit()
    db.refresh(row)
    hub.emit_sync(r.slug, "table.updated", {"table": row.label, "status": row.status})
    return row


@app.post("/api/r/{slug}/tables/{table_id}/qr/regenerate")
def regenerate_table_qr(slug: str, table_id: int, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    row = db.query(DiningTable).filter_by(id=table_id, restaurant_id=r.id, is_active=True).first()
    if not row:
        raise HTTPException(404, "Table not found")
    row.qr_token = secrets.token_hex(8)
    row.qr_enabled = True
    append_audit(db, r.id, actor.name, actor.role, "QR_REGENERATED", "DiningTable", row.label)
    db.commit()
    db.refresh(row)
    return row


@app.patch("/api/r/{slug}/tables/{table_id}/qr/toggle")
def toggle_table_qr(slug: str, table_id: int, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    row = db.query(DiningTable).filter_by(id=table_id, restaurant_id=r.id, is_active=True).first()
    if not row:
        raise HTTPException(404, "Table not found")
    row.qr_enabled = not row.qr_enabled
    db.commit()
    db.refresh(row)
    return row


@app.delete("/api/r/{slug}/tables/{table_id}")
def delete_table(slug: str, table_id: int, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    row = db.query(DiningTable).filter_by(id=table_id, restaurant_id=r.id, is_active=True).first()
    if not row:
        raise HTTPException(404, "Table not found")
    active_session = (
        db.query(TableSession)
        .filter(
            TableSession.table_id == row.id,
            TableSession.status != "CLOSED",
        )
        .first()
    )
    active_reservation = (
        db.query(Reservation)
        .filter(
            Reservation.restaurant_id == r.id,
            Reservation.table_label == row.label,
            Reservation.status.in_(["CONFIRMED", "SEATED"]),
        )
        .first()
    )
    if row.status == "OCCUPIED" or active_session:
        raise HTTPException(409, "This table has an active guest session. Check out the table before removing it.")
    if row.status == "RESERVED" or active_reservation:
        raise HTTPException(409, "This table has an active reservation. Cancel or reassign it before removing the table.")
    row.is_active = False
    row.qr_enabled = False
    row.qr_token = secrets.token_hex(8)
    append_audit(db, r.id, actor.name, actor.role, "TABLE_REMOVED", "DiningTable", row.label)
    db.commit()
    hub.emit_sync(r.slug, "table.updated", {"table": row.label, "status": "REMOVED"})
    return {"ok": True}


@app.post("/api/r/{slug}/qr/open")
def open_qr_session(slug: str, data: TableSessionOpen, db: Session = Depends(get_db)):
    """Public QR scan validator: validates table & QR token, opens or resumes active TableSession."""
    r = resolve_restaurant(db, slug)
    if not r.is_active:
        raise HTTPException(403, "This restaurant is not currently accepting orders.")
    table = db.query(DiningTable).filter_by(
        restaurant_id=r.id, label=data.table_label.strip().upper(), is_active=True
    ).first()
    if not table:
        raise HTTPException(404, f"Table {data.table_label} is not registered.")
    if not table.qr_enabled:
        raise HTTPException(403, "This table's QR code is currently disabled. Please contact your server.")
    if table.status == "MAINTENANCE":
        raise HTTPException(403, "This table is under maintenance.")
    if data.qr_token and table.qr_token and data.qr_token != table.qr_token:
        raise HTTPException(403, "QR code expired or tampered. Please scan the latest table card.")

    # Reuse active session if table is already seated, else create fresh session
    sess = (
        db.query(TableSession)
        .filter(
            TableSession.restaurant_id == r.id,
            TableSession.table_id == table.id,
            TableSession.status.notin_(["CLOSED"]),
        )
        .order_by(TableSession.id.desc())
        .first()
    )
    if not sess:
        sess = TableSession(
            restaurant_id=r.id,
            branch_id=table.branch_id,
            table_id=table.id,
            table_label=table.label,
            session_token=secrets.token_hex(16),
            customer_name=data.customer_name.strip() or f"Table {table.label} Guest",
            customer_phone=data.customer_phone.strip(),
            guest_count=data.guest_count,
            status="ACTIVE",
        )
        db.add(sess)
        if table.status == "AVAILABLE":
            table.status = "OCCUPIED"
        db.commit()
        db.refresh(sess)
        hub.emit_sync(r.slug, "table.updated", {"table": table.label, "status": table.status})

    session_orders = (
        db.query(Order)
        .filter_by(restaurant_id=r.id, table_session_id=sess.id)
        .order_by(Order.created_at.desc())
        .all()
    )
    return {
        "restaurant": serialize_restaurant(r, include_private=False),
        "table": {"id": table.id, "label": table.label, "seats": table.seats, "zone": table.zone, "table_type": table.table_type, "status": table.status},
        "session": {
            "id": sess.id,
            "session_token": sess.session_token,
            "status": sess.status,
            "customer_name": sess.customer_name,
            "opened_at": sess.opened_at.isoformat(),
        },
        "orders": session_orders,
    }


@app.post("/api/r/{slug}/tables/{table_id}/checkout")
def checkout_and_clean_table(slug: str, table_id: int, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    """Step 10 -> Step 11: Closes active table session after payment & sets CLEANING_REQUIRED."""
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CASHIER"}, db)
    table = db.query(DiningTable).filter_by(id=table_id, restaurant_id=r.id, is_active=True).first()
    if not table:
        raise HTTPException(404, "Table not found")

    active_orders = (
        db.query(Order)
        .filter(
            Order.restaurant_id == r.id,
            Order.table_label == table.label,
            Order.status.notin_(["PAYMENT_COMPLETED", "CANCELLED"]),
        )
        .all()
    )
    unpaid = [o for o in active_orders if o.payment_status != "PAID"]
    if unpaid:
        raise HTTPException(409, f"{len(unpaid)} unpaid order(s) remain on Table {table.label}. Complete payment before checkout.")

    sessions = (
        db.query(TableSession)
        .filter(TableSession.restaurant_id == r.id, TableSession.table_id == table.id, TableSession.status != "CLOSED")
        .all()
    )
    for s in sessions:
        s.status = "CLOSED"
        s.closed_at = datetime.now()

    table.status = "CLEANING_REQUIRED"
    append_audit(db, r.id, actor.name, actor.role, "TABLE_CHECKOUT", "DiningTable", table.label, "Session closed -> CLEANING_REQUIRED")
    db.commit()
    db.refresh(table)
    hub.emit_sync(r.slug, "table.updated", {"table": table.label, "status": "CLEANING_REQUIRED"})
    return table


# -------------------- RESERVATIONS & WAITLIST --------------------

@app.get("/api/r/{slug}/reservations")
def get_reservations(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"}, db)
    return db.query(Reservation).filter_by(restaurant_id=r.id).order_by(Reservation.id.desc()).all()


@app.post("/api/r/{slug}/reservations")
def create_reservation(slug: str, data: ReservationCreate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"}, db)
    res = Reservation(restaurant_id=r.id, **data.model_dump())
    db.add(res)
    if data.table_label and data.status == "CONFIRMED":
        t = db.query(DiningTable).filter_by(
            restaurant_id=r.id, label=data.table_label.upper(), is_active=True
        ).first()
        if t and t.status == "AVAILABLE":
            t.status = "RESERVED"
    db.commit()
    db.refresh(res)
    return res


@app.patch("/api/r/{slug}/reservations/{res_id}")
def update_reservation(slug: str, res_id: int, data: StatusUpdate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"}, db)
    res = db.query(Reservation).filter_by(id=res_id, restaurant_id=r.id).first()
    if not res:
        raise HTTPException(404, "Reservation not found")
    res.status = data.status
    if res.table_label:
        t = db.query(DiningTable).filter_by(
            restaurant_id=r.id, label=res.table_label.upper(), is_active=True
        ).first()
        if t:
            if data.status == "SEATED":
                t.status = "OCCUPIED"
            elif data.status == "CANCELLED" and t.status == "RESERVED":
                t.status = "AVAILABLE"
    db.commit()
    return res


# -------------------- 12-STEP ORDER LIFECYCLE, KDS, MODIFICATION & TAKEAWAY --------------------

@app.get("/api/r/{slug}/orders")
@app.get("/api/orders")
def get_orders(
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, ALL_STAFF_ROLES, db)
    rows = db.query(Order).filter_by(restaurant_id=r.id).order_by(Order.created_at.desc()).all()
    if actor.role == "CHEF":
        # Chef only sees Waiter-Confirmed+ orders on KDS
        return [o for o in rows if o.status in {"WAITER_CONFIRMED", "KITCHEN_CONFIRMED", "PREPARING", "READY_FOR_PICKUP"}]
    return rows


@app.get("/api/r/{slug}/orders/track/{order_number}")
def track_order(slug: str, order_number: str, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    order = db.query(Order).filter_by(restaurant_id=r.id, order_number=order_number).first()
    if not order:
        raise HTTPException(404, "Order not found")
    return order


@app.post("/api/r/{slug}/orders")
@app.post("/api/orders")
def create_order(data: OrderCreate, slug: str | None = None, restaurant: str | None = Query(default=None), db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug or restaurant)
    if not r.is_active:
        raise HTTPException(403, "This restaurant is not currently accepting orders.")
    if not data.items:
        raise HTTPException(400, "Add at least one item")

    order_type = (data.order_type or ("TAKEAWAY" if data.table_label == "Takeaway" else "DINE_IN")).upper()
    table_session_id = None

    if order_type == "DINE_IN" and data.table_label != "Takeaway":
        table = db.query(DiningTable).filter_by(
            restaurant_id=r.id, label=data.table_label.upper(), is_active=True
        ).first()
        if not table:
            raise HTTPException(404, f"Table {data.table_label} not found")
        if data.source == "QR":
            if not table.qr_enabled or table.status == "MAINTENANCE":
                raise HTTPException(403, "Table QR ordering is disabled.")
            if data.qr_token and table.qr_token and data.qr_token != table.qr_token:
                raise HTTPException(403, "Invalid table QR identity.")
            if data.session_token:
                sess = db.query(TableSession).filter_by(restaurant_id=r.id, session_token=data.session_token).first()
                if not sess or sess.table_id != table.id or sess.status == "CLOSED":
                    raise HTTPException(403, "Table session expired or unauthorized for this table.")
                table_session_id = sess.id
            else:
                sess = (
                    db.query(TableSession)
                    .filter(TableSession.restaurant_id == r.id, TableSession.table_id == table.id, TableSession.status != "CLOSED")
                    .first()
                )
                if not sess:
                    sess = TableSession(
                        restaurant_id=r.id,
                        table_id=table.id,
                        table_label=table.label,
                        session_token=secrets.token_hex(16),
                        customer_name=data.customer.strip() or f"Table {table.label} Guest",
                    )
                    db.add(sess)
                    db.flush()
                table_session_id = sess.id
        if table.status == "AVAILABLE":
            table.status = "OCCUPIED"

    lines = []
    subtotal = 0.0
    max_prep = 10
    for line in data.items:
        item = db.query(MenuItem).filter_by(id=line.item_id, restaurant_id=r.id).first()
        if not item or not item.available or not item.active:
            raise HTTPException(400, f"Dish '{item.name if item else line.item_id}' is currently unavailable.")
        if item.stock_qty is not None and item.stock_qty < line.quantity:
            raise HTTPException(409, f"Only {item.stock_qty} portion(s) of {item.name} remaining.")
        unit_price = item.discounted_price if item.discounted_price else item.price
        line_total = unit_price * line.quantity
        subtotal += line_total
        max_prep = max(max_prep, item.prep_time or 15)
        lines.append(
            {
                "item_id": item.id,
                "name": item.name,
                "price": unit_price,
                "quantity": line.quantity,
                "line_total": round(line_total, 2),
                "dietary": item.dietary,
                "station": item.kitchen_station or "Main Course",
                "allergens": item.allergens or "",
                "customization": line.customization,
                "item_status": "PENDING",
            }
        )

    code = (data.reward_code or "").strip().upper()
    discount = 0.0
    applied_coupon = None
    if code:
        applied_coupon, discount, err_msg = evaluate_coupon_discount(db, r.id, code, subtotal)
        if err_msg:
            raise HTTPException(400, err_msg)
        if applied_coupon:
            applied_coupon.usage_count = (applied_coupon.usage_count or 0) + 1

    taxable = max(0.0, subtotal - discount)
    service_charge = round(taxable * ((r.service_charge_rate or 0) / 100.0), 2) if order_type == "DINE_IN" else 0.0
    tax = round(taxable * (r.gst_rate / 100.0), 2)
    total = round(taxable + service_charge + tax, 2)

    order_num = f"ZA-{datetime.now().strftime('%y%m%d%H%M%S%f')[-8:]}"
    otp = str(random.randint(1000, 9999)) if order_type == "TAKEAWAY" else ""
    initial_status = "ORDER_PLACED"

    order = Order(
        restaurant_id=r.id,
        branch_id=None,
        table_session_id=table_session_id,
        order_number=order_num,
        table_label="Takeaway" if order_type == "TAKEAWAY" else data.table_label.upper(),
        customer=data.customer.strip() or "Guest",
        customer_phone=data.customer_phone.strip(),
        order_type=order_type,
        source=data.source or "POS",
        priority=data.priority or "NORMAL",
        notes=data.notes.strip(),
        status=initial_status,
        pickup_time=data.pickup_time,
        pickup_otp=otp,
        packaging_pref=data.packaging_pref,
        subtotal=round(subtotal, 2),
        discount=round(discount, 2),
        service_charge=service_charge,
        reward_code=code if discount > 0 else "",
        tax=tax,
        total=total,
        estimated_mins=max_prep,
        items_json=json.dumps(lines),
    )
    append_order_audit(order, order.customer, "CUSTOMER", f"Placed {order_type} order ({initial_status})")
    db.add(order)
    append_audit(
        db,
        r.id,
        order.customer or "Guest",
        "CUSTOMER" if data.source in {"QR", "TAKEAWAY_WEB"} else "STAFF",
        "ORDER_CREATED",
        "Order",
        order.order_number,
        f"{order.order_type} · {order.table_label} · {order.total}",
    )

    # Update or create CRM guest profile
    if order.customer and order.customer != "Walk-in":
        prof = db.query(CustomerProfile).filter_by(restaurant_id=r.id, name=order.customer).first()
        if not prof:
            prof = CustomerProfile(restaurant_id=r.id, name=order.customer, phone=order.customer_phone, loyalty_points=int(total // 20), total_visits=1, total_spent=total)
            db.add(prof)
        else:
            prof.total_visits += 1
            prof.total_spent = round(prof.total_spent + total, 2)
            prof.loyalty_points += int(total // 20)
            if prof.total_spent >= 5000:
                prof.tier = "Gold"
            elif prof.total_spent >= 2000:
                prof.tier = "Silver"

    db.commit()
    db.refresh(order)
    hub.emit_sync(r.slug, "order.created", {"order_number": order.order_number, "table": order.table_label, "status": order.status})
    return order


@app.patch("/api/r/{slug}/orders/{order_id}/modify")
def modify_order(
    slug: str,
    order_id: int,
    data: OrderModifyRequest,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    """Step 2: Waiter/Manager modifies/replaces items before sending to kitchen."""
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"}, db)
    order = db.query(Order).filter_by(id=order_id, restaurant_id=r.id).first()
    if not order:
        raise HTTPException(404, "Order not found")
    if order.status not in {"ORDER_PLACED", "WAITER_CONFIRMED"}:
        raise HTTPException(400, f"Cannot modify order once in '{order.status}' stage.")
    if not data.items:
        raise HTTPException(400, "Order must keep at least one item.")

    lines = []
    subtotal = 0.0
    for line in data.items:
        item = db.query(MenuItem).filter_by(id=line.item_id, restaurant_id=r.id).first()
        if not item or not item.available:
            raise HTTPException(400, f"Dish {line.item_id} is unavailable.")
        unit_price = item.discounted_price if item.discounted_price else item.price
        lt = unit_price * line.quantity
        subtotal += lt
        lines.append(
            {
                "item_id": item.id,
                "name": item.name,
                "price": unit_price,
                "quantity": line.quantity,
                "line_total": round(lt, 2),
                "dietary": item.dietary,
                "station": item.kitchen_station or "Main Course",
                "customization": line.customization,
                "item_status": "PENDING",
            }
        )
    taxable = max(0.0, subtotal - order.discount)
    order.subtotal = round(subtotal, 2)
    order.tax = round(taxable * (r.gst_rate / 100.0), 2)
    order.total = round(taxable + order.service_charge + order.tax, 2)
    order.items_json = json.dumps(lines)
    if data.notes:
        order.notes = data.notes
    if data.modification_note:
        order.modification_note = data.modification_note
    append_order_audit(order, actor.name, actor.role, f"Modified order: {data.modification_note or 'Updated items'}")
    db.commit()
    db.refresh(order)
    hub.emit_sync(r.slug, "order.updated", {"order_number": order.order_number, "status": order.status})
    return order


@app.patch("/api/r/{slug}/orders/{order_id}/status")
@app.patch("/api/orders/{order_id}/status")
def update_order_status(
    order_id: int,
    data: StatusUpdate,
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, ALL_STAFF_ROLES, db)
    order = db.query(Order).filter_by(id=order_id, restaurant_id=r.id).first()
    if not order:
        raise HTTPException(404, "Order not found")

    next_status = data.status.strip().upper()
    validate_order_transition(order, next_status, actor.role, r.allow_cancel_after_kitchen)

    stock_alerts = []
    if next_status == "WAITER_CONFIRMED":
        order.assigned_waiter_name = actor.name
    elif next_status == "KITCHEN_CONFIRMED":
        order.assigned_chef_name = actor.name
    elif next_status == "PREPARING":
        stock_alerts = deduct_recipe_inventory(db, order, actor.name)
    elif next_status == "CANCELLED":
        order.cancel_reason = data.reason

    order.status = next_status
    append_order_audit(order, actor.name, actor.role, f"Transitioned to {next_status}")
    append_audit(db, r.id, actor.name, actor.role, "ORDER_STATUS", "Order", order.order_number, f"-> {next_status}")

    if next_status == "BILL_REQUESTED" and order.table_session_id:
        sess = db.get(TableSession, order.table_session_id)
        if sess:
            sess.status = "BILL_REQUESTED"

    db.commit()
    db.refresh(order)
    hub.emit_sync(r.slug, "order.updated", {"order_number": order.order_number, "table": order.table_label, "status": next_status})
    if stock_alerts:
        hub.emit_sync(r.slug, "stock.alert", {"alerts": stock_alerts})
    return order


@app.patch("/api/r/{slug}/orders/{order_id}/item-status")
def update_order_item_status(
    slug: str,
    order_id: int,
    data: OrderItemStatusUpdate,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CHEF"}, db)
    order = db.query(Order).filter_by(id=order_id, restaurant_id=r.id).first()
    if not order:
        raise HTTPException(404, "Order not found")
    lines = json.loads(order.items_json or "[]")
    if data.item_index < 0 or data.item_index >= len(lines):
        raise HTTPException(400, "Invalid item index")
    lines[data.item_index]["item_status"] = data.item_status.upper()
    order.items_json = json.dumps(lines)
    db.commit()
    db.refresh(order)
    hub.emit_sync(r.slug, "order.updated", {"order_number": order.order_number, "status": order.status})
    return order


@app.post("/api/r/{slug}/sessions/{session_token}/request-bill")
def customer_request_bill(slug: str, session_token: str, db: Session = Depends(get_db)):
    """Step 8: Customer requests bill from QR interface."""
    r = resolve_restaurant(db, slug)
    sess = db.query(TableSession).filter_by(restaurant_id=r.id, session_token=session_token).first()
    if not sess or sess.status == "CLOSED":
        raise HTTPException(404, "Active table session not found")
    sess.status = "BILL_REQUESTED"
    orders = db.query(Order).filter_by(restaurant_id=r.id, table_session_id=sess.id).all()
    for o in orders:
        if o.status == "SERVED":
            o.status = "BILL_REQUESTED"
            append_order_audit(o, sess.customer_name, "CUSTOMER", "Requested bill via Table QR")
    db.add(
        AmenityRequest(
            restaurant_id=r.id,
            table_session_id=sess.id,
            table_label=sess.table_label,
            request_type="Bill Request",
            priority="HIGH",
            notes="Customer requested checkout bill via QR",
            status="OPEN",
        )
    )
    db.commit()
    hub.emit_sync(r.slug, "order.updated", {"table": sess.table_label, "status": "BILL_REQUESTED"})
    return {"ok": True, "status": "BILL_REQUESTED", "table": sess.table_label}


@app.post("/api/r/{slug}/orders/{order_id}/pay")
@app.post("/api/orders/{order_id}/pay")
def pay_order(
    order_id: int,
    data: PaymentCreate,
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    """Step 9: Idempotent verified payment settlement (supports split/partial payments)."""
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER", "WAITER"}, db)
    order = db.query(Order).filter_by(id=order_id, restaurant_id=r.id).first()
    if not order:
        raise HTTPException(404, "Order not found")
    if order.payment_status == "PAID":
        raise HTTPException(409, "Order is already fully paid")
    if data.method not in ["Cash", "UPI", "Card", "Online"]:
        raise HTTPException(400, "Unsupported payment method")

    if data.idempotency_key:
        existing_tx = db.query(PaymentTransaction).filter_by(idempotency_key=data.idempotency_key).first()
        if existing_tx:
            return order

    remaining = round(max(0.0, order.total - (order.paid_amount or 0.0)), 2)
    pay_amt = round(data.amount if data.amount and data.amount > 0 else remaining, 2)
    if pay_amt > remaining + 0.01:
        raise HTTPException(400, f"Payment exceeds remaining balance ({remaining}).")

    tx = PaymentTransaction(
        restaurant_id=r.id,
        order_id=order.id,
        table_session_id=order.table_session_id,
        idempotency_key=data.idempotency_key or secrets.token_hex(12),
        method=data.method,
        amount=pay_amt,
        status="VERIFIED",
        reference=data.reference or f"{data.method.upper()}-{secrets.token_hex(3).upper()}",
        cashier_name=actor.name,
    )
    db.add(tx)
    order.paid_amount = round((order.paid_amount or 0.0) + pay_amt, 2)
    order.payment_method = data.method

    if order.paid_amount + 0.01 >= order.total:
        order.payment_status = "PAID"
        if order.status in {"SERVED", "BILL_REQUESTED", "PAYMENT_PENDING", "ORDER_PLACED", "WAITER_CONFIRMED", "KITCHEN_CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "ON_THE_WAY"}:
            if order.status in {"SERVED", "BILL_REQUESTED", "PAYMENT_PENDING"}:
                order.status = "PAYMENT_COMPLETED"
    else:
        order.payment_status = "PARTIAL"
        if order.status == "BILL_REQUESTED":
            order.status = "PAYMENT_PENDING"

    append_order_audit(order, actor.name, actor.role, f"Payment {pay_amt} via {data.method} ({order.payment_status})")
    db.commit()
    db.refresh(order)
    hub.emit_sync(r.slug, "payment.completed", {"order_number": order.order_number, "payment_status": order.payment_status})
    return order


@app.post("/api/r/{slug}/orders/{order_id}/refund")
def refund_order(slug: str, order_id: int, data: StatusUpdate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    order = db.query(Order).filter_by(id=order_id, restaurant_id=r.id).first()
    if not order:
        raise HTTPException(404, "Order not found")
    if order.payment_status not in {"PAID", "PARTIAL"}:
        raise HTTPException(400, "Only paid/partially paid orders can be refunded.")
    order.payment_status = "REFUNDED"
    order.cancel_reason = data.reason or "Refund issued"
    append_order_audit(order, actor.name, actor.role, f"Refund issued: {order.cancel_reason}")
    append_audit(db, r.id, actor.name, actor.role, "REFUND", "Order", order.order_number, order.cancel_reason)
    db.commit()
    db.refresh(order)
    return order


@app.post("/api/r/{slug}/takeaway/verify-handover")
def verify_takeaway_handover(
    slug: str,
    order_number: str = Query(...),
    otp: str = Query(...),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CASHIER"}, db)
    order = db.query(Order).filter_by(restaurant_id=r.id, order_number=order_number).first()
    if not order or order.order_type != "TAKEAWAY":
        raise HTTPException(404, "Takeaway order not found")
    if order.pickup_otp != otp.strip():
        raise HTTPException(400, "Invalid pickup OTP")
    order.status = "SERVED"
    append_order_audit(order, actor.name, actor.role, "Takeaway handover verified via OTP")
    db.commit()
    db.refresh(order)
    return order


# -------------------- INVENTORY, SUPPLIERS & RECIPES --------------------

@app.get("/api/r/{slug}/inventory")
def get_inventory(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER", "CHEF"}, db)
    items = db.query(InventoryItem).filter_by(restaurant_id=r.id).order_by(InventoryItem.name).all()
    movements = db.query(StockMovement).filter_by(restaurant_id=r.id).order_by(StockMovement.id.desc()).limit(30).all()
    purchases = db.query(SupplierPurchase).filter_by(restaurant_id=r.id).order_by(SupplierPurchase.id.desc()).limit(20).all()
    recipes = db.query(RecipeLine).all()
    return {"items": items, "movements": movements, "purchases": purchases, "recipes": recipes}


@app.post("/api/r/{slug}/inventory")
def add_inventory_item(slug: str, data: InventoryCreate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER"}, db)
    inv = InventoryItem(restaurant_id=r.id, **data.model_dump())
    db.add(inv)
    db.flush()
    db.add(StockMovement(restaurant_id=r.id, inventory_item_id=inv.id, movement_type="RESTOCK", qty_delta=data.current_qty, note="Initial stock", actor_name=actor.name))
    db.commit()
    db.refresh(inv)
    return inv


@app.post("/api/r/{slug}/inventory/{inv_id}/adjust")
def adjust_inventory(slug: str, inv_id: int, data: InventoryAdjust, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER"}, db)
    inv = db.query(InventoryItem).filter_by(id=inv_id, restaurant_id=r.id).first()
    if not inv:
        raise HTTPException(404, "Inventory item not found")
    inv.current_qty = round(max(0.0, inv.current_qty + data.qty_delta), 3)
    inv.updated_at = datetime.now()
    db.add(StockMovement(restaurant_id=r.id, inventory_item_id=inv.id, movement_type=data.movement_type, qty_delta=data.qty_delta, note=data.note, actor_name=actor.name))
    db.commit()
    db.refresh(inv)
    return inv


@app.post("/api/r/{slug}/recipes")
def link_recipe(slug: str, data: RecipeLink, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER"}, db)
    mi = db.query(MenuItem).filter_by(id=data.menu_item_id, restaurant_id=r.id).first()
    inv = db.query(InventoryItem).filter_by(id=data.inventory_item_id, restaurant_id=r.id).first()
    if not mi or not inv:
        raise HTTPException(404, "Menu item or inventory item not found")
    rec = RecipeLine(**data.model_dump())
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


@app.post("/api/r/{slug}/purchases")
def add_purchase(slug: str, data: SupplierPurchaseCreate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER"}, db)
    p = SupplierPurchase(restaurant_id=r.id, **data.model_dump())
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


# -------------------- AMENITIES, CRM & FEEDBACK --------------------

@app.get("/api/r/{slug}/amenities")
def get_amenities(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, ALL_STAFF_ROLES, db)
    return db.query(AmenityRequest).filter_by(restaurant_id=r.id).order_by(AmenityRequest.id.desc()).all()


@app.post("/api/r/{slug}/amenities")
def create_amenity(slug: str, data: AmenityCreate, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    req_row = AmenityRequest(
        restaurant_id=r.id,
        table_label=data.table_label.upper(),
        request_type=data.request_type,
        priority=data.priority,
        notes=data.notes,
        status="OPEN",
    )
    db.add(req_row)
    db.commit()
    db.refresh(req_row)
    hub.emit_sync(r.slug, "amenity.created", {"table": req_row.table_label, "type": req_row.request_type})
    return req_row


@app.patch("/api/r/{slug}/amenities/{amenity_id}")
def update_amenity(slug: str, amenity_id: int, data: AmenityUpdate, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"}, db)
    row = db.query(AmenityRequest).filter_by(id=amenity_id, restaurant_id=r.id).first()
    if not row:
        raise HTTPException(404, "Amenity request not found")
    row.status = data.status.upper()
    row.assigned_staff_name = data.assigned_staff_name or actor.name
    if row.status == "RESOLVED":
        row.resolved_at = datetime.now()
    db.commit()
    db.refresh(row)
    hub.emit_sync(r.slug, "amenity.updated", {"id": row.id, "status": row.status})
    return row


@app.get("/api/r/{slug}/customers")
def get_customers(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER", "WAITER"}, db)
    return db.query(CustomerProfile).filter_by(restaurant_id=r.id).order_by(CustomerProfile.total_spent.desc()).all()


@app.get("/api/r/{slug}/feedback")
def get_feedback(slug: str, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    return db.query(CustomerFeedback).filter_by(restaurant_id=r.id).order_by(CustomerFeedback.id.desc()).all()


@app.post("/api/r/{slug}/feedback")
def submit_feedback(slug: str, data: FeedbackCreate, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    fb = CustomerFeedback(restaurant_id=r.id, **data.model_dump())
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return fb


# -------------------- WAIT-TIME GAMES & LEADERBOARD --------------------

@app.get("/api/r/{slug}/games/leaderboard")
def get_leaderboard(slug: str, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    return (
        db.query(GameScore)
        .filter_by(restaurant_id=r.id)
        .order_by(GameScore.score.desc(), GameScore.created_at.desc())
        .limit(12)
        .all()
    )


@app.post("/api/r/{slug}/games/score")
def submit_game_score(slug: str, data: GameScoreCreate, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    reward = ""
    unlocked_coupon = None
    if r.game_rewards_enabled:
        today_str = date.today().isoformat()
        game_coupons = (
            db.query(Coupon)
            .filter(
                Coupon.restaurant_id == r.id,
                Coupon.is_active == True,
                Coupon.is_game_reward == True,
                Coupon.min_game_score <= data.score,
            )
            .order_by(Coupon.min_game_score.desc(), Coupon.discount_value.desc())
            .all()
        )
        for c in game_coupons:
            if not c.expires_on or c.expires_on >= today_str:
                unlocked_coupon = c
                reward = c.code
                break
    row = GameScore(
        restaurant_id=r.id,
        table_label=data.table_label,
        player_name=data.player_name.strip() or "Table Guest",
        game_name=data.game_name,
        score=data.score,
        reward_code=reward,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "restaurant_id": row.restaurant_id,
        "table_label": row.table_label,
        "player_name": row.player_name,
        "game_name": row.game_name,
        "score": row.score,
        "reward_code": row.reward_code,
        "reward_title": unlocked_coupon.title if unlocked_coupon else "",
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


# -------------------- OWNER COUPONS & CUSTOM DISCOUNT OFFERS --------------------

def serialize_coupon(c: Coupon) -> dict:
    return {
        "id": c.id,
        "code": c.code,
        "title": c.title or "",
        "discount_type": (c.discount_type or "PERCENT").upper(),
        "discount_value": float(c.discount_value or 0),
        "max_discount": float(c.max_discount or 0),
        "min_order_amount": float(c.min_order_amount or 0),
        "is_active": bool(c.is_active),
        "is_game_reward": bool(c.is_game_reward),
        "min_game_score": int(c.min_game_score or 0),
        "usage_count": int(c.usage_count or 0),
        "expires_on": c.expires_on or "",
        "created_at": c.created_at.isoformat() if c.created_at else None,
    }


def evaluate_coupon_discount(db: Session, restaurant_id: int, code: str, subtotal: float) -> tuple[Coupon | None, float, str]:
    clean_code = (code or "").strip().upper()
    if not clean_code:
        return None, 0.0, ""
    coupon = db.query(Coupon).filter_by(restaurant_id=restaurant_id, code=clean_code).first()
    if not coupon:
        return None, 0.0, f"Coupon '{clean_code}' is not valid for this restaurant."
    if not coupon.is_active:
        return None, 0.0, f"Coupon '{clean_code}' is currently paused by the restaurant."
    today_str = date.today().isoformat()
    if coupon.expires_on and coupon.expires_on < today_str:
        return None, 0.0, f"Coupon '{clean_code}' expired on {coupon.expires_on}."
    min_order = float(coupon.min_order_amount or 0)
    if subtotal < min_order:
        return None, 0.0, f"Minimum order of {min_order:.0f} required for coupon '{clean_code}'."
    dtype = (coupon.discount_type or "PERCENT").upper()
    val = float(coupon.discount_value or 0)
    if dtype == "FLAT":
        disc = min(subtotal, val)
    else:
        disc = round(subtotal * (val / 100.0), 2)
        if coupon.max_discount and coupon.max_discount > 0:
            disc = min(disc, float(coupon.max_discount))
    return coupon, round(max(0.0, min(disc, subtotal)), 2), ""


@app.get("/api/r/{slug}/coupons/public")
def get_public_coupons(slug: str, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    today_str = date.today().isoformat()
    rows = (
        db.query(Coupon)
        .filter(Coupon.restaurant_id == r.id, Coupon.is_active == True)
        .order_by(Coupon.is_game_reward.desc(), Coupon.id.desc())
        .all()
    )
    valid = [serialize_coupon(c) for c in rows if not c.expires_on or c.expires_on >= today_str]
    game_rewards = [c for c in valid if c["is_game_reward"]] if r.game_rewards_enabled else []
    return {
        "game_rewards_enabled": bool(r.game_rewards_enabled),
        "coupons": valid,
        "game_rewards": sorted(game_rewards, key=lambda x: x["min_game_score"]),
    }


@app.post("/api/r/{slug}/coupons/validate")
def validate_coupon(slug: str, data: CouponValidateRequest, db: Session = Depends(get_db)):
    r = resolve_restaurant(db, slug)
    coupon, discount, err_msg = evaluate_coupon_discount(db, r.id, data.code, data.subtotal)
    if err_msg:
        raise HTTPException(400, err_msg)
    return {
        "valid": True,
        "discount": discount,
        "coupon": serialize_coupon(coupon),
    }


@app.get("/api/r/{slug}/coupons")
def list_coupons(slug: str, actor: AuthActor = Depends(get_current_actor), db: Session = Depends(get_db)):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    rows = db.query(Coupon).filter_by(restaurant_id=r.id).order_by(Coupon.id.desc()).all()
    return {
        "game_rewards_enabled": bool(r.game_rewards_enabled),
        "coupons": [serialize_coupon(c) for c in rows],
    }


@app.post("/api/r/{slug}/coupons")
def create_coupon(
    slug: str,
    data: CouponCreate,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    clean_code = re.sub(r"[^A-Z0-9_-]", "", data.code.strip().upper())
    if len(clean_code) < 2:
        raise HTTPException(400, "Coupon code must contain at least 2 letters or numbers.")
    dtype = data.discount_type.strip().upper()
    if dtype not in {"PERCENT", "FLAT"}:
        raise HTTPException(400, "Discount type must be PERCENT or FLAT.")
    if dtype == "PERCENT" and data.discount_value > 100:
        raise HTTPException(400, "Percentage discount cannot exceed 100%.")
    if db.query(Coupon).filter_by(restaurant_id=r.id, code=clean_code).first():
        raise HTTPException(409, f"Coupon code '{clean_code}' already exists.")
    c = Coupon(
        restaurant_id=r.id,
        code=clean_code,
        title=data.title.strip() or f"{data.discount_value:g} Off",
        discount_type=dtype,
        discount_value=float(data.discount_value),
        max_discount=float(data.max_discount or 0),
        min_order_amount=float(data.min_order_amount or 0),
        is_active=bool(data.is_active),
        is_game_reward=bool(data.is_game_reward),
        min_game_score=int(data.min_game_score or 0),
        expires_on=data.expires_on.strip()[:10],
    )
    db.add(c)
    append_audit(db, r.id, actor.name, actor.role, "COUPON_CREATED", "Coupon", clean_code, f"{dtype} {c.discount_value}")
    db.commit()
    db.refresh(c)
    return serialize_coupon(c)


@app.patch("/api/r/{slug}/coupons/{coupon_id}")
def update_coupon(
    slug: str,
    coupon_id: int,
    data: CouponUpdate,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    c = db.query(Coupon).filter_by(id=coupon_id, restaurant_id=r.id).first()
    if not c:
        raise HTTPException(404, "Coupon not found.")
    updates = data.model_dump(exclude_unset=True)
    if "code" in updates:
        clean_code = re.sub(r"[^A-Z0-9_-]", "", updates["code"].strip().upper())
        if len(clean_code) < 2:
            raise HTTPException(400, "Coupon code must contain at least 2 characters.")
        if db.query(Coupon).filter(Coupon.restaurant_id == r.id, Coupon.code == clean_code, Coupon.id != c.id).first():
            raise HTTPException(409, f"Coupon code '{clean_code}' already exists.")
        updates["code"] = clean_code
    if "discount_type" in updates:
        dtype = updates["discount_type"].strip().upper()
        if dtype not in {"PERCENT", "FLAT"}:
            raise HTTPException(400, "Discount type must be PERCENT or FLAT.")
        updates["discount_type"] = dtype
    for k, v in updates.items():
        setattr(c, k, v)
    if (c.discount_type or "").upper() == "PERCENT" and float(c.discount_value or 0) > 100:
        raise HTTPException(400, "Percentage discount cannot exceed 100%.")
    append_audit(db, r.id, actor.name, actor.role, "COUPON_UPDATED", "Coupon", c.code, f"Active={c.is_active}, GameReward={c.is_game_reward}")
    db.commit()
    db.refresh(c)
    return serialize_coupon(c)


@app.delete("/api/r/{slug}/coupons/{coupon_id}")
def delete_coupon(
    slug: str,
    coupon_id: int,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    c = db.query(Coupon).filter_by(id=coupon_id, restaurant_id=r.id).first()
    if not c:
        raise HTTPException(404, "Coupon not found.")
    code = c.code
    db.delete(c)
    append_audit(db, r.id, actor.name, actor.role, "COUPON_DELETED", "Coupon", code, "Removed by owner/manager")
    db.commit()
    return {"ok": True, "deleted": True, "id": coupon_id}


# -------------------- EXPENSES, ANALYTICS, AI & DAILY CLOSING --------------------

@app.get("/api/r/{slug}/expenses")
@app.get("/api/expenses")
def get_expenses(
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER", "INVENTORY_MANAGER"}, db)
    return db.query(Expense).filter_by(restaurant_id=r.id).order_by(Expense.created_at.desc()).all()


@app.post("/api/r/{slug}/expenses")
@app.post("/api/expenses")
def add_expense(
    data: ExpenseCreate,
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER", "INVENTORY_MANAGER"}, db)
    payload = data.model_dump()
    exp_date = (payload.get("expense_date") or date.today().isoformat())[:10]
    payload["expense_date"] = exp_date
    payload["item_name"] = (payload.get("item_name") or payload["title"]).strip()
    payload["payment_status"] = (payload.get("payment_status") or "PAID").strip().upper()
    row = Expense(restaurant_id=r.id, recorded_by=actor.name, **payload)
    db.add(row)
    if data.inventory_item_id:
        inv = db.query(InventoryItem).filter_by(id=data.inventory_item_id, restaurant_id=r.id).first()
        if inv:
            inv.current_qty = round(inv.current_qty + float(data.quantity or 1.0), 3)
            inv.updated_at = datetime.now()
            db.add(
                StockMovement(
                    restaurant_id=r.id,
                    inventory_item_id=inv.id,
                    movement_type="PURCHASE",
                    qty_delta=float(data.quantity or 1.0),
                    note=f"Daily supply bill {data.invoice_number or data.title}",
                    actor_name=actor.name,
                )
            )
    append_audit(
        db,
        r.id,
        actor.name,
        actor.role,
        "EXPENSE_LOGGED",
        "Expense",
        payload["item_name"],
        f"{payload['category']} · {payload['quantity']} {payload['unit']} · {payload['amount']}",
    )
    db.commit()
    db.refresh(row)
    return row


@app.patch("/api/r/{slug}/expenses/{expense_id}/pay")
def mark_expense_paid(
    slug: str,
    expense_id: int,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    row = db.query(Expense).filter_by(id=expense_id, restaurant_id=r.id).first()
    if not row:
        raise HTTPException(404, "Expense not found")
    row.payment_status = "PAID"
    append_audit(db, r.id, actor.name, actor.role, "EXPENSE_PAID", "Expense", str(row.id), row.title)
    db.commit()
    db.refresh(row)
    return row


@app.delete("/api/r/{slug}/expenses/{expense_id}")
def delete_expense(
    slug: str,
    expense_id: int,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    row = db.query(Expense).filter_by(id=expense_id, restaurant_id=r.id).first()
    if not row:
        raise HTTPException(404, "Expense not found")
    db.delete(row)
    db.commit()
    return {"ok": True}


@app.get("/api/r/{slug}/dashboard")
@app.get("/api/dashboard")
def dashboard(
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, ALL_STAFF_ROLES, db)
    today = date.today().isoformat()
    orders = db.query(Order).filter(Order.restaurant_id == r.id, func.date(Order.created_at) == today).all()
    paid = [o for o in orders if o.payment_status == "PAID"]
    expenses = db.query(Expense).filter(Expense.restaurant_id == r.id, func.date(Expense.created_at) == today).all()
    full = compute_full_analytics(db, r.id)
    return {
        "revenue": round(sum(o.total for o in paid), 2),
        "orders": len(orders),
        "paid_orders": len(paid),
        "qr_orders": sum(1 for o in orders if o.source == "QR"),
        "avg_order": round(sum(o.total for o in paid) / len(paid), 2) if paid else 0,
        "expenses": round(sum(e.amount for e in expenses), 2),
        "pending": sum(1 for o in orders if o.status not in ["PAYMENT_COMPLETED", "CANCELLED"]),
        "top_items": full["top_items"],
        "low_stock_count": full["low_stock_count"],
        "date": today,
    }


@app.get("/api/r/{slug}/reports")
@app.get("/api/reports")
def reports(
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    return compute_full_analytics(db, r.id)


@app.get("/api/r/{slug}/ai-insights")
def ai_insights(
    slug: str,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER"}, db)
    return generate_ai_insights(db, r.id)


@app.post("/api/r/{slug}/closing")
@app.post("/api/closing")
def close_day(
    data: ClosingCreate,
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    today = date.today().isoformat()
    existing = db.query(DailyClosing).filter_by(restaurant_id=r.id, business_date=today).first()
    if existing:
        raise HTTPException(409, "Today's closing already exists for this restaurant")
    orders = db.query(Order).filter(Order.restaurant_id == r.id, func.date(Order.created_at) == today).all()
    cash = sum(o.total for o in orders if o.payment_status == "PAID" and o.payment_method == "Cash")
    exp = sum(e.amount for e in db.query(Expense).filter(Expense.restaurant_id == r.id, func.date(Expense.created_at) == today).all())
    expected = round(data.opening_cash + cash - exp, 2)
    row = DailyClosing(
        restaurant_id=r.id,
        business_date=today,
        opening_cash=data.opening_cash,
        cash_sales=round(cash, 2),
        expenses=round(exp, 2),
        expected_cash=expected,
        actual_cash=data.actual_cash,
        difference=round(data.actual_cash - expected, 2),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@app.get("/api/r/{slug}/closing")
@app.get("/api/closing")
def get_closing(
    slug: str | None = None,
    restaurant: str | None = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug or restaurant, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    return db.query(DailyClosing).filter_by(restaurant_id=r.id).order_by(DailyClosing.id.desc()).all()

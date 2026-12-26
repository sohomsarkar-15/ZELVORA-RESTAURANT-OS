from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    DateTime,
    ForeignKey,
    Text,
    UniqueConstraint,
)
from datetime import datetime
from database import Base


class Restaurant(Base):
    __tablename__ = "restaurants"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    slug = Column(String(80), unique=True, nullable=False, index=True)
    cuisine_type = Column(String(80), default="Contemporary Kitchen")
    tagline = Column(String(200), default="Crafted fresh, served with warmth.")
    owner_name = Column(String(100), nullable=False)
    owner_email = Column(String(160), unique=True, nullable=False, index=True)
    phone = Column(String(40), default="")
    address = Column(String(240), default="")
    password_hash = Column(String(256), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    suspended_reason = Column(String(500), default="", nullable=False)
    plan_tier = Column(String(40), default="Pro", nullable=False)
    token_version = Column(Integer, default=1, nullable=False)
    accent_color = Column(String(20), default="#C9824A")
    gst_rate = Column(Float, default=5.0)
    service_charge_rate = Column(Float, default=0.0)
    currency_symbol = Column(String(8), default="₹")
    logo_emoji = Column(String(12), default="Z")
    allow_cancel_after_kitchen = Column(Boolean, default=False)
    require_manager_clean_verify = Column(Boolean, default=True)
    game_rewards_enabled = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.now)


class Branch(Base):
    __tablename__ = "branches"
    __table_args__ = (UniqueConstraint("restaurant_id", "code", name="uq_rest_branch_code"),)
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    code = Column(String(30), nullable=False)
    address = Column(String(240), default="")
    phone = Column(String(40), default="")
    tax_rate = Column(Float, default=5.0)
    service_charge_rate = Column(Float, default=0.0)
    is_primary = Column(Boolean, default=False)
    active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.now)


class StaffAccount(Base):
    __tablename__ = "staff_accounts"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=True, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True, index=True)
    full_name = Column(String(100), nullable=False)
    email = Column(String(160), unique=True, nullable=False, index=True)
    phone = Column(String(40), default="")
    # Roles: SUPER_ADMIN, OWNER, MANAGER, WAITER, CHEF, CASHIER, INVENTORY_MANAGER
    role = Column(String(40), nullable=False, default="WAITER")
    password_hash = Column(String(256), nullable=False)
    station = Column(String(60), default="All")  # For CHEF: Main Course, Grill, Fry, Drinks, Dessert, Bakery
    assigned_section = Column(String(80), default="All")
    shift_name = Column(String(50), default="Evening Service")
    on_shift = Column(Boolean, default=True)
    on_break = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    token_version = Column(Integer, default=1, nullable=False)
    last_clock_in = Column(DateTime, nullable=True)
    employee_code = Column(String(30), default="")
    id_doc_type = Column(String(40), default="Aadhaar")
    id_doc_number = Column(String(80), default="")
    joining_date = Column(String(20), default="")
    emergency_contact = Column(String(80), default="")
    address = Column(String(240), default="")
    salary_type = Column(String(20), default="MONTHLY")  # MONTHLY, DAILY
    base_salary = Column(Float, default=18000.0)
    salary_due_day = Column(Integer, default=1)
    bank_upi = Column(String(120), default="")
    created_at = Column(DateTime, default=datetime.now)


class StaffAttendance(Base):
    __tablename__ = "staff_attendance"
    __table_args__ = (UniqueConstraint("restaurant_id", "staff_id", "work_date", name="uq_rest_staff_work_date"),)
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    staff_id = Column(Integer, ForeignKey("staff_accounts.id"), nullable=False, index=True)
    work_date = Column(String(10), nullable=False, index=True)  # YYYY-MM-DD
    status = Column(String(20), default="PRESENT")  # PRESENT, HALF_DAY, ABSENT, PAID_LEAVE, WEEK_OFF
    check_in = Column(String(10), default="10:00")
    check_out = Column(String(10), default="22:00")
    overtime_hours = Column(Float, default=0.0)
    notes = Column(String(240), default="")
    marked_by = Column(String(100), default="System")
    created_at = Column(DateTime, default=datetime.now)


class StaffSalaryPayment(Base):
    __tablename__ = "staff_salary_payments"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    staff_id = Column(Integer, ForeignKey("staff_accounts.id"), nullable=False, index=True)
    payment_date = Column(String(10), nullable=False, index=True)  # YYYY-MM-DD
    period_month = Column(String(7), nullable=False, index=True)  # YYYY-MM
    payment_kind = Column(String(20), default="SALARY")  # SALARY, ADVANCE, BONUS, DEDUCTION
    amount = Column(Float, nullable=False)
    payment_method = Column(String(30), default="UPI")  # Cash, UPI, Bank Transfer
    reference = Column(String(120), default="")
    notes = Column(String(240), default="")
    paid_by = Column(String(100), default="Owner")
    created_at = Column(DateTime, default=datetime.now)


class Floor(Base):
    __tablename__ = "floors"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    name = Column(String(80), nullable=False)
    level = Column(Integer, default=0)


class DiningSection(Base):
    __tablename__ = "dining_sections"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    floor_id = Column(Integer, ForeignKey("floors.id"), nullable=False)
    name = Column(String(80), nullable=False)
    section_type = Column(String(40), default="Indoor")  # Indoor, Outdoor, Rooftop, Private Dining
    assigned_waiter_id = Column(Integer, ForeignKey("staff_accounts.id"), nullable=True)


class DiningTable(Base):
    __tablename__ = "dining_tables"
    __table_args__ = (UniqueConstraint("restaurant_id", "label", name="uq_restaurant_table_label"),)
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    floor_id = Column(Integer, ForeignKey("floors.id"), nullable=True)
    section_id = Column(Integer, ForeignKey("dining_sections.id"), nullable=True)
    label = Column(String(30), nullable=False)
    seats = Column(Integer, default=4)
    zone = Column(String(60), default="Main Hall")
    table_type = Column(String(40), default="Standard")  # Standard, Booth, VIP, Outdoor, Counter
    # Statuses: AVAILABLE, OCCUPIED, RESERVED, CLEANING_REQUIRED, CLEANED, MAINTENANCE
    status = Column(String(30), default="AVAILABLE")
    qr_token = Column(String(64), default="")
    qr_enabled = Column(Boolean, default=True)
    is_active = Column(Boolean, default=True, nullable=False)
    assigned_waiter_id = Column(Integer, ForeignKey("staff_accounts.id"), nullable=True)
    merged_into_label = Column(String(30), default="")


class TableSession(Base):
    __tablename__ = "table_sessions"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    table_id = Column(Integer, ForeignKey("dining_tables.id"), nullable=False)
    table_label = Column(String(30), nullable=False)
    session_token = Column(String(64), unique=True, nullable=False, index=True)
    customer_name = Column(String(120), default="Table Guest")
    customer_phone = Column(String(40), default="")
    guest_count = Column(Integer, default=2)
    # ACTIVE, BILL_REQUESTED, PAYMENT_PENDING, PAYMENT_COMPLETED, CLOSED
    status = Column(String(30), default="ACTIVE")
    opened_at = Column(DateTime, default=datetime.now)
    closed_at = Column(DateTime, nullable=True)


class Reservation(Base):
    __tablename__ = "reservations"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    table_label = Column(String(30), default="")
    guest_name = Column(String(120), nullable=False)
    guest_phone = Column(String(40), default="")
    party_size = Column(Integer, default=2)
    reserved_for = Column(String(40), default="")
    status = Column(String(30), default="CONFIRMED")  # CONFIRMED, WAITLIST, SEATED, CANCELLED
    notes = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.now)


class MenuItem(Base):
    __tablename__ = "menu_items"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    name = Column(String(120), nullable=False)
    category = Column(String(80), default="Mains")
    description = Column(Text, default="")
    detailed_description = Column(Text, default="")
    ingredients = Column(Text, default="")
    allergens = Column(String(200), default="")
    price = Column(Float, nullable=False)
    discounted_price = Column(Float, nullable=True)
    weight = Column(String(40), default="320g")
    portion_size = Column(String(60), default="Regular")
    serving_size = Column(String(40), default="1 Guest")
    image = Column(Text, default="")
    available = Column(Boolean, default=True)
    active = Column(Boolean, default=True)
    dietary = Column(String(30), default="Veg")  # Veg, Non-Veg, Vegan, Egg
    spice_level = Column(String(20), default="Mild")  # Mild, Medium, Spicy
    prep_time = Column(Integer, default=15)
    calories = Column(Integer, default=420)
    kitchen_station = Column(String(60), default="Main Course")
    stock_qty = Column(Integer, default=50)
    stock_threshold = Column(Integer, default=5)
    badge = Column(String(40), default="")
    is_featured = Column(Boolean, default=False)
    is_combo = Column(Boolean, default=False)
    availability_schedule = Column(String(80), default="All Day")
    addons_json = Column(Text, default="[]")
    sort_order = Column(Integer, default=0)


class InventoryItem(Base):
    __tablename__ = "inventory_items"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    name = Column(String(120), nullable=False)
    category = Column(String(60), default="Raw Ingredient")  # Raw Ingredient, Beverage, Packaging, Kitchen Supply, Cleaning Supply
    unit = Column(String(20), default="kg")
    current_qty = Column(Float, default=0)
    min_threshold = Column(Float, default=5)
    unit_cost = Column(Float, default=0)
    supplier_name = Column(String(120), default="")
    batch_code = Column(String(50), default="")
    expiry_date = Column(String(30), default="")
    updated_at = Column(DateTime, default=datetime.now)


class RecipeLine(Base):
    __tablename__ = "recipe_lines"
    id = Column(Integer, primary_key=True, index=True)
    menu_item_id = Column(Integer, ForeignKey("menu_items.id"), nullable=False, index=True)
    inventory_item_id = Column(Integer, ForeignKey("inventory_items.id"), nullable=False, index=True)
    qty_per_unit = Column(Float, nullable=False, default=0.1)


class StockMovement(Base):
    __tablename__ = "stock_movements"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    inventory_item_id = Column(Integer, ForeignKey("inventory_items.id"), nullable=False, index=True)
    movement_type = Column(String(30), nullable=False)  # DEDUCT, RESTOCK, WASTAGE, SPOILAGE, ADJUSTMENT, PURCHASE
    qty_delta = Column(Float, nullable=False)
    note = Column(String(240), default="")
    actor_name = Column(String(100), default="System")
    created_at = Column(DateTime, default=datetime.now)


class SupplierPurchase(Base):
    __tablename__ = "supplier_purchases"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    supplier_name = Column(String(120), nullable=False)
    invoice_number = Column(String(60), default="")
    items_summary = Column(Text, default="")
    total_cost = Column(Float, default=0)
    status = Column(String(30), default="RECEIVED")
    created_at = Column(DateTime, default=datetime.now)


class Order(Base):
    __tablename__ = "orders"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    table_session_id = Column(Integer, ForeignKey("table_sessions.id"), nullable=True, index=True)
    order_number = Column(String(30), unique=True, nullable=False)
    table_label = Column(String(30), default="Takeaway")
    customer = Column(String(120), default="Walk-in")
    customer_phone = Column(String(40), default="")
    order_type = Column(String(30), default="DINE_IN")  # DINE_IN, TAKEAWAY, COUNTER
    source = Column(String(20), default="POS")  # POS, QR, TAKEAWAY_WEB
    priority = Column(String(20), default="NORMAL")  # NORMAL, HIGH, RUSH
    notes = Column(Text, default="")
    modification_note = Column(Text, default="")
    cancel_reason = Column(Text, default="")
    # 12-Step Statuses: ORDER_PLACED, WAITER_CONFIRMED, KITCHEN_CONFIRMED, PREPARING,
    # READY_FOR_PICKUP, ON_THE_WAY, SERVED, BILL_REQUESTED, PAYMENT_PENDING, PAYMENT_COMPLETED, CANCELLED
    status = Column(String(30), default="ORDER_PLACED")
    payment_status = Column(String(30), default="UNPAID")  # UNPAID, PENDING, PARTIAL, PAID, REFUNDED
    payment_method = Column(String(30), default="")
    pickup_time = Column(String(40), default="")
    pickup_otp = Column(String(12), default="")
    packaging_pref = Column(String(60), default="Standard Eco Box")
    subtotal = Column(Float, default=0)
    discount = Column(Float, default=0)
    service_charge = Column(Float, default=0)
    reward_code = Column(String(40), default="")
    tax = Column(Float, default=0)
    total = Column(Float, default=0)
    paid_amount = Column(Float, default=0)
    estimated_mins = Column(Integer, default=18)
    assigned_waiter_name = Column(String(100), default="")
    assigned_chef_name = Column(String(100), default="")
    created_at = Column(DateTime, default=datetime.now)
    updated_at = Column(DateTime, default=datetime.now, onupdate=datetime.now)
    items_json = Column(Text, default="[]")
    audit_json = Column(Text, default="[]")


class PaymentTransaction(Base):
    __tablename__ = "payment_transactions"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    order_id = Column(Integer, ForeignKey("orders.id"), nullable=False, index=True)
    table_session_id = Column(Integer, ForeignKey("table_sessions.id"), nullable=True)
    idempotency_key = Column(String(80), unique=True, nullable=True)
    method = Column(String(30), nullable=False)  # Cash, UPI, Card, Online
    amount = Column(Float, nullable=False)
    status = Column(String(30), default="VERIFIED")  # PENDING, VERIFIED, REFUNDED
    reference = Column(String(120), default="")
    cashier_name = Column(String(100), default="Cashier")
    created_at = Column(DateTime, default=datetime.now)


class AmenityRequest(Base):
    __tablename__ = "amenity_requests"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    table_session_id = Column(Integer, ForeignKey("table_sessions.id"), nullable=True)
    table_label = Column(String(30), nullable=False)
    request_type = Column(String(60), nullable=False)  # Waiter, Water, Cutlery, Napkins, Extra Sauce, Child Seat, Bill, Wi-Fi, Complaint
    priority = Column(String(20), default="NORMAL")
    notes = Column(Text, default="")
    assigned_staff_name = Column(String(100), default="")
    status = Column(String(30), default="OPEN")  # OPEN, IN_PROGRESS, RESOLVED
    created_at = Column(DateTime, default=datetime.now)
    resolved_at = Column(DateTime, nullable=True)


class CustomerProfile(Base):
    __tablename__ = "customer_profiles"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    phone = Column(String(40), default="")
    email = Column(String(160), default="")
    tier = Column(String(30), default="Bronze")  # Bronze, Silver, Gold, Black
    loyalty_points = Column(Integer, default=0)
    total_visits = Column(Integer, default=1)
    total_spent = Column(Float, default=0)
    preferences = Column(Text, default="")
    allergies = Column(Text, default="")
    favorite_dishes = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.now)


class CustomerFeedback(Base):
    __tablename__ = "customer_feedback"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    order_number = Column(String(30), default="")
    table_label = Column(String(30), default="")
    customer_name = Column(String(120), default="Guest")
    rating = Column(Integer, default=5)
    category = Column(String(40), default="Food")  # Food, Service, Ambiance, Complaint
    comment = Column(Text, default="")
    status = Column(String(30), default="PUBLISHED")  # PUBLISHED, ACKNOWLEDGED, RESOLVED
    created_at = Column(DateTime, default=datetime.now)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    actor_name = Column(String(100), default="System")
    actor_role = Column(String(40), default="SYSTEM")
    action = Column(String(80), nullable=False)
    entity_type = Column(String(50), default="")
    entity_id = Column(String(50), default="")
    details = Column(Text, default="")
    created_at = Column(DateTime, default=datetime.now)


class Expense(Base):
    __tablename__ = "expenses"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    title = Column(String(120), nullable=False)
    category = Column(String(80), default="General")
    amount = Column(Float, nullable=False)
    expense_date = Column(String(20), default="", index=True)
    item_name = Column(String(120), default="")
    quantity = Column(Float, default=1.0)
    unit = Column(String(20), default="pcs")
    supplier_name = Column(String(120), default="")
    invoice_number = Column(String(60), default="")
    payment_method = Column(String(30), default="Cash")
    payment_status = Column(String(20), default="PAID")  # PAID, PENDING
    notes = Column(Text, default="")
    recorded_by = Column(String(100), default="")
    inventory_item_id = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.now)


class DailyClosing(Base):
    __tablename__ = "daily_closings"
    __table_args__ = (UniqueConstraint("restaurant_id", "business_date", name="uq_restaurant_closing_date"),)
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    branch_id = Column(Integer, ForeignKey("branches.id"), nullable=True)
    business_date = Column(String(20), nullable=False)
    opening_cash = Column(Float, default=0)
    cash_sales = Column(Float, default=0)
    expenses = Column(Float, default=0)
    expected_cash = Column(Float, default=0)
    actual_cash = Column(Float, default=0)
    difference = Column(Float, default=0)
    created_at = Column(DateTime, default=datetime.now)


class GameScore(Base):
    __tablename__ = "game_scores"
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    table_label = Column(String(30), default="Guest")
    player_name = Column(String(80), default="Table Guest")
    game_name = Column(String(50), nullable=False)
    score = Column(Integer, default=0)
    reward_code = Column(String(40), default="")
    created_at = Column(DateTime, default=datetime.now)


class Coupon(Base):
    __tablename__ = "coupons"
    __table_args__ = (UniqueConstraint("restaurant_id", "code", name="uq_restaurant_coupon_code"),)
    id = Column(Integer, primary_key=True, index=True)
    restaurant_id = Column(Integer, ForeignKey("restaurants.id"), nullable=False, index=True)
    code = Column(String(40), nullable=False, index=True)
    title = Column(String(120), default="Special Discount")
    discount_type = Column(String(20), default="PERCENT")  # PERCENT, FLAT
    discount_value = Column(Float, nullable=False, default=10.0)
    max_discount = Column(Float, default=0.0)  # 0 means no upper cap
    min_order_amount = Column(Float, default=0.0)
    is_active = Column(Boolean, default=True, nullable=False)
    is_game_reward = Column(Boolean, default=False, nullable=False)
    min_game_score = Column(Integer, default=100, nullable=False)
    usage_count = Column(Integer, default=0, nullable=False)
    expires_on = Column(String(20), default="")
    created_at = Column(DateTime, default=datetime.now)

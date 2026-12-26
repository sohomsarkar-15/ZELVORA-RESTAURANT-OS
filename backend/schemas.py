from pydantic import BaseModel, Field
from typing import Optional, List


class RestaurantRegister(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    cuisine_type: str = "Contemporary Fine Dining"
    tagline: str = "Crafted fresh, served with warmth."
    owner_name: str = Field(min_length=2, max_length=100)
    owner_email: str = Field(min_length=5, max_length=160)
    phone: str = ""
    address: str = ""
    password: str = Field(min_length=6, max_length=64)
    accent_color: str = "#C9824A"
    gst_rate: float = Field(default=5.0, ge=0, le=28)
    service_charge_rate: float = Field(default=0.0, ge=0, le=20)
    currency_symbol: str = "₹"
    logo_emoji: str = "Z"
    seed_sample_menu: bool = True


class RestaurantLogin(BaseModel):
    email: str = Field(min_length=5, max_length=160)
    password: str = Field(min_length=1, max_length=64)


class SuperAdminRecovery(BaseModel):
    recovery_key: str = Field(min_length=1, max_length=256)
    new_email: str = Field(min_length=5, max_length=160)
    new_password: str = Field(min_length=10, max_length=128)
    email: Optional[str] = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=64)
    new_password: str = Field(min_length=6, max_length=64)


class RestaurantSettingsUpdate(BaseModel):
    name: Optional[str] = None
    cuisine_type: Optional[str] = None
    tagline: Optional[str] = None
    owner_name: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    accent_color: Optional[str] = None
    gst_rate: Optional[float] = Field(default=None, ge=0, le=28)
    service_charge_rate: Optional[float] = Field(default=None, ge=0, le=20)
    currency_symbol: Optional[str] = None
    allow_cancel_after_kitchen: Optional[bool] = None
    require_manager_clean_verify: Optional[bool] = None
    game_rewards_enabled: Optional[bool] = None


class BranchCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=2, max_length=30)
    address: str = ""
    phone: str = ""
    tax_rate: float = Field(default=5.0, ge=0, le=28)
    service_charge_rate: float = Field(default=0.0, ge=0, le=20)


class OwnerVerification(BaseModel):
    owner_email: Optional[str] = Field(default=None, max_length=160)
    owner_password: Optional[str] = Field(default=None, max_length=64)


class StaffCreate(OwnerVerification):
    full_name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=160)
    phone: str = ""
    role: str = "WAITER"
    password: str = Field(min_length=6, max_length=64)
    station: str = "All"
    assigned_section: str = "All"
    shift_name: str = "Evening Service"
    branch_id: Optional[int] = None
    employee_code: str = ""
    id_doc_type: str = "Aadhaar"
    id_doc_number: str = ""
    joining_date: str = ""
    emergency_contact: str = ""
    address: str = ""
    salary_type: str = "MONTHLY"
    base_salary: float = Field(default=18000.0, ge=0)
    salary_due_day: int = Field(default=1, ge=1, le=31)
    bank_upi: str = ""


class StaffUpdate(OwnerVerification):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    email: Optional[str] = Field(default=None, min_length=5, max_length=160)
    phone: Optional[str] = None
    branch_id: Optional[int] = None
    role: Optional[str] = None
    station: Optional[str] = None
    assigned_section: Optional[str] = None
    shift_name: Optional[str] = None
    on_shift: Optional[bool] = None
    on_break: Optional[bool] = None
    is_active: Optional[bool] = None
    password: Optional[str] = Field(default=None, min_length=6, max_length=64)
    employee_code: Optional[str] = None
    id_doc_type: Optional[str] = None
    id_doc_number: Optional[str] = None
    joining_date: Optional[str] = None
    emergency_contact: Optional[str] = None
    address: Optional[str] = None
    salary_type: Optional[str] = None
    base_salary: Optional[float] = Field(default=None, ge=0)
    salary_due_day: Optional[int] = Field(default=None, ge=1, le=31)
    bank_upi: Optional[str] = None


class AttendanceUpsert(BaseModel):
    staff_id: int
    work_date: str = Field(min_length=10, max_length=10)
    status: str = "PRESENT"  # PRESENT, HALF_DAY, ABSENT, PAID_LEAVE, WEEK_OFF
    check_in: str = "10:00"
    check_out: str = "22:00"
    overtime_hours: float = Field(default=0.0, ge=0, le=16)
    notes: str = ""


class SalaryPaymentCreate(BaseModel):
    staff_id: int
    payment_date: str = ""
    period_month: str = ""
    payment_kind: str = "SALARY"  # SALARY, ADVANCE, BONUS, DEDUCTION
    amount: float = Field(gt=0)
    payment_method: str = "UPI"
    reference: str = ""
    notes: str = ""


class RestaurantStatusUpdate(BaseModel):
    is_active: bool
    suspended_reason: str = Field(default="", max_length=500)


class PlanTierUpdate(BaseModel):
    plan_tier: str = Field(min_length=2, max_length=40)


class OwnerPasswordReset(BaseModel):
    new_password: str = Field(min_length=6, max_length=64)


class AdminStaffToggle(BaseModel):
    is_active: Optional[bool] = None
    delete: bool = False


class RestaurantDeleteConfirm(BaseModel):
    confirmation_name: str = Field(min_length=1, max_length=120)


class FloorCreate(BaseModel):
    name: str
    level: int = 0


class SectionCreate(BaseModel):
    floor_id: int
    name: str
    section_type: str = "Indoor"
    assigned_waiter_id: Optional[int] = None


class TableCreate(BaseModel):
    label: str
    seats: int = Field(default=4, ge=1, le=30)
    zone: str = "Main Hall"
    table_type: str = "Standard"
    floor_id: Optional[int] = None
    section_id: Optional[int] = None
    branch_id: Optional[int] = None


class TableStatusUpdate(BaseModel):
    status: str


class TableSessionOpen(BaseModel):
    table_label: str
    qr_token: str = ""
    customer_name: str = "Table Guest"
    customer_phone: str = ""
    guest_count: int = Field(default=2, ge=1, le=30)


class ReservationCreate(BaseModel):
    table_label: str = ""
    guest_name: str
    guest_phone: str = ""
    party_size: int = Field(default=2, ge=1, le=30)
    reserved_for: str = ""
    status: str = "CONFIRMED"
    notes: str = ""


class MenuCreate(BaseModel):
    name: str
    category: str = "Mains"
    description: str = ""
    detailed_description: str = ""
    ingredients: str = ""
    allergens: str = ""
    price: float = Field(gt=0)
    discounted_price: Optional[float] = None
    weight: str = "320g"
    portion_size: str = "Regular"
    serving_size: str = "1 Guest"
    image: str = Field(default="", max_length=2_000_000)
    available: bool = True
    active: bool = True
    dietary: str = "Veg"
    spice_level: str = "Mild"
    prep_time: int = Field(default=15, ge=1, le=120)
    calories: int = Field(default=420, ge=0, le=5000)
    kitchen_station: str = "Main Course"
    stock_qty: int = Field(default=50, ge=0)
    stock_threshold: int = Field(default=5, ge=0)
    badge: str = ""
    is_featured: bool = False
    is_combo: bool = False
    availability_schedule: str = "All Day"
    sort_order: int = 0


class MenuReorder(BaseModel):
    item_ids: List[int]


class InventoryCreate(BaseModel):
    name: str
    category: str = "Raw Ingredient"
    unit: str = "kg"
    current_qty: float = Field(ge=0)
    min_threshold: float = Field(default=5, ge=0)
    unit_cost: float = Field(default=0, ge=0)
    supplier_name: str = ""
    batch_code: str = ""
    expiry_date: str = ""


class InventoryAdjust(BaseModel):
    movement_type: str = "ADJUSTMENT"  # RESTOCK, WASTAGE, SPOILAGE, ADJUSTMENT, PURCHASE
    qty_delta: float
    note: str = ""


class RecipeLink(BaseModel):
    menu_item_id: int
    inventory_item_id: int
    qty_per_unit: float = Field(gt=0)


class SupplierPurchaseCreate(BaseModel):
    supplier_name: str
    invoice_number: str = ""
    items_summary: str = ""
    total_cost: float = Field(gt=0)


class OrderLine(BaseModel):
    item_id: int
    quantity: int = Field(ge=1, le=99)
    customization: str = ""


class OrderCreate(BaseModel):
    table_label: str = "Takeaway"
    customer: str = "Walk-in"
    customer_phone: str = ""
    order_type: str = "DINE_IN"
    source: str = "POS"
    priority: str = "NORMAL"
    session_token: str = ""
    qr_token: str = ""
    pickup_time: str = ""
    packaging_pref: str = "Standard Eco Box"
    notes: str = ""
    reward_code: str = ""
    items: List[OrderLine]


class OrderModifyRequest(BaseModel):
    items: List[OrderLine]
    notes: str = ""
    modification_note: str = ""


class OrderItemStatusUpdate(BaseModel):
    item_index: int
    item_status: str  # PENDING, PREPARING, READY


class StatusUpdate(BaseModel):
    status: str
    reason: str = ""


class PaymentCreate(BaseModel):
    method: str = "Cash"
    amount: Optional[float] = None
    reference: str = ""
    idempotency_key: str = ""


class AmenityCreate(BaseModel):
    table_label: str
    session_token: str = ""
    request_type: str
    priority: str = "NORMAL"
    notes: str = ""


class AmenityUpdate(BaseModel):
    status: str
    assigned_staff_name: str = ""


class FeedbackCreate(BaseModel):
    order_number: str = ""
    table_label: str = ""
    customer_name: str = "Guest"
    rating: int = Field(default=5, ge=1, le=5)
    category: str = "Food"
    comment: str = ""


class ExpenseCreate(BaseModel):
    title: str
    category: str = "General"
    amount: float = Field(gt=0)
    expense_date: str = ""
    item_name: str = ""
    quantity: float = Field(default=1.0, gt=0)
    unit: str = "pcs"
    supplier_name: str = ""
    invoice_number: str = ""
    payment_method: str = "Cash"
    payment_status: str = "PAID"
    notes: str = ""
    inventory_item_id: Optional[int] = None


class ClosingCreate(BaseModel):
    opening_cash: float = 0
    actual_cash: float = 0


class GameScoreCreate(BaseModel):
    table_label: str = "T01"
    player_name: str = "Table Guest"
    game_name: str
    score: int = Field(ge=0)


class CouponCreate(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    title: str = Field(default="Special Offer", max_length=120)
    discount_type: str = "PERCENT"  # PERCENT or FLAT
    discount_value: float = Field(gt=0)
    max_discount: float = Field(default=0.0, ge=0)
    min_order_amount: float = Field(default=0.0, ge=0)
    is_active: bool = True
    is_game_reward: bool = False
    min_game_score: int = Field(default=100, ge=0)
    expires_on: str = ""


class CouponUpdate(BaseModel):
    code: Optional[str] = Field(default=None, min_length=2, max_length=40)
    title: Optional[str] = Field(default=None, max_length=120)
    discount_type: Optional[str] = None
    discount_value: Optional[float] = Field(default=None, gt=0)
    max_discount: Optional[float] = Field(default=None, ge=0)
    min_order_amount: Optional[float] = Field(default=None, ge=0)
    is_active: Optional[bool] = None
    is_game_reward: Optional[bool] = None
    min_game_score: Optional[int] = Field(default=None, ge=0)
    expires_on: Optional[str] = None


class CouponValidateRequest(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    subtotal: float = Field(default=0.0, ge=0)

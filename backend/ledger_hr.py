import calendar
import json
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from auth import AuthActor, ALL_STAFF_ROLES, get_current_actor, require_restaurant_access
from database import get_db
from models import (
    AmenityRequest,
    Expense,
    Order,
    StaffAccount,
    StaffAttendance,
    StaffSalaryPayment,
    SupplierPurchase,
)
from schemas import AttendanceUpsert, SalaryPaymentCreate
from workflow import append_audit

router = APIRouter()

VALID_ATTENDANCE_STATUSES = {"PRESENT", "HALF_DAY", "ABSENT", "PAID_LEAVE", "WEEK_OFF"}
VALID_PAYMENT_KINDS = {"SALARY", "ADVANCE", "BONUS", "DEDUCTION"}
VALID_PAYMENT_METHODS = {"Cash", "UPI", "Bank Transfer", "Card"}


def serialize_staff(s: StaffAccount) -> dict:
    return {
        "id": s.id,
        "full_name": s.full_name,
        "email": s.email,
        "phone": s.phone or "",
        "branch_id": s.branch_id,
        "role": s.role,
        "station": s.station or "All",
        "assigned_section": s.assigned_section or "All",
        "shift_name": s.shift_name or "Evening Service",
        "on_shift": bool(s.on_shift),
        "on_break": bool(s.on_break),
        "is_active": bool(s.is_active),
        "last_clock_in": s.last_clock_in.isoformat() if s.last_clock_in else None,
        "employee_code": s.employee_code or f"ZLV-{s.id:03d}",
        "id_doc_type": s.id_doc_type or "Aadhaar",
        "id_doc_number": s.id_doc_number or "",
        "joining_date": s.joining_date or (s.created_at.strftime("%Y-%m-%d") if s.created_at else ""),
        "emergency_contact": s.emergency_contact or "",
        "address": s.address or "",
        "salary_type": (s.salary_type or "MONTHLY").upper(),
        "base_salary": float(s.base_salary if s.base_salary is not None else 18000.0),
        "salary_due_day": int(s.salary_due_day if s.salary_due_day is not None else 1),
        "bank_upi": s.bank_upi or "",
    }


def resolve_period_bounds(
    period: str,
    target_date: Optional[str] = None,
    month: Optional[str] = None,
    year: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
) -> tuple[str, str, str, str]:
    today = date.today()
    p = (period or "monthly").strip().lower()

    if date_from and date_to:
        return "custom", date_from[:10], date_to[:10], f"{date_from[:10]} to {date_to[:10]}"

    if p == "daily":
        day_str = (target_date or today.isoformat())[:10]
        return "daily", day_str, day_str, f"Daily Statement · {day_str}"

    if p == "last30":
        end_d = today
        start_d = today - timedelta(days=29)
        return "last30", start_d.isoformat(), end_d.isoformat(), f"Last 30 Days ({start_d.isoformat()} to {end_d.isoformat()})"

    if p == "yearly":
        yr_str = (year or str(today.year))[:4]
        try:
            yr_int = int(yr_str)
        except ValueError:
            yr_int = today.year
        return "yearly", f"{yr_int:04d}-01-01", f"{yr_int:04d}-12-31", f"Yearly Statement · {yr_int:04d}"

    # Default: monthly (1st to 28/29/30/31)
    m_str = (month or today.strftime("%Y-%m"))[:7]
    try:
        yr_int, mo_int = [int(x) for x in m_str.split("-", 1)]
        last_day = calendar.monthrange(yr_int, mo_int)[1]
    except Exception:
        yr_int, mo_int = today.year, today.month
        last_day = calendar.monthrange(yr_int, mo_int)[1]
        m_str = f"{yr_int:04d}-{mo_int:02d}"
    start_str = f"{yr_int:04d}-{mo_int:02d}-01"
    end_str = f"{yr_int:04d}-{mo_int:02d}-{last_day:02d}"
    month_label = date(yr_int, mo_int, 1).strftime("%B %Y")
    return "monthly", start_str, end_str, f"{month_label} (1st–{last_day})"


def _effective_expense_date(e: Expense) -> str:
    if e.expense_date:
        return e.expense_date[:10]
    if e.created_at:
        return e.created_at.strftime("%Y-%m-%d")
    return date.today().isoformat()


def _calc_staff_month_payroll(
    staff: StaffAccount,
    att_rows: list[StaffAttendance],
    pay_rows: list[StaffSalaryPayment],
    days_in_period: int,
    period_month: str = "",
) -> dict:
    present = sum(1 for a in att_rows if a.status == "PRESENT")
    half = sum(1 for a in att_rows if a.status == "HALF_DAY")
    leave = sum(1 for a in att_rows if a.status == "PAID_LEAVE")
    week_off = sum(1 for a in att_rows if a.status == "WEEK_OFF")
    absent = sum(1 for a in att_rows if a.status == "ABSENT")
    ot_hours = round(sum(float(a.overtime_hours or 0.0) for a in att_rows), 2)

    salary_type = (staff.salary_type or "MONTHLY").upper()
    base = float(staff.base_salary if staff.base_salary is not None else 18000.0)
    payable_units = present + leave + (0.5 * half)

    if salary_type == "DAILY":
        per_day = base
        earned_base = round(per_day * payable_units, 2)
    else:
        per_day = base / max(1, days_in_period)
        # If no attendance recorded yet in a period and staff is active, report accrued pro-rata on recorded days
        earned_base = round(per_day * (payable_units + week_off if payable_units > 0 else 0.0), 2)

    overtime_pay = round((per_day / 8.0) * 1.5 * ot_hours, 2)
    advances = round(sum(p.amount for p in pay_rows if p.payment_kind == "ADVANCE"), 2)
    bonuses = round(sum(p.amount for p in pay_rows if p.payment_kind == "BONUS"), 2)
    deductions = round(sum(p.amount for p in pay_rows if p.payment_kind == "DEDUCTION"), 2)
    salary_paid = round(sum(p.amount for p in pay_rows if p.payment_kind == "SALARY"), 2)

    total_earned = round(max(0.0, earned_base + overtime_pay + bonuses - deductions), 2)
    net_paid = round(salary_paid + advances, 2)
    balance_due = round(total_earned - net_paid, 2)
    if balance_due <= 0:
        payment_status = "PAID"
    elif salary_paid > 0:
        payment_status = "PARTIAL"
    else:
        payment_status = "UNPAID"

    due_date = ""
    if period_month:
        try:
            due_year, due_month = (int(x) for x in period_month.split("-", 1))
            due_day = min(int(staff.salary_due_day or 1), calendar.monthrange(due_year, due_month)[1])
            due_date = f"{due_year:04d}-{due_month:02d}-{due_day:02d}"
        except Exception:
            due_date = ""

    return {
        "staff_id": staff.id,
        "employee_code": staff.employee_code or f"ZLV-{staff.id:03d}",
        "full_name": staff.full_name,
        "role": staff.role,
        "phone": staff.phone or "",
        "id_doc_type": staff.id_doc_type or "Aadhaar",
        "id_doc_number": staff.id_doc_number or "",
        "bank_upi": staff.bank_upi or "",
        "salary_type": salary_type,
        "base_salary": base,
        "salary_due_day": int(staff.salary_due_day or 1),
        "due_date": due_date,
        "payment_status": payment_status,
        "present_days": present,
        "half_days": half,
        "paid_leaves": leave,
        "week_offs": week_off,
        "absent_days": absent,
        "overtime_hours": ot_hours,
        "earned_base": earned_base,
        "overtime_pay": overtime_pay,
        "bonuses_paid": bonuses,
        "deductions": deductions,
        "advances_paid": advances,
        "salary_paid": salary_paid,
        "total_earned": total_earned,
        "total_disbursed": round(salary_paid + advances + bonuses, 2),
        "balance_due": balance_due,
    }


@router.get("/api/r/{slug}/ledger/summary")
def get_ledger_summary(
    slug: str,
    period: str = Query(default="monthly"),
    target_date: Optional[str] = Query(default=None, alias="date"),
    month: Optional[str] = Query(default=None),
    year: Optional[str] = Query(default=None),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    table: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    norm_period, d_from, d_to, label = resolve_period_bounds(period, target_date, month, year, date_from, date_to)

    all_orders = (
        db.query(Order)
        .filter(Order.restaurant_id == r.id)
        .order_by(Order.created_at.desc(), Order.id.desc())
        .all()
    )
    all_amenities = (
        db.query(AmenityRequest)
        .filter(AmenityRequest.restaurant_id == r.id)
        .order_by(AmenityRequest.created_at.desc(), AmenityRequest.id.desc())
        .all()
    )
    all_expenses = (
        db.query(Expense)
        .filter(Expense.restaurant_id == r.id)
        .order_by(Expense.id.desc())
        .all()
    )
    all_purchases = (
        db.query(SupplierPurchase)
        .filter(SupplierPurchase.restaurant_id == r.id)
        .order_by(SupplierPurchase.id.desc())
        .all()
    )
    all_salary_pays = (
        db.query(StaffSalaryPayment)
        .filter(StaffSalaryPayment.restaurant_id == r.id)
        .order_by(StaffSalaryPayment.payment_date.desc(), StaffSalaryPayment.id.desc())
        .all()
    )
    staff_rows = db.query(StaffAccount).filter(StaffAccount.restaurant_id == r.id).order_by(StaffAccount.id).all()
    staff_map = {s.id: s for s in staff_rows}

    q_table = (table or "").strip().lower()
    q_search = (search or "").strip().lower()

    period_orders = []
    for o in all_orders:
        od = o.created_at.strftime("%Y-%m-%d") if o.created_at else ""
        if not od or od < d_from or od > d_to:
            continue
        if q_table and (o.table_label or "").lower() != q_table:
            continue
        try:
            items = json.loads(o.items_json or "[]")
        except json.JSONDecodeError:
            items = []
        if q_search:
            haystack = " ".join([
                o.order_number or "",
                o.table_label or "",
                o.customer or "",
                o.customer_phone or "",
                o.payment_method or "",
                " ".join(str(line.get("name", "")) for line in items),
            ]).lower()
            if q_search not in haystack:
                continue
        period_orders.append((o, od, items))

    period_amenities = []
    for a in all_amenities:
        ad = a.created_at.strftime("%Y-%m-%d") if a.created_at else ""
        if not ad or ad < d_from or ad > d_to:
            continue
        if q_table and (a.table_label or "").lower() != q_table:
            continue
        if q_search:
            haystack = f"{a.table_label} {a.request_type} {a.notes} {a.assigned_staff_name}".lower()
            if q_search not in haystack:
                continue
        period_amenities.append((a, ad))

    period_expenses = []
    for e in all_expenses:
        ed = _effective_expense_date(e)
        if ed < d_from or ed > d_to:
            continue
        period_expenses.append((e, ed))

    period_purchases = []
    for p in all_purchases:
        pd = p.created_at.strftime("%Y-%m-%d") if p.created_at else ""
        if pd and d_from <= pd <= d_to:
            period_purchases.append((p, pd))

    period_salary_pays = [
        p for p in all_salary_pays if d_from <= (p.payment_date or "") <= d_to
    ]

    # Aggregates
    active_orders = [(o, od, items) for o, od, items in period_orders if o.status != "CANCELLED"]
    paid_orders = [(o, od, items) for o, od, items in active_orders if o.payment_status == "PAID"]
    refunded_orders = [(o, od, items) for o, od, items in period_orders if o.payment_status == "REFUNDED"]

    gross_sales = round(sum(float(o.total or 0) for o, _, _ in paid_orders), 2)
    tax_collected = round(sum(float(o.tax or 0) for o, _, _ in paid_orders), 2)
    discounts_given = round(sum(float(o.discount or 0) for o, _, _ in paid_orders), 2)
    service_charges = round(sum(float(o.service_charge or 0) for o, _, _ in paid_orders), 2)
    net_sales = round(gross_sales - tax_collected, 2)
    refunded_amount = round(sum(float(o.total or 0) for o, _, _ in refunded_orders), 2)
    unpaid_amount = round(
        sum(float(o.total or 0) - float(o.paid_amount or 0) for o, _, _ in active_orders if o.payment_status != "PAID"),
        2,
    )

    payment_split = {"Cash": 0.0, "UPI": 0.0, "Card": 0.0, "Online": 0.0}
    for o, _, _ in paid_orders:
        m = o.payment_method or "Cash"
        payment_split[m] = round(payment_split.get(m, 0.0) + float(o.total or 0), 2)

    table_stats = {}
    dish_stats = {}
    for o, od, items in active_orders:
        tbl = o.table_label or "Takeaway"
        if tbl not in table_stats:
            table_stats[tbl] = {
                "table_label": tbl,
                "orders_count": 0,
                "paid_count": 0,
                "amenities_count": 0,
                "gross_revenue": 0.0,
                "customers": set(),
                "top_dishes": defaultdict(int),
                "last_order_at": o.created_at.isoformat() if o.created_at else None,
            }
        ts = table_stats[tbl]
        ts["orders_count"] += 1
        if o.payment_status == "PAID":
            ts["paid_count"] += 1
            ts["gross_revenue"] = round(ts["gross_revenue"] + float(o.total or 0), 2)
        if o.customer:
            ts["customers"].add(o.customer)
        for line in items:
            dname = str(line.get("name", "Dish"))
            qty = int(line.get("quantity", 1))
            ltotal = float(line.get("line_total", 0))
            ts["top_dishes"][dname] += qty
            if dname not in dish_stats:
                dish_stats[dname] = {"name": dname, "qty": 0, "revenue": 0.0}
            dish_stats[dname]["qty"] += qty
            dish_stats[dname]["revenue"] = round(dish_stats[dname]["revenue"] + ltotal, 2)

    for a, _ in period_amenities:
        tbl = a.table_label or "Table"
        if tbl not in table_stats:
            table_stats[tbl] = {
                "table_label": tbl,
                "orders_count": 0,
                "paid_count": 0,
                "amenities_count": 0,
                "gross_revenue": 0.0,
                "customers": set(),
                "top_dishes": defaultdict(int),
                "last_order_at": None,
            }
        table_stats[tbl]["amenities_count"] += 1

    table_breakdown = []
    for tbl, info in sorted(table_stats.items(), key=lambda kv: (kv[1]["gross_revenue"], kv[1]["orders_count"]), reverse=True):
        top_dishes = sorted(info["top_dishes"].items(), key=lambda x: x[1], reverse=True)[:4]
        table_breakdown.append({
            "table_label": tbl,
            "orders_count": info["orders_count"],
            "paid_count": info["paid_count"],
            "amenities_count": info["amenities_count"],
            "gross_revenue": info["gross_revenue"],
            "customers": sorted(info["customers"]),
            "top_dishes": [{"name": k, "qty": v} for k, v in top_dishes],
            "last_order_at": info["last_order_at"],
        })

    expense_by_category = defaultdict(float)
    expense_by_supplier = defaultdict(float)
    expense_by_method = defaultdict(float)
    operating_expenses = 0.0
    pending_expenses_total = 0.0
    for e, _ in period_expenses:
        amt = float(e.amount or 0.0)
        operating_expenses = round(operating_expenses + amt, 2)
        expense_by_category[e.category or "General"] = round(expense_by_category[e.category or "General"] + amt, 2)
        sup = e.supplier_name or "Direct / Local Market"
        expense_by_supplier[sup] = round(expense_by_supplier[sup] + amt, 2)
        pm = e.payment_method or "Cash"
        expense_by_method[pm] = round(expense_by_method[pm] + amt, 2)
        if (e.payment_status or "PAID") == "PENDING":
            pending_expenses_total = round(pending_expenses_total + amt, 2)

    supplier_purchases_total = round(sum(float(p.total_cost or 0) for p, _ in period_purchases), 2)
    staff_salaries_paid = round(
        sum(float(p.amount or 0) for p in period_salary_pays if p.payment_kind in {"SALARY", "ADVANCE", "BONUS"}),
        2,
    )

    total_outflow = round(operating_expenses + supplier_purchases_total + staff_salaries_paid, 2)
    net_profit = round(gross_sales - total_outflow, 2)
    profit_margin_pct = round((net_profit / gross_sales) * 100, 1) if gross_sales > 0 else 0.0

    # Day-by-day or Month-by-Month timeline breakdown
    buckets = {}
    if norm_period == "yearly":
        yr_prefix = d_from[:4]
        for mo in range(1, 13):
            key = f"{yr_prefix}-{mo:02d}"
            buckets[key] = {
                "key": key,
                "label": date(int(yr_prefix), mo, 1).strftime("%b %Y"),
                "orders_count": 0,
                "gross_sales": 0.0,
                "operating_expenses": 0.0,
                "staff_salaries_paid": 0.0,
                "net_cashflow": 0.0,
            }
        bucket_len = 7
    else:
        cur = date.fromisoformat(d_from)
        end = date.fromisoformat(d_to)
        # Safety cap for huge custom spans: aggregate by day up to 400 days
        span = (end - cur).days + 1
        if span <= 400:
            for offset in range(span):
                day = (cur + timedelta(days=offset)).isoformat()
                buckets[day] = {
                    "key": day,
                    "label": day,
                    "orders_count": 0,
                    "gross_sales": 0.0,
                    "operating_expenses": 0.0,
                    "staff_salaries_paid": 0.0,
                    "net_cashflow": 0.0,
                }
        bucket_len = 10

    def ensure_bucket(bkey: str):
        if bkey not in buckets:
            buckets[bkey] = {
                "key": bkey,
                "label": bkey,
                "orders_count": 0,
                "gross_sales": 0.0,
                "operating_expenses": 0.0,
                "staff_salaries_paid": 0.0,
                "net_cashflow": 0.0,
            }
        return buckets[bkey]

    for o, od, _ in active_orders:
        b = ensure_bucket(od[:bucket_len])
        b["orders_count"] += 1
        if o.payment_status == "PAID":
            b["gross_sales"] = round(b["gross_sales"] + float(o.total or 0), 2)
    for e, ed in period_expenses:
        b = ensure_bucket(ed[:bucket_len])
        b["operating_expenses"] = round(b["operating_expenses"] + float(e.amount or 0), 2)
    for p, pd in period_purchases:
        b = ensure_bucket(pd[:bucket_len])
        b["operating_expenses"] = round(b["operating_expenses"] + float(p.total_cost or 0), 2)
    for sp in period_salary_pays:
        if sp.payment_kind in {"SALARY", "ADVANCE", "BONUS"}:
            b = ensure_bucket((sp.payment_date or d_from)[:bucket_len])
            b["staff_salaries_paid"] = round(b["staff_salaries_paid"] + float(sp.amount or 0), 2)

    timeline = []
    for k in sorted(buckets.keys()):
        b = buckets[k]
        b["net_cashflow"] = round(b["gross_sales"] - b["operating_expenses"] - b["staff_salaries_paid"], 2)
        timeline.append(b)

    return {
        "restaurant_name": r.name,
        "currency_symbol": r.currency_symbol or "₹",
        "period": norm_period,
        "date_from": d_from,
        "date_to": d_to,
        "label": label,
        "retention_note": "Full database retention enabled (2+ year payroll archive ready; records are never auto-purged).",
        "totals": {
            "orders_count": len(active_orders),
            "paid_orders_count": len(paid_orders),
            "amenities_count": len(period_amenities),
            "gross_sales": gross_sales,
            "net_sales": net_sales,
            "tax_collected": tax_collected,
            "service_charges": service_charges,
            "discounts_given": discounts_given,
            "refunded_amount": refunded_amount,
            "unpaid_amount": unpaid_amount,
            "operating_expenses": operating_expenses,
            "supplier_purchases": supplier_purchases_total,
            "pending_expenses": pending_expenses_total,
            "staff_salaries_paid": staff_salaries_paid,
            "total_outflow": total_outflow,
            "net_profit": net_profit,
            "profit_margin_pct": profit_margin_pct,
            "payment_split": payment_split,
        },
        "timeline": timeline,
        "table_breakdown": table_breakdown,
        "dish_breakdown": sorted(dish_stats.values(), key=lambda x: (x["qty"], x["revenue"]), reverse=True),
        "expense_by_category": [
            {"category": k, "amount": v}
            for k, v in sorted(expense_by_category.items(), key=lambda x: x[1], reverse=True)
        ],
        "expense_by_supplier": [
            {"supplier": k, "amount": v}
            for k, v in sorted(expense_by_supplier.items(), key=lambda x: x[1], reverse=True)
        ],
        "expense_by_method": dict(expense_by_method),
        "orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "order_date": od,
                "created_at": o.created_at.isoformat() if o.created_at else None,
                "table_label": o.table_label,
                "customer": o.customer,
                "customer_phone": o.customer_phone,
                "order_type": o.order_type,
                "source": o.source,
                "status": o.status,
                "payment_status": o.payment_status,
                "payment_method": o.payment_method or "",
                "subtotal": o.subtotal,
                "discount": o.discount,
                "tax": o.tax,
                "total": o.total,
                "paid_amount": o.paid_amount,
                "notes": o.notes,
                "items": items,
            }
            for o, od, items in period_orders
        ],
        "amenities": [
            {
                "id": a.id,
                "table_label": a.table_label,
                "request_type": a.request_type,
                "priority": a.priority,
                "notes": a.notes,
                "status": a.status,
                "assigned_staff_name": a.assigned_staff_name,
                "request_date": ad,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a, ad in period_amenities
        ],
        "expenses": [
            {
                "id": e.id,
                "title": e.title,
                "item_name": e.item_name or e.title,
                "category": e.category,
                "quantity": float(e.quantity or 1.0),
                "unit": e.unit or "pcs",
                "supplier_name": e.supplier_name or "",
                "invoice_number": e.invoice_number or "",
                "payment_method": e.payment_method or "Cash",
                "payment_status": e.payment_status or "PAID",
                "notes": e.notes or "",
                "expense_date": ed,
                "amount": float(e.amount or 0),
                "recorded_by": e.recorded_by or "",
                "created_at": e.created_at.isoformat() if e.created_at else None,
            }
            for e, ed in period_expenses
        ],
        "staff_payments": [
            {
                "id": sp.id,
                "staff_id": sp.staff_id,
                "staff_name": staff_map[sp.staff_id].full_name if sp.staff_id in staff_map else "Staff",
                "employee_code": staff_map[sp.staff_id].employee_code if sp.staff_id in staff_map else "",
                "payment_date": sp.payment_date,
                "period_month": sp.period_month,
                "payment_kind": sp.payment_kind,
                "amount": float(sp.amount or 0),
                "payment_method": sp.payment_method,
                "reference": sp.reference,
                "notes": sp.notes,
                "paid_by": sp.paid_by,
            }
            for sp in period_salary_pays
        ],
    }


@router.get("/api/r/{slug}/attendance")
def get_attendance(
    slug: str,
    work_date: Optional[str] = Query(default=None),
    month: Optional[str] = Query(default=None),
    year: Optional[str] = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    staff_rows = (
        db.query(StaffAccount)
        .filter(StaffAccount.restaurant_id == r.id, StaffAccount.role != "SUPER_ADMIN")
        .order_by(StaffAccount.id)
        .all()
    )
    staff_map = {s.id: s for s in staff_rows}

    q = db.query(StaffAttendance).filter_by(restaurant_id=r.id)
    if work_date:
        q = q.filter(StaffAttendance.work_date == work_date[:10])
    elif month:
        q = q.filter(StaffAttendance.work_date.like(f"{month[:7]}%"))
    elif year:
        q = q.filter(StaffAttendance.work_date.like(f"{year[:4]}%"))
    else:
        q = q.filter(StaffAttendance.work_date == date.today().isoformat())

    rows = q.order_by(StaffAttendance.work_date.desc(), StaffAttendance.staff_id).all()
    records = [
        {
            "id": a.id,
            "staff_id": a.staff_id,
            "staff_name": staff_map[a.staff_id].full_name if a.staff_id in staff_map else "Staff",
            "role": staff_map[a.staff_id].role if a.staff_id in staff_map else "",
            "work_date": a.work_date,
            "status": a.status,
            "check_in": a.check_in,
            "check_out": a.check_out,
            "overtime_hours": a.overtime_hours,
            "notes": a.notes,
            "marked_by": a.marked_by,
        }
        for a in rows
    ]
    return {"records": records, "staff": [serialize_staff(s) for s in staff_rows]}


@router.post("/api/r/{slug}/attendance")
def mark_attendance(
    slug: str,
    data: AttendanceUpsert,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER"}, db)
    staff = db.query(StaffAccount).filter_by(id=data.staff_id, restaurant_id=r.id).first()
    if not staff:
        raise HTTPException(404, "Staff account not found.")
    status = data.status.strip().upper()
    if status not in VALID_ATTENDANCE_STATUSES:
        raise HTTPException(400, f"Status must be one of: {', '.join(sorted(VALID_ATTENDANCE_STATUSES))}")

    work_date = data.work_date.strip()[:10]
    row = (
        db.query(StaffAttendance)
        .filter_by(restaurant_id=r.id, staff_id=staff.id, work_date=work_date)
        .first()
    )
    if not row:
        row = StaffAttendance(
            restaurant_id=r.id,
            staff_id=staff.id,
            work_date=work_date,
        )
        db.add(row)

    row.status = status
    row.check_in = data.check_in.strip()
    row.check_out = data.check_out.strip()
    row.overtime_hours = float(data.overtime_hours or 0.0)
    row.notes = data.notes.strip()
    row.marked_by = actor.name

    append_audit(
        db,
        r.id,
        actor.name,
        actor.role,
        "ATTENDANCE_MARKED",
        "StaffAccount",
        str(staff.id),
        f"{staff.full_name} on {work_date}: {status} (OT {row.overtime_hours}h)",
    )
    db.commit()
    db.refresh(row)
    return {
        "ok": True,
        "id": row.id,
        "staff_id": row.staff_id,
        "work_date": row.work_date,
        "status": row.status,
        "check_in": row.check_in,
        "check_out": row.check_out,
        "overtime_hours": row.overtime_hours,
        "notes": row.notes,
    }


@router.get("/api/r/{slug}/payroll")
def get_payroll(
    slug: str,
    month: Optional[str] = Query(default=None),
    year: Optional[str] = Query(default=None),
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    today = date.today()
    staff_rows = db.query(StaffAccount).filter(StaffAccount.restaurant_id == r.id, StaffAccount.role != "SUPER_ADMIN").order_by(StaffAccount.id).all()
    staff_map = {s.id: s for s in staff_rows}

    if year and not month:
        yr_str = year[:4]
        mode = "yearly"
        period_label = f"Yearly Payroll · {yr_str}"
        att_rows = db.query(StaffAttendance).filter(StaffAttendance.restaurant_id == r.id, StaffAttendance.work_date.like(f"{yr_str}%")).all()
        pay_rows = db.query(StaffSalaryPayment).filter(StaffSalaryPayment.restaurant_id == r.id, StaffSalaryPayment.period_month.like(f"{yr_str}%")).order_by(StaffSalaryPayment.id.desc()).all()
        days_in_period = 30
    else:
        mo_str = (month or today.strftime("%Y-%m"))[:7]
        mode = "monthly"
        try:
            yr_int, mo_int = [int(x) for x in mo_str.split("-", 1)]
            days_in_period = calendar.monthrange(yr_int, mo_int)[1]
            period_label = date(yr_int, mo_int, 1).strftime("%B %Y")
        except Exception:
            mo_str = today.strftime("%Y-%m")
            days_in_period = calendar.monthrange(today.year, today.month)[1]
            period_label = today.strftime("%B %Y")
        att_rows = db.query(StaffAttendance).filter(StaffAttendance.restaurant_id == r.id, StaffAttendance.work_date.like(f"{mo_str}%")).all()
        pay_rows = db.query(StaffSalaryPayment).filter(StaffSalaryPayment.restaurant_id == r.id, StaffSalaryPayment.period_month == mo_str).order_by(StaffSalaryPayment.id.desc()).all()

    att_by_staff = defaultdict(list)
    for a in att_rows:
        att_by_staff[a.staff_id].append(a)
    pay_by_staff = defaultdict(list)
    for p in pay_rows:
        pay_by_staff[p.staff_id].append(p)

    staff_payroll = []
    for s in staff_rows:
        if mode == "yearly":
            # Compute month-by-month then sum for accurate yearly payroll
            s_atts = att_by_staff[s.id]
            s_pays = pay_by_staff[s.id]
            by_mo_att = defaultdict(list)
            for a in s_atts:
                by_mo_att[a.work_date[:7]].append(a)
            by_mo_pay = defaultdict(list)
            for p in s_pays:
                by_mo_pay[p.period_month].append(p)
            acc = _calc_staff_month_payroll(s, [], [], 30)
            monthly_statement = []
            for month_number in range(1, 13):
                mk = f"{yr_str}-{month_number:02d}"
                dim = calendar.monthrange(int(yr_str), month_number)[1]
                sub = _calc_staff_month_payroll(
                    s,
                    by_mo_att[mk],
                    by_mo_pay[mk],
                    dim,
                    mk,
                )
                monthly_statement.append(sub)
                for fld in (
                    "present_days",
                    "half_days",
                    "paid_leaves",
                    "week_offs",
                    "absent_days",
                    "overtime_hours",
                    "earned_base",
                    "overtime_pay",
                    "bonuses_paid",
                    "deductions",
                    "advances_paid",
                    "salary_paid",
                    "total_earned",
                    "total_disbursed",
                    "balance_due",
                ):
                    acc[fld] = round(acc[fld] + sub[fld], 2)
            acc["payment_status"] = (
                "PAID" if acc["balance_due"] <= 0
                else "PARTIAL" if acc["salary_paid"] > 0
                else "UNPAID"
            )
            acc["due_date"] = f"{yr_str}-12-{min(int(s.salary_due_day or 1), 31):02d}"
            acc["monthly_statement"] = monthly_statement
            entry = acc
        else:
            entry = _calc_staff_month_payroll(s, att_by_staff[s.id], pay_by_staff[s.id], days_in_period, mo_str)
        staff_payroll.append(entry)

    return {
        "mode": mode,
        "period_label": period_label,
        "month": month or today.strftime("%Y-%m"),
        "year": year or str(today.year),
        "days_in_period": days_in_period,
        "staff_payroll": staff_payroll,
        "totals": {
            "total_earned": round(sum(x["total_earned"] for x in staff_payroll), 2),
            "total_disbursed": round(sum(x["total_disbursed"] for x in staff_payroll), 2),
            "total_advances": round(sum(x["advances_paid"] for x in staff_payroll), 2),
            "total_bonuses": round(sum(x["bonuses_paid"] for x in staff_payroll), 2),
            "total_deductions": round(sum(x["deductions"] for x in staff_payroll), 2),
            "total_balance_due": round(sum(x["balance_due"] for x in staff_payroll), 2),
            "paid_staff_count": sum(1 for x in staff_payroll if x["payment_status"] == "PAID"),
            "partial_staff_count": sum(1 for x in staff_payroll if x["payment_status"] == "PARTIAL"),
            "unpaid_staff_count": sum(1 for x in staff_payroll if x["payment_status"] == "UNPAID"),
            "staff_count": len(staff_payroll),
        },
        "payments": [
            {
                "id": p.id,
                "staff_id": p.staff_id,
                "staff_name": staff_map[p.staff_id].full_name if p.staff_id in staff_map else "Staff",
                "employee_code": staff_map[p.staff_id].employee_code if p.staff_id in staff_map else "",
                "payment_date": p.payment_date,
                "period_month": p.period_month,
                "payment_kind": p.payment_kind,
                "amount": float(p.amount or 0),
                "payment_method": p.payment_method,
                "reference": p.reference,
                "notes": p.notes,
                "paid_by": p.paid_by,
            }
            for p in pay_rows
        ],
    }


@router.post("/api/r/{slug}/payroll/pay")
def record_salary_payment(
    slug: str,
    data: SalaryPaymentCreate,
    actor: AuthActor = Depends(get_current_actor),
    db: Session = Depends(get_db),
):
    r = require_restaurant_access(slug, actor, {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"}, db)
    staff = db.query(StaffAccount).filter_by(id=data.staff_id, restaurant_id=r.id).first()
    if not staff:
        raise HTTPException(404, "Staff account not found.")
    kind = data.payment_kind.strip().upper()
    if kind not in VALID_PAYMENT_KINDS:
        raise HTTPException(400, f"Payment kind must be one of: {', '.join(sorted(VALID_PAYMENT_KINDS))}")
    p_date = (data.payment_date or date.today().isoformat())[:10]
    p_month = (data.period_month or p_date[:7])[:7]
    if kind == "SALARY":
        try:
            yr_int, mo_int = (int(x) for x in p_month.split("-", 1))
            dim = calendar.monthrange(yr_int, mo_int)[1]
        except Exception:
            raise HTTPException(400, "Salary month must be in YYYY-MM format.")
        att_rows = db.query(StaffAttendance).filter(
            StaffAttendance.restaurant_id == r.id,
            StaffAttendance.staff_id == staff.id,
            StaffAttendance.work_date.like(f"{p_month}%"),
        ).all()
        pay_rows = db.query(StaffSalaryPayment).filter(
            StaffSalaryPayment.restaurant_id == r.id,
            StaffSalaryPayment.staff_id == staff.id,
            StaffSalaryPayment.period_month == p_month,
        ).all()
        month_calc = _calc_staff_month_payroll(staff, att_rows, pay_rows, dim, p_month)
        amount = round(float(data.amount), 2)
        if amount > max(0.0, month_calc["balance_due"]):
            raise HTTPException(
                400,
                f"Salary payout exceeds remaining balance of {month_calc['balance_due']:.2f}.",
            )
    row = StaffSalaryPayment(
        restaurant_id=r.id,
        staff_id=staff.id,
        payment_date=p_date,
        period_month=p_month,
        payment_kind=kind,
        amount=round(float(data.amount), 2),
        payment_method=data.payment_method.strip() or "UPI",
        reference=data.reference.strip(),
        notes=data.notes.strip(),
        paid_by=actor.name,
    )
    db.add(row)
    append_audit(
        db,
        r.id,
        actor.name,
        actor.role,
        f"PAYROLL_{kind}",
        "StaffAccount",
        str(staff.id),
        f"{staff.full_name} · {row.amount} ({row.payment_method}) for {p_month}",
    )
    db.commit()
    db.refresh(row)
    return {
        "ok": True,
        "id": row.id,
        "staff_id": row.staff_id,
        "payment_date": row.payment_date,
        "period_month": row.period_month,
        "payment_kind": row.payment_kind,
        "amount": row.amount,
        "payment_method": row.payment_method,
    }

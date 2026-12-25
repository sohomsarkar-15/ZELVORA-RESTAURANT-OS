import json
from collections import defaultdict
from sqlalchemy.orm import Session

from models import (
    Order,
    MenuItem,
    InventoryItem,
    StockMovement,
    Expense,
    CustomerFeedback,
    DiningTable,
    AmenityRequest,
)


def compute_full_analytics(db: Session, restaurant_id: int) -> dict:
    orders = (
        db.query(Order)
        .filter_by(restaurant_id=restaurant_id)
        .order_by(Order.created_at.desc())
        .all()
    )
    menu = db.query(MenuItem).filter_by(restaurant_id=restaurant_id).all()
    inventory = db.query(InventoryItem).filter_by(restaurant_id=restaurant_id).all()
    movements = db.query(StockMovement).filter_by(restaurant_id=restaurant_id).all()
    expenses = db.query(Expense).filter_by(restaurant_id=restaurant_id).all()
    feedback = db.query(CustomerFeedback).filter_by(restaurant_id=restaurant_id).all()
    tables = db.query(DiningTable).filter_by(restaurant_id=restaurant_id, is_active=True).all()
    amenities = db.query(AmenityRequest).filter_by(restaurant_id=restaurant_id).all()

    active_orders = [o for o in orders if o.status != "CANCELLED"]
    paid_orders = [o for o in active_orders if o.payment_status == "PAID"]
    gross_sales = round(sum(o.total for o in paid_orders), 2)
    avg_bill = round(gross_sales / len(paid_orders), 2) if paid_orders else 0.0

    # Category & item sales
    menu_cat = {m.id: m.category for m in menu}
    item_stats = {}
    cat_sales = defaultdict(float)
    hourly_orders = defaultdict(int)
    waiter_counts = defaultdict(int)
    chef_counts = defaultdict(int)

    for o in active_orders:
        if o.created_at:
            hourly_orders[f"{o.created_at.hour:02d}:00"] += 1
        if o.assigned_waiter_name:
            waiter_counts[o.assigned_waiter_name] += 1
        if o.assigned_chef_name:
            chef_counts[o.assigned_chef_name] += 1
        for line in json.loads(o.items_json or "[]"):
            name = line.get("name", "Dish")
            qty = int(line.get("quantity", 1))
            rev = float(line.get("line_total", 0))
            cat = menu_cat.get(line.get("item_id"), "Kitchen")
            cat_sales[cat] += rev
            if name not in item_stats:
                item_stats[name] = {"name": name, "qty": 0, "revenue": 0.0, "category": cat}
            item_stats[name]["qty"] += qty
            item_stats[name]["revenue"] = round(item_stats[name]["revenue"] + rev, 2)

    ranked_items = sorted(item_stats.values(), key=lambda x: (x["qty"], x["revenue"]), reverse=True)
    top_items = ranked_items[:6]
    least_items = sorted(ranked_items, key=lambda x: x["qty"])[:4]

    payment_split = {"Cash": 0.0, "UPI": 0.0, "Card": 0.0, "Online": 0.0}
    for o in paid_orders:
        m = o.payment_method or "Cash"
        payment_split[m] = round(payment_split.get(m, 0.0) + o.total, 2)

    dine_in_count = sum(1 for o in active_orders if o.order_type == "DINE_IN")
    takeaway_count = sum(1 for o in active_orders if o.order_type == "TAKEAWAY")

    inventory_valuation = round(sum(i.current_qty * i.unit_cost for i in inventory), 2)
    low_stock = [
        {"name": i.name, "current_qty": i.current_qty, "min_threshold": i.min_threshold, "unit": i.unit}
        for i in inventory
        if i.current_qty <= i.min_threshold
    ]
    wastage_movements = [m for m in movements if m.movement_type in {"WASTAGE", "SPOILAGE"}]
    wastage_units = round(sum(abs(m.qty_delta) for m in wastage_movements), 2)

    expense_total = round(sum(e.amount for e in expenses), 2)
    net_profit = round(gross_sales - expense_total, 2)
    profit_margin = round((net_profit / gross_sales) * 100, 1) if gross_sales > 0 else 0.0

    occupied_tables = sum(1 for t in tables if t.status == "OCCUPIED")
    occupancy_pct = round((occupied_tables / len(tables)) * 100, 1) if tables else 0.0

    ratings = [f.rating for f in feedback]
    avg_rating = round(sum(ratings) / len(ratings), 2) if ratings else 0.0
    complaints_count = sum(1 for f in feedback if f.category == "Complaint") + sum(
        1 for a in amenities if a.request_type == "Complaint"
    )
    refunded_count = sum(1 for o in orders if o.payment_status == "REFUNDED")

    return {
        "gross_sales": gross_sales,
        "order_count": len(orders),
        "paid_count": len(paid_orders),
        "unpaid_count": len(active_orders) - len(paid_orders),
        "avg_bill": avg_bill,
        "dine_in_count": dine_in_count,
        "takeaway_count": takeaway_count,
        "qr_count": sum(1 for o in active_orders if o.source == "QR"),
        "expense_total": expense_total,
        "net_profit": net_profit,
        "profit_margin_pct": profit_margin,
        "inventory_valuation": inventory_valuation,
        "low_stock_count": len(low_stock),
        "low_stock_items": low_stock,
        "wastage_units": wastage_units,
        "occupancy_pct": occupancy_pct,
        "avg_rating": avg_rating,
        "feedback_count": len(feedback),
        "complaints_count": complaints_count,
        "refunded_count": refunded_count,
        "payment_split": payment_split,
        "sales_by_category": [
            {"category": k, "revenue": round(v, 2)}
            for k, v in sorted(cat_sales.items(), key=lambda x: x[1], reverse=True)
        ],
        "peak_hours": [
            {"hour": k, "orders": v}
            for k, v in sorted(hourly_orders.items(), key=lambda x: x[1], reverse=True)
        ],
        "top_items": top_items,
        "least_items": least_items,
        "waiter_performance": [{"name": k, "orders": v} for k, v in waiter_counts.items()],
        "chef_performance": [{"name": k, "orders": v} for k, v in chef_counts.items()],
        "orders": orders,
    }


def generate_ai_insights(db: Session, restaurant_id: int) -> dict:
    """Data-grounded AI Operations Advisor using real DB analytics (no fabricated metrics)."""
    data = compute_full_analytics(db, restaurant_id)
    recommendations = []

    if data["low_stock_items"]:
        names = ", ".join(x["name"] for x in data["low_stock_items"][:4])
        recommendations.append(
            {
                "domain": "Inventory Reorder",
                "severity": "HIGH",
                "title": f"{len(data['low_stock_items'])} ingredient(s) below threshold",
                "detail": f"Immediate purchase order advised for: {names}.",
                "action": "Open Inventory & Suppliers",
            }
        )

    if data["top_items"]:
        star = data["top_items"][0]
        recommendations.append(
            {
                "domain": "Menu Demand",
                "severity": "INFO",
                "title": f"Top demand dish: {star['name']}",
                "detail": f"{star['qty']} portions ordered generating {star['revenue']} revenue. Feature it in seasonal pairings.",
                "action": "Feature in Menu Studio",
            }
        )

    if data["least_items"] and len(data["top_items"]) > 2:
        slow = data["least_items"][0]
        recommendations.append(
            {
                "domain": "Menu Optimization",
                "severity": "MEDIUM",
                "title": f"Low velocity item: {slow['name']}",
                "detail": f"Only {slow['qty']} portion(s) sold. Consider combo bundling or limited-time chef pricing.",
                "action": "Create Combo Offer",
            }
        )

    if data["peak_hours"]:
        peak = data["peak_hours"][0]
        recommendations.append(
            {
                "domain": "Staffing & Peak Forecast",
                "severity": "INFO",
                "title": f"Peak service window around {peak['hour']}",
                "detail": f"{peak['orders']} order(s) concentrated in this hour. Schedule prep & floor coverage ahead of {peak['hour']}.",
                "action": "Review Shift Schedule",
            }
        )

    if data["wastage_units"] > 0:
        recommendations.append(
            {
                "domain": "Waste Reduction",
                "severity": "MEDIUM",
                "title": f"{data['wastage_units']} units recorded as wastage/spoilage",
                "detail": "Tighten batch prep par levels for perishable ingredients to protect profit margin.",
                "action": "Audit Stock Movements",
            }
        )

    if not recommendations:
        recommendations.append(
            {
                "domain": "Operations Baseline",
                "severity": "INFO",
                "title": "System collecting live service telemetry",
                "detail": "As dine-in QR orders, kitchen prep, and stock movements accumulate, tailored forecasts appear here.",
                "action": "Monitor Live Service",
            }
        )

    return {
        "summary": {
            "gross_sales": data["gross_sales"],
            "profit_margin_pct": data["profit_margin_pct"],
            "avg_bill": data["avg_bill"],
            "avg_rating": data["avg_rating"],
            "low_stock_count": data["low_stock_count"],
        },
        "recommendations": recommendations,
    }

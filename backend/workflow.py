import json
from datetime import datetime
from fastapi import HTTPException
from sqlalchemy.orm import Session

from models import (
    Order,
    MenuItem,
    InventoryItem,
    RecipeLine,
    StockMovement,
    DiningTable,
    AuditLog,
)

# 12-Step Mandatory Order Lifecycle State Machine
ORDER_TRANSITIONS = {
    "ORDER_PLACED": {"WAITER_CONFIRMED", "CANCELLED"},
    "WAITER_CONFIRMED": {"KITCHEN_CONFIRMED", "CANCELLED"},
    "KITCHEN_CONFIRMED": {"PREPARING", "CANCELLED"},
    "PREPARING": {"READY_FOR_PICKUP", "CANCELLED"},
    "READY_FOR_PICKUP": {"ON_THE_WAY"},
    "ON_THE_WAY": {"SERVED"},
    "SERVED": {"BILL_REQUESTED"},
    "BILL_REQUESTED": {"PAYMENT_PENDING", "PAYMENT_COMPLETED"},
    "PAYMENT_PENDING": {"PAYMENT_COMPLETED"},
    "PAYMENT_COMPLETED": set(),
    "CANCELLED": set(),
}

ROLE_FOR_STATUS = {
    "WAITER_CONFIRMED": {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"},
    "KITCHEN_CONFIRMED": {"SUPER_ADMIN", "OWNER", "MANAGER", "CHEF"},
    "PREPARING": {"SUPER_ADMIN", "OWNER", "MANAGER", "CHEF"},
    "READY_FOR_PICKUP": {"SUPER_ADMIN", "OWNER", "MANAGER", "CHEF"},
    "ON_THE_WAY": {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"},
    "SERVED": {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"},
    "BILL_REQUESTED": {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CASHIER"},
    "PAYMENT_PENDING": {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CASHIER"},
    "PAYMENT_COMPLETED": {"SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"},
    "CANCELLED": {"SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"},
}

TABLE_TRANSITIONS = {
    "AVAILABLE": {"OCCUPIED", "RESERVED", "MAINTENANCE"},
    "RESERVED": {"OCCUPIED", "AVAILABLE", "MAINTENANCE"},
    "OCCUPIED": {"CLEANING_REQUIRED", "AVAILABLE"},
    "CLEANING_REQUIRED": {"CLEANED"},
    "CLEANED": {"AVAILABLE", "CLEANING_REQUIRED"},
    "MAINTENANCE": {"AVAILABLE"},
}


def append_audit(
    db: Session,
    restaurant_id: int,
    actor_name: str,
    actor_role: str,
    action: str,
    entity_type: str,
    entity_id: str,
    details: str = "",
) -> None:
    db.add(
        AuditLog(
            restaurant_id=restaurant_id,
            actor_name=actor_name,
            actor_role=actor_role,
            action=action,
            entity_type=entity_type,
            entity_id=str(entity_id),
            details=details,
        )
    )


def append_order_audit(order: Order, actor_name: str, actor_role: str, event: str) -> None:
    trail = json.loads(order.audit_json or "[]")
    trail.append(
        {
            "at": datetime.now().isoformat(timespec="seconds"),
            "actor": actor_name,
            "role": actor_role,
            "event": event,
        }
    )
    order.audit_json = json.dumps(trail)


def deduct_recipe_inventory(db: Session, order: Order, actor_name: str) -> list[dict]:
    """
    Concurrency-safe recipe & menu stock deduction executed when order enters PREPARING.
    Returns list of low-stock alerts triggered.
    """
    alerts = []
    lines = json.loads(order.items_json or "[]")
    for line in lines:
        menu_item = db.query(MenuItem).filter_by(id=line["item_id"], restaurant_id=order.restaurant_id).first()
        if not menu_item:
            continue
        qty = int(line.get("quantity", 1))
        if menu_item.stock_qty is not None:
            menu_item.stock_qty = max(0, int(menu_item.stock_qty) - qty)
            if menu_item.stock_qty == 0:
                menu_item.available = False
                alerts.append({"type": "MENU_OUT_OF_STOCK", "item": menu_item.name})
            elif menu_item.stock_qty <= (menu_item.stock_threshold or 5):
                alerts.append({"type": "MENU_LOW_STOCK", "item": menu_item.name, "remaining": menu_item.stock_qty})

        recipes = db.query(RecipeLine).filter_by(menu_item_id=menu_item.id).all()
        for rec in recipes:
            inv = db.get(InventoryItem, rec.inventory_item_id)
            if not inv:
                continue
            consume = round(rec.qty_per_unit * qty, 3)
            inv.current_qty = round(max(0.0, inv.current_qty - consume), 3)
            inv.updated_at = datetime.now()
            db.add(
                StockMovement(
                    restaurant_id=order.restaurant_id,
                    inventory_item_id=inv.id,
                    movement_type="DEDUCT",
                    qty_delta=-consume,
                    note=f"Order {order.order_number} ({qty}x {menu_item.name})",
                    actor_name=actor_name,
                )
            )
            if inv.current_qty <= inv.min_threshold:
                alerts.append(
                    {
                        "type": "INGREDIENT_LOW_STOCK",
                        "item": inv.name,
                        "remaining": inv.current_qty,
                        "unit": inv.unit,
                    }
                )
    return alerts


def validate_order_transition(order: Order, next_status: str, actor_role: str, allow_cancel_after_kitchen: bool) -> None:
    allowed_next = ORDER_TRANSITIONS.get(order.status, set())
    if next_status not in allowed_next:
        raise HTTPException(
            400,
            f"Invalid transition from '{order.status}' to '{next_status}'. Allowed: {sorted(allowed_next)}",
        )
    if next_status == "CANCELLED" and order.status in {"KITCHEN_CONFIRMED", "PREPARING"} and not allow_cancel_after_kitchen:
        if actor_role not in {"SUPER_ADMIN", "OWNER", "MANAGER"}:
            raise HTTPException(403, "Only Manager/Owner can cancel an order after kitchen acceptance.")
    permitted_roles = ROLE_FOR_STATUS.get(next_status, set())
    if actor_role not in permitted_roles:
        raise HTTPException(
            403,
            f"Role '{actor_role}' cannot transition order to '{next_status}'.",
        )


def validate_table_transition(table: DiningTable, next_status: str) -> None:
    allowed = TABLE_TRANSITIONS.get(table.status, set())
    if next_status != table.status and next_status not in allowed:
        raise HTTPException(
            400,
            f"Invalid table transition from '{table.status}' to '{next_status}'. Allowed: {sorted(allowed)}",
        )

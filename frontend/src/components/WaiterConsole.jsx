import React, { useState } from "react";
import {
  CheckCircle2,
  BellRing,
  Utensils,
  Sparkles,
  Edit3,
  Truck,
  X,
  Plus,
  Minus,
  AlertTriangle,
} from "lucide-react";
import { api, money } from "../api";

export default function WaiterConsole({
  slug,
  symbol = "₹",
  orders = [],
  tables = [],
  amenities = [],
  menu = [],
  onRefresh,
  notify,
}) {
  const [editOrder, setEditOrder] = useState(null);
  const [editLines, setEditLines] = useState([]);
  const [modNote, setModNote] = useState("");

  const pendingConfirm = orders.filter((o) => o.status === "ORDER_PLACED");
  const readyPickup = orders.filter((o) => o.status === "READY_FOR_PICKUP");
  const onTheWay = orders.filter((o) => o.status === "ON_THE_WAY");
  const billWaiting = orders.filter((o) => o.status === "BILL_REQUESTED");
  const openAmenities = amenities.filter((a) => a.status !== "RESOLVED");
  const dirtyTables = tables.filter((t) => t.status === "CLEANING_REQUIRED");

  const openModify = (order) => {
    const parsed = JSON.parse(order.items_json || "[]");
    setEditLines(parsed.map((x) => ({ item_id: x.item_id, name: x.name, quantity: x.quantity, customization: x.customization || "" })));
    setModNote(order.modification_note || "");
    setEditOrder(order);
  };

  const saveModification = async () => {
    if (!editOrder || !editLines.length) return;
    try {
      await api.modifyOrder(slug, editOrder.id, {
        items: editLines.map((x) => ({ item_id: x.item_id, quantity: x.quantity, customization: x.customization })),
        modification_note: modNote || "Verified & updated by waiter",
      });
      setEditOrder(null);
      notify(`Order ${editOrder.order_number} modified`);
      onRefresh();
    } catch (ex) {
      notify(ex.message);
    }
  };

  const advance = async (order, nextStatus, label) => {
    try {
      await api.updateOrderStatus(slug, order.id, nextStatus);
      notify(`${order.order_number} → ${label}`);
      onRefresh();
    } catch (ex) {
      notify(ex.message);
    }
  };

  return (
    <div className="role-console-grid">
      {/* STEP 2: PENDING WAITER CONFIRMATION */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Pending Order Confirmations</h3>
            <p>Verify customer items &amp; customizations before forwarding to kitchen</p>
          </div>
          <span className="live-pill">{pendingConfirm.length} NEW</span>
        </div>
        {pendingConfirm.length ? (
          pendingConfirm.map((o) => (
            <div className="order-card" key={o.id} style={{ marginBottom: 12 }}>
              <div className="order-card-top">
                <div>
                  <b>{o.order_number} · Table {o.table_label}</b>
                  <small>{o.customer} · {o.order_type} · {o.source}</small>
                </div>
                <span className="status new">ORDER_PLACED</span>
              </div>
              <div className="order-lines">
                {JSON.parse(o.items_json || "[]").map((x, i) => (
                  <span key={i}>
                    {x.quantity} × {x.name} {x.customization ? `(${x.customization})` : ""}
                  </span>
                ))}
              </div>
              {o.notes && <div className="order-note">Guest note: {o.notes}</div>}
              <div className="order-card-bottom">
                <b>{money(o.total, symbol)}</b>
                <div className="order-controls">
                  <button type="button" className="btn secondary compact" onClick={() => openModify(o)}>
                    <Edit3 size={13} /> Modify
                  </button>
                  <button
                    type="button"
                    className="btn primary compact"
                    onClick={() => advance(o, "WAITER_CONFIRMED", "Confirmed to Kitchen")}
                  >
                    <CheckCircle2 size={13} /> Confirm to Kitchen
                  </button>
                </div>
              </div>
            </div>
          ))
        ) : (
          <div className="empty">No unverified orders waiting.</div>
        )}
      </section>

      {/* STEP 5, 6, 7: PICKUP & SERVING QUEUE */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Serving &amp; Pass Queue</h3>
            <p>Collect ready dishes from kitchen and confirm table delivery</p>
          </div>
          <span className="live-pill">{readyPickup.length + onTheWay.length} ACTIVE</span>
        </div>

        {[...readyPickup, ...onTheWay].length ? (
          [...readyPickup, ...onTheWay].map((o) => (
            <div className="order-card" key={o.id} style={{ marginBottom: 12 }}>
              <div className="order-card-top">
                <div>
                  <b>{o.order_number} · Table {o.table_label}</b>
                  <small>{o.customer}</small>
                </div>
                <span className="status ready">{o.status}</span>
              </div>
              <div className="order-lines">
                {JSON.parse(o.items_json || "[]").map((x, i) => (
                  <span key={i}>{x.quantity} × {x.name}</span>
                ))}
              </div>
              <div className="order-card-bottom">
                <b>{o.order_type}</b>
                {o.status === "READY_FOR_PICKUP" ? (
                  <button
                    type="button"
                    className="btn primary compact"
                    onClick={() => advance(o, "ON_THE_WAY", "Collected · On the way")}
                  >
                    <Truck size={13} /> Collect (On The Way)
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn primary compact"
                    onClick={() => advance(o, "SERVED", "Served to Table")}
                  >
                    <Utensils size={13} /> Mark Served
                  </button>
                )}
              </div>
            </div>
          ))
        ) : (
          <div className="empty">No dishes waiting at kitchen pass.</div>
        )}
      </section>

      {/* AMENITIES & BILL REQUESTS */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Guest Amenities &amp; Bill Requests</h3>
            <p>Real-time table requests &amp; service assistance</p>
          </div>
          <span className="live-pill">{openAmenities.length + billWaiting.length} OPEN</span>
        </div>
        {openAmenities.length ? (
          openAmenities.map((a) => (
            <div className="activity-row" key={a.id}>
              <div className={`order-icon ${a.priority === "HIGH" ? "alert" : ""}`}>
                <BellRing size={15} />
              </div>
              <div className="activity-info">
                <b>Table {a.table_label} · {a.request_type}</b>
                <small>{a.notes || "Guest service request"} · {a.status}</small>
              </div>
              <div className="order-controls">
                {a.status === "OPEN" && (
                  <button
                    type="button"
                    className="btn secondary compact"
                    onClick={async () => {
                      await api.updateAmenity(slug, a.id, { status: "IN_PROGRESS" });
                      onRefresh();
                    }}
                  >
                    Attend
                  </button>
                )}
                <button
                  type="button"
                  className="btn primary compact"
                  onClick={async () => {
                    await api.updateAmenity(slug, a.id, { status: "RESOLVED" });
                    notify(`Resolved ${a.request_type} for Table ${a.table_label}`);
                    onRefresh();
                  }}
                >
                  Done
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="empty">All table amenity requests resolved.</div>
        )}
      </section>

      {/* STEP 11: TABLE CLEANING TASKS */}
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Table Cleaning Queue</h3>
            <p>Post-checkout tables awaiting sanitization &amp; reset</p>
          </div>
          <span className="live-pill">{dirtyTables.length} TASKS</span>
        </div>
        {dirtyTables.length ? (
          dirtyTables.map((t) => (
            <div className="activity-row" key={t.id}>
              <div className="order-icon alert"><AlertTriangle size={15} /></div>
              <div className="activity-info">
                <b>Table {t.label} ({t.zone})</b>
                <small>{t.seats} seats · CLEANING_REQUIRED</small>
              </div>
              <button
                type="button"
                className="btn primary compact"
                onClick={async () => {
                  await api.updateTableStatus(slug, t.id, "CLEANED");
                  notify(`Table ${t.label} marked CLEANED`);
                  onRefresh();
                }}
              >
                <Sparkles size={13} /> Mark Cleaned
              </button>
            </div>
          ))
        ) : (
          <div className="empty">No tables currently awaiting cleaning.</div>
        )}
      </section>

      {editOrder && (
        <div className="overlay center-modal" onClick={() => setEditOrder(null)}>
          <div className="modal wide-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <span className="eyebrow">MODIFY ORDER</span>
                <h2>{editOrder.order_number} · Table {editOrder.table_label}</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setEditOrder(null)}><X /></button>
            </div>
            <div className="extras-list" style={{ marginBottom: 14 }}>
              {editLines.map((line, idx) => (
                <div className="activity-row" key={idx}>
                  <div className="activity-info">
                    <b>{line.name}</b>
                    <small>{line.customization || "Standard preparation"}</small>
                  </div>
                  <div className="qty-stepper small">
                    <button
                      type="button"
                      onClick={() =>
                        setEditLines((prev) =>
                          prev
                            .map((x, i) => (i === idx ? { ...x, quantity: x.quantity - 1 } : x))
                            .filter((x) => x.quantity > 0)
                        )
                      }
                    >
                      <Minus size={12} />
                    </button>
                    <span>{line.quantity}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setEditLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, quantity: x.quantity + 1 } : x))
                        )
                      }
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <label style={{ marginBottom: 12 }}>
              Add Replacement / Extra Dish
              <select
                defaultValue=""
                onChange={(e) => {
                  const id = Number(e.target.value);
                  const found = menu.find((m) => m.id === id);
                  if (found) {
                    setEditLines((prev) => [...prev, { item_id: found.id, name: found.name, quantity: 1, customization: "Added by waiter" }]);
                  }
                  e.target.value = "";
                }}
              >
                <option value="">Select dish to add...</option>
                {menu.filter((m) => m.available).map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </label>
            <label style={{ marginBottom: 14 }}>
              Modification Note
              <input value={modNote} onChange={(e) => setModNote(e.target.value)} placeholder="Customer requested change..." />
            </label>
            <button type="button" className="btn primary full" onClick={saveModification}>
              Save Modified Order
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

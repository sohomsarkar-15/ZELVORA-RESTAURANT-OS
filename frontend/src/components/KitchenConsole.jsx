import React, { useState } from "react";
import { ChefHat, Clock, AlertTriangle, CheckCircle2, Flame } from "lucide-react";
import { api } from "../api";

const STATIONS = ["All", "Main Course", "Grill", "Fry", "Bakery", "Drinks", "Dessert", "Special Preparation"];
const KDS_COLS = [
  { key: "WAITER_CONFIRMED", title: "Incoming (Waiter Verified)", next: "KITCHEN_CONFIRMED", cta: "Accept Ticket" },
  { key: "KITCHEN_CONFIRMED", title: "Accepted Queue", next: "PREPARING", cta: "Start Preparing" },
  { key: "PREPARING", title: "Firing / Cooking", next: "READY_FOR_PICKUP", cta: "Ready for Pickup" },
  { key: "READY_FOR_PICKUP", title: "Pass / Awaiting Waiter", next: null, cta: "Waiter Notified" },
];

export default function KitchenConsole({ slug, orders = [], onRefresh, notify }) {
  const [station, setStation] = useState("All");

  const filterByStation = (order) => {
    if (station === "All") return true;
    const lines = JSON.parse(order.items_json || "[]");
    return lines.some((l) => (l.station || "Main Course") === station);
  };

  const toggleItemStatus = async (order, idx, current) => {
    const next = current === "PENDING" ? "PREPARING" : current === "PREPARING" ? "READY" : "PENDING";
    try {
      await api.updateOrderItemStatus(slug, order.id, idx, next);
      onRefresh();
    } catch (ex) {
      notify(ex.message);
    }
  };

  return (
    <div className="kds-wrap">
      <div className="panel" style={{ padding: "14px 18px", marginBottom: 16 }}>
        <div className="panel-head" style={{ marginBottom: 0 }}>
          <div>
            <h3>Kitchen Display System (KDS)</h3>
            <p>Displays Waiter-Confirmed orders only · Recipe stock deducts automatically on Preparing</p>
          </div>
          <div className="dietary-pills">
            {STATIONS.map((st) => (
              <button
                key={st}
                type="button"
                className={station === st ? "filter-pill active" : "filter-pill"}
                onClick={() => setStation(st)}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="kitchen-grid">
        {KDS_COLS.map((col) => {
          const list = orders.filter((o) => o.status === col.key && filterByStation(o));
          return (
            <section className="kitchen-col" key={col.key}>
              <div className="kitchen-head">
                <b>{col.title}</b>
                <span>{list.length}</span>
              </div>
              {list.map((o) => {
                const lines = JSON.parse(o.items_json || "[]");
                const minsAgo = Math.max(1, Math.round((Date.now() - new Date(o.created_at).getTime()) / 60000));
                const delayed = minsAgo > (o.estimated_mins || 18);
                return (
                  <div className={`kitchen-ticket ${delayed ? "delayed" : ""}`} key={o.id}>
                    <div className="ticket-top">
                      <b>{o.order_number} · {o.table_label}</b>
                      <small className={delayed ? "danger" : ""}>
                        <Clock size={11} /> {minsAgo}m
                      </small>
                    </div>
                    <div className="ticket-meta-row">
                      <span>{o.order_type}</span>
                      {o.priority !== "NORMAL" && <span className="priority-pill"><Flame size={10} /> {o.priority}</span>}
                    </div>
                    <div className="ticket-lines">
                      {lines.map((x, idx) => (
                        <div
                          key={idx}
                          className={`kds-item-row ${(x.item_status || "PENDING").toLowerCase()}`}
                          onClick={() => toggleItemStatus(o, idx, x.item_status || "PENDING")}
                          title="Tap to cycle item status"
                        >
                          <div>
                            <b>{x.quantity} × {x.name}</b>
                            <small>{x.station || "Main Course"} {x.customization ? `· ${x.customization}` : ""}</small>
                            {x.allergens && x.allergens !== "None" && (
                              <span className="allergen-tag">
                                <AlertTriangle size={10} /> Allergen: {x.allergens}
                              </span>
                            )}
                          </div>
                          <span className="item-state-chip">{x.item_status || "PENDING"}</span>
                        </div>
                      ))}
                    </div>
                    {o.notes && <div className="order-note">{o.notes}</div>}
                    {col.next ? (
                      <button
                        type="button"
                        className="btn primary compact"
                        onClick={async () => {
                          try {
                            await api.updateOrderStatus(slug, o.id, col.next);
                            notify(`${o.order_number} → ${col.next}`);
                            onRefresh();
                          } catch (ex) {
                            notify(ex.message);
                          }
                        }}
                      >
                        <ChefHat size={13} /> {col.cta}
                      </button>
                    ) : (
                      <div className="kds-ready-pill">
                        <CheckCircle2 size={13} /> Ready — Waiter Notified
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}

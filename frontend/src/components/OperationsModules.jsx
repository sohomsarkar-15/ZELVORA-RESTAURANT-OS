import React, { useEffect, useState } from "react";
import {
  Package,
  AlertTriangle,
  Plus,
  Users,
  Sparkles,
  Calendar,
  Star,
  Building2,
  Shield,
  TrendingUp,
  Pencil,
  Trash2,
  X,
  Activity,
  Search,
  ShieldCheck,
  RefreshCw,
  Power,
  KeyRound,
  Eye,
  Store,
  LogOut,
  Tag,
  Gamepad2,
} from "lucide-react";
import { api, money } from "../api";

// ---------------- INVENTORY, RECIPES & SUPPLIERS ----------------
export function InventoryModule({ slug, symbol = "₹", inventoryData, menu = [], onRefresh, notify }) {
  const [invForm, setInvForm] = useState({ name: "", category: "Raw Ingredient", unit: "kg", current_qty: "10", min_threshold: "3", unit_cost: "150", supplier_name: "" });
  const [recipeForm, setRecipeForm] = useState({ menu_item_id: "", inventory_item_id: "", qty_per_unit: "0.2" });
  const [purchaseForm, setPurchaseForm] = useState({ supplier_name: "", invoice_number: "", items_summary: "", total_cost: "" });

  const items = inventoryData?.items || [];
  const movements = inventoryData?.movements || [];
  const purchases = inventoryData?.purchases || [];

  return (
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Inventory &amp; Stock Control</h3>
            <p>Recipe-linked raw ingredients, packaging &amp; supplies</p>
          </div>
          <span className="live-pill">
            {items.filter((i) => i.current_qty <= i.min_threshold).length} LOW STOCK
          </span>
        </div>

        {items.map((item) => {
          const low = item.current_qty <= item.min_threshold;
          return (
            <div className="activity-row" key={item.id}>
              <div className={`order-icon ${low ? "alert" : ""}`}>
                {low ? <AlertTriangle size={15} /> : <Package size={15} />}
              </div>
              <div className="activity-info">
                <b>{item.name} ({item.category})</b>
                <small>
                  Supplier: {item.supplier_name || "Direct"} · Batch {item.batch_code || "STD"} · Min {item.min_threshold} {item.unit}
                </small>
              </div>
              <div className="order-controls">
                <strong style={{ color: low ? "#D87972" : "#D8B786", marginRight: 6 }}>
                  {item.current_qty} {item.unit}
                </strong>
                <button
                  type="button"
                  className="btn secondary compact"
                  onClick={async () => {
                    await api.adjustInventory(slug, item.id, { movement_type: "RESTOCK", qty_delta: 5, note: "Quick restock +5" });
                    notify(`Restocked ${item.name} +5 ${item.unit}`);
                    onRefresh();
                  }}
                >
                  +5
                </button>
                <button
                  type="button"
                  className="btn secondary compact danger"
                  onClick={async () => {
                    await api.adjustInventory(slug, item.id, { movement_type: "WASTAGE", qty_delta: -1, note: "Spoilage / wastage" });
                    notify(`Logged wastage for ${item.name}`);
                    onRefresh();
                  }}
                >
                  -1 Waste
                </button>
              </div>
            </div>
          );
        })}

        <form
          className="reg-form-grid"
          style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid rgba(216,183,134,0.14)" }}
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api.addInventoryItem(slug, {
                ...invForm,
                current_qty: Number(invForm.current_qty),
                min_threshold: Number(invForm.min_threshold),
                unit_cost: Number(invForm.unit_cost),
              });
              setInvForm({ name: "", category: "Raw Ingredient", unit: "kg", current_qty: "10", min_threshold: "3", unit_cost: "150", supplier_name: "" });
              notify("Inventory item created");
              onRefresh();
            } catch (ex) {
              notify(ex.message);
            }
          }}
        >
          <label>
            New Ingredient / Supply
            <input required value={invForm.name} onChange={(e) => setInvForm({ ...invForm, name: e.target.value })} placeholder="e.g., Fresh Cream" />
          </label>
          <label>
            Category
            <select value={invForm.category} onChange={(e) => setInvForm({ ...invForm, category: e.target.value })}>
              <option>Raw Ingredient</option>
              <option>Beverage</option>
              <option>Packaging</option>
              <option>Kitchen Supply</option>
              <option>Cleaning Supply</option>
            </select>
          </label>
          <label>
            Qty &amp; Unit
            <div style={{ display: "flex", gap: 6 }}>
              <input type="number" step="0.1" value={invForm.current_qty} onChange={(e) => setInvForm({ ...invForm, current_qty: e.target.value })} />
              <input style={{ width: 70 }} value={invForm.unit} onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })} />
            </div>
          </label>
          <label>
            Unit Cost ({symbol})
            <input type="number" value={invForm.unit_cost} onChange={(e) => setInvForm({ ...invForm, unit_cost: e.target.value })} />
          </label>
          <button type="submit" className="btn primary full-span"><Plus size={14} /> Add Stock Item</button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Recipe Deduction Links &amp; Purchases</h3>
            <p>Auto-deduct ingredients when kitchen starts preparing a dish</p>
          </div>
        </div>

        <form
          className="reg-form-grid"
          style={{ marginBottom: 20 }}
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api.linkRecipe(slug, {
                menu_item_id: Number(recipeForm.menu_item_id),
                inventory_item_id: Number(recipeForm.inventory_item_id),
                qty_per_unit: Number(recipeForm.qty_per_unit),
              });
              notify("Recipe ingredient linked");
              onRefresh();
            } catch (ex) {
              notify(ex.message);
            }
          }}
        >
          <label>
            Dish
            <select required value={recipeForm.menu_item_id} onChange={(e) => setRecipeForm({ ...recipeForm, menu_item_id: e.target.value })}>
              <option value="">Select dish...</option>
              {menu.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <label>
            Consumes Ingredient
            <select required value={recipeForm.inventory_item_id} onChange={(e) => setRecipeForm({ ...recipeForm, inventory_item_id: e.target.value })}>
              <option value="">Select ingredient...</option>
              {items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
            </select>
          </label>
          <label className="full-span">
            Qty per Dish Portion
            <input type="number" step="0.01" value={recipeForm.qty_per_unit} onChange={(e) => setRecipeForm({ ...recipeForm, qty_per_unit: e.target.value })} />
          </label>
          <button type="submit" className="btn secondary full-span">Bind Recipe Deduction</button>
        </form>

        <form
          className="reg-form-grid"
          style={{ marginBottom: 18, paddingTop: 14, borderTop: "1px solid rgba(216,183,134,0.14)" }}
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api.addPurchase(slug, { ...purchaseForm, total_cost: Number(purchaseForm.total_cost) });
              setPurchaseForm({ supplier_name: "", invoice_number: "", items_summary: "", total_cost: "" });
              notify("Supplier purchase logged");
              onRefresh();
            } catch (ex) {
              notify(ex.message);
            }
          }}
        >
          <label>
            Supplier Name
            <input required value={purchaseForm.supplier_name} onChange={(e) => setPurchaseForm({ ...purchaseForm, supplier_name: e.target.value })} />
          </label>
          <label>
            Invoice Total ({symbol})
            <input required type="number" value={purchaseForm.total_cost} onChange={(e) => setPurchaseForm({ ...purchaseForm, total_cost: e.target.value })} />
          </label>
          <label className="full-span">
            Items Summary
            <input value={purchaseForm.items_summary} onChange={(e) => setPurchaseForm({ ...purchaseForm, items_summary: e.target.value })} placeholder="20kg Flour, 10L Olive Oil" />
          </label>
          <button type="submit" className="btn secondary full-span">Record Supplier Invoice</button>
        </form>

        <h4 style={{ margin: "12px 0 8px", fontSize: 12 }}>Recent Stock Movements ({movements.length}) · Purchases ({purchases.length})</h4>
        {movements.slice(0, 6).map((mv) => (
          <div className="activity-row" key={mv.id}>
            <div className="activity-info">
              <b>{mv.movement_type} · {mv.note}</b>
              <small>{mv.actor_name} · {new Date(mv.created_at).toLocaleString()}</small>
            </div>
            <strong className={mv.qty_delta >= 0 ? "paid" : "unpaid"}>
              {mv.qty_delta >= 0 ? `+${mv.qty_delta}` : mv.qty_delta}
            </strong>
          </div>
        ))}
      </section>
    </div>
  );
}

export function AppOwnerHub({ platform = null, onRefresh, onManageConsole, notify }) {
  const [overview, setOverview] = useState(platform);
  const [feed, setFeed] = useState([]);
  const [feedError, setFeedError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [filters, setFilters] = useState({ restaurant: "", role: "", action: "" });
  const [details, setDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [statusEditor, setStatusEditor] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetForm, setResetForm] = useState({ new_password: "", confirm_password: "" });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [busy, setBusy] = useState("");

  useEffect(() => {
    setOverview(platform);
  }, [platform]);

  const loadFeed = async () => {
    try {
      const result = await api.adminActivityFeed(filters);
      setFeed(result.events || []);
      setFeedError("");
    } catch (ex) {
      setFeedError(ex.message);
    }
  };

  const refreshConsole = async () => {
    const [nextOverview, activity] = await Promise.all([
      api.platformOverview(),
      api.adminActivityFeed(filters),
    ]);
    setOverview(nextOverview);
    setFeed(activity.events || []);
    setFeedError("");
    onRefresh();
  };

  useEffect(() => {
    loadFeed();
    const timer = window.setInterval(loadFeed, 10000);
    return () => window.clearInterval(timer);
  }, [filters.restaurant, filters.role, filters.action]);

  const runAction = async (key, action, successMessage) => {
    setBusy(key);
    try {
      await action();
      await refreshConsole();
      notify(successMessage);
      return true;
    } catch (ex) {
      notify(ex.message);
      return false;
    } finally {
      setBusy("");
    }
  };

  const inspectRestaurant = async (restaurant) => {
    setDetailsLoading(true);
    setDetails({ restaurant });
    try {
      setDetails(await api.adminRestaurantDetails(restaurant.slug));
    } catch (ex) {
      notify(ex.message);
      setDetails(null);
    } finally {
      setDetailsLoading(false);
    }
  };

  const toggleStaffAccess = async (staff) => {
    setBusy(`staff-${staff.id}`);
    try {
      await api.adminToggleStaff(staff.id, { is_active: !staff.is_active });
      setDetails(await api.adminRestaurantDetails(details.restaurant.slug));
      await refreshConsole();
      notify(`${staff.full_name} account ${staff.is_active ? "disabled" : "enabled"}`);
    } catch (ex) {
      notify(ex.message);
    } finally {
      setBusy("");
    }
  };

  const deleteStaff = async (staff) => {
    if (!window.confirm(`Permanently delete ${staff.full_name} (${staff.email})?`)) return;
    setBusy(`staff-${staff.id}`);
    try {
      await api.adminDeleteStaff(staff.id);
      setDetails(await api.adminRestaurantDetails(details.restaurant.slug));
      await refreshConsole();
      notify("Staff account deleted");
    } catch (ex) {
      notify(ex.message);
    } finally {
      setBusy("");
    }
  };

  const visibleRestaurants = (overview?.restaurants || []).filter((restaurant) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [
      restaurant.name,
      restaurant.slug,
      restaurant.owner_name,
      restaurant.owner_email,
      restaurant.phone,
    ].join(" ").toLowerCase().includes(query);
    const matchesStatus = statusFilter === "ALL"
      || (statusFilter === "ACTIVE" ? restaurant.is_active : !restaurant.is_active);
    return matchesSearch && matchesStatus;
  });

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">PLATFORM GOVERNANCE</span>
            <h3>App Owner Hub</h3>
            <p>Global tenant visibility, access controls and platform activity.</p>
          </div>
          <button type="button" className="btn secondary compact" onClick={() => runAction("refresh", refreshConsole, "Platform data refreshed")}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
          {[
            ["Restaurants", overview?.total_restaurants ?? 0],
            ["Active", overview?.active_restaurants ?? 0],
            ["Suspended", overview?.suspended_restaurants ?? 0],
            ["Staff accounts", overview?.total_staff ?? 0],
            ["Total users", overview?.total_users ?? 0],
            ["Orders", overview?.total_orders ?? 0],
            ["Gross revenue", Number(overview?.gross_revenue || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })],
          ].map(([label, value]) => (
            <div className="stat-card" key={label} style={{ padding: 16 }}>
              <span className="eyebrow">{label}</span>
              <strong style={{ display: "block", fontSize: 22, marginTop: 7 }}>{value}</strong>
              {label === "Gross revenue" && <small>Combined nominal amount; no currency conversion</small>}
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>All Restaurants</h3>
            <p>{visibleRestaurants.length} of {overview?.total_restaurants || 0} venues · per-venue revenue uses its own currency</p>
          </div>
          <Building2 size={18} color="#D8B786" />
        </div>
        <div className="owner-filter-bar" style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <label className="search" style={{ flex: "1 1 260px", margin: 0 }}>
            <Search size={15} />
            <input aria-label="Search restaurants" placeholder="Search venue, slug or owner..." value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <select aria-label="Filter restaurant status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ minWidth: 140 }}>
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
        </div>
        <div style={{ display: "grid", gap: 12 }}>
          {visibleRestaurants.map((restaurant) => (
            <article key={restaurant.id} className="panel" style={{ padding: 16, background: "var(--bg-secondary)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h4 style={{ margin: 0 }}>{restaurant.name}</h4>
                    <span className={restaurant.is_active ? "live-pill" : "source-tag"}>
                      {restaurant.is_active ? "ACTIVE" : "SUSPENDED"}
                    </span>
                    <select
                      aria-label={`Plan tier for ${restaurant.name}`}
                      className="owner-plan-select"
                      value={restaurant.plan_tier || "Pro"}
                      disabled={busy === `plan-${restaurant.slug}`}
                      onChange={(e) =>
                        runAction(
                          `plan-${restaurant.slug}`,
                          () => api.adminUpdateRestaurantPlan(restaurant.slug, { plan_tier: e.target.value }),
                          `${restaurant.name} moved to ${e.target.value} plan`,
                        )
                      }
                    >
                      <option value="Starter">Starter</option>
                      <option value="Pro">Pro</option>
                      <option value="Enterprise">Enterprise</option>
                    </select>
                  </div>
                  <small>{restaurant.slug} · Owner: {restaurant.owner_name} · {restaurant.owner_email} · {restaurant.phone || "No phone"}</small>
                  {!restaurant.is_active && restaurant.suspended_reason && <small className="danger" style={{ display: "block" }}>Reason: {restaurant.suspended_reason}</small>}
                  <small style={{ display: "block" }}>{restaurant.address || "No address"} · {Number(restaurant.branch_count ?? restaurant.branches ?? 0)} branches · {Number(restaurant.staff_count ?? restaurant.staff ?? 0)} staff · {Number(restaurant.order_count ?? restaurant.orders ?? 0)} orders · {money(restaurant.revenue ?? 0, restaurant.currency_symbol || "₹")} gross</small>
                </div>
                <div className="order-controls" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <button type="button" className="btn primary compact" disabled={busy === `manage-${restaurant.slug}`} onClick={async () => {
                    try {
                      setBusy(`manage-${restaurant.slug}`);
                      await onManageConsole(restaurant);
                    } catch (ex) {
                      notify(ex.message);
                    } finally {
                      setBusy("");
                    }
                  }}><Store size={13} /> Manage Console</button>
                  <button type="button" className="btn secondary compact" onClick={() => inspectRestaurant(restaurant)}><Eye size={13} /> Inspect Users &amp; Logs</button>
                  <button type="button" className="btn secondary compact" onClick={() => setStatusEditor({
                    restaurant,
                    is_active: !restaurant.is_active,
                    suspended_reason: restaurant.suspended_reason || "",
                  })}><Power size={13} /> {restaurant.is_active ? "Suspend" : "Enable"}</button>
                  <button type="button" className="btn secondary compact" disabled={busy === `logout-${restaurant.slug}`} onClick={() => {
                    if (window.confirm(`Force logout all owners and staff at ${restaurant.name}?`)) {
                      runAction(`logout-${restaurant.slug}`, () => api.adminForceLogout(restaurant.slug), "All restaurant sessions revoked");
                    }
                  }}><LogOut size={13} /> Force Logout All</button>
                  <button type="button" className="btn secondary compact" onClick={() => {
                    setResetTarget(restaurant);
                    setResetForm({ new_password: "", confirm_password: "" });
                  }}><KeyRound size={13} /> Reset Owner Password</button>
                  <button type="button" className="btn secondary compact danger" title="Delete venue" onClick={() => {
                    setDeleteTarget(restaurant);
                    setDeleteConfirmation("");
                  }}><Trash2 size={13} /> Delete Venue</button>
                </div>
              </div>
            </article>
          ))}
          {!visibleRestaurants.length && <div className="empty">No restaurants match these filters.</div>}
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h3><Activity size={17} style={{ verticalAlign: "middle", marginRight: 7 }} />Global Live Activity</h3>
            <p>Recent owner/staff logins, menu edits, orders, refunds, checkouts and governance actions · refreshes every 10 seconds</p>
          </div>
        </div>
        <div className="owner-filter-bar" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10, marginBottom: 12 }}>
          <select aria-label="Filter activity by restaurant" value={filters.restaurant} onChange={(e) => setFilters({ ...filters, restaurant: e.target.value })}>
            <option value="">All restaurants</option>
            {(overview?.restaurants || []).map((restaurant) => <option key={restaurant.id} value={restaurant.slug}>{restaurant.name}</option>)}
          </select>
          <select aria-label="Filter activity by role" value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value })}>
            <option value="">All actor roles</option>
            {["SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CHEF", "CASHIER", "INVENTORY_MANAGER", "CUSTOMER", "SYSTEM"].map((roleName) => <option key={roleName}>{roleName}</option>)}
          </select>
          <input aria-label="Filter activity by action" placeholder="Filter action..." value={filters.action} onChange={(e) => setFilters({ ...filters, action: e.target.value })} />
        </div>
        {feedError && <div className="error">{feedError}</div>}
        <div style={{ display: "grid", gap: 6, maxHeight: 520, overflowY: "auto" }}>
          {feed.map((event) => (
            <div className="activity-row" key={event.id}>
              <div className="activity-info">
                <b>{event.action} · {event.restaurant_name}</b>
                <small>{event.actor_name} ({event.actor_role}) · {event.entity_type} {event.entity_id} · {event.details}</small>
              </div>
              <small style={{ whiteSpace: "nowrap", color: "var(--text-secondary)" }}>{event.created_at ? new Date(event.created_at).toLocaleString() : "—"}</small>
            </div>
          ))}
          {!feedError && !feed.length && <div className="empty">No activity matches the selected filters.</div>}
        </div>
      </section>

      {statusEditor && (
        <div className="overlay center-modal" onClick={() => setStatusEditor(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">RESTAURANT ACCESS</span><h2>{statusEditor.is_active ? "Enable" : "Suspend"} {statusEditor.restaurant.name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => setStatusEditor(null)} aria-label="Close"><X size={18} /></button>
            </div>
            {!statusEditor.is_active && <label>Suspension reason (optional)<textarea rows="3" maxLength="500" value={statusEditor.suspended_reason} onChange={(e) => setStatusEditor({ ...statusEditor, suspended_reason: e.target.value })} /></label>}
            <button type="button" className="btn primary full" disabled={busy === `status-${statusEditor.restaurant.slug}`} onClick={async () => {
              const saved = await runAction(
                `status-${statusEditor.restaurant.slug}`,
                () => api.adminUpdateRestaurantStatus(statusEditor.restaurant.slug, {
                  is_active: statusEditor.is_active,
                  suspended_reason: statusEditor.suspended_reason,
                }),
                statusEditor.is_active ? "Restaurant enabled" : "Restaurant suspended",
              );
              if (saved) setStatusEditor(null);
            }}>
              <ShieldCheck size={14} /> Confirm {statusEditor.is_active ? "Enable" : "Suspend"}
            </button>
          </div>
        </div>
      )}

      {resetTarget && (
        <div className="overlay center-modal" onClick={() => setResetTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">OWNER SECURITY</span><h2>Reset {resetTarget.owner_name}&apos;s password</h2><small>{resetTarget.owner_email}</small></div>
              <button type="button" className="icon-btn" onClick={() => setResetTarget(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={async (e) => {
              e.preventDefault();
              if (resetForm.new_password.length < 6 || resetForm.new_password !== resetForm.confirm_password) {
                notify("Enter matching passwords with at least 6 characters.");
                return;
              }
              const target = resetTarget;
              const saved = await runAction(`password-${target.slug}`, () => api.adminResetOwnerPassword(target.slug, { new_password: resetForm.new_password }), "Owner password reset; previous tenant sessions revoked");
              if (saved) {
                setResetTarget(null);
                setResetForm({ new_password: "", confirm_password: "" });
              }
            }}>
              <label>New password<input required type="password" minLength={6} autoComplete="new-password" value={resetForm.new_password} onChange={(e) => setResetForm({ ...resetForm, new_password: e.target.value })} /></label>
              <label>Confirm password<input required type="password" minLength={6} autoComplete="new-password" value={resetForm.confirm_password} onChange={(e) => setResetForm({ ...resetForm, confirm_password: e.target.value })} /></label>
              <button type="submit" className="btn primary full" disabled={busy === `password-${resetTarget.slug}`}><KeyRound size={14} /> Reset Password</button>
            </form>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="overlay center-modal" onClick={() => setDeleteTarget(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow danger">PERMANENT DELETION</span><h2>Delete {deleteTarget.name}?</h2></div>
              <button type="button" className="icon-btn" onClick={() => setDeleteTarget(null)} aria-label="Close"><X size={18} /></button>
            </div>
            <p>This permanently deletes the restaurant and its tenant data. Any Super Admin account linked to it will be reassigned to a surviving restaurant. Type the exact restaurant name to confirm.</p>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const target = deleteTarget;
              const deleted = await runAction(`delete-${target.slug}`, () => api.adminDeleteRestaurant(target.slug, { confirmation_name: deleteConfirmation }), `${target.name} deleted`);
              if (deleted) {
                setDeleteTarget(null);
                setDeleteConfirmation("");
              }
            }}>
              <label>Restaurant name<input required value={deleteConfirmation} onChange={(e) => setDeleteConfirmation(e.target.value)} /></label>
              <button type="submit" className="btn primary full danger" disabled={deleteConfirmation.trim() !== deleteTarget.name || busy === `delete-${deleteTarget.slug}`}>
                <Trash2 size={14} /> Permanently Delete Venue
              </button>
            </form>
          </div>
        </div>
      )}

      {details && (
        <div className="overlay center-modal" onClick={() => setDetails(null)}>
          <div className="modal wide-modal" style={{ width: "min(960px, 100%)", maxHeight: "92vh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">TENANT INSPECTION</span><h2>{details.restaurant.name}</h2><small>{details.owner?.name} · {details.owner?.email} · {details.owner?.phone}</small></div>
              <button type="button" className="icon-btn" onClick={() => setDetails(null)} aria-label="Close"><X size={18} /></button>
            </div>
            {detailsLoading ? <div className="empty">Loading tenant records...</div> : (
              <>
                <h3>Staff Accounts ({details.staff?.length || 0})</h3>
                {(details.staff || []).map((staff) => (
                  <div className="activity-row" key={staff.id}>
                    <div className="activity-info">
                      <b>{staff.full_name} · {staff.role} · {staff.is_active ? "ACTIVE" : "DISABLED"}</b>
                      <small>{staff.email} · {staff.phone || "No phone"} · Last login: {staff.last_clock_in ? new Date(staff.last_clock_in).toLocaleString() : "Never"}</small>
                    </div>
                    {staff.role !== "SUPER_ADMIN" && (
                      <div className="order-controls">
                        <button type="button" className="btn secondary compact" disabled={busy === `staff-${staff.id}`} onClick={() => toggleStaffAccess(staff)}>
                          {staff.is_active ? "Disable" : "Enable"}
                        </button>
                        <button type="button" className="btn secondary compact danger" disabled={busy === `staff-${staff.id}`} onClick={() => deleteStaff(staff)}>
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                <h3 style={{ marginTop: 20 }}>Branches ({details.branches?.length || 0})</h3>
                {(details.branches || []).map((branch) => <div className="activity-row" key={branch.id}><b>{branch.name} ({branch.code})</b><small>{branch.address || "No address"}</small></div>)}
                <h3 style={{ marginTop: 20 }}>Recent Orders ({details.orders?.length || 0})</h3>
                {(details.orders || []).slice(0, 12).map((order) => <div className="activity-row" key={order.id}><b>{order.order_number} · {order.status}</b><small>{order.table_label} · {order.payment_status} · {money(order.total, details.restaurant.currency_symbol || "₹")}</small></div>)}
                <h3 style={{ marginTop: 20 }}>Audit Logs ({details.audit_logs?.length || 0})</h3>
                {(details.audit_logs || []).map((log) => (
                  <div className="activity-row" key={log.id}>
                    <div className="activity-info"><b>{log.action} · {log.entity_type} {log.entity_id}</b><small>{log.actor_name} ({log.actor_role}) · {log.details}</small></div>
                    <small>{log.created_at ? new Date(log.created_at).toLocaleString() : "—"}</small>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- STAFF, ROLES & AUDIT LOGS ----------------
export function StaffManagementModule({ slug, staffList = [], auditLogs = [], branches = [], actorRole, onRefresh, notify }) {
  const canManage = ["OWNER", "SUPER_ADMIN"].includes(actorRole);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    password: "",
    phone: "",
    branch_id: "",
    role: "WAITER",
    station: "All",
    assigned_section: "Main Dining",
    shift_name: "Evening Service",
    owner_email: "",
    owner_password: "",
  });
  const [editingStaff, setEditingStaff] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [removingStaff, setRemovingStaff] = useState(null);
  const [removeApproval, setRemoveApproval] = useState({ owner_email: "", owner_password: "" });

  const updateStaffForm = async (e) => {
    e.preventDefault();
    try {
      const updates = {
        ...editForm,
        is_active: editForm.is_active === "true",
      };
      if (!updates.password) delete updates.password;
      updates.branch_id = updates.branch_id ? Number(updates.branch_id) : null;
      await api.updateStaff(slug, editingStaff.id, updates);
      setEditingStaff(null);
      setEditForm({});
      notify("Staff account updated");
      onRefresh();
    } catch (ex) {
      setEditForm((current) => ({ ...current, owner_password: "" }));
      notify(ex.message);
    }
  };

  return (
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Role-Based Staff Accounts</h3>
            <p>Staff access, contact details, login credentials and shift settings</p>
          </div>
        </div>

        {staffList.map((s) => (
          <div className="activity-row" key={s.id}>
            <div className="order-icon"><Users size={15} /></div>
            <div className="activity-info">
              <b>{s.full_name} · <span className="source-tag">{s.role}</span> {!s.is_active && <span className="source-tag">INACTIVE</span>}</b>
              <small>
                {s.email} · {s.phone || "No phone"} · {s.shift_name} · {s.on_shift ? "On shift" : "Off shift"} · {s.on_break ? "On break" : "Not on break"} · {branches.find((branch) => branch.id === s.branch_id)?.name || "All branches"} · Last clock-in: {s.last_clock_in ? new Date(s.last_clock_in).toLocaleString() : "Never"}
                {s.station !== "All" ? ` · Station: ${s.station}` : ""} · {s.assigned_section || "All sections"}
              </small>
            </div>
            {canManage && (
              <div className="order-controls">
                <button
                  type="button"
                  className="btn secondary compact"
                  onClick={() => {
                    setEditingStaff(s);
                    setEditForm({
                      full_name: s.full_name,
                      email: s.email,
                      phone: s.phone || "",
                      branch_id: s.branch_id ? String(s.branch_id) : "",
                      role: s.role,
                      station: s.station || "All",
                      assigned_section: s.assigned_section || "All",
                      shift_name: s.shift_name || "",
                      on_shift: Boolean(s.on_shift),
                      on_break: Boolean(s.on_break),
                      is_active: String(Boolean(s.is_active)),
                      password: "",
                      owner_email: "",
                      owner_password: "",
                    });
                  }}
                >
                  <Pencil size={13} /> Manage
                </button>
                {s.is_active && (
                  <button
                    type="button"
                    className="btn secondary compact danger"
                    onClick={() => {
                      setRemovingStaff(s);
                      setRemoveApproval({ owner_email: "", owner_password: "" });
                    }}
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {canManage && <form
          className="reg-form-grid"
          style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid rgba(216,183,134,0.14)" }}
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api.addStaff(slug, { ...form, branch_id: form.branch_id ? Number(form.branch_id) : null });
              setForm({ full_name: "", email: "", password: "", phone: "", branch_id: "", role: "WAITER", station: "All", assigned_section: "Main Dining", shift_name: "Evening Service", owner_email: "", owner_password: "" });
              notify("Staff account provisioned");
              onRefresh();
            } catch (ex) {
              setForm((current) => ({ ...current, owner_password: "" }));
              notify(ex.message);
            }
          }}
        >
          <label>
            Staff Name *
            <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </label>
          <label>
            Phone
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </label>
          <label>
            Branch
            <select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })}>
              <option value="">All branches</option>
              {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} ({branch.code})</option>)}
            </select>
          </label>
          <label>
            Role *
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="MANAGER">Manager</option>
              <option value="WAITER">Waiter</option>
              <option value="CHEF">Chef / Kitchen</option>
              <option value="CASHIER">Cashier</option>
              <option value="INVENTORY_MANAGER">Inventory Manager</option>
            </select>
          </label>
          <label>
            Login Email *
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label>
            Password *
            <input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </label>
          <label>
            Kitchen Station (Chef)
            <select value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })}>
              <option>All</option>
              <option>Main Course</option>
              <option>Grill</option>
              <option>Fry</option>
              <option>Bakery</option>
              <option>Drinks</option>
              <option>Dessert</option>
            </select>
          </label>
          <label>
            Assigned Section
            <input value={form.assigned_section} onChange={(e) => setForm({ ...form, assigned_section: e.target.value })} />
          </label>
          <label>
            Shift
            <input value={form.shift_name} onChange={(e) => setForm({ ...form, shift_name: e.target.value })} />
          </label>
          {actorRole !== "SUPER_ADMIN" && (
            <>
              <label>
                Owner ID (email) *
                <input type="email" required autoComplete="username" value={form.owner_email} onChange={(e) => setForm({ ...form, owner_email: e.target.value })} />
              </label>
              <label>
                Owner Password *
                <input type="password" required autoComplete="current-password" value={form.owner_password} onChange={(e) => setForm({ ...form, owner_password: e.target.value })} />
              </label>
            </>
          )}
          <button type="submit" className="btn primary full-span"><Plus size={14} /> Verify Owner &amp; Create Staff</button>
        </form>}
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Security &amp; Operations Audit Trail</h3>
            <p>Staff changes and operational actions, with actor and timestamp</p>
          </div>
          <Shield size={17} color="#D8B786" />
        </div>
        {auditLogs.slice(0, 12).map((log) => (
          <div className="activity-row" key={log.id}>
            <div className="activity-info">
              <b>{log.action} · {log.entity_type} {log.entity_id}</b>
              <small>{log.actor_name} ({log.actor_role}) · {log.details}</small>
            </div>
            <small style={{ color: "#B9AA9B" }}>{new Date(log.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small>
          </div>
        ))}
        {!auditLogs.length && <div className="empty">No audit events recorded yet.</div>}
      </section>

      {editingStaff && (
        <div className="overlay center-modal" onClick={() => { setEditingStaff(null); setEditForm({}); }}>
          <div className="modal wide-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">STAFF ACCESS</span><h2>Manage {editingStaff.full_name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => { setEditingStaff(null); setEditForm({}); }} aria-label="Close"><X size={18} /></button>
            </div>
            <form className="reg-form-grid" onSubmit={updateStaffForm}>
              <label>Full Name *<input required minLength={2} value={editForm.full_name} onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })} /></label>
              <label>Email *<input type="email" required value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></label>
              <label>Phone<input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></label>
              <label>Branch<select value={editForm.branch_id} onChange={(e) => setEditForm({ ...editForm, branch_id: e.target.value })}>
                <option value="">All branches</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} ({branch.code})</option>)}
              </select></label>
              <label>Role<select value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}>
                <option value="MANAGER">Manager</option><option value="WAITER">Waiter</option><option value="CHEF">Chef / Kitchen</option><option value="CASHIER">Cashier</option><option value="INVENTORY_MANAGER">Inventory Manager</option>
              </select></label>
              <label>Kitchen Station<input value={editForm.station} onChange={(e) => setEditForm({ ...editForm, station: e.target.value })} /></label>
              <label>Assigned Section<input value={editForm.assigned_section} onChange={(e) => setEditForm({ ...editForm, assigned_section: e.target.value })} /></label>
              <label>Shift<input value={editForm.shift_name} onChange={(e) => setEditForm({ ...editForm, shift_name: e.target.value })} /></label>
              <label>Shift Status<select value={String(editForm.on_shift)} onChange={(e) => setEditForm({ ...editForm, on_shift: e.target.value === "true" })}>
                <option value="true">On shift</option><option value="false">Off shift</option>
              </select></label>
              <label>Break Status<select value={String(editForm.on_break)} onChange={(e) => setEditForm({ ...editForm, on_break: e.target.value === "true" })}>
                <option value="false">Not on break</option><option value="true">On break</option>
              </select></label>
              <label>Account<select value={editForm.is_active} onChange={(e) => setEditForm({ ...editForm, is_active: e.target.value })}>
                <option value="true">Active</option><option value="false">Inactive</option>
              </select></label>
              <label className="full-span">New Password (leave blank to keep current)
                <input type="password" minLength={6} autoComplete="new-password" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} />
              </label>
              {actorRole !== "SUPER_ADMIN" && (
                <>
                  <label>Owner ID (email) *<input type="email" required autoComplete="username" value={editForm.owner_email} onChange={(e) => setEditForm({ ...editForm, owner_email: e.target.value })} /></label>
                  <label>Owner Password *<input type="password" required autoComplete="current-password" value={editForm.owner_password} onChange={(e) => setEditForm({ ...editForm, owner_password: e.target.value })} /></label>
                </>
              )}
              <button type="submit" className="btn primary full-span"><Shield size={14} /> Verify Owner &amp; Save Changes</button>
            </form>
          </div>
        </div>
      )}

      {removingStaff && (
        <div className="overlay center-modal" onClick={() => { setRemovingStaff(null); setRemoveApproval({ owner_email: "", owner_password: "" }); }}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">REMOVE STAFF ACCESS</span><h2>{removingStaff.full_name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => { setRemovingStaff(null); setRemoveApproval({ owner_email: "", owner_password: "" }); }} aria-label="Close"><X size={18} /></button>
            </div>
            <p>This disables the account without deleting its audit/history records. Owner credentials are required.</p>
            <form onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.removeStaff(slug, removingStaff.id, removeApproval);
                setRemovingStaff(null);
                setRemoveApproval({ owner_email: "", owner_password: "" });
                notify("Staff access removed");
                onRefresh();
              } catch (ex) {
                setRemoveApproval((current) => ({ ...current, owner_password: "" }));
                notify(ex.message);
              }
            }}>
              <label>Owner ID (email) *<input type="email" required autoComplete="username" value={removeApproval.owner_email} onChange={(e) => setRemoveApproval({ ...removeApproval, owner_email: e.target.value })} /></label>
              <label>Owner Password *<input type="password" required autoComplete="current-password" value={removeApproval.owner_password} onChange={(e) => setRemoveApproval({ ...removeApproval, owner_password: e.target.value })} /></label>
              <div className="order-controls" style={{ justifyContent: "flex-end", marginTop: 14 }}>
                <button type="button" className="btn secondary" onClick={() => { setRemovingStaff(null); setRemoveApproval({ owner_email: "", owner_password: "" }); }}>Cancel</button>
                <button type="submit" className="btn primary danger"><Trash2 size={14} /> Verify &amp; Remove</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- CRM, RESERVATIONS, FEEDBACK & AI ASSISTANT ----------------
export function CrmReservationsAiModule({
  slug,
  symbol = "₹",
  customers = [],
  reservations = [],
  feedback = [],
  aiInsights = null,
  branches = [],
  platform = null,
  actorRole,
  onRefresh,
  notify,
}) {
  const [resForm, setResForm] = useState({ guest_name: "", guest_phone: "", party_size: "4", table_label: "", reserved_for: "20:00", status: "CONFIRMED" });
  const [branchForm, setBranchForm] = useState({ name: "", code: "", address: "" });

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* AI ASSISTANT */}
      {aiInsights && (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>AI Operations Advisor</h3>
              <p>Real-time insights computed strictly from your live sales, stock &amp; service records</p>
            </div>
            <span className="live-pill"><Sparkles size={11} /> LIVE DATA</span>
          </div>
          <div className="ai-rec-grid">
            {(aiInsights.recommendations || []).map((rec, i) => (
              <div className={`ai-rec-card ${rec.severity.toLowerCase()}`} key={i}>
                <div className="ai-rec-top">
                  <span className="eyebrow">{rec.domain}</span>
                  <span className="source-tag">{rec.severity}</span>
                </div>
                <h4>{rec.title}</h4>
                <p>{rec.detail}</p>
                <small><TrendingUp size={12} /> Suggested: {rec.action}</small>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="dashboard-grid">
        {/* RESERVATIONS & WAITLIST */}
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Table Reservations &amp; Waitlist</h3>
              <p>Manage advance bookings and walk-in queue</p>
            </div>
            <Calendar size={17} color="#D8B786" />
          </div>
          {reservations.map((r) => (
            <div className="activity-row" key={r.id}>
              <div className="activity-info">
                <b>{r.guest_name} ({r.party_size} guests) {r.table_label ? `· ${r.table_label}` : ""}</b>
                <small>{r.reserved_for || "Walk-in"} · {r.guest_phone} · {r.status}</small>
              </div>
              <div className="order-controls">
                {r.status !== "SEATED" && (
                  <button
                    type="button"
                    className="btn primary compact"
                    onClick={async () => {
                      await api.updateReservation(slug, r.id, "SEATED");
                      onRefresh();
                    }}
                  >
                    Seat
                  </button>
                )}
              </div>
            </div>
          ))}
          <form
            className="reg-form-grid"
            style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid rgba(216,183,134,0.14)" }}
            onSubmit={async (e) => {
              e.preventDefault();
              await api.createReservation(slug, { ...resForm, party_size: Number(resForm.party_size) });
              setResForm({ guest_name: "", guest_phone: "", party_size: "4", table_label: "", reserved_for: "20:00", status: "CONFIRMED" });
              notify("Reservation saved");
              onRefresh();
            }}
          >
            <label>
              Guest Name *
              <input required value={resForm.guest_name} onChange={(e) => setResForm({ ...resForm, guest_name: e.target.value })} />
            </label>
            <label>
              Party Size &amp; Time
              <div style={{ display: "flex", gap: 6 }}>
                <input type="number" style={{ width: 65 }} value={resForm.party_size} onChange={(e) => setResForm({ ...resForm, party_size: e.target.value })} />
                <input value={resForm.reserved_for} onChange={(e) => setResForm({ ...resForm, reserved_for: e.target.value })} />
              </div>
            </label>
            <label>
              Table (optional)
              <input placeholder="e.g. T03" value={resForm.table_label} onChange={(e) => setResForm({ ...resForm, table_label: e.target.value })} />
            </label>
            <label>
              Type
              <select value={resForm.status} onChange={(e) => setResForm({ ...resForm, status: e.target.value })}>
                <option value="CONFIRMED">Confirmed Booking</option>
                <option value="WAITLIST">Walk-in Waitlist</option>
              </select>
            </label>
            <button type="submit" className="btn secondary full-span">Add Reservation / Waitlist</button>
          </form>
        </section>

        {/* CRM LOYALTY & GUEST FEEDBACK */}
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Guest CRM, Loyalty &amp; Reviews</h3>
              <p>Membership tiers, loyalty points &amp; dining feedback</p>
            </div>
          </div>
          {customers.slice(0, 6).map((c) => (
            <div className="activity-row" key={c.id}>
              <div className="order-icon"><Users size={15} /></div>
              <div className="activity-info">
                <b>{c.name} · <span className="source-tag">{c.tier}</span></b>
                <small>{c.total_visits} visits · {c.loyalty_points} pts</small>
              </div>
              <strong>{money(c.total_spent, symbol)}</strong>
            </div>
          ))}

          <h4 style={{ margin: "18px 0 8px", fontSize: 12 }}>Recent Guest Feedback</h4>
          {feedback.slice(0, 4).map((f) => (
            <div className="activity-row" key={f.id}>
              <div className="activity-info">
                <b>{f.customer_name} · {f.category} ({f.rating} <Star size={11} fill="#D8B786" color="#D8B786" />)</b>
                <small>{f.comment}</small>
              </div>
            </div>
          ))}
        </section>
      </div>

      {/* MULTI-BRANCH & SUPER ADMIN */}
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Multi-Branch Operations</h3>
              <p>Manage outlets, regional tax rates &amp; branch codes</p>
            </div>
            <Building2 size={17} color="#D8B786" />
          </div>
          {branches.map((b) => (
            <div className="activity-row" key={b.id}>
              <div className="activity-info">
                <b>{b.name} ({b.code}) {b.is_primary ? "· Primary" : ""}</b>
                <small>{b.address || "Main Outlet"} · Tax {b.tax_rate}%</small>
              </div>
              <span className="rest-badge">ACTIVE</span>
            </div>
          ))}
          {(actorRole === "OWNER" || actorRole === "SUPER_ADMIN") && (
            <form
              className="reg-form-grid"
              style={{ marginTop: 14 }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.addBranch(slug, branchForm);
                  setBranchForm({ name: "", code: "", address: "" });
                  notify("Branch added");
                  onRefresh();
                } catch (ex) {
                  notify(ex.message);
                }
              }}
            >
              <label>
                Branch Name *
                <input required value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} placeholder="Airport Lounge" />
              </label>
              <label>
                Code *
                <input required value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} placeholder="BLR-AIR" />
              </label>
              <button type="submit" className="btn secondary full-span">Create Branch</button>
            </form>
          )}
        </section>

        {platform && (
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>Super Admin Platform Overview</h3>
                <p>{platform.total_restaurants} registered venues · {platform.total_orders} total orders</p>
              </div>
              <span className="live-pill">SUPER ADMIN</span>
            </div>
            {(platform.restaurants || []).map((pr) => (
              <div className="activity-row" key={pr.id}>
                <div className="activity-info">
                  <b>{pr.name}</b>
                  <small>{pr.owner_email} · {pr.branches} branch · {pr.staff} staff</small>
                </div>
                <div className="activity-amount">
                  <b>{money(pr.revenue, symbol)}</b>
                  <small>{pr.orders} orders</small>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

// ---------------- OWNER CUSTOM COUPONS & GAME REWARD CONTROLS ----------------
export function CouponsOffersModule({ restaurant, slug, symbol = "₹", onRestaurantUpdated, notify }) {
  const [coupons, setCoupons] = useState([]);
  const [gameRewardsEnabled, setGameRewardsEnabled] = useState(Boolean(restaurant?.game_rewards_enabled));
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    code: "",
    title: "",
    discount_type: "PERCENT",
    discount_value: "10",
    max_discount: "0",
    min_order_amount: "0",
    expires_on: "",
    is_game_reward: false,
    min_game_score: "150",
  });

  const loadCoupons = async () => {
    setLoading(true);
    try {
      const res = await api.getCoupons(slug);
      setCoupons(res.coupons || []);
      setGameRewardsEnabled(Boolean(res.game_rewards_enabled));
    } catch (ex) {
      notify(ex.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCoupons();
  }, [slug]);

  const toggleGameRewards = async () => {
    try {
      const next = !gameRewardsEnabled;
      const updated = await api.updateSettings(slug, { game_rewards_enabled: next });
      setGameRewardsEnabled(next);
      onRestaurantUpdated && onRestaurantUpdated(updated);
      notify(next ? "Wait-Time Game Rewards enabled" : "Wait-Time Game Rewards turned OFF (Fun play only)");
    } catch (ex) {
      notify(ex.message);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await api.createCoupon(slug, {
        code: form.code.trim().toUpperCase(),
        title: form.title.trim() || `${form.discount_value}${form.discount_type === "PERCENT" ? "%" : symbol} Off`,
        discount_type: form.discount_type,
        discount_value: Number(form.discount_value),
        max_discount: Number(form.max_discount || 0),
        min_order_amount: Number(form.min_order_amount || 0),
        expires_on: form.expires_on,
        is_active: true,
        is_game_reward: Boolean(form.is_game_reward),
        min_game_score: Number(form.min_game_score || 100),
      });
      setForm({
        code: "",
        title: "",
        discount_type: "PERCENT",
        discount_value: "10",
        max_discount: "0",
        min_order_amount: "0",
        expires_on: "",
        is_game_reward: false,
        min_game_score: "150",
      });
      notify("Custom coupon created");
      loadCoupons();
    } catch (ex) {
      notify(ex.message);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">OPTIONAL GAMING REWARDS CONTROL</span>
            <h3><Gamepad2 size={17} style={{ verticalAlign: "middle", marginRight: 7 }} />Wait-Time Lounge Game Coupons</h3>
            <p>Decide whether playing mini-games unlocks a discount coupon or stays purely for guest entertainment.</p>
          </div>
          <button
            type="button"
            className={`btn ${gameRewardsEnabled ? "primary" : "secondary"}`}
            onClick={toggleGameRewards}
          >
            <Power size={14} /> {gameRewardsEnabled ? "Game Rewards: ON (Click to Turn OFF)" : "Game Rewards: OFF (Click to Enable)"}
          </button>
        </div>
        <small style={{ color: "var(--text-secondary)" }}>
          {gameRewardsEnabled
            ? "Enabled: Guests who reach the score target unlock any active coupon marked as 'Game Reward' below."
            : "Disabled: Guests enjoy all Wait-Time Arcade games for fun & leaderboard scores, with zero automatic discount coupons."}
        </small>
      </section>

      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Create Custom Discount Coupon</h3>
              <p>Create any % or flat discount code — or leave empty to offer no coupons</p>
            </div>
            <Tag size={17} color="#D8B786" />
          </div>
          <form className="reg-form-grid" onSubmit={handleCreate}>
            <label>
              Coupon Code *
              <input required placeholder="e.g., FEAST20 or SAVE100" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </label>
            <label>
              Offer Title
              <input placeholder="e.g., Weekend Special" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </label>
            <label>
              Discount Type *
              <select value={form.discount_type} onChange={(e) => setForm({ ...form, discount_type: e.target.value })}>
                <option value="PERCENT">Percentage (% Off)</option>
                <option value="FLAT">Flat Amount ({symbol} Off)</option>
              </select>
            </label>
            <label>
              Discount Value ({form.discount_type === "PERCENT" ? "%" : symbol}) *
              <input required type="number" min="1" max={form.discount_type === "PERCENT" ? 100 : 100000} step="0.5" value={form.discount_value} onChange={(e) => setForm({ ...form, discount_value: e.target.value })} />
            </label>
            <label>
              Max Discount Cap ({symbol}, 0 = No cap)
              <input type="number" min="0" step="1" value={form.max_discount} onChange={(e) => setForm({ ...form, max_discount: e.target.value })} />
            </label>
            <label>
              Minimum Order ({symbol}, 0 = Any order)
              <input type="number" min="0" step="1" value={form.min_order_amount} onChange={(e) => setForm({ ...form, min_order_amount: e.target.value })} />
            </label>
            <label>
              Expiry Date (Optional)
              <input type="date" value={form.expires_on} onChange={(e) => setForm({ ...form, expires_on: e.target.value })} />
            </label>
            <label>
              Min Game Score (if Game Reward)
              <input type="number" min="0" step="10" disabled={!form.is_game_reward} value={form.min_game_score} onChange={(e) => setForm({ ...form, min_game_score: e.target.value })} />
            </label>
            <label className="full-span" style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}>
              <input type="checkbox" style={{ width: 16, height: 16 }} checked={form.is_game_reward} onChange={(e) => setForm({ ...form, is_game_reward: e.target.checked })} />
              <span>Allow guests to unlock this coupon by playing Wait-Time Lounge Games</span>
            </label>
            <button type="submit" className="btn primary full-span"><Plus size={14} /> Create Coupon</button>
          </form>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Active &amp; Saved Coupons ({coupons.length})</h3>
              <p>{loading ? "Refreshing..." : "Pause, toggle game reward eligibility, or delete any coupon anytime"}</p>
            </div>
          </div>
          {coupons.map((c) => (
            <div className="activity-row" key={c.id} style={{ alignItems: "flex-start" }}>
              <div className="order-icon"><Tag size={15} /></div>
              <div className="activity-info">
                <b>
                  {c.code} · {c.discount_type === "FLAT" ? money(c.discount_value, symbol) : `${c.discount_value}%`} OFF{" "}
                  <span className="source-tag">{c.is_active ? "ACTIVE" : "PAUSED"}</span>{" "}
                  {c.is_game_reward && <span className="live-pill">GAME ≥ {c.min_game_score} PTS</span>}
                </b>
                <small>
                  {c.title} · Min order: {money(c.min_order_amount, symbol)}
                  {c.max_discount > 0 ? ` · Max disc: ${money(c.max_discount, symbol)}` : ""}
                  {c.expires_on ? ` · Expires: ${c.expires_on}` : " · No expiry"} · Used {c.usage_count}×
                </small>
              </div>
              <div className="order-controls" style={{ flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn secondary compact"
                  onClick={async () => {
                    await api.updateCoupon(slug, c.id, { is_game_reward: !c.is_game_reward });
                    notify(c.is_game_reward ? `${c.code} removed from Game Rewards` : `${c.code} added to Game Rewards`);
                    loadCoupons();
                  }}
                >
                  <Gamepad2 size={13} /> {c.is_game_reward ? "Unlink Game" : "Link Game"}
                </button>
                <button
                  type="button"
                  className="btn secondary compact"
                  onClick={async () => {
                    await api.updateCoupon(slug, c.id, { is_active: !c.is_active });
                    notify(c.is_active ? `${c.code} paused` : `${c.code} activated`);
                    loadCoupons();
                  }}
                >
                  {c.is_active ? "Pause" : "Activate"}
                </button>
                <button
                  type="button"
                  className="btn secondary compact danger"
                  onClick={async () => {
                    await api.deleteCoupon(slug, c.id);
                    notify(`Coupon ${c.code} deleted`);
                    loadCoupons();
                  }}
                >
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>
          ))}
          {!coupons.length && (
            <div className="empty">
              No discount coupons configured. Guests pay full menu price with zero discounts until you add one.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  ShoppingBag,
  ChefHat,
  UtensilsCrossed,
  BarChart3,
  Wallet,
  Receipt,
  Settings,
  Search,
  Plus,
  ArrowUpRight,
  CheckCircle2,
  X,
  RefreshCw,
  Download,
  QrCode,
  Printer,
  Copy,
  ExternalLink,
  Trash2,
  Store,
  Sparkles,
  LogOut,
  Users,
  Armchair,
  BellRing,
  Package,
  RotateCcw,
  KeyRound,
  History,
  Wifi,
  ShieldCheck,
  FileText,
  Tag,
} from "lucide-react";
import { api, connectRealtime, money } from "../api";
import { QrCodeSvg, downloadQrPng } from "../utils/qr";
import { normalizeDishImageSource, getTimeGreeting } from "../utils/foodArt";
import MoveableMenu from "./MoveableMenu";
import WaiterConsole from "./WaiterConsole";
import KitchenConsole from "./KitchenConsole";
import { AppOwnerHub, InventoryModule, CrmReservationsAiModule, CouponsOffersModule } from "./OperationsModules";
import { LedgerPnLModule, StaffHrSuite } from "./LedgerAndPayrollHub";
import { ZelvoraMark } from "./ZelvoraLogo";
import { downloadReceiptPdf, viewReceiptPdf } from "../utils/pdfReceipt";

const ALL_TABS = [
  { id: "App Owner Hub", icon: ShieldCheck, roles: ["SUPER_ADMIN"] },
  { id: "Overview", icon: LayoutDashboard, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"] },
  { id: "Waiter hub", icon: BellRing, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"] },
  { id: "Kitchen display", icon: ChefHat, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "CHEF"] },
  { id: "Live orders", icon: ShoppingBag, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CASHIER"] },
  { id: "Floor & QR", icon: QrCode, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CASHIER"] },
  { id: "Menu engine", icon: UtensilsCrossed, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "CHEF", "INVENTORY_MANAGER"] },
  { id: "Coupons & Offers", icon: Tag, roles: ["SUPER_ADMIN", "OWNER", "MANAGER"] },
  { id: "Inventory", icon: Package, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER", "CHEF"] },
  { id: "Staff & Audit", icon: Users, roles: ["SUPER_ADMIN", "OWNER", "MANAGER"] },
  { id: "CRM & AI", icon: Sparkles, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"] },
  { id: "Ledger & P&L", icon: FileText, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"] },
  { id: "Reports", icon: BarChart3, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"] },
  { id: "Expenses", icon: Wallet, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER", "INVENTORY_MANAGER"] },
  { id: "Daily closing", icon: Receipt, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"] },
  { id: "Settings", icon: Settings, roles: ["SUPER_ADMIN", "OWNER", "MANAGER", "WAITER", "CHEF", "CASHIER", "INVENTORY_MANAGER"] },
];

const DEFAULT_TAB_BY_ROLE = {
  SUPER_ADMIN: "App Owner Hub",
  OWNER: "Overview",
  MANAGER: "Overview",
  WAITER: "Waiter hub",
  CHEF: "Kitchen display",
  CASHIER: "Live orders",
  INVENTORY_MANAGER: "Inventory",
};

const QUICK_PHOTOS = [
  ["Pizza", "https://images.unsplash.com/photo-1579751626657-72bc17010498?w=800"],
  ["Pasta", "https://images.unsplash.com/photo-1473093295043-cdd812d0e601?w=800"],
  ["Biryani", "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=800"],
  ["Bowl", "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800"],
  ["Dessert", "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=800"],
  ["Drink", "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?w=800"],
];

const BLANK_DISH = {
  name: "",
  category: "Wood-Fired Pizza",
  description: "",
  ingredients: "",
  allergens: "",
  price: "",
  weight: "320g",
  portion_size: "Regular",
  kitchen_station: "Main Course",
  stock_qty: "40",
  image: "",
  available: true,
  dietary: "Veg",
  spice_level: "Mild",
  prep_time: "15",
  calories: "420",
  badge: "",
};

async function optimizeDishPhoto(file) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 12 * 1024 * 1024) throw new Error("Photo must be smaller than 12 MB.");

  let source;
  let bitmap;
  let objectUrl;
  try {
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
      source = bitmap;
    } else {
      objectUrl = URL.createObjectURL(file);
      source = new Image();
      source.src = objectUrl;
      await source.decode();
    }

    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    if (!width || !height || width > 12000 || height > 12000) {
      throw new Error("This photo has unsupported dimensions.");
    }

    const encode = (maxDimension, quality) => {
      const scale = Math.min(1, maxDimension / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not process this photo.");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const webp = canvas.toDataURL("image/webp", quality);
      return webp.startsWith("data:image/webp,")
        ? webp
        : canvas.toDataURL("image/jpeg", quality);
    };

    let dataUrl = encode(1600, 0.8);
    if (dataUrl.length > 1_800_000) dataUrl = encode(1000, 0.68);
    if (dataUrl.length > 1_800_000) {
      throw new Error("Photo is still too large after compression. Choose a smaller image.");
    }
    return dataUrl;
  } catch (error) {
    if (error instanceof Error && error.message) throw error;
    throw new Error("Could not read this photo. Try another image.");
  } finally {
    if (bitmap) bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export default function RestaurantDashboard({
  restaurant,
  actor = { role: "OWNER", name: "Owner" },
  appOwnerMode = false,
  onManageConsole,
  onExitAppOwnerMode,
  onRestaurantUpdated,
  onOpenCustomerQR,
  onSwitchPortal,
  onSignOut,
}) {
  const slug = restaurant.slug;
  const role = actor?.role || "OWNER";
  const symbol = restaurant.currency_symbol || "₹";
  const gstRate = restaurant.gst_rate ?? 5;

  const allowedTabs = useMemo(
    () => ALL_TABS.filter((t) => t.roles.includes(role)),
    [role]
  );

  const [page, setPage] = useState(() => DEFAULT_TAB_BY_ROLE[role] || "Overview");
  const previousAppOwnerMode = useRef(appOwnerMode);
  const [wsLive, setWsLive] = useState(false);

  const [menu, setMenu] = useState([]);
  const [orders, setOrders] = useState([]);
  const [tables, setTables] = useState([]);
  const [floors, setFloors] = useState({ floors: [], sections: [] });
  const [amenities, setAmenities] = useState([]);
  const [dash, setDash] = useState({});
  const [expenses, setExpenses] = useState([]);
  const [closings, setClosings] = useState([]);
  const [reports, setReports] = useState(null);
  const [inventoryData, setInventoryData] = useState(null);
  const [staffList, setStaffList] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [aiInsights, setAiInsights] = useState(null);
  const [branches, setBranches] = useState([]);
  const [platform, setPlatform] = useState(null);

  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  // POS Drawer
  const [showOrder, setShowOrder] = useState(false);
  const [posSearch, setPosSearch] = useState("");
  const [cart, setCart] = useState([]);
  const [posTable, setPosTable] = useState("Takeaway");
  const [posCustomer, setPosCustomer] = useState("Walk-in");
  const [posNotes, setPosNotes] = useState("");

  // Modals
  const [modal, setModal] = useState("");
  const [editingDishId, setEditingDishId] = useState(null);
  const [dishForm, setDishForm] = useState(BLANK_DISH);
  const [dishImageError, setDishImageError] = useState(false);
  const [uploadingDishPhoto, setUploadingDishPhoto] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    title: "",
    item_name: "",
    category: "Vegetables & Fruits",
    quantity: "1",
    unit: "kg",
    supplier_name: "",
    invoice_number: "",
    payment_method: "Cash",
    payment_status: "PAID",
    expense_date: new Date().toISOString().slice(0, 10),
    inventory_item_id: "",
    notes: "",
    amount: "",
  });
  const [expensePeriodFilter, setExpensePeriodFilter] = useState("month"); // day, month, year, all
  const [expenseMonthFilter, setExpenseMonthFilter] = useState(new Date().toISOString().slice(0, 7));
  const [expenseSearch, setExpenseSearch] = useState("");
  const [showExpenseReceipt, setShowExpenseReceipt] = useState(false);
  const [tableForm, setTableForm] = useState({ label: "", seats: "4", zone: "Main Dining", table_type: "Standard" });
  const [closingForm, setClosingForm] = useState({ opening_cash: "0", actual_cash: "" });
  const [qrTable, setQrTable] = useState(null);
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [auditOrder, setAuditOrder] = useState(null);
  const [splitOrder, setSplitOrder] = useState(null);
  const [splitAmount, setSplitAmount] = useState("");
  const [splitMethod, setSplitMethod] = useState("UPI");
  const [otpInput, setOtpInput] = useState({});
  const [orderFilter, setOrderFilter] = useState("All");

  // Settings & Security
  const [settingsForm, setSettingsForm] = useState({ ...restaurant });
  const [pwForm, setPwForm] = useState({ current_password: "", new_password: "", confirm_password: "" });

  useEffect(() => {
    setSettingsForm({ ...restaurant });
  }, [restaurant]);

  useEffect(() => {
    if (!allowedTabs.some((t) => t.id === page)) {
      setPage(allowedTabs[0]?.id || "Settings");
    }
  }, [role, allowedTabs, page]);

  useEffect(() => {
    if (previousAppOwnerMode.current !== appOwnerMode) {
      setPage(appOwnerMode ? "Overview" : "App Owner Hub");
      previousAppOwnerMode.current = appOwnerMode;
    }
  }, [appOwnerMode]);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  };

  const loadAll = async () => {
    setError("");
    const safe = (p) => p.catch(() => null);
    try {
      const [m, o, t, d, am, fl] = await Promise.all([
        api.getMenu(slug),
        api.getOrders(slug),
        api.getTables(slug),
        api.getDashboard(slug),
        safe(api.getAmenities(slug)),
        safe(api.getFloors(slug)),
      ]);
      setMenu(m || []);
      setOrders(o || []);
      setTables(t || []);
      setDash(d || {});
      if (am) setAmenities(am);
      if (fl) setFloors(fl);

      // Role-scoped supplementary fetches
      if (["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER", "INVENTORY_MANAGER"].includes(role)) {
        safe(api.getExpenses(slug)).then((x) => x && setExpenses(x));
      }
      if (["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"].includes(role)) {
        safe(api.getClosings(slug)).then((x) => x && setClosings(x));
        safe(api.getReports(slug)).then((x) => x && setReports(x));
      }
      if (["SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER", "CHEF"].includes(role)) {
        safe(api.getInventory(slug)).then((x) => x && setInventoryData(x));
      }
      if (["SUPER_ADMIN", "OWNER", "MANAGER", "WAITER"].includes(role)) {
        safe(api.getStaff(slug)).then((x) => x && setStaffList(x));
        safe(api.getCustomers(slug)).then((x) => x && setCustomers(x));
        safe(api.getReservations(slug)).then((x) => x && setReservations(x));
      }
      if (["SUPER_ADMIN", "OWNER", "MANAGER"].includes(role)) {
        safe(api.getAuditLogs(slug)).then((x) => x && setAuditLogs(x));
        safe(api.getFeedback(slug)).then((x) => x && setFeedback(x));
        safe(api.getBranches(slug)).then((x) => x && setBranches(x));
      }
      if (["SUPER_ADMIN", "OWNER", "MANAGER", "INVENTORY_MANAGER"].includes(role)) {
        safe(api.getAiInsights(slug)).then((x) => x && setAiInsights(x));
      }
      if (role === "SUPER_ADMIN") {
        safe(api.platformOverview()).then((x) => x && setPlatform(x));
      }
    } catch (ex) {
      setError(ex.message);
    }
  };

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 12000);
    const disconnect = connectRealtime(slug, (msg) => {
      setWsLive(true);
      if (msg.event === "order.created") {
        notify(`New order ${msg.payload?.order_number} · ${msg.payload?.table}`);
      } else if (msg.event === "amenity.created") {
        notify(`Amenity request: Table ${msg.payload?.table} · ${msg.payload?.type}`);
      } else if (msg.event === "stock.alert") {
        notify(`Low stock alert triggered in kitchen!`);
      }
      loadAll();
    });
    return () => {
      clearInterval(timer);
      disconnect();
    };
  }, [slug, role]);

  const tableQrUrl = (table) =>
    `${window.location.origin}/?mode=customer&restaurant=${encodeURIComponent(slug)}&table=${encodeURIComponent(
      table.label
    )}&qr=${encodeURIComponent(table.qr_token || "")}`;

  const addCart = (item) =>
    setCart((old) => {
      const found = old.find((x) => x.id === item.id);
      return found ? old.map((x) => (x.id === item.id ? { ...x, qty: x.qty + 1 } : x)) : [...old, { ...item, qty: 1 }];
    });

  const subtotal = cart.reduce((s, x) => s + x.price * x.qty, 0);
  const tax = subtotal * (gstRate / 100);
  const total = subtotal + tax;

  const placePosOrder = async () => {
    try {
      const created = await api.createOrder(slug, {
        table_label: posTable,
        customer: posCustomer || "Walk-in",
        order_type: posTable === "Takeaway" ? "TAKEAWAY" : "DINE_IN",
        source: "POS",
        notes: posNotes,
        items: cart.map((x) => ({ item_id: x.id, quantity: x.qty })),
      });
      setCart([]);
      setPosNotes("");
      setShowOrder(false);
      notify(`Order ${created.order_number} created`);
      loadAll();
    } catch (ex) {
      notify(ex.message);
    }
  };

  const payOrder = async (order, method, amount = null) => {
    try {
      await api.payOrder(slug, order.id, {
        method,
        amount,
        idempotency_key: `pay-${order.id}-${Date.now()}`,
      });
      notify(`Payment settled via ${method}`);
      loadAll();
    } catch (ex) {
      notify(ex.message);
    }
  };

  const openAddDish = () => {
    setEditingDishId(null);
    setDishForm(BLANK_DISH);
    setDishImageError(false);
    setModal("menu");
  };

  const openEditDish = (item) => {
    setEditingDishId(item.id);
    setDishImageError(false);
    setDishForm({
      name: item.name,
      category: item.category,
      description: item.description || "",
      ingredients: item.ingredients || "",
      allergens: item.allergens || "",
      price: String(item.price),
      weight: item.weight || "320g",
      portion_size: item.portion_size || "Regular",
      kitchen_station: item.kitchen_station || "Main Course",
      stock_qty: String(item.stock_qty ?? 40),
      image: item.image || "",
      available: item.available,
      dietary: item.dietary || "Veg",
      spice_level: item.spice_level || "Mild",
      prep_time: String(item.prep_time || 15),
      calories: String(item.calories || 420),
      badge: item.badge || "",
    });
    setModal("menu");
  };

  const saveDish = async (e) => {
    e.preventDefault();
    const payload = {
      ...dishForm,
      image: normalizeDishImageSource(dishForm.image),
      price: Number(dishForm.price),
      stock_qty: Number(dishForm.stock_qty || 40),
      prep_time: Number(dishForm.prep_time || 15),
      calories: Number(dishForm.calories || 400),
    };
    try {
      if (editingDishId) {
        await api.updateMenu(slug, editingDishId, payload);
        notify("Dish updated");
      } else {
        await api.addMenu(slug, payload);
        notify("Dish added to menu");
      }
      setModal("");
      loadAll();
    } catch (ex) {
      notify(ex.message);
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (orderFilter === "Active") return !["PAYMENT_COMPLETED", "CANCELLED"].includes(o.status);
    if (orderFilter === "QR Orders") return o.source === "QR";
    if (orderFilter === "Takeaway") return o.order_type === "TAKEAWAY";
    if (orderFilter === "Unpaid") return o.payment_status !== "PAID";
    return true;
  });

  const exportCsv = () => {
    const rows = [
      ["Order", "Table", "Type", "Customer", "Source", "Status", "Payment", "Method", "Total"],
      ...orders.map((o) => [
        o.order_number,
        o.table_label,
        o.order_type,
        o.customer,
        o.source,
        o.status,
        o.payment_status,
        o.payment_method || "-",
        o.total,
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slug}-enterprise-report.csv`;
    a.click();
  };

  const pendingWaiterCount = orders.filter((o) => o.status === "ORDER_PLACED").length;
  const openAmenityCount = amenities.filter((a) => a.status !== "RESOLVED").length;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <ZelvoraMark size={40} />
          <div>
            <b>ZELVORA</b>
            <small>{role.replaceAll("_", " ")} CONSOLE</small>
          </div>
        </div>

        <button type="button" className="branch" onClick={onSwitchPortal} title="Switch venue">
          <span className="branch-dot" />
          <span>{restaurant.name}</span>
          <Store size={14} />
        </button>

        <div className="nav-label">ROLE MODULES</div>
        <nav>
          {allowedTabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                className={page === t.id ? "nav-item active" : "nav-item"}
                onClick={() => setPage(t.id)}
              >
                <Icon size={17} />
                <span>{t.id}</span>
                {t.id === "Waiter hub" && pendingWaiterCount + openAmenityCount > 0 ? (
                  <em>{pendingWaiterCount + openAmenityCount}</em>
                ) : null}
                {t.id === "Live orders" && dash.pending > 0 ? <em>{dash.pending}</em> : null}
                {t.id === "Inventory" && dash.low_stock_count > 0 ? <em>{dash.low_stock_count}</em> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <button
            type="button"
            className="qr-preview-sidebtn"
            onClick={() => {
              const firstTable = tables[0];
              onOpenCustomerQR(slug, firstTable?.label || "T01", firstTable?.qr_token || "");
            }}
          >
            <QrCode size={16} />
            <div>
              <b>Launch Guest QR</b>
              <small>Test live customer scan</small>
            </div>
          </button>

          <div className="profile">
            <div className="avatar">{(actor?.name || "OS").slice(0, 2).toUpperCase()}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b>{actor?.name}</b>
              <small style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {role} · {actor?.email}
              </small>
            </div>
            {onSignOut && (
              <button type="button" className="mini-icon-btn" onClick={onSignOut} title="Sign Out">
                <LogOut size={14} />
              </button>
            )}
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="mobile-brand">
            <span>{restaurant.name} · {role}</span>
          </div>
          <div className="crumb">
            {restaurant.name} <span>/</span> {page}
          </div>
          <div className="top-actions">
            <div className="sync">
              <span /> <Wifi size={12} /> {wsLive ? "WebSocket Live" : "Live Sync"}
            </div>
            {["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER", "WAITER"].includes(role) && (
              <button type="button" className="btn secondary compact" onClick={() => setShowOrder(true)}>
                <Plus size={14} /> POS
              </button>
            )}
            <button type="button" className="icon-btn" onClick={loadAll} title="Refresh">
              <RefreshCw size={15} />
            </button>
          </div>
        </header>

        <div className="content">
          {appOwnerMode && (
            <div className="panel" style={{ marginBottom: 16, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", borderColor: "var(--accent-gold)" }}>
              <b>App Owner Mode: Managing {restaurant.name}</b>
              <button type="button" className="btn secondary compact" onClick={onExitAppOwnerMode}>
                Exit to App Owner Hub
              </button>
            </div>
          )}
          <div className="page-head">
            <div>
              <div className="eyebrow">
                {getTimeGreeting().toUpperCase()} · {role.replaceAll("_", " ")} WORKSPACE · {new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }).toUpperCase()}
              </div>
              <h1 className="admin-headline">
                {page === "Overview" ? `${getTimeGreeting()}, ${actor?.name?.split(" ")[0] || "Director"}` : page}
              </h1>
              <p>{restaurant.tagline}</p>
            </div>
            <div className="head-buttons">
              {["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER", "WAITER"].includes(role) && (
                <button type="button" className="btn secondary" onClick={() => setShowOrder(true)}>
                  <Plus size={15} /> New POS Order
                </button>
              )}
              {["SUPER_ADMIN", "OWNER", "MANAGER"].includes(role) && (
                <button type="button" className="btn primary" onClick={openAddDish}>
                  <Plus size={15} /> Add Dish
                </button>
              )}
            </div>
          </div>

          {error && <div className="error">Backend connection notice: {error}</div>}

          {page === "App Owner Hub" && role === "SUPER_ADMIN" && (
            <AppOwnerHub
              platform={platform}
              onRefresh={loadAll}
              onManageConsole={onManageConsole}
              notify={notify}
            />
          )}

          {/* ---------------- OVERVIEW ---------------- */}
          {page === "Overview" && (
            <>
              <div className="stats-grid">
                {[
                  ["Today’s Revenue", money(dash.revenue, symbol), "Settled orders today"],
                  ["Orders Today", dash.orders || 0, `${dash.qr_orders || 0} QR · ${dash.pending || 0} active`],
                  ["Avg. Ticket Size", money(dash.avg_order, symbol), "Per settled bill"],
                  ["Stock Alerts", dash.low_stock_count || 0, `${money(dash.expenses, symbol)} expenses today`],
                ].map(([label, val, sub]) => (
                  <div className="stat-card" key={label}>
                    <div className="stat-top">{label}<span><ArrowUpRight size={16} /></span></div>
                    <strong>{val}</strong>
                    <small>{sub}</small>
                  </div>
                ))}
              </div>

              <div className="dashboard-grid">
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h3>12-Step Service Pipeline</h3>
                      <p>Live distribution across Waiter, Kitchen, Serving, Checkout &amp; Cleaning</p>
                    </div>
                    <span className="live-pill"><i /> REAL-TIME</span>
                  </div>
                  <div className="mini-metrics" style={{ paddingTop: 0 }}>
                    <div>
                      <b>{pendingWaiterCount}</b>
                      <span>Awaiting Waiter</span>
                    </div>
                    <div>
                      <b>{orders.filter((o) => ["WAITER_CONFIRMED", "KITCHEN_CONFIRMED", "PREPARING"].includes(o.status)).length}</b>
                      <span>In Kitchen</span>
                    </div>
                    <div>
                      <b>{tables.filter((t) => t.status === "CLEANING_REQUIRED").length}</b>
                      <span>Need Cleaning</span>
                    </div>
                  </div>
                  <div className="mini-metrics" style={{ marginTop: 14, borderTop: "1px solid rgba(246,240,232,0.08)" }}>
                    <div>
                      <b>{tables.filter((t) => t.status === "OCCUPIED").length}/{tables.length}</b>
                      <span>Tables Occupied</span>
                    </div>
                    <div>
                      <b>{openAmenityCount}</b>
                      <span>Open Amenities</span>
                    </div>
                    <div>
                      <b>{orders.filter((o) => o.payment_status === "PAID").length}</b>
                      <span>Paid Orders</span>
                    </div>
                  </div>
                </section>

                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h3>Recent Orders</h3>
                      <p>POS, Table QR &amp; Takeaway stream</p>
                    </div>
                    <button type="button" className="text-btn" onClick={() => setPage("Live orders")}>
                      View all →
                    </button>
                  </div>
                  {orders.slice(0, 5).map((o) => (
                    <div className="activity-row" key={o.id}>
                      <div className="order-icon">{o.source === "QR" ? <QrCode size={15} /> : <ShoppingBag size={15} />}</div>
                      <div className="activity-info">
                        <b>{o.order_number} · {o.table_label}</b>
                        <small>{o.customer} · {o.status.replaceAll("_", " ")}</small>
                      </div>
                      <div className="activity-amount">
                        <b>{money(o.total, symbol)}</b>
                        <small className={o.payment_status === "PAID" ? "paid" : "unpaid"}>{o.payment_status}</small>
                      </div>
                    </div>
                  ))}
                </section>
              </div>
            </>
          )}

          {/* ---------------- WAITER CONSOLE ---------------- */}
          {page === "Waiter hub" && (
            <WaiterConsole
              slug={slug}
              symbol={symbol}
              orders={orders}
              tables={tables}
              amenities={amenities}
              menu={menu}
              onRefresh={loadAll}
              notify={notify}
            />
          )}

          {/* ---------------- KITCHEN DISPLAY ---------------- */}
          {page === "Kitchen display" && (
            <KitchenConsole slug={slug} orders={orders} onRefresh={loadAll} notify={notify} />
          )}

          {/* ---------------- LIVE ORDERS, POS & BILLING ---------------- */}
          {page === "Live orders" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>POS, Orders &amp; Settlement</h3>
                  <p>Full 12-step lifecycle, split/partial payments, Takeaway OTP &amp; refunds</p>
                </div>
                <div className="filter-tabs">
                  {["All", "Active", "QR Orders", "Takeaway", "Unpaid"].map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={orderFilter === f ? "filter-pill active" : "filter-pill"}
                      onClick={() => setOrderFilter(f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              <div className="orders-list">
                {filteredOrders.map((o) => (
                  <div className="order-card" key={o.id}>
                    <div className="order-card-top">
                      <div>
                        <b>
                          {o.order_number} · {o.table_label} <span className="source-tag">{o.order_type}</span>
                        </b>
                        <small>{o.customer} · {new Date(o.created_at).toLocaleString()}</small>
                      </div>
                      <span className="status">{o.status.replaceAll("_", " ")}</span>
                    </div>

                    <div className="order-lines">
                      {JSON.parse(o.items_json || "[]").map((x, i) => (
                        <span key={i}>{x.quantity} × {x.name}</span>
                      ))}
                    </div>

                    {o.notes && <div className="order-note">Note: {o.notes}</div>}

                    {o.order_type === "TAKEAWAY" && o.status !== "SERVED" && (
                      <div className="otp-verify-row">
                        <span>OTP: <b>{o.pickup_otp}</b></span>
                        <input
                          placeholder="Enter guest OTP"
                          value={otpInput[o.id] || ""}
                          onChange={(e) => setOtpInput({ ...otpInput, [o.id]: e.target.value })}
                        />
                        <button
                          type="button"
                          className="btn primary compact"
                          onClick={async () => {
                            try {
                              await api.verifyTakeawayHandover(slug, o.order_number, otpInput[o.id] || "");
                              notify(`Takeaway ${o.order_number} handed over!`);
                              loadAll();
                            } catch (ex) {
                              notify(ex.message);
                            }
                          }}
                        >
                          <KeyRound size={12} /> Verify Pickup
                        </button>
                      </div>
                    )}

                    <div className="order-card-bottom">
                      <div>
                        <b>{money(o.total, symbol)}</b>
                        {o.paid_amount > 0 && o.payment_status === "PARTIAL" && (
                          <small className="unpaid">Paid: {money(o.paid_amount, symbol)}</small>
                        )}
                      </div>
                      <div className="order-controls">
                        <button type="button" className="btn secondary compact" onClick={() => setReceiptOrder(o)}>
                          <Receipt size={12} /> Bill
                        </button>
                        <button type="button" className="btn secondary compact" onClick={() => setAuditOrder(o)}>
                          <History size={12} /> Trail
                        </button>
                        {o.payment_status !== "PAID" && o.payment_status !== "REFUNDED" ? (
                          <>
                            <button type="button" className="btn secondary compact" onClick={() => payOrder(o, "UPI")}>UPI</button>
                            <button type="button" className="btn secondary compact" onClick={() => payOrder(o, "Cash")}>Cash</button>
                            <button type="button" className="btn secondary compact" onClick={() => payOrder(o, "Card")}>Card</button>
                            <button
                              type="button"
                              className="btn secondary compact"
                              onClick={() => {
                                setSplitOrder(o);
                                setSplitAmount(String(Math.round((o.total - (o.paid_amount || 0)) / 2)));
                              }}
                            >
                              Split
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="paid">{o.payment_status} · {o.payment_method}</span>
                            {o.payment_status === "PAID" && ["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"].includes(role) && (
                              <button
                                type="button"
                                className="btn secondary compact danger"
                                onClick={async () => {
                                  const reason = prompt("Refund reason:");
                                  if (reason !== null) {
                                    await api.refundOrder(slug, o.id, reason || "Customer refund");
                                    notify("Refund issued");
                                    loadAll();
                                  }
                                }}
                              >
                                <RotateCcw size={12} /> Refund
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {!filteredOrders.length && <div className="empty">No orders match this filter.</div>}
            </section>
          )}

          {/* ---------------- FLOOR, SECTIONS & QR STUDIO ---------------- */}
          {page === "Floor & QR" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Floors, Seating &amp; Smart QR Studio</h3>
                  <p>
                    {(floors.floors || []).map((f) => f.name).join(" · ")} · Checkout closes session &amp; starts cleaning cycle
                  </p>
                </div>
                {["SUPER_ADMIN", "OWNER", "MANAGER"].includes(role) && (
                  <button type="button" className="btn primary" onClick={() => setModal("table")}>
                    <Plus size={15} /> Add Table
                  </button>
                )}
              </div>

              <div className="floor-grid">
                {tables.map((t) => (
                  <div className={`table-tile-pro ${t.status.toLowerCase()}`} key={t.id}>
                    <div className="table-tile-top">
                      <span className="zone-pill">{t.zone} · {t.table_type || "Standard"}</span>
                      <span className="zone-pill">{t.qr_enabled ? "QR ON" : "QR OFF"}</span>
                    </div>
                    <div className="table-tile-mid">
                      <Armchair size={21} />
                      <b>{t.label}</b>
                      <small>{t.seats} seats · {t.status.replaceAll("_", " ")}</small>
                    </div>
                    <div className="table-tile-actions" style={{ flexWrap: "wrap" }}>
                      <button type="button" className="btn secondary compact" onClick={() => setQrTable(t)}>
                        <QrCode size={13} /> QR
                      </button>
                      <button
                        type="button"
                        className="btn primary compact"
                        onClick={() => onOpenCustomerQR(slug, t.label, t.qr_token)}
                      >
                        Scan
                      </button>
                      {t.status === "OCCUPIED" && (
                        <button
                          type="button"
                          className="btn secondary compact"
                          onClick={async () => {
                            try {
                              await api.checkoutTable(slug, t.id);
                              notify(`Table ${t.label} checked out → CLEANING_REQUIRED`);
                              loadAll();
                            } catch (ex) {
                              notify(ex.message);
                            }
                          }}
                        >
                          Checkout
                        </button>
                      )}
                      {t.status === "CLEANING_REQUIRED" && (
                        <button
                          type="button"
                          className="btn primary compact"
                          onClick={async () => {
                            await api.updateTableStatus(slug, t.id, "CLEANED");
                            notify(`Table ${t.label} cleaned`);
                            loadAll();
                          }}
                        >
                          Cleaned
                        </button>
                      )}
                      {t.status === "CLEANED" && (
                        <button
                          type="button"
                          className="btn primary compact"
                          onClick={async () => {
                            await api.updateTableStatus(slug, t.id, "AVAILABLE");
                            notify(`Table ${t.label} verified & AVAILABLE`);
                            loadAll();
                          }}
                        >
                          Reopen
                        </button>
                      )}
                      {["SUPER_ADMIN", "OWNER", "MANAGER"].includes(role) && (
                        <button
                          type="button"
                          className="btn secondary compact"
                          aria-label={`Remove table ${t.label}`}
                          onClick={async () => {
                            if (!confirm(`Remove table ${t.label} from Floor & QR? Existing order history will be preserved.`)) return;
                            try {
                              await api.deleteTable(slug, t.id);
                              notify(`Table ${t.label} removed`);
                              loadAll();
                            } catch (ex) {
                              notify(ex.message);
                            }
                          }}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ---------------- MENU ENGINE ---------------- */}
          {page === "Menu engine" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Menu Management Studio</h3>
                  <p>{menu.length} dishes · Station routing, allergens, ingredients, stock &amp; drag reorder</p>
                </div>
                {["SUPER_ADMIN", "OWNER", "MANAGER"].includes(role) && (
                  <button type="button" className="btn primary" onClick={openAddDish}>
                    <Plus size={15} /> Add Dish
                  </button>
                )}
              </div>

              <MoveableMenu
                items={menu}
                mode="admin"
                currencySymbol={symbol}
                onReorder={async (ids) => {
                  const updated = await api.reorderMenu(slug, ids);
                  setMenu(updated);
                  notify("Menu sequence updated");
                }}
                onEdit={openEditDish}
                onToggleAvailable={async (item) => {
                  await api.toggleMenu(slug, item.id);
                  notify(`${item.name} availability updated`);
                  loadAll();
                }}
                onDelete={async (item) => {
                  if (confirm(`Delete ${item.name}?`)) {
                    await api.deleteMenu(slug, item.id);
                    loadAll();
                  }
                }}
              />
            </section>
          )}

          {/* ---------------- COUPONS & OFFERS ---------------- */}
          {page === "Coupons & Offers" && (
            <CouponsOffersModule
              restaurant={restaurant}
              slug={slug}
              symbol={symbol}
              onRestaurantUpdated={onRestaurantUpdated}
              notify={notify}
            />
          )}

          {/* ---------------- INVENTORY ---------------- */}
          {page === "Inventory" && (
            <InventoryModule
              slug={slug}
              symbol={symbol}
              inventoryData={inventoryData}
              menu={menu}
              onRefresh={loadAll}
              notify={notify}
            />
          )}

          {/* ---------------- STAFF & AUDIT ---------------- */}
          {page === "Staff & Audit" && (
            <StaffHrSuite
              restaurant={restaurant}
              slug={slug}
              symbol={symbol}
              staffList={staffList}
              auditLogs={auditLogs}
              branches={branches}
              actorRole={role}
              onRefresh={loadAll}
              notify={notify}
            />
          )}

          {/* ---------------- LEDGER & P&L ---------------- */}
          {page === "Ledger & P&L" && (
            <LedgerPnLModule
              restaurant={restaurant}
              slug={slug}
              symbol={symbol}
              tables={tables}
              notify={notify}
            />
          )}

          {/* ---------------- CRM, RESERVATIONS, AI & MULTI-BRANCH ---------------- */}
          {page === "CRM & AI" && (
            <CrmReservationsAiModule
              slug={slug}
              symbol={symbol}
              customers={customers}
              reservations={reservations}
              feedback={feedback}
              aiInsights={aiInsights}
              branches={branches}
              platform={platform}
              actorRole={role}
              onRefresh={loadAll}
              notify={notify}
            />
          )}

          {/* ---------------- REPORTS ---------------- */}
          {page === "Reports" && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Enterprise Revenue &amp; Margin Analytics</h3>
                  <p>Real-time performance across dine-in, takeaway, wastage &amp; feedback</p>
                </div>
                <button type="button" className="btn secondary" onClick={exportCsv}>
                  <Download size={15} /> Export CSV
                </button>
              </div>
              {reports ? (
                <>
                  <div className="stats-grid report-stats">
                    {[
                      ["Gross Sales", money(reports.gross_sales, symbol)],
                      ["Net Profit", `${money(reports.net_profit, symbol)} (${reports.profit_margin_pct}%)`],
                      ["Inventory Value", money(reports.inventory_valuation, symbol)],
                      ["Guest Rating", `${reports.avg_rating || "—"} ★ (${reports.feedback_count})`],
                    ].map(([a, b]) => (
                      <div className="stat-card" key={a}>
                        <div className="stat-top">{a}</div>
                        <strong>{b}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="dashboard-grid">
                    <div className="subpanel">
                      <h4>Settlement Channels</h4>
                      {Object.entries(reports.payment_split || {}).map(([method, amt]) => {
                        const pct = reports.gross_sales ? Math.round((amt / reports.gross_sales) * 100) : 0;
                        return (
                          <div className="split-row" key={method}>
                            <div className="split-label"><span>{method}</span><b>{money(amt, symbol)} ({pct}%)</b></div>
                            <div className="split-track"><div className="split-fill" style={{ width: `${pct}%` }} /></div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="subpanel">
                      <h4>Sales by Category</h4>
                      {(reports.sales_by_category || []).map((c) => (
                        <div className="activity-row" key={c.category}>
                          <div className="activity-info"><b>{c.category}</b></div>
                          <div className="activity-amount"><b>{money(c.revenue, symbol)}</b></div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="empty">Loading analytics...</div>
              )}
            </section>
          )}

          {/* ---------------- EXPENSES & DAILY GOODS INWARD ---------------- */}
          {page === "Expenses" && (() => {
            const todayStr = new Date().toISOString().slice(0, 10);
            const curMonth = expenseMonthFilter || todayStr.slice(0, 7);
            const curYear = curMonth.slice(0, 4);
            const expDateOf = (e) => (e.expense_date || (e.created_at ? String(e.created_at).slice(0, 10) : todayStr));
            const todayTotal = expenses.filter((e) => expDateOf(e) === todayStr).reduce((s, e) => s + Number(e.amount || 0), 0);
            const monthTotal = expenses.filter((e) => expDateOf(e).startsWith(curMonth)).reduce((s, e) => s + Number(e.amount || 0), 0);
            const yearTotal = expenses.filter((e) => expDateOf(e).startsWith(curYear)).reduce((s, e) => s + Number(e.amount || 0), 0);
            const pendingCredit = expenses.filter((e) => (e.payment_status || "PAID") === "PENDING").reduce((s, e) => s + Number(e.amount || 0), 0);
            const visibleExpenses = expenses.filter((e) => {
              const ed = expDateOf(e);
              if (expensePeriodFilter === "day" && ed !== todayStr) return false;
              if (expensePeriodFilter === "month" && !ed.startsWith(curMonth)) return false;
              if (expensePeriodFilter === "year" && !ed.startsWith(curYear)) return false;
              if (expenseSearch.trim()) {
                const hay = `${e.title} ${e.item_name || ""} ${e.category} ${e.supplier_name || ""} ${e.invoice_number || ""}`.toLowerCase();
                if (!hay.includes(expenseSearch.trim().toLowerCase())) return false;
              }
              return true;
            });
            const visibleSum = visibleExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
            return (
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <span className="eyebrow">DAILY GOODS INWARD &amp; EXPENDITURE LEDGER</span>
                    <h3>Daily Supplies, Purchases &amp; Operating Expenses</h3>
                    <p>Record daily kitchen supplies, utilities, rent &amp; vendor invoices with 30-day &amp; yearly tracking</p>
                  </div>
                  <div className="head-buttons">
                    <button type="button" className="btn secondary" onClick={() => setShowExpenseReceipt(true)}>
                      <Printer size={14} /> Expense Receipt
                    </button>
                    <button type="button" className="btn primary" onClick={() => setModal("expense")}>
                      <Plus size={15} /> Log Daily Supply / Expense
                    </button>
                  </div>
                </div>

                <div className="stats-grid" style={{ marginBottom: 14 }}>
                  <div className="stat-card"><span>Today&apos;s Spend</span><strong>{money(todayTotal, symbol)}</strong></div>
                  <div className="stat-card"><span>Month ({curMonth}) 1–31</span><strong>{money(monthTotal, symbol)}</strong></div>
                  <div className="stat-card"><span>Year ({curYear}) Total</span><strong>{money(yearTotal, symbol)}</strong></div>
                  <div className="stat-card"><span>Pending Vendor Credit</span><strong style={{ color: pendingCredit > 0 ? "var(--error)" : "var(--success)" }}>{money(pendingCredit, symbol)}</strong></div>
                </div>

                <div className="owner-filter-bar" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
                  <div className="dietary-pills">
                    {[
                      ["day", "Today"],
                      ["month", "Monthly (1–31)"],
                      ["year", "Yearly"],
                      ["all", "All History (1+ yr)"],
                    ].map(([k, lbl]) => (
                      <button key={k} type="button" className={`filter-pill ${expensePeriodFilter === k ? "active" : ""}`} onClick={() => setExpensePeriodFilter(k)}>
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <input type="month" value={expenseMonthFilter} onChange={(e) => setExpenseMonthFilter(e.target.value)} />
                  <div className="search" style={{ flex: "1 1 200px", margin: 0 }}>
                    <Search size={14} />
                    <input placeholder="Filter item, supplier, category, invoice..." value={expenseSearch} onChange={(e) => setExpenseSearch(e.target.value)} />
                  </div>
                </div>

                {visibleExpenses.map((e) => (
                  <div className="activity-row" key={e.id}>
                    <div className="order-icon"><Wallet size={15} /></div>
                    <div className="activity-info">
                      <b>
                        {e.item_name || e.title} {e.quantity ? `(${e.quantity} ${e.unit || "pcs"})` : ""}{" "}
                        <span className="source-tag">{e.category}</span>{" "}
                        {e.payment_status === "PENDING" && <span className="source-tag" style={{ color: "var(--error)" }}>CREDIT PENDING</span>}
                      </b>
                      <small>
                        {expDateOf(e)} · {e.supplier_name || "Local Market"} {e.invoice_number ? `· Inv #${e.invoice_number}` : ""} · {e.payment_method || "Cash"} {e.recorded_by ? `· by ${e.recorded_by}` : ""}
                      </small>
                    </div>
                    <div className="activity-amount" style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <b>{money(e.amount, symbol)}</b>
                      {e.payment_status === "PENDING" && ["SUPER_ADMIN", "OWNER", "MANAGER", "CASHIER"].includes(role) && (
                        <button
                          type="button"
                          className="btn secondary compact"
                          onClick={async () => {
                            await api.markExpensePaid(slug, e.id);
                            notify("Vendor bill marked paid");
                            loadAll();
                          }}
                        >
                          Mark Paid
                        </button>
                      )}
                      {["SUPER_ADMIN", "OWNER", "MANAGER"].includes(role) && (
                        <button
                          type="button"
                          className="mini-icon-btn danger"
                          onClick={async () => {
                            await api.deleteExpense(slug, e.id);
                            loadAll();
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {!visibleExpenses.length && <div className="empty">No expenses match this filter.</div>}

                {showExpenseReceipt && (
                  <div className="overlay center-modal" onClick={() => setShowExpenseReceipt(false)}>
                    <div className="modal receipt-modal wide-modal printable-statement" onClick={(ev) => ev.stopPropagation()}>
                      <div className="drawer-head">
                        <div><span className="eyebrow">EXPENDITURE STATEMENT RECEIPT</span><h2>{restaurant.name}</h2></div>
                        <button type="button" className="icon-btn" onClick={() => setShowExpenseReceipt(false)}><X /></button>
                      </div>
                      <div className="receipt-paper" id={`expense-statement-${curMonth}`}>
                        <div className="receipt-header">
                          <h3>{restaurant.name}</h3>
                          <small>Expenditure Voucher · {expensePeriodFilter.toUpperCase()} ({curMonth})</small>
                        </div>
                        <div className="receipt-lines">
                          {visibleExpenses.map((e) => (
                            <div key={e.id}>
                              <span>{expDateOf(e)} · {e.item_name || e.title} ({e.quantity || 1} {e.unit || "pcs"})</span>
                              <b>{money(e.amount, symbol)}</b>
                            </div>
                          ))}
                        </div>
                        <div className="receipt-totals">
                          <div><span>Entries</span><b>{visibleExpenses.length}</b></div>
                          <div className="grand"><span>Total Expenditure</span><b>{money(visibleSum, symbol)}</b></div>
                        </div>
                      </div>
                      <div className="receipt-action-grid">
                        <button type="button" className="btn secondary" onClick={() => window.print()}><Printer size={14} /> Print</button>
                        <button type="button" className="btn secondary" onClick={async () => {
                          try {
                            await viewReceiptPdf(`expense-statement-${curMonth}`, `Expense-Statement-${curMonth}.pdf`);
                          } catch (ex) {
                            notify(ex.message);
                          }
                        }}><FileText size={14} /> View PDF</button>
                        <button type="button" className="btn primary" onClick={async () => {
                          try {
                            await downloadReceiptPdf(`expense-statement-${curMonth}`, `Expense-Statement-${curMonth}.pdf`);
                          } catch (ex) {
                            notify(ex.message);
                          }
                        }}><Download size={14} /> Save PDF</button>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            );
          })()}

          {/* ---------------- DAILY CLOSING ---------------- */}
          {page === "Daily closing" && (
            <div className="dashboard-grid">
              <section className="panel">
                <div className="panel-head">
                  <div><h3>Cash Drawer Reconciliation</h3><p>Shift-end expected vs physical cash count</p></div>
                </div>
                <form
                  className="closing-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const res = await api.closeDay(slug, {
                        opening_cash: Number(closingForm.opening_cash || 0),
                        actual_cash: Number(closingForm.actual_cash),
                      });
                      notify(`Day closed. Variance: ${money(res.difference, symbol)}`);
                      setClosingForm({ opening_cash: "0", actual_cash: "" });
                      loadAll();
                    } catch (ex) {
                      notify(ex.message);
                    }
                  }}
                >
                  <label>Opening cash ({symbol})<input type="number" min="0" step="0.01" value={closingForm.opening_cash} onChange={(e) => setClosingForm({ ...closingForm, opening_cash: e.target.value })} /></label>
                  <label>Actual cash counted ({symbol})<input required type="number" min="0" step="0.01" value={closingForm.actual_cash} onChange={(e) => setClosingForm({ ...closingForm, actual_cash: e.target.value })} /></label>
                  <button type="submit" className="btn primary">Close Business Day</button>
                </form>
              </section>
              <section className="panel">
                <div className="panel-head"><div><h3>Closing History</h3></div></div>
                {closings.map((c) => (
                  <div className="activity-row" key={c.id}>
                    <div className="activity-info">
                      <b>{c.business_date}</b>
                      <small>Expected {money(c.expected_cash, symbol)} · Counted {money(c.actual_cash, symbol)}</small>
                    </div>
                    <b className={c.difference === 0 ? "paid" : "unpaid"}>Variance {money(c.difference, symbol)}</b>
                  </div>
                ))}
              </section>
            </div>
          )}

          {/* ---------------- SETTINGS & ACCOUNT SECURITY ---------------- */}
          {page === "Settings" && (
            <div className="dashboard-grid">
              {["SUPER_ADMIN", "OWNER", "MANAGER"].includes(role) && (
                <section className="panel">
                  <div className="panel-head">
                    <div><h3>Venue Configuration &amp; Policies</h3></div>
                  </div>
                  <form
                    className="reg-form-grid"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const updated = await api.updateSettings(slug, {
                        name: settingsForm.name,
                        cuisine_type: settingsForm.cuisine_type,
                        tagline: settingsForm.tagline,
                        gst_rate: Number(settingsForm.gst_rate),
                        service_charge_rate: Number(settingsForm.service_charge_rate || 0),
                        currency_symbol: settingsForm.currency_symbol,
                        address: settingsForm.address,
                      });
                      onRestaurantUpdated(updated);
                      notify("Venue settings saved");
                    }}
                  >
                    <label>Restaurant Name<input required value={settingsForm.name || ""} onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })} /></label>
                    <label>Cuisine Type<input value={settingsForm.cuisine_type || ""} onChange={(e) => setSettingsForm({ ...settingsForm, cuisine_type: e.target.value })} /></label>
                    <label>GST Rate (%)<input type="number" step="0.5" value={settingsForm.gst_rate ?? 5} onChange={(e) => setSettingsForm({ ...settingsForm, gst_rate: e.target.value })} /></label>
                    <label>Service Charge (%)<input type="number" step="0.5" value={settingsForm.service_charge_rate ?? 0} onChange={(e) => setSettingsForm({ ...settingsForm, service_charge_rate: e.target.value })} /></label>
                    <label>Currency<select value={settingsForm.currency_symbol || "₹"} onChange={(e) => setSettingsForm({ ...settingsForm, currency_symbol: e.target.value })}><option value="₹">₹ INR</option><option value="$">$ USD</option><option value="€">€ EUR</option><option value="£">£ GBP</option><option value="AED ">AED</option></select></label>
                    <label className="full-span">Address<input value={settingsForm.address || ""} onChange={(e) => setSettingsForm({ ...settingsForm, address: e.target.value })} /></label>
                    <div className="full-span qr-url-box" style={{ margin: 0 }}>
                      <input readOnly value={`${window.location.origin}/?mode=customer&restaurant=${slug}&table=Takeaway`} />
                      <button
                        type="button"
                        className="btn secondary compact"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${window.location.origin}/?mode=customer&restaurant=${slug}&table=Takeaway`);
                          notify("Shareable takeaway/menu link copied");
                        }}
                      >
                        <Copy size={13} /> Copy Storefront Link
                      </button>
                    </div>
                    <button type="submit" className="btn primary full-span">Save Venue Settings</button>
                  </form>
                </section>
              )}

              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h3>Account Security ({role})</h3>
                    <p>Signed in as {actor?.email}</p>
                  </div>
                </div>
                <form
                  className="closing-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (pwForm.new_password !== pwForm.confirm_password) {
                      notify("Passwords do not match");
                      return;
                    }
                    try {
                      await api.changePassword({ current_password: pwForm.current_password, new_password: pwForm.new_password });
                      setPwForm({ current_password: "", new_password: "", confirm_password: "" });
                      notify("Password updated");
                    } catch (ex) {
                      notify(ex.message);
                    }
                  }}
                >
                  <label>Current Password<input type="password" required value={pwForm.current_password} onChange={(e) => setPwForm({ ...pwForm, current_password: e.target.value })} /></label>
                  <label>New Password<input type="password" required minLength={6} value={pwForm.new_password} onChange={(e) => setPwForm({ ...pwForm, new_password: e.target.value })} /></label>
                  <label>Confirm Password<input type="password" required value={pwForm.confirm_password} onChange={(e) => setPwForm({ ...pwForm, confirm_password: e.target.value })} /></label>
                  <button type="submit" className="btn secondary">Update Password</button>
                </form>
                {onSignOut && (
                  <div style={{ marginTop: 18 }}>
                    <button type="button" className="btn secondary full" onClick={onSignOut}>
                      <LogOut size={15} /> Sign Out
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </main>

      {/* POS DRAWER */}
      {showOrder && (
        <div className="overlay" onClick={() => setShowOrder(false)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">POINT OF SALE</span><h2>Create Order</h2></div>
              <button type="button" className="icon-btn" onClick={() => setShowOrder(false)}><X /></button>
            </div>
            <div className="pos-top-fields">
              <label className="field-label">
                Table / Type
                <select value={posTable} onChange={(e) => setPosTable(e.target.value)}>
                  <option>Takeaway</option>
                  {tables.map((t) => <option key={t.id}>{t.label}</option>)}
                </select>
              </label>
              <label className="field-label">Guest Name<input value={posCustomer} onChange={(e) => setPosCustomer(e.target.value)} /></label>
            </div>
            <div className="pos-menu">
              <div className="search"><Search size={15} /><input placeholder="Find a dish..." value={posSearch} onChange={(e) => setPosSearch(e.target.value)} /></div>
              {menu.filter((x) => x.available && x.name.toLowerCase().includes(posSearch.toLowerCase())).map((m) => (
                <button type="button" className="pos-item" key={m.id} onClick={() => addCart(m)}>
                  <span><b>{m.name}</b><small>{m.category}</small></span>
                  <strong>{money(m.price, symbol)}</strong>
                  <Plus size={15} />
                </button>
              ))}
            </div>
            <div className="cart">
              {cart.map((x) => (
                <div className="cart-line" key={x.id}>
                  <span>{x.name} × {x.qty}</span>
                  <b>{money(x.price * x.qty, symbol)}</b>
                  <button type="button" onClick={() => setCart(cart.filter((y) => y.id !== x.id))}>×</button>
                </div>
              ))}
              <input className="pos-notes-input" placeholder="Kitchen notes..." value={posNotes} onChange={(e) => setPosNotes(e.target.value)} />
              <div className="cart-totals">
                <div><span>Subtotal</span><b>{money(subtotal, symbol)}</b></div>
                <div><span>GST ({gstRate}%)</span><b>{money(tax, symbol)}</b></div>
                <div className="grand"><span>Total</span><b>{money(total, symbol)}</b></div>
              </div>
              <button type="button" className="btn primary full" disabled={!cart.length} onClick={placePosOrder}>
                Place order · {money(total, symbol)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT MODAL */}
      {modal && (
        <div className="overlay center-modal" onClick={() => setModal("")}>
          <div className="modal wide-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <h2>{modal === "menu" ? (editingDishId ? "Edit Dish" : "Add Culinary Dish") : modal === "expense" ? "Record Expense" : "Add Dining Table"}</h2>
              <button type="button" className="icon-btn" onClick={() => setModal("")}><X /></button>
            </div>
            {modal === "menu" && (
              <form onSubmit={saveDish} className="reg-form-grid">
                <label>Dish Name *<input required value={dishForm.name} onChange={(e) => setDishForm({ ...dishForm, name: e.target.value })} /></label>
                <label>Category<input value={dishForm.category} onChange={(e) => setDishForm({ ...dishForm, category: e.target.value })} /></label>
                <label className="full-span">Description<input value={dishForm.description} onChange={(e) => setDishForm({ ...dishForm, description: e.target.value })} /></label>
                <label>Ingredients<input value={dishForm.ingredients} onChange={(e) => setDishForm({ ...dishForm, ingredients: e.target.value })} /></label>
                <label>Allergens<input value={dishForm.allergens} onChange={(e) => setDishForm({ ...dishForm, allergens: e.target.value })} /></label>
                <label>Price ({symbol}) *<input required type="number" min="1" value={dishForm.price} onChange={(e) => setDishForm({ ...dishForm, price: e.target.value })} /></label>
                <label>Kitchen Station<select value={dishForm.kitchen_station} onChange={(e) => setDishForm({ ...dishForm, kitchen_station: e.target.value })}><option>Main Course</option><option>Grill</option><option>Fry</option><option>Bakery</option><option>Drinks</option><option>Dessert</option></select></label>
                <label>Dietary<select value={dishForm.dietary} onChange={(e) => setDishForm({ ...dishForm, dietary: e.target.value })}><option>Veg</option><option>Non-Veg</option><option>Vegan</option><option>Egg</option></select></label>
                <label>Stock Qty<input type="number" value={dishForm.stock_qty} onChange={(e) => setDishForm({ ...dishForm, stock_qty: e.target.value })} /></label>
                <label className="full-span">
                  Photo URL
                  <input
                    type="text"
                    placeholder="Paste a direct image link (https://...)"
                    value={dishForm.image.startsWith("data:image/") ? "" : dishForm.image}
                    onChange={(e) => {
                      setDishForm({ ...dishForm, image: e.target.value });
                      setDishImageError(false);
                    }}
                  />
                  <small>Public image links are supported. Google Drive share links are converted automatically.</small>
                </label>
                <label className="full-span">
                  Or upload a photo from your device
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingDishPhoto}
                    onChange={async (e) => {
                      const input = e.currentTarget;
                      const file = input.files?.[0];
                      input.value = "";
                      if (!file) return;
                      setUploadingDishPhoto(true);
                      try {
                        const image = await optimizeDishPhoto(file);
                        setDishForm((current) => ({ ...current, image }));
                        setDishImageError(false);
                        notify("Photo uploaded and optimized");
                      } catch (ex) {
                        notify(ex.message);
                      } finally {
                        setUploadingDishPhoto(false);
                      }
                    }}
                  />
                  <small>{uploadingDishPhoto ? "Optimizing photo..." : "Image is resized and stored with this dish. Maximum original size: 12 MB."}</small>
                </label>
                {dishForm.image && (
                  <>
                    <div className="full-span dish-image-preview">
                      {dishImageError ? (
                        <p role="alert">This image link could not be loaded. Use a public direct image URL or upload the photo from your device.</p>
                      ) : (
                        <img
                          src={normalizeDishImageSource(dishForm.image)}
                          alt={`${dishForm.name || "Dish"} preview`}
                          referrerPolicy="no-referrer"
                          onError={() => setDishImageError(true)}
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn secondary compact full-span"
                      onClick={() => {
                        setDishForm({ ...dishForm, image: "" });
                        setDishImageError(false);
                      }}
                    >
                      Remove photo
                    </button>
                  </>
                )}
                <div className="full-span photo-presets">
                  {QUICK_PHOTOS.map(([label, url]) => (
                    <button type="button" key={label} className="filter-pill" onClick={() => { setDishForm({ ...dishForm, image: url }); setDishImageError(false); }}>{label}</button>
                  ))}
                </div>
                <button type="submit" className="btn primary full full-span" disabled={uploadingDishPhoto}>
                  {uploadingDishPhoto ? "Preparing photo..." : editingDishId ? "Update Dish" : "Save Dish"}
                </button>
              </form>
            )}
            {modal === "expense" && (
              <form
                className="reg-form-grid"
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.addExpense(slug, {
                      title: expenseForm.title.trim(),
                      item_name: (expenseForm.item_name || expenseForm.title).trim(),
                      category: expenseForm.category,
                      quantity: Number(expenseForm.quantity || 1),
                      unit: expenseForm.unit || "pcs",
                      supplier_name: expenseForm.supplier_name.trim(),
                      invoice_number: expenseForm.invoice_number.trim(),
                      payment_method: expenseForm.payment_method,
                      payment_status: expenseForm.payment_status,
                      expense_date: expenseForm.expense_date || new Date().toISOString().slice(0, 10),
                      inventory_item_id: expenseForm.inventory_item_id ? Number(expenseForm.inventory_item_id) : null,
                      notes: expenseForm.notes.trim(),
                      amount: Number(expenseForm.amount),
                    });
                    setExpenseForm({
                      title: "",
                      item_name: "",
                      category: "Vegetables & Fruits",
                      quantity: "1",
                      unit: "kg",
                      supplier_name: "",
                      invoice_number: "",
                      payment_method: "Cash",
                      payment_status: "PAID",
                      expense_date: new Date().toISOString().slice(0, 10),
                      inventory_item_id: "",
                      notes: "",
                      amount: "",
                    });
                    setModal("");
                    notify("Daily supply / expense logged");
                    loadAll();
                  } catch (ex) {
                    notify(ex.message);
                  }
                }}
              >
                <label>Item / Supply / Expense Name *<input required placeholder="e.g., Fresh Tomatoes & Onions" value={expenseForm.title} onChange={(e) => setExpenseForm({ ...expenseForm, title: e.target.value })} /></label>
                <label>Date *<input type="date" required value={expenseForm.expense_date} onChange={(e) => setExpenseForm({ ...expenseForm, expense_date: e.target.value })} /></label>
                <label>Category<select value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}>
                  <option>Vegetables &amp; Fruits</option>
                  <option>Dairy &amp; Pantry</option>
                  <option>Meat &amp; Seafood</option>
                  <option>Beverages &amp; Bar</option>
                  <option>Gas / Fuel / Cylinder</option>
                  <option>Electricity &amp; Water</option>
                  <option>Rent &amp; Maintenance</option>
                  <option>Packaging &amp; Disposables</option>
                  <option>Cleaning Supplies</option>
                  <option>Marketing &amp; Equipment</option>
                  <option>General</option>
                </select></label>
                <label>Quantity &amp; Unit
                  <div style={{ display: "flex", gap: 6 }}>
                    <input type="number" step="0.01" min="0.01" value={expenseForm.quantity} onChange={(e) => setExpenseForm({ ...expenseForm, quantity: e.target.value })} />
                    <select style={{ width: 88 }} value={expenseForm.unit} onChange={(e) => setExpenseForm({ ...expenseForm, unit: e.target.value })}>
                      <option>kg</option><option>L</option><option>pcs</option><option>box</option><option>cylinder</option><option>bill</option>
                    </select>
                  </div>
                </label>
                <label>Supplier / Market Name<input placeholder="e.g., Sabzi Mandi / Metro" value={expenseForm.supplier_name} onChange={(e) => setExpenseForm({ ...expenseForm, supplier_name: e.target.value })} /></label>
                <label>Bill / Invoice No.<input placeholder="Optional Inv #" value={expenseForm.invoice_number} onChange={(e) => setExpenseForm({ ...expenseForm, invoice_number: e.target.value })} /></label>
                <label>Payment Mode<select value={expenseForm.payment_method} onChange={(e) => setExpenseForm({ ...expenseForm, payment_method: e.target.value })}>
                  <option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>Card</option><option>Credit</option>
                </select></label>
                <label>Payment Status<select value={expenseForm.payment_status} onChange={(e) => setExpenseForm({ ...expenseForm, payment_status: e.target.value })}>
                  <option value="PAID">Paid</option><option value="PENDING">Credit Pending</option>
                </select></label>
                <label>Total Amount ({symbol}) *<input required type="number" min="1" step="0.01" value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} /></label>
                <label>Auto-Restock Inventory Item (Optional)<select value={expenseForm.inventory_item_id} onChange={(e) => setExpenseForm({ ...expenseForm, inventory_item_id: e.target.value })}>
                  <option value="">None (Expense ledger only)</option>
                  {(inventoryData?.items || []).map((inv) => <option key={inv.id} value={inv.id}>{inv.name} (+qty in {inv.unit})</option>)}
                </select></label>
                <label className="full-span">Notes<input placeholder="Optional details" value={expenseForm.notes} onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })} /></label>
                <button type="submit" className="btn primary full full-span">Save Daily Supply &amp; Expense</button>
              </form>
            )}
            {modal === "table" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api.addTable(slug, { ...tableForm, seats: Number(tableForm.seats || 4) });
                  setTableForm({ label: "", seats: "4", zone: "Main Dining", table_type: "Standard" });
                  setModal("");
                  loadAll();
                }}
              >
                <label>Table Label *<input required value={tableForm.label} onChange={(e) => setTableForm({ ...tableForm, label: e.target.value })} /></label>
                <label>Seats<input type="number" min="1" max="30" value={tableForm.seats} onChange={(e) => setTableForm({ ...tableForm, seats: e.target.value })} /></label>
                <label>Zone<input value={tableForm.zone} onChange={(e) => setTableForm({ ...tableForm, zone: e.target.value })} /></label>
                <button type="submit" className="btn primary full">Create Table &amp; Secure QR</button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TABLE QR STANDEE MODAL (with Regenerate & Disable QR) */}
      {qrTable && (
        <div className="overlay center-modal" onClick={() => setQrTable(null)}>
          <div className="modal qr-standee-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">SECURE TABLE QR</span><h2>{restaurant.name} · {qrTable.label}</h2></div>
              <button type="button" className="icon-btn" onClick={() => setQrTable(null)}><X /></button>
            </div>
            <div className="qr-standee-card">
              <div className="standee-brand"><b>{restaurant.name}</b></div>
              <div className="qr-frame"><QrCodeSvg value={tableQrUrl(qrTable)} size={190} fg="#171411" bg="#F6F0E8" /></div>
              <div className="standee-table-badge">TABLE {qrTable.label} · {qrTable.qr_enabled ? "ACTIVE" : "DISABLED"}</div>
              <p>Secure tokenized table identity — scan to order directly to kitchen &amp; enjoy our lounge arcade.</p>
            </div>
            <div className="qr-url-box">
              <input readOnly value={tableQrUrl(qrTable)} />
              <button type="button" className="btn secondary compact" onClick={() => { navigator.clipboard?.writeText(tableQrUrl(qrTable)); notify("QR URL copied"); }}>
                <Copy size={13} /> Copy
              </button>
            </div>
            <div className="qr-modal-actions">
              <button type="button" className="btn secondary" onClick={() => downloadQrPng(tableQrUrl(qrTable), `${slug}-${qrTable.label}-qr.png`, "#171411")}>
                <Download size={14} /> PNG
              </button>
              {["SUPER_ADMIN", "OWNER", "MANAGER"].includes(role) && (
                <>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={async () => {
                      const updated = await api.regenerateQr(slug, qrTable.id);
                      setQrTable(updated);
                      notify("QR token regenerated");
                      loadAll();
                    }}
                  >
                    <RefreshCw size={14} /> Rotate QR
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={async () => {
                      const updated = await api.toggleQr(slug, qrTable.id);
                      setQrTable(updated);
                      notify(updated.qr_enabled ? "QR Enabled" : "QR Disabled");
                      loadAll();
                    }}
                  >
                    {qrTable.qr_enabled ? "Disable QR" : "Enable QR"}
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  const t = qrTable;
                  setQrTable(null);
                  onOpenCustomerQR(slug, t.label, t.qr_token);
                }}
              >
                <ExternalLink size={14} /> Open Guest QR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SPLIT / PARTIAL PAYMENT MODAL */}
      {splitOrder && (
        <div className="overlay center-modal" onClick={() => setSplitOrder(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">SPLIT / PARTIAL BILLING</span><h2>{splitOrder.order_number}</h2></div>
              <button type="button" className="icon-btn" onClick={() => setSplitOrder(null)}><X /></button>
            </div>
            <p style={{ fontSize: 12, color: "#B9AA9B" }}>
              Total: {money(splitOrder.total, symbol)} · Remaining: {money(splitOrder.total - (splitOrder.paid_amount || 0), symbol)}
            </p>
            <label>Amount ({symbol})<input type="number" step="0.01" value={splitAmount} onChange={(e) => setSplitAmount(e.target.value)} /></label>
            <label>Method<select value={splitMethod} onChange={(e) => setSplitMethod(e.target.value)}><option>UPI</option><option>Cash</option><option>Card</option><option>Online</option></select></label>
            <button
              type="button"
              className="btn primary full"
              onClick={async () => {
                await payOrder(splitOrder, splitMethod, Number(splitAmount));
                setSplitOrder(null);
              }}
            >
              Settle Partial Payment
            </button>
          </div>
        </div>
      )}

      {/* ORDER AUDIT TRAIL MODAL */}
      {auditOrder && (
        <div className="overlay center-modal" onClick={() => setAuditOrder(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">ORDER AUDIT TRAIL</span><h2>{auditOrder.order_number}</h2></div>
              <button type="button" className="icon-btn" onClick={() => setAuditOrder(null)}><X /></button>
            </div>
            {JSON.parse(auditOrder.audit_json || "[]").map((ev, idx) => (
              <div className="activity-row" key={idx}>
                <div className="activity-info">
                  <b>{ev.event}</b>
                  <small>{ev.actor} ({ev.role})</small>
                </div>
                <small style={{ color: "#B9AA9B" }}>{ev.at}</small>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* GST RECEIPT MODAL */}
      {receiptOrder && (
        <div className="overlay center-modal" onClick={() => setReceiptOrder(null)}>
          <div className="modal receipt-modal printable-tax-invoice" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head"><h2>Tax Invoice</h2><button type="button" className="icon-btn" onClick={() => setReceiptOrder(null)}><X /></button></div>
            <div className="receipt-paper" id={`tax-invoice-${receiptOrder.order_number}`}>
              <div className="receipt-header">
                <h3>{restaurant.name}</h3>
                <small>{restaurant.address || "Restaurant Address"}</small>
                <small>Tax Invoice · {receiptOrder.order_number}</small>
                <small>Issued: {receiptOrder.created_at ? new Date(receiptOrder.created_at).toLocaleString() : "-"}</small>
              </div>
              <div className="receipt-meta">
                <span><b>Table:</b> {receiptOrder.table_label || "-"}</span>
                <span><b>Customer:</b> {receiptOrder.customer || "Walk-in"}</span>
                <span><b>Type:</b> {receiptOrder.source || receiptOrder.order_type || "Dine-In"}</span>
              </div>
              <div className="receipt-lines">
                <div><b>Item</b><b>Qty · Amount</b></div>
              </div>
              <div className="receipt-lines">
                {(() => {
                  let items = [];
                  try {
                    items = JSON.parse(receiptOrder.items_json || "[]");
                  } catch {
                    items = [];
                  }
                  if (!items.length) return <div><span>No item details available</span><b>{money(0, symbol)}</b></div>;
                  return items.map((x, i) => (
                    <div key={i}><span>{x.quantity || 1} × {x.name || "Item"}</span><b>{x.quantity || 1} · {money(x.line_total ?? ((x.price || 0) * (x.quantity || 1)), symbol)}</b></div>
                  ));
                })()}
              </div>
              <div className="receipt-totals">
                <div><span>Subtotal</span><b>{money(receiptOrder.subtotal, symbol)}</b></div>
                {Number(receiptOrder.discount || 0) > 0 && <div><span>Discount</span><b>-{money(receiptOrder.discount, symbol)}</b></div>}
                <div><span>GST ({gstRate}%)</span><b>{money(receiptOrder.tax, symbol)}</b></div>
                <div className="grand"><span>Total</span><b>{money(receiptOrder.total, symbol)}</b></div>
                <div><span>Payment Status</span><b>{receiptOrder.payment_status || "-"}</b></div>
                <div><span>Payment Method</span><b>{receiptOrder.payment_method || "-"}</b></div>
                {Number(receiptOrder.paid_amount || 0) > 0 && <div><span>Paid Amount</span><b>{money(receiptOrder.paid_amount, symbol)}</b></div>}
                {Number(receiptOrder.paid_amount || 0) > 0 && Number(receiptOrder.paid_amount || 0) < Number(receiptOrder.total || 0) && (
                  <div className="grand"><span>Balance Due</span><b>{money(Number(receiptOrder.total || 0) - Number(receiptOrder.paid_amount || 0), symbol)}</b></div>
                )}
              </div>
              <div className="receipt-footer">Thank you. Please visit again.</div>
            </div>
            <div className="receipt-action-grid">
              <button type="button" className="btn secondary" onClick={() => window.print()}><Printer size={15} /> Print</button>
              <button type="button" className="btn secondary" onClick={async () => {
                try {
                  await viewReceiptPdf(`tax-invoice-${receiptOrder.order_number}`, `Invoice-${receiptOrder.order_number}.pdf`);
                } catch (ex) {
                  notify(ex.message);
                }
              }}><FileText size={15} /> View PDF</button>
              <button type="button" className="btn primary" onClick={async () => {
                try {
                  await downloadReceiptPdf(`tax-invoice-${receiptOrder.order_number}`, `Invoice-${receiptOrder.order_number}.pdf`);
                } catch (ex) {
                  notify(ex.message);
                }
              }}><Download size={15} /> Save PDF</button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast"><CheckCircle2 size={17} /> {toast}</div>}
    </div>
  );
}

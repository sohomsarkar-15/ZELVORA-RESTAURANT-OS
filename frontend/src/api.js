const isDevProxy = Boolean(import.meta.env.DEV) && typeof window !== "undefined" && Boolean(window.location?.origin);
const defaultOrigin = isDevProxy
  ? window.location.origin
  : typeof window !== "undefined" && window.location?.hostname
    ? `${window.location.protocol}//${window.location.hostname}:8000`
    : "http://127.0.0.1:8000";
const RAW_ORIGIN = (import.meta.env.VITE_API_URL || defaultOrigin).replace(/\/+$/, "");
export const API_BASE = `${RAW_ORIGIN}/api`;
export const WS_BASE = `${RAW_ORIGIN.replace(/^http/i, "ws")}/ws`;
const TOKEN_KEY = "zaica_auth_token";

export const money = (n, symbol = "₹") =>
  `${symbol}${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage restriction
  }
}

export function connectRealtime(slug, onMessage) {
  if (!slug || typeof WebSocket === "undefined") return () => {};
  let closed = false;
  let ws;
  let retryTimer;

  const open = () => {
    if (closed) return;
    try {
      ws = new WebSocket(`${WS_BASE}/${encodeURIComponent(slug)}`);
      ws.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          onMessage && onMessage(parsed);
        } catch {
          // ignore malformed payload
        }
      };
      ws.onclose = () => {
        if (!closed) {
          retryTimer = setTimeout(open, 4000);
        }
      };
    } catch {
      retryTimer = setTimeout(open, 5000);
    }
  };
  open();
  return () => {
    closed = true;
    clearTimeout(retryTimer);
    try {
      ws && ws.close();
    } catch {
      // ignore
    }
  };
}

export async function request(path, opts = {}) {
  const token = getAuthToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(opts.headers || {}),
  };
  let res;
  try {
    res = await fetch(API_BASE + path, { ...opts, headers });
  } catch {
    throw new Error(
      `Cannot connect to backend (${API_BASE}). Make sure backend server is running or VITE_API_URL is set & redeployed.`
    );
  }
  const data = await res.json().catch(() => ({ detail: "Server connection error" }));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/login")) {
      setAuthToken("");
    }
    throw new Error(data.detail || "Request failed");
  }
  return data;
}

export const api = {
  health: () => request("/health"),
  listRestaurants: () => request("/restaurants"),
  getRestaurant: (slug) => request(`/restaurants/${slug}`),
  platformOverview: () => request("/admin/platform-overview"),

  // Super Admin / App Owner Governance
  adminActivityFeed: (filters = {}) => {
    const params = new URLSearchParams();
    Object.entries(filters || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        params.set(k, String(v).trim());
      }
    });
    const qs = params.toString();
    return request(`/admin/activity-feed${qs ? `?${qs}` : ""}`);
  },
  adminRestaurantDetails: (slug) => request(`/admin/restaurants/${encodeURIComponent(slug)}/details`),
  adminUpdateRestaurantStatus: (slug, body) =>
    request(`/admin/restaurants/${encodeURIComponent(slug)}/status`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  adminUpdateRestaurantPlan: (slug, body) =>
    request(`/admin/restaurants/${encodeURIComponent(slug)}/plan`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  adminForceLogout: (slug) =>
    request(`/admin/restaurants/${encodeURIComponent(slug)}/force-logout`, { method: "POST" }),
  adminResetOwnerPassword: (slug, body) =>
    request(`/admin/restaurants/${encodeURIComponent(slug)}/reset-owner-password`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  adminToggleStaff: (staffId, body) =>
    request(`/admin/staff/${staffId}/toggle`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  adminDeleteStaff: (staffId) =>
    request(`/admin/staff/${staffId}`, { method: "DELETE" }),
  adminDeleteRestaurant: (slug, body) =>
    request(`/admin/restaurants/${encodeURIComponent(slug)}`, {
      method: "DELETE",
      body: JSON.stringify(body),
    }),
  adminImpersonate: (slug) =>
    request(`/admin/restaurants/${encodeURIComponent(slug)}/impersonate`, { method: "POST" }),

  signup: async (body) => {
    const res = await request("/auth/signup", { method: "POST", body: JSON.stringify(body) });
    if (res.token) setAuthToken(res.token);
    return res;
  },
  login: async (body) => {
    const res = await request("/auth/login", { method: "POST", body: JSON.stringify(body) });
    if (res.token) setAuthToken(res.token);
    return res;
  },
  superAdminRecover: (body) =>
    request("/auth/super-admin/recover", { method: "POST", body: JSON.stringify(body) }),
  me: () => request("/auth/me"),
  changePassword: (body) =>
    request("/auth/change-password", { method: "POST", body: JSON.stringify(body) }),
  logout: () => setAuthToken(""),

  updateSettings: (slug, body) =>
    request(`/restaurants/${slug}/settings`, { method: "PUT", body: JSON.stringify(body) }),

  getBranches: (slug) => request(`/r/${slug}/branches`),
  addBranch: (slug, body) =>
    request(`/r/${slug}/branches`, { method: "POST", body: JSON.stringify(body) }),

  getStaff: (slug) => request(`/r/${slug}/staff`),
  addStaff: (slug, body) =>
    request(`/r/${slug}/staff`, { method: "POST", body: JSON.stringify(body) }),
  updateStaff: (slug, id, body) =>
    request(`/r/${slug}/staff/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  removeStaff: (slug, id, body) =>
    request(`/r/${slug}/staff/${id}`, { method: "DELETE", body: JSON.stringify(body) }),
  getAuditLogs: (slug) => request(`/r/${slug}/audit-logs`),

  getMenu: (slug) => request(`/r/${slug}/menu`),
  addMenu: (slug, body) =>
    request(`/r/${slug}/menu`, { method: "POST", body: JSON.stringify(body) }),
  updateMenu: (slug, id, body) =>
    request(`/r/${slug}/menu/${id}`, { method: "PUT", body: JSON.stringify(body) }),
  toggleMenu: (slug, id) =>
    request(`/r/${slug}/menu/${id}/toggle`, { method: "PATCH" }),
  reorderMenu: (slug, itemIds) =>
    request(`/r/${slug}/menu/reorder`, { method: "PATCH", body: JSON.stringify({ item_ids: itemIds }) }),
  deleteMenu: (slug, id) =>
    request(`/r/${slug}/menu/${id}`, { method: "DELETE" }),

  getFloors: (slug) => request(`/r/${slug}/floors`),
  addFloor: (slug, body) =>
    request(`/r/${slug}/floors`, { method: "POST", body: JSON.stringify(body) }),
  addSection: (slug, body) =>
    request(`/r/${slug}/sections`, { method: "POST", body: JSON.stringify(body) }),

  getTables: (slug) => request(`/r/${slug}/tables`),
  addTable: (slug, body) =>
    request(`/r/${slug}/tables`, { method: "POST", body: JSON.stringify(body) }),
  updateTableStatus: (slug, id, status) =>
    request(`/r/${slug}/tables/${id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  regenerateQr: (slug, id) =>
    request(`/r/${slug}/tables/${id}/qr/regenerate`, { method: "POST" }),
  toggleQr: (slug, id) =>
    request(`/r/${slug}/tables/${id}/qr/toggle`, { method: "PATCH" }),
  checkoutTable: (slug, id) =>
    request(`/r/${slug}/tables/${id}/checkout`, { method: "POST" }),
  deleteTable: (slug, id) =>
    request(`/r/${slug}/tables/${id}`, { method: "DELETE" }),

  openQrSession: (slug, body) =>
    request(`/r/${slug}/qr/open`, { method: "POST", body: JSON.stringify(body) }),
  requestSessionBill: (slug, sessionToken) =>
    request(`/r/${slug}/sessions/${encodeURIComponent(sessionToken)}/request-bill`, { method: "POST" }),

  getReservations: (slug) => request(`/r/${slug}/reservations`),
  createReservation: (slug, body) =>
    request(`/r/${slug}/reservations`, { method: "POST", body: JSON.stringify(body) }),
  updateReservation: (slug, id, status) =>
    request(`/r/${slug}/reservations/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),

  getOrders: (slug) => request(`/r/${slug}/orders`),
  trackOrder: (slug, orderNumber) =>
    request(`/r/${slug}/orders/track/${encodeURIComponent(orderNumber)}`),
  createOrder: (slug, body) =>
    request(`/r/${slug}/orders`, { method: "POST", body: JSON.stringify(body) }),
  modifyOrder: (slug, id, body) =>
    request(`/r/${slug}/orders/${id}/modify`, { method: "PATCH", body: JSON.stringify(body) }),
  updateOrderStatus: (slug, id, status, reason = "") =>
    request(`/r/${slug}/orders/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, reason }) }),
  updateOrderItemStatus: (slug, id, itemIndex, itemStatus) =>
    request(`/r/${slug}/orders/${id}/item-status`, {
      method: "PATCH",
      body: JSON.stringify({ item_index: itemIndex, item_status: itemStatus }),
    }),
  payOrder: (slug, id, body) =>
    request(`/r/${slug}/orders/${id}/pay`, {
      method: "POST",
      body: JSON.stringify(typeof body === "string" ? { method: body } : body),
    }),
  refundOrder: (slug, id, reason) =>
    request(`/r/${slug}/orders/${id}/refund`, { method: "POST", body: JSON.stringify({ status: "REFUNDED", reason }) }),
  verifyTakeawayHandover: (slug, orderNumber, otp) =>
    request(`/r/${slug}/takeaway/verify-handover?order_number=${encodeURIComponent(orderNumber)}&otp=${encodeURIComponent(otp)}`, {
      method: "POST",
    }),

  getInventory: (slug) => request(`/r/${slug}/inventory`),
  addInventoryItem: (slug, body) =>
    request(`/r/${slug}/inventory`, { method: "POST", body: JSON.stringify(body) }),
  adjustInventory: (slug, id, body) =>
    request(`/r/${slug}/inventory/${id}/adjust`, { method: "POST", body: JSON.stringify(body) }),
  linkRecipe: (slug, body) =>
    request(`/r/${slug}/recipes`, { method: "POST", body: JSON.stringify(body) }),
  addPurchase: (slug, body) =>
    request(`/r/${slug}/purchases`, { method: "POST", body: JSON.stringify(body) }),

  getAmenities: (slug) => request(`/r/${slug}/amenities`),
  createAmenity: (slug, body) =>
    request(`/r/${slug}/amenities`, { method: "POST", body: JSON.stringify(body) }),
  updateAmenity: (slug, id, body) =>
    request(`/r/${slug}/amenities/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  getCustomers: (slug) => request(`/r/${slug}/customers`),
  getFeedback: (slug) => request(`/r/${slug}/feedback`),
  submitFeedback: (slug, body) =>
    request(`/r/${slug}/feedback`, { method: "POST", body: JSON.stringify(body) }),

  getExpenses: (slug) => request(`/r/${slug}/expenses`),
  addExpense: (slug, body) =>
    request(`/r/${slug}/expenses`, { method: "POST", body: JSON.stringify(body) }),
  markExpensePaid: (slug, id) =>
    request(`/r/${slug}/expenses/${id}/pay`, { method: "PATCH" }),
  deleteExpense: (slug, id) =>
    request(`/r/${slug}/expenses/${id}`, { method: "DELETE" }),

  getLedgerSummary: (slug, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== "") qs.set(k, String(v));
    });
    return request(`/r/${slug}/ledger/summary?${qs.toString()}`);
  },
  getAttendance: (slug, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== "") qs.set(k, String(v));
    });
    return request(`/r/${slug}/attendance?${qs.toString()}`);
  },
  markAttendance: (slug, body) =>
    request(`/r/${slug}/attendance`, { method: "POST", body: JSON.stringify(body) }),
  getPayroll: (slug, params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && String(v).trim() !== "") qs.set(k, String(v));
    });
    return request(`/r/${slug}/payroll?${qs.toString()}`);
  },
  payPayroll: (slug, body) =>
    request(`/r/${slug}/payroll/pay`, { method: "POST", body: JSON.stringify(body) }),

  getDashboard: (slug) => request(`/r/${slug}/dashboard`),
  getReports: (slug) => request(`/r/${slug}/reports`),
  getAiInsights: (slug) => request(`/r/${slug}/ai-insights`),
  closeDay: (slug, body) =>
    request(`/r/${slug}/closing`, { method: "POST", body: JSON.stringify(body) }),
  getClosings: (slug) => request(`/r/${slug}/closing`),

  getLeaderboard: (slug) => request(`/r/${slug}/games/leaderboard`),
  submitScore: (slug, body) =>
    request(`/r/${slug}/games/score`, { method: "POST", body: JSON.stringify(body) }),

  getPublicCoupons: (slug) => request(`/r/${slug}/coupons/public`),
  validateCoupon: (slug, body) =>
    request(`/r/${slug}/coupons/validate`, { method: "POST", body: JSON.stringify(body) }),
  getCoupons: (slug) => request(`/r/${slug}/coupons`),
  createCoupon: (slug, body) =>
    request(`/r/${slug}/coupons`, { method: "POST", body: JSON.stringify(body) }),
  updateCoupon: (slug, id, body) =>
    request(`/r/${slug}/coupons/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCoupon: (slug, id) =>
    request(`/r/${slug}/coupons/${id}`, { method: "DELETE" }),
};

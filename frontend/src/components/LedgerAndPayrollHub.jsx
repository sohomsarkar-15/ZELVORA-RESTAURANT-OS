import React, { useEffect, useMemo, useState } from "react";
import {
  FileText,
  Printer,
  Download,
  Search,
  Calendar,
  TrendingUp,
  Wallet,
  Users,
  ShoppingBag,
  Bell,
  BadgeCheck,
  CreditCard,
  Clock,
  CheckCircle2,
  Shield,
  Plus,
  Pencil,
  Trash2,
  X,
  RefreshCw,
} from "lucide-react";
import { api, money } from "../api";
import { QrCodeSvg } from "../utils/qr";
import { downloadReceiptPdf, viewReceiptPdf } from "../utils/pdfReceipt";

const todayIso = () => new Date().toISOString().slice(0, 10);
const currentMonthIso = () => new Date().toISOString().slice(0, 7);
const currentYearStr = () => String(new Date().getFullYear());

export function LedgerPnLModule({ restaurant, slug, symbol = "₹", tables = [], notify }) {
  const [period, setPeriod] = useState("monthly");
  const [targetDate, setTargetDate] = useState(todayIso());
  const [month, setMonth] = useState(currentMonthIso());
  const [year, setYear] = useState(currentYearStr());
  const [tableFilter, setTableFilter] = useState("");
  const [search, setSearch] = useState("");
  const [viewTab, setViewTab] = useState("statement"); // statement, tables, orders, expenses
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  const loadLedger = async () => {
    setLoading(true);
    try {
      const res = await api.getLedgerSummary(slug, {
        period,
        date: period === "daily" ? targetDate : undefined,
        month: period === "monthly" ? month : undefined,
        year: period === "yearly" ? year : undefined,
        table: tableFilter || undefined,
        search: search.trim() || undefined,
      });
      setData(res);
    } catch (ex) {
      notify(ex.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLedger();
  }, [slug, period, targetDate, month, year, tableFilter]);

  const totals = data?.totals || {};
  const orders = data?.orders || [];
  const amenities = data?.amenities || [];
  const tableBreakdown = data?.table_breakdown || [];
  const timeline = data?.timeline || [];
  const expenses = data?.expenses || [];
  const staffPayments = data?.staff_payments || [];

  const exportStatementCsv = () => {
    if (!data) return;
    const rows = [
      ["Statement", data.label, `${data.date_from} to ${data.date_to}`],
      ["Gross Sales", totals.gross_sales, "Tax Collected", totals.tax_collected],
      ["Operating Expenses", totals.operating_expenses, "Staff Payroll Paid", totals.staff_salaries_paid],
      ["Net Profit", totals.net_profit, "Margin %", totals.profit_margin_pct],
      [],
      ["Order #", "Date", "Table", "Customer", "Phone", "Type", "Payment", "Status", "Total", "Items"],
      ...orders.map((o) => [
        o.order_number,
        o.order_date,
        o.table_label,
        o.customer,
        o.customer_phone || "",
        o.order_type,
        `${o.payment_status} (${o.payment_method || "-"})`,
        o.status,
        o.total,
        (o.items || []).map((i) => `${i.quantity}x ${i.name}`).join("; "),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slug}-${period}-ledger-${data.date_from}-to-${data.date_to}.csv`;
    a.click();
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">1+ YEAR LONG-TERM ARCHIVE · INCOME, EXPENSES &amp; PAYROLL</span>
            <h3>Accounts Ledger, Table History &amp; P&amp;L Statements</h3>
            <p>{data?.retention_note || "Complete table-by-table orders, guest requests, goods inward & staff salary ledger."}</p>
          </div>
          <div className="head-buttons">
            <button type="button" className="btn secondary compact" onClick={exportStatementCsv} disabled={!data}>
              <Download size={14} /> Export CSV
            </button>
            <button type="button" className="btn primary compact" onClick={() => setShowReceiptModal(true)} disabled={!data}>
              <Printer size={14} /> Statement Receipt
            </button>
          </div>
        </div>

        <div className="owner-filter-bar" style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          <div className="dietary-pills">
            {[
              ["daily", "Daily"],
              ["monthly", "Monthly (1st–31)"],
              ["last30", "Last 30 Days"],
              ["yearly", "Yearly (Jan–Dec)"],
            ].map(([k, lbl]) => (
              <button key={k} type="button" className={`filter-pill ${period === k ? "active" : ""}`} onClick={() => setPeriod(k)}>
                {lbl}
              </button>
            ))}
          </div>
          {period === "daily" && (
            <input type="date" aria-label="Select date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          )}
          {period === "monthly" && (
            <input type="month" aria-label="Select month" value={month} onChange={(e) => setMonth(e.target.value)} />
          )}
          {period === "yearly" && (
            <input type="number" min="2020" max="2099" style={{ width: 100 }} aria-label="Select year" value={year} onChange={(e) => setYear(e.target.value)} />
          )}
          <select aria-label="Filter by table" value={tableFilter} onChange={(e) => setTableFilter(e.target.value)}>
            <option value="">All Tables &amp; Takeaway</option>
            {tables.map((t) => <option key={t.id} value={t.label}>{t.label} ({t.zone})</option>)}
            <option value="Takeaway">Takeaway</option>
          </select>
          <div className="search" style={{ flex: "1 1 200px", margin: 0 }}>
            <Search size={14} />
            <input
              placeholder="Search dish, customer, phone, order #..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && loadLedger()}
            />
          </div>
          <button type="button" className="btn secondary compact" onClick={loadLedger}>
            <RefreshCw size={13} /> {loading ? "Loading..." : "Apply"}
          </button>
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-top">Gross Sales <span><TrendingUp size={15} /></span></div>
            <strong>{money(totals.gross_sales, symbol)}</strong>
            <small>{totals.paid_orders_count || 0} paid / {totals.orders_count || 0} total orders · Tax {money(totals.tax_collected, symbol)}</small>
          </div>
          <div className="stat-card">
            <div className="stat-top">Goods &amp; Expenses <span><Wallet size={15} /></span></div>
            <strong>{money((totals.operating_expenses || 0) + (totals.supplier_purchases || 0), symbol)}</strong>
            <small>{expenses.length} entries · Pending credit: {money(totals.pending_expenses, symbol)}</small>
          </div>
          <div className="stat-card">
            <div className="stat-top">Staff Salaries Paid <span><Users size={15} /></span></div>
            <strong>{money(totals.staff_salaries_paid, symbol)}</strong>
            <small>{staffPayments.length} salary/advance/bonus payouts</small>
          </div>
          <div className="stat-card">
            <div className="stat-top">Net Profit / Margin <span><BadgeCheck size={15} /></span></div>
            <strong style={{ color: (totals.net_profit || 0) >= 0 ? "var(--success)" : "var(--error)" }}>
              {money(totals.net_profit, symbol)}
            </strong>
            <small>{totals.profit_margin_pct || 0}% margin · {totals.amenities_count || 0} table requests</small>
          </div>
        </div>
      </section>

      <div className="dietary-pills">
        {[
          ["statement", "P&L Statement & Daily/Monthly Timeline"],
          ["tables", `Table-Wise History (${tableBreakdown.length})`],
          ["orders", `Full Order & Request Log (${orders.length} / ${amenities.length})`],
          ["expenses", `Goods & Expenditure Split (${expenses.length})`],
        ].map(([id, lbl]) => (
          <button key={id} type="button" className={`filter-pill ${viewTab === id ? "active" : ""}`} onClick={() => setViewTab(id)}>
            {lbl}
          </button>
        ))}
      </div>

      {viewTab === "statement" && (
        <div className="dashboard-grid">
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>{data?.label || "Statement Breakdown"}</h3>
                <p>{period === "yearly" ? "Month-by-month performance (Jan–Dec)" : "Day-by-day orders, income, goods spend & staff payroll"}</p>
              </div>
              <Calendar size={16} color="#D8B786" />
            </div>
            <div style={{ maxHeight: 460, overflowY: "auto", display: "grid", gap: 6 }}>
              {timeline.filter((b) => period === "yearly" || b.orders_count > 0 || b.operating_expenses > 0 || b.staff_salaries_paid > 0 || period === "daily").map((row) => (
                <div className="activity-row" key={row.key}>
                  <div className="activity-info">
                    <b>{row.label} · {row.orders_count} order(s)</b>
                    <small>
                      Income {money(row.gross_sales, symbol)} · Expenses {money(row.operating_expenses, symbol)} · Staff Payroll {money(row.staff_salaries_paid, symbol)}
                    </small>
                  </div>
                  <b style={{ color: row.net_cashflow >= 0 ? "var(--success)" : "var(--error)" }}>
                    {money(row.net_cashflow, symbol)}
                  </b>
                </div>
              ))}
              {!timeline.some((b) => b.orders_count > 0 || b.operating_expenses > 0 || b.staff_salaries_paid > 0) && (
                <div className="empty">No financial activity recorded in this period yet.</div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>Payment Channels &amp; Top Dishes</h3>
                <p>Period settlement breakdown and best-selling dishes</p>
              </div>
            </div>
            {Object.entries(totals.payment_split || {}).map(([method, amt]) => {
              const pct = totals.gross_sales ? Math.round((amt / totals.gross_sales) * 100) : 0;
              return (
                <div className="split-row" key={method}>
                  <div className="split-label"><span>{method}</span><b>{money(amt, symbol)} ({pct}%)</b></div>
                  <div className="split-track"><div className="split-fill" style={{ width: `${pct}%` }} /></div>
                </div>
              );
            })}
            <h4 style={{ marginTop: 18, marginBottom: 10 }}>Top Dishes Sold in Period</h4>
            {(data?.dish_breakdown || []).slice(0, 8).map((d) => (
              <div className="activity-row" key={d.name}>
                <div className="activity-info"><b>{d.name}</b><small>{d.qty} portions</small></div>
                <b>{money(d.revenue, symbol)}</b>
              </div>
            ))}
            {!(data?.dish_breakdown || []).length && <div className="empty">No dishes ordered in this period.</div>}
          </section>
        </div>
      )}

      {viewTab === "tables" && (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Table-Wise Orders, Customers &amp; Requests</h3>
              <p>Every table&apos;s complete order volume, dishes, guest requests &amp; revenue in {data?.label}</p>
            </div>
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            {tableBreakdown.map((t) => (
              <div className="activity-row" key={t.table_label} style={{ alignItems: "flex-start" }}>
                <div className="order-icon"><ShoppingBag size={15} /></div>
                <div className="activity-info">
                  <b>
                    {t.table_label} · {t.orders_count} order(s) · {t.amenities_count} table request(s)
                  </b>
                  <small>
                    Guests: {t.customers?.length ? t.customers.join(", ") : "Walk-in"}
                  </small>
                  <small style={{ display: "block", marginTop: 3 }}>
                    Ordered Items: {t.top_dishes?.length ? t.top_dishes.map((d) => `${d.qty}× ${d.name}`).join(" · ") : "Amenity request only"}
                  </small>
                </div>
                <div className="activity-amount">
                  <b>{money(t.gross_revenue, symbol)}</b>
                  <small>{t.paid_count} paid</small>
                </div>
              </div>
            ))}
            {!tableBreakdown.length && <div className="empty">No table activity found for this period.</div>}
          </div>
        </section>
      )}

      {viewTab === "orders" && (
        <div className="dashboard-grid">
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>Complete Order Ledger ({orders.length})</h3>
                <p>Date, table, customer, every ordered item &amp; payment settlement</p>
              </div>
            </div>
            <div style={{ maxHeight: 540, overflowY: "auto", display: "grid", gap: 8 }}>
              {orders.map((o) => (
                <div className="activity-row" key={o.id} style={{ alignItems: "flex-start" }}>
                  <div className="activity-info">
                    <b>{o.order_number} · {o.table_label} · {o.customer} {o.customer_phone ? `(${o.customer_phone})` : ""}</b>
                    <small>
                      {(o.items || []).map((i) => `${i.quantity}× ${i.name}${i.customization ? ` [${i.customization}]` : ""}`).join(", ")}
                    </small>
                    <small style={{ display: "block" }}>
                      {o.created_at ? new Date(o.created_at).toLocaleString() : o.order_date} · {o.source} · {o.status} · {o.payment_status} ({o.payment_method || "Pending"})
                    </small>
                  </div>
                  <b>{money(o.total, symbol)}</b>
                </div>
              ))}
              {!orders.length && <div className="empty">No orders match this period/filter.</div>}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>Table Customer Requests &amp; Amenities ({amenities.length})</h3>
                <p>Water, cutlery, custom guest requests, bill requests &amp; resolution log</p>
              </div>
            </div>
            <div style={{ maxHeight: 540, overflowY: "auto", display: "grid", gap: 8 }}>
              {amenities.map((a) => (
                <div className="activity-row" key={a.id}>
                  <div className="order-icon"><Bell size={14} /></div>
                  <div className="activity-info">
                    <b>{a.table_label} · {a.request_type}</b>
                    <small>
                      {a.notes || "No extra note"} · {a.status} {a.assigned_staff_name ? `by ${a.assigned_staff_name}` : ""}
                    </small>
                    <small style={{ display: "block" }}>
                      {a.created_at ? new Date(a.created_at).toLocaleString() : a.request_date}
                    </small>
                  </div>
                </div>
              ))}
              {!amenities.length && <div className="empty">No table requests recorded in this period.</div>}
            </div>
          </section>
        </div>
      )}

      {viewTab === "expenses" && (
        <div className="dashboard-grid">
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>Expense Categories &amp; Suppliers</h3>
                <p>Where money went across supplies, utilities &amp; operations</p>
              </div>
            </div>
            {(data?.expense_by_category || []).map((c) => (
              <div className="activity-row" key={c.category}>
                <div className="activity-info"><b>{c.category}</b></div>
                <b>{money(c.amount, symbol)}</b>
              </div>
            ))}
            <h4 style={{ marginTop: 18 }}>Top Suppliers</h4>
            {(data?.expense_by_supplier || []).map((s) => (
              <div className="activity-row" key={s.supplier}>
                <div className="activity-info"><b>{s.supplier}</b></div>
                <b>{money(s.amount, symbol)}</b>
              </div>
            ))}
            {!(data?.expense_by_category || []).length && <div className="empty">No expenses in this period.</div>}
          </section>

          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>Itemized Goods &amp; Expense Register</h3>
                <p>Daily incoming items, quantities, invoice numbers &amp; payment status</p>
              </div>
            </div>
            <div style={{ maxHeight: 500, overflowY: "auto", display: "grid", gap: 8 }}>
              {expenses.map((e) => (
                <div className="activity-row" key={e.id}>
                  <div className="activity-info">
                    <b>{e.item_name || e.title} ({e.quantity} {e.unit})</b>
                    <small>
                      {e.expense_date} · {e.category} · {e.supplier_name || "Local Market"} {e.invoice_number ? `· Inv ${e.invoice_number}` : ""} · {e.payment_method} ({e.payment_status})
                    </small>
                  </div>
                  <b>{money(e.amount, symbol)}</b>
                </div>
              ))}
              {!expenses.length && <div className="empty">No goods/expenses logged in this period.</div>}
            </div>
          </section>
        </div>
      )}

      {/* OFFICIAL MONTHLY / YEARLY / DAILY STATEMENT RECEIPT MODAL */}
      {showReceiptModal && data && (
        <div className="overlay center-modal" onClick={() => setShowReceiptModal(false)}>
          <div className="modal receipt-modal wide-modal printable-statement" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <span className="eyebrow">OFFICIAL FINANCIAL RECEIPT</span>
                <h2>{data.label}</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowReceiptModal(false)}><X /></button>
            </div>
            <div className="receipt-paper" id={`ledger-statement-${data.date_from}-${data.date_to}`}>
              <div className="receipt-header">
                <h3>{restaurant.name}</h3>
                <small>{restaurant.address} · GST/Tax Statement</small>
                <small style={{ display: "block", marginTop: 4 }}>{data.label} ({data.date_from} to {data.date_to})</small>
              </div>
              <div className="receipt-meta">
                <span>Orders: {totals.orders_count || 0}</span>
                <span>Paid: {totals.paid_orders_count || 0}</span>
                <span>Table Requests: {totals.amenities_count || 0}</span>
              </div>
              <div className="receipt-lines">
                <div><span>Gross Sales Income (Orders)</span><b>{money(totals.gross_sales, symbol)}</b></div>
                <div><span>Net Food Sales (Excl. Tax)</span><b>{money(totals.net_sales, symbol)}</b></div>
                <div><span>Tax / GST Collected</span><b>{money(totals.tax_collected, symbol)}</b></div>
                <div><span>Discounts Allowed</span><b>-{money(totals.discounts_given, symbol)}</b></div>
                <div><span>Refunds Issued</span><b>{money(totals.refunded_amount, symbol)}</b></div>
                {(data.expense_by_category || []).map((c) => (
                  <div key={c.category}><span>Expense · {c.category}</span><b>-{money(c.amount, symbol)}</b></div>
                ))}
                {Number(totals.supplier_purchases || 0) > 0 && (
                  <div><span>Supplier Purchase Orders</span><b>-{money(totals.supplier_purchases, symbol)}</b></div>
                )}
                <div><span>Staff Salaries, Advances &amp; Bonuses</span><b>-{money(totals.staff_salaries_paid, symbol)}</b></div>
              </div>
              <div className="receipt-totals">
                <div><span>Total Outflow (Expenses + Payroll)</span><b>{money(totals.total_outflow, symbol)}</b></div>
                <div className="grand">
                  <span>Net Profit ({totals.profit_margin_pct || 0}%)</span>
                  <b>{money(totals.net_profit, symbol)}</b>
                </div>
              </div>
            </div>
            <div className="order-controls" style={{ marginTop: 12 }}>
              <button type="button" className="btn secondary full" onClick={exportStatementCsv}><Download size={14} /> Export CSV</button>
            </div>
            <div className="receipt-action-grid">
              <button type="button" className="btn secondary" onClick={() => window.print()}><Printer size={14} /> Print</button>
              <button type="button" className="btn secondary" onClick={async () => {
                try {
                  await viewReceiptPdf(`ledger-statement-${data.date_from}-${data.date_to}`, `Statement-${data.date_from}-to-${data.date_to}.pdf`);
                } catch (ex) {
                  notify(ex.message);
                }
              }}><FileText size={14} /> View PDF</button>
              <button type="button" className="btn primary" onClick={async () => {
                try {
                  await downloadReceiptPdf(`ledger-statement-${data.date_from}-${data.date_to}`, `Statement-${data.date_from}-to-${data.date_to}.pdf`);
                } catch (ex) {
                  notify(ex.message);
                }
              }}><Download size={14} /> Save PDF</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- COMPLETE STAFF HR, ID CARDS, ATTENDANCE & PAYROLL ----------------
export function StaffHrSuite({
  restaurant,
  slug,
  symbol = "₹",
  staffList = [],
  auditLogs = [],
  branches = [],
  actorRole,
  onRefresh,
  notify,
}) {
  const canManage = ["OWNER", "SUPER_ADMIN"].includes(actorRole);
  const canMarkAttendance = ["OWNER", "SUPER_ADMIN", "MANAGER"].includes(actorRole);

  const [hrTab, setHrTab] = useState("directory"); // directory, attendance, payroll, audit
  const [attDate, setAttDate] = useState(todayIso());
  const [attMonth, setAttMonth] = useState(currentMonthIso());
  const [attData, setAttData] = useState({ records: [], staff: [] });
  const [attDraft, setAttDraft] = useState({});

  const [payrollMode, setPayrollMode] = useState("monthly"); // monthly, yearly
  const [payrollMonth, setPayrollMonth] = useState(currentMonthIso());
  const [payrollYear, setPayrollYear] = useState(currentYearStr());
  const [payrollData, setPayrollData] = useState(null);
  const [payrollFilter, setPayrollFilter] = useState("all");
  const [expandedPayrollStaff, setExpandedPayrollStaff] = useState(null);

  const [idCardStaff, setIdCardStaff] = useState(null);
  const [payslipRow, setPayslipRow] = useState(null);
  const [payModal, setPayModal] = useState(null);
  const [payForm, setPayForm] = useState({
    payment_kind: "SALARY",
    amount: "",
    payment_method: "UPI",
    payment_date: todayIso(),
    period_month: currentMonthIso(),
    reference: "",
    notes: "",
  });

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
    employee_code: "",
    id_doc_type: "Aadhaar",
    id_doc_number: "",
    joining_date: todayIso(),
    emergency_contact: "",
    address: "",
    salary_type: "MONTHLY",
    base_salary: "18000",
    salary_due_day: "1",
    bank_upi: "",
    owner_email: "",
    owner_password: "",
  });
  const [editingStaff, setEditingStaff] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [removingStaff, setRemovingStaff] = useState(null);
  const [removeApproval, setRemoveApproval] = useState({ owner_email: "", owner_password: "" });

  const loadAttendance = async () => {
    try {
      const [dayRes, monthRes] = await Promise.all([
        api.getAttendance(slug, { work_date: attDate }),
        api.getAttendance(slug, { month: attMonth }),
      ]);
      setAttData({ records: dayRes.records || [], monthRecords: monthRes.records || [], staff: dayRes.staff || staffList });
      const draft = {};
      (dayRes.records || []).forEach((rec) => {
        draft[rec.staff_id] = {
          status: rec.status,
          check_in: rec.check_in || "10:00",
          check_out: rec.check_out || "22:00",
          overtime_hours: String(rec.overtime_hours || 0),
          notes: rec.notes || "",
        };
      });
      setAttDraft(draft);
    } catch (ex) {
      notify(ex.message);
    }
  };

  const loadPayroll = async () => {
    try {
      const res = await api.getPayroll(
        slug,
        payrollMode === "yearly" ? { year: payrollYear } : { month: payrollMonth }
      );
      setPayrollData(res);
    } catch (ex) {
      notify(ex.message);
    }
  };

  const exportPayrollCsv = () => {
    if (!payrollData) return;
    const rows = [
      ["Zelvora Payroll Statement", payrollData.period_label],
      ["Staff", "Employee Code", "Status", "Due Date", "Earned", "Salary Paid", "Advance Paid", "Bonus", "Deduction", "Balance Due"],
      ...(payrollData.staff_payroll || []).map((row) => [
        row.full_name,
        row.employee_code,
        row.payment_status,
        row.due_date,
        row.total_earned,
        row.salary_paid,
        row.advances_paid,
        row.bonuses_paid,
        row.deductions,
        row.balance_due,
      ]),
      [],
      ["Payment Date", "Staff", "Employee Code", "Period", "Payment Type", "Amount", "Method", "Reference", "Notes"],
      ...(payrollData.payments || []).map((payment) => [
        payment.payment_date,
        payment.staff_name,
        payment.employee_code,
        payment.period_month,
        payment.payment_kind,
        payment.amount,
        payment.payment_method,
        payment.reference,
        payment.notes,
      ]),
    ];
    const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `staff-payroll-${payrollMode === "yearly" ? payrollYear : payrollMonth}.csv`;
    link.click();
  };

  useEffect(() => {
    if (hrTab === "attendance") loadAttendance();
    if (hrTab === "payroll") loadPayroll();
  }, [slug, hrTab, attDate, attMonth, payrollMode, payrollMonth, payrollYear]);

  const monthSummaryByStaff = useMemo(() => {
    const map = {};
    (attData.monthRecords || []).forEach((r) => {
      if (!map[r.staff_id]) {
        map[r.staff_id] = { PRESENT: 0, HALF_DAY: 0, ABSENT: 0, PAID_LEAVE: 0, WEEK_OFF: 0, ot: 0 };
      }
      map[r.staff_id][r.status] = (map[r.staff_id][r.status] || 0) + 1;
      map[r.staff_id].ot += Number(r.overtime_hours || 0);
    });
    return map;
  }, [attData.monthRecords]);

  const saveDayAttendance = async (staffId, overrideStatus = null) => {
    const d = attDraft[staffId] || { status: "PRESENT", check_in: "10:00", check_out: "22:00", overtime_hours: "0", notes: "" };
    try {
      await api.markAttendance(slug, {
        staff_id: staffId,
        work_date: attDate,
        status: overrideStatus || d.status || "PRESENT",
        check_in: d.check_in || "10:00",
        check_out: d.check_out || "22:00",
        overtime_hours: Number(d.overtime_hours || 0),
        notes: d.notes || "",
      });
      notify(`Attendance saved for ${attDate}`);
      loadAttendance();
    } catch (ex) {
      notify(ex.message);
    }
  };

  const updateStaffForm = async (e) => {
    e.preventDefault();
    try {
      const updates = {
        ...editForm,
        is_active: editForm.is_active === "true",
        base_salary: editForm.base_salary !== "" ? Number(editForm.base_salary) : undefined,
        salary_due_day: editForm.salary_due_day !== "" ? Number(editForm.salary_due_day) : 1,
      };
      if (!updates.password) delete updates.password;
      updates.branch_id = updates.branch_id ? Number(updates.branch_id) : null;
      await api.updateStaff(slug, editingStaff.id, updates);
      setEditingStaff(null);
      setEditForm({});
      notify("Staff HR profile updated");
      onRefresh();
    } catch (ex) {
      setEditForm((current) => ({ ...current, owner_password: "" }));
      notify(ex.message);
    }
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="dietary-pills">
        {[
          ["directory", `Staff & Identity Cards (${staffList.length})`],
          ["attendance", "Daily & Monthly Attendance"],
          ["payroll", "Salary, Advances & Payslips"],
          ["audit", `Security & Audit Trail (${auditLogs.length})`],
        ].map(([id, lbl]) => (
          <button key={id} type="button" className={`filter-pill ${hrTab === id ? "active" : ""}`} onClick={() => setHrTab(id)}>
            {lbl}
          </button>
        ))}
      </div>

      {/* TAB 1: DIRECTORY & ID CARDS */}
      {hrTab === "directory" && (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Staff Directory, Identity Cards &amp; Salary Setup</h3>
              <p>Employee IDs, Aadhaar/PAN verification records, shifts, bank/UPI &amp; monthly/daily salary configuration</p>
            </div>
          </div>

          {staffList.map((s) => (
            <div className="activity-row" key={s.id} style={{ alignItems: "flex-start" }}>
              <div className="order-icon"><Users size={15} /></div>
              <div className="activity-info">
                <b>
                  {s.full_name} · <span className="source-tag">{s.employee_code || `ZLV-${s.id}`}</span>{" "}
                  <span className="source-tag">{s.role}</span> {!s.is_active && <span className="source-tag">INACTIVE</span>}
                </b>
                <small>
                  {s.email} · {s.phone || "No phone"} · {s.id_doc_type || "ID"}: {s.id_doc_number || "Not added"} · Joined: {s.joining_date || "—"}
                </small>
                <small style={{ display: "block" }}>
                  Salary: {money(s.base_salary, symbol)} ({s.salary_type || "MONTHLY"}) · Due Date: Every month on {s.salary_due_day || 1} · {s.shift_name} · {branches.find((b) => b.id === s.branch_id)?.name || "Main Branch"}
                </small>
              </div>
              <div className="order-controls" style={{ flexWrap: "wrap" }}>
                <button type="button" className="btn secondary compact" onClick={() => setIdCardStaff(s)}>
                  <CreditCard size={13} /> ID Card
                </button>
                {canManage && (
                  <>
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
                          employee_code: s.employee_code || "",
                          id_doc_type: s.id_doc_type || "Aadhaar",
                          id_doc_number: s.id_doc_number || "",
                          joining_date: s.joining_date || todayIso(),
                          emergency_contact: s.emergency_contact || "",
                          address: s.address || "",
                          salary_type: s.salary_type || "MONTHLY",
                          base_salary: String(s.base_salary ?? 18000),
                          salary_due_day: String(s.salary_due_day ?? 1),
                          bank_upi: s.bank_upi || "",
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
                  </>
                )}
              </div>
            </div>
          ))}

          {canManage && (
            <form
              className="reg-form-grid"
              style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid rgba(216,183,134,0.14)" }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.addStaff(slug, {
                    ...form,
                    branch_id: form.branch_id ? Number(form.branch_id) : null,
                    base_salary: Number(form.base_salary || 18000),
                    salary_due_day: Number(form.salary_due_day || 1),
                  });
                  setForm({
                    full_name: "", email: "", password: "", phone: "", branch_id: "", role: "WAITER",
                    station: "All", assigned_section: "Main Dining", shift_name: "Evening Service",
                    employee_code: "", id_doc_type: "Aadhaar", id_doc_number: "", joining_date: todayIso(),
                    emergency_contact: "", address: "", salary_type: "MONTHLY", base_salary: "18000", salary_due_day: "1",
                    bank_upi: "", owner_email: "", owner_password: "",
                  });
                  notify("Staff member & ID card provisioned");
                  onRefresh();
                } catch (ex) {
                  setForm((current) => ({ ...current, owner_password: "" }));
                  notify(ex.message);
                }
              }}
            >
              <label>Staff Full Name *<input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></label>
              <label>Phone<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
              <label>Role *<select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="MANAGER">Manager</option><option value="WAITER">Waiter</option>
                <option value="CHEF">Chef / Kitchen</option><option value="CASHIER">Cashier</option>
                <option value="INVENTORY_MANAGER">Inventory Manager</option>
              </select></label>
              <label>Branch<select value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })}>
                <option value="">All branches</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} ({branch.code})</option>)}
              </select></label>
              <label>Login Email *<input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
              <label>Password *<input type="password" required minLength={6} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
              <label>Employee Code<input placeholder="Auto e.g. ZLV-012" value={form.employee_code} onChange={(e) => setForm({ ...form, employee_code: e.target.value })} /></label>
              <label>Joining Date<input type="date" value={form.joining_date} onChange={(e) => setForm({ ...form, joining_date: e.target.value })} /></label>
              <label>Govt ID Type<select value={form.id_doc_type} onChange={(e) => setForm({ ...form, id_doc_type: e.target.value })}>
                <option>Aadhaar</option><option>PAN</option><option>Passport</option><option>Driving License</option><option>Voter ID</option>
              </select></label>
              <label>ID Number<input placeholder="e.g. XXXX-XXXX-4521" value={form.id_doc_number} onChange={(e) => setForm({ ...form, id_doc_number: e.target.value })} /></label>
              <label>Salary Type<select value={form.salary_type} onChange={(e) => setForm({ ...form, salary_type: e.target.value })}>
                <option value="MONTHLY">Monthly Salary</option><option value="DAILY">Daily Wage</option>
              </select></label>
              <label>Base Salary / Rate ({symbol})<input type="number" min="0" value={form.base_salary} onChange={(e) => setForm({ ...form, base_salary: e.target.value })} /></label>
              <label>Salary Due Day (1–31)<input type="number" min="1" max="31" required value={form.salary_due_day} onChange={(e) => setForm({ ...form, salary_due_day: e.target.value })} /></label>
              <label>Bank / UPI ID<input placeholder="staff@upi or Bank A/C" value={form.bank_upi} onChange={(e) => setForm({ ...form, bank_upi: e.target.value })} /></label>
              <label>Emergency Contact<input placeholder="Relative phone" value={form.emergency_contact} onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })} /></label>
              <label>Shift<input value={form.shift_name} onChange={(e) => setForm({ ...form, shift_name: e.target.value })} /></label>
              <label>Address<input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></label>
              {actorRole !== "SUPER_ADMIN" && (
                <>
                  <label>Owner ID (email) *<input type="email" required autoComplete="username" value={form.owner_email} onChange={(e) => setForm({ ...form, owner_email: e.target.value })} /></label>
                  <label>Owner Password *<input type="password" required autoComplete="current-password" value={form.owner_password} onChange={(e) => setForm({ ...form, owner_password: e.target.value })} /></label>
                </>
              )}
              <button type="submit" className="btn primary full-span"><Plus size={14} /> Provision Staff &amp; ID Card</button>
            </form>
          )}
        </section>
      )}

      {/* TAB 2: DAILY & MONTHLY ATTENDANCE */}
      {hrTab === "attendance" && (
        <section className="panel">
          <div className="panel-head">
            <div>
              <h3>Staff Daily Attendance &amp; Overtime Register</h3>
              <p>Mark day-wise Present / Half Day / Absent / Leave / Week Off + overtime hours (1+ year history)</p>
            </div>
            <div className="owner-filter-bar" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                Date: <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                Month Summary: <input type="month" value={attMonth} onChange={(e) => setAttMonth(e.target.value)} />
              </label>
            </div>
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            {staffList.filter((s) => s.role !== "SUPER_ADMIN").map((s) => {
              const cur = attDraft[s.id] || { status: "PRESENT", check_in: "10:00", check_out: "22:00", overtime_hours: "0", notes: "" };
              const ms = monthSummaryByStaff[s.id] || { PRESENT: 0, HALF_DAY: 0, ABSENT: 0, PAID_LEAVE: 0, ot: 0 };
              return (
                <div className="panel" key={s.id} style={{ padding: 14, background: "var(--bg-secondary)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <div>
                      <b>{s.full_name}</b> <span className="source-tag">{s.role}</span>{" "}
                      <span className="source-tag">{s.employee_code}</span>
                      <small style={{ display: "block", marginTop: 3 }}>
                        Month ({attMonth}): {ms.PRESENT} Present · {ms.HALF_DAY} Half · {ms.PAID_LEAVE} Leave · {ms.ABSENT} Absent · {ms.ot}h OT
                      </small>
                    </div>
                    {canMarkAttendance && (
                      <div className="owner-filter-bar" style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        {["PRESENT", "HALF_DAY", "PAID_LEAVE", "WEEK_OFF", "ABSENT"].map((st) => (
                          <button
                            key={st}
                            type="button"
                            className={`btn compact ${cur.status === st ? "primary" : "secondary"}`}
                            onClick={() => {
                              setAttDraft((prev) => ({ ...prev, [s.id]: { ...cur, status: st } }));
                              saveDayAttendance(s.id, st);
                            }}
                          >
                            {st.replaceAll("_", " ")}
                          </button>
                        ))}
                        <input
                          type="time"
                          title="Check In"
                          value={cur.check_in}
                          onChange={(e) => setAttDraft((p) => ({ ...p, [s.id]: { ...cur, check_in: e.target.value } }))}
                        />
                        <input
                          type="time"
                          title="Check Out"
                          value={cur.check_out}
                          onChange={(e) => setAttDraft((p) => ({ ...p, [s.id]: { ...cur, check_out: e.target.value } }))}
                        />
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="16"
                          style={{ width: 68 }}
                          placeholder="OT h"
                          title="Overtime hours"
                          value={cur.overtime_hours}
                          onChange={(e) => setAttDraft((p) => ({ ...p, [s.id]: { ...cur, overtime_hours: e.target.value } }))}
                        />
                        <button type="button" className="btn secondary compact" onClick={() => saveDayAttendance(s.id)}>
                          <Clock size={13} /> Save
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 3: SALARY & PAYROLL (MONTHLY & YEARLY) */}
      {hrTab === "payroll" && (
        <div style={{ display: "grid", gap: 16 }}>
          <section className="panel">
            <div className="panel-head">
              <div>
                <h3>Staff Salary, Advances &amp; Payroll ({payrollData?.period_label || payrollMonth})</h3>
                <p>Auto-calculated from attendance &amp; overtime + instant salary payouts &amp; printable payslips</p>
              </div>
              <div className="owner-filter-bar" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" className={`filter-pill ${payrollMode === "monthly" ? "active" : ""}`} onClick={() => setPayrollMode("monthly")}>
                  Monthly Payroll
                </button>
                <button type="button" className={`filter-pill ${payrollMode === "yearly" ? "active" : ""}`} onClick={() => setPayrollMode("yearly")}>
                  Yearly Payroll
                </button>
                <button type="button" className="btn secondary compact" onClick={exportPayrollCsv} disabled={!payrollData}>
                  <Download size={13} /> Export Statement
                </button>
                {payrollMode === "monthly" ? (
                  <input type="month" value={payrollMonth} onChange={(e) => setPayrollMonth(e.target.value)} />
                ) : (
                  <input type="number" min="2020" max="2099" style={{ width: 95 }} value={payrollYear} onChange={(e) => setPayrollYear(e.target.value)} />
                )}
              </div>
            </div>

            {payrollData && (
              <div className="stats-grid" style={{ marginBottom: 14 }}>
                <div className="stat-card"><span>Total Earned</span><strong>{money(payrollData.totals.total_earned, symbol)}</strong></div>
                <div className="stat-card"><span>Disbursed (Salary+Adv+Bonus)</span><strong>{money(payrollData.totals.total_disbursed, symbol)}</strong></div>
                <div className="stat-card"><span>Advances Paid</span><strong>{money(payrollData.totals.total_advances, symbol)}</strong></div>
                <div className="stat-card"><span>Balance Payable</span><strong>{money(payrollData.totals.total_balance_due, symbol)}</strong></div>
                <div className="stat-card"><span>Paid Staff</span><strong>{payrollData.totals.paid_staff_count || 0}</strong></div>
                <div className="stat-card"><span>Partial / Unpaid Staff</span><strong>{(payrollData.totals.partial_staff_count || 0) + (payrollData.totals.unpaid_staff_count || 0)}</strong></div>
              </div>
            )}

            {payrollData && (
              <div className="dietary-pills" style={{ marginBottom: 10 }}>
                {[
                  ["all", `All (${payrollData.totals.staff_count || 0})`],
                  ["PAID", `Paid (${payrollData.totals.paid_staff_count || 0})`],
                  ["PARTIAL", `Partial (${payrollData.totals.partial_staff_count || 0})`],
                  ["UNPAID", `Unpaid (${payrollData.totals.unpaid_staff_count || 0})`],
                ].map(([id, label]) => (
                  <button key={id} type="button" className={`filter-pill ${payrollFilter === id ? "active" : ""}`} onClick={() => setPayrollFilter(id)}>
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div style={{ display: "grid", gap: 10 }}>
              {(payrollData?.staff_payroll || [])
                .filter((row) => payrollFilter === "all" || row.payment_status === payrollFilter)
                .map((row) => (
                <React.Fragment key={row.staff_id}>
                <div className="activity-row" key={row.staff_id} style={{ alignItems: "flex-start" }}>
                  <div className="activity-info">
                    <b>
                      {row.full_name} · <span className="source-tag">{row.employee_code}</span> · <span className="source-tag">{row.role}</span>{" "}
                      <span className="source-tag">{row.payment_status}</span>
                    </b>
                    <small>
                      Base: {money(row.base_salary, symbol)} ({row.salary_type}) · Attendance: {row.present_days}P / {row.half_days}H / {row.paid_leaves}L / {row.overtime_hours}h OT
                    </small>
                    <small style={{ display: "block" }}>
                      Due Date: {row.due_date || `Every month on ${row.salary_due_day}`} · Earned: {money(row.total_earned, symbol)} · Advances: {money(row.advances_paid, symbol)} · Salary Paid: {money(row.salary_paid, symbol)} · Balance Due: {money(row.balance_due, symbol)}
                    </small>
                  </div>
                  <div className="order-controls">
                    <button
                      type="button"
                      className="btn secondary compact"
                      onClick={() => setPayslipRow(row)}
                    >
                      <Printer size={13} /> Payslip
                    </button>
                    <button
                      type="button"
                      className="btn secondary compact"
                      onClick={() => setExpandedPayrollStaff(expandedPayrollStaff === row.staff_id ? null : row.staff_id)}
                    >
                      <FileText size={13} /> Monthly Statement
                    </button>
                    <button
                      type="button"
                      className="btn primary compact"
                      onClick={() => {
                        setPayModal(row);
                        setPayForm({
                          payment_kind: "SALARY",
                          amount: String(Math.max(0, row.balance_due || row.base_salary)),
                          payment_method: row.bank_upi ? "UPI" : "Cash",
                          payment_date: todayIso(),
                          period_month: payrollMode === "monthly" ? payrollMonth : currentMonthIso(),
                          reference: "",
                          notes: "",
                        });
                      }}
                    >
                      <Wallet size={13} /> Pay / Advance
                    </button>
                  </div>
                </div>
                {expandedPayrollStaff === row.staff_id && (
                  <>
                  <div
                    id={`monthly-payroll-${row.staff_id}-${payrollMode === "yearly" ? payrollYear : payrollMonth}`}
                    className="panel printable-monthly-payroll"
                    style={{ padding: 14, background: "var(--bg-primary)", color: "var(--text-primary)" }}
                  >
                    <div className="receipt-header">
                      <h3>{restaurant.name}</h3>
                      <small>Staff Monthly / Payroll Statement · {payrollData?.period_label}</small>
                    </div>
                    <h4 style={{ margin: "0 0 10px" }}>{row.full_name} · {row.employee_code} · {row.role}</h4>
                    <div className="receipt-meta">
                      <span>Due Date: {row.due_date || `Every month on ${row.salary_due_day}`}</span>
                      <span>Status: {row.payment_status}</span>
                    </div>
                    {(row.monthly_statement || [row]).map((monthRow) => (
                      <div className="activity-row" key={monthRow.due_date || monthRow.staff_id}>
                        <div className="activity-info">
                          <b>{monthRow.due_date ? monthRow.due_date.slice(0, 7) : payrollMonth}</b>
                          <small>
                            Earned {money(monthRow.total_earned, symbol)} · Salary Paid {money(monthRow.salary_paid, symbol)} · Advance {money(monthRow.advances_paid, symbol)} · Balance {money(monthRow.balance_due, symbol)}
                          </small>
                        </div>
                        <span className="source-tag">{monthRow.payment_status}</span>
                      </div>
                    ))}
                    {(payrollData?.payments || []).filter((payment) => payment.staff_id === row.staff_id).map((payment) => (
                      <div className="activity-row" key={payment.id}>
                        <div className="activity-info">
                          <b>{payment.payment_kind} · {payment.payment_date}</b>
                          <small>Period {payment.period_month} · {payment.payment_method} · {payment.reference || "No reference"} · {payment.notes || "Verified payout"}</small>
                        </div>
                        <b>{money(payment.amount, symbol)}</b>
                      </div>
                    ))}
                    <div className="receipt-totals">
                      <div><span>Total Earned</span><b>{money(row.total_earned, symbol)}</b></div>
                      <div><span>Salary Paid</span><b>{money(row.salary_paid, symbol)}</b></div>
                      <div><span>Advance Paid</span><b>{money(row.advances_paid, symbol)}</b></div>
                      <div className="grand"><span>Balance Payable</span><b>{money(row.balance_due, symbol)}</b></div>
                    </div>
                  </div>
                    <div className="receipt-action-grid">
                      <button type="button" className="btn secondary" onClick={() => window.print()}>
                        <Printer size={14} /> Print
                      </button>
                      <button type="button" className="btn secondary" onClick={async () => {
                        try {
                          await viewReceiptPdf(`monthly-payroll-${row.staff_id}-${payrollMode === "yearly" ? payrollYear : payrollMonth}`, `Monthly-Statement-${row.employee_code}-${payrollMode === "yearly" ? payrollYear : payrollMonth}.pdf`);
                        } catch (ex) {
                          notify(ex.message);
                        }
                      }}>
                        <FileText size={14} /> View PDF
                      </button>
                      <button type="button" className="btn primary" onClick={async () => {
                        try {
                          await downloadReceiptPdf(`monthly-payroll-${row.staff_id}-${payrollMode === "yearly" ? payrollYear : payrollMonth}`, `Monthly-Statement-${row.employee_code}-${payrollMode === "yearly" ? payrollYear : payrollMonth}.pdf`);
                        } catch (ex) {
                          notify(ex.message);
                        }
                      }}>
                        <Download size={14} /> Save PDF
                      </button>
                    </div>
                  </>
                )}
                </React.Fragment>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><div><h3>Salary &amp; Advance Payout Ledger</h3><p>Verified salary disbursements, bonuses, advances &amp; deductions</p></div></div>
            {(payrollData?.payments || []).map((p) => (
              <div className="activity-row" key={p.id}>
                <div className="activity-info">
                  <b>{p.staff_name} ({p.employee_code}) · {p.payment_kind}</b>
                  <small>{p.payment_date} · Period {p.period_month} · {p.payment_method} {p.reference ? `(${p.reference})` : ""} · {p.notes || "Verified"} · by {p.paid_by}</small>
                </div>
                <b>{money(p.amount, symbol)}</b>
              </div>
            ))}
            {!(payrollData?.payments || []).length && <div className="empty">No salary payouts recorded for this period yet.</div>}
          </section>
        </div>
      )}

      {/* TAB 4: AUDIT TRAIL */}
      {hrTab === "audit" && (
        <section className="panel">
          <div className="panel-head">
            <div><h3>Security &amp; Operations Audit Trail</h3><p>Staff changes and operational actions with actor and timestamp</p></div>
            <Shield size={17} color="#D8B786" />
          </div>
          {auditLogs.slice(0, 40).map((log) => (
            <div className="activity-row" key={log.id}>
              <div className="activity-info">
                <b>{log.action} · {log.entity_type} {log.entity_id}</b>
                <small>{log.actor_name} ({log.actor_role}) · {log.details}</small>
              </div>
              <small style={{ color: "#B9AA9B" }}>{new Date(log.created_at).toLocaleString()}</small>
            </div>
          ))}
          {!auditLogs.length && <div className="empty">No audit events recorded yet.</div>}
        </section>
      )}

      {/* STAFF IDENTITY CARD MODAL */}
      {idCardStaff && (
        <div className="overlay center-modal" onClick={() => setIdCardStaff(null)}>
          <div className="modal receipt-modal printable-id-card" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">OFFICIAL STAFF IDENTITY CARD</span><h2>{idCardStaff.full_name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => setIdCardStaff(null)}><X /></button>
            </div>
            <div className="receipt-paper" id={`staff-id-${idCardStaff.id}-${idCardStaff.employee_code}`} style={{ textAlign: "left" }}>
              <div className="receipt-header">
                <h3>{restaurant.name}</h3>
                <small>AUTHORIZED PERSONNEL ID CARD</small>
              </div>
              <div style={{ display: "flex", gap: 16, alignItems: "center", margin: "14px 0" }}>
                <div style={{ background: "#fff", padding: 6, borderRadius: 8, border: "1px solid #ddd" }}>
                  <QrCodeSvg value={`ZELVORA-STAFF:${slug}:${idCardStaff.employee_code}:${idCardStaff.id}`} size={86} fg="#171411" bg="#ffffff" />
                </div>
                <div style={{ fontSize: 12, lineHeight: 1.6 }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{idCardStaff.full_name}</div>
                  <div><b>Emp Code:</b> {idCardStaff.employee_code || `ZLV-${idCardStaff.id}`}</div>
                  <div><b>Role:</b> {idCardStaff.role} · {idCardStaff.shift_name}</div>
                  <div><b>Status:</b> {idCardStaff.is_active ? "ACTIVE STAFF" : "INACTIVE"}</div>
                </div>
              </div>
              <div className="receipt-lines">
                <div><span>Govt ID ({idCardStaff.id_doc_type || "Aadhaar"})</span><b>{idCardStaff.id_doc_number || "Pending Verification"}</b></div>
                <div><span>Phone</span><b>{idCardStaff.phone || "—"}</b></div>
                <div><span>Emergency Contact</span><b>{idCardStaff.emergency_contact || "—"}</b></div>
                <div><span>Joining Date</span><b>{idCardStaff.joining_date || "—"}</b></div>
                <div><span>Address</span><b>{idCardStaff.address || "—"}</b></div>
              </div>
            </div>
            <div className="receipt-action-grid">
              <button type="button" className="btn secondary" onClick={() => window.print()}><Printer size={14} /> Print</button>
              <button type="button" className="btn secondary" onClick={async () => {
                try {
                  await viewReceiptPdf(`staff-id-${idCardStaff.id}-${idCardStaff.employee_code}`, `ID-Card-${idCardStaff.employee_code}.pdf`);
                } catch (ex) {
                  notify(ex.message);
                }
              }}><FileText size={14} /> View PDF</button>
              <button type="button" className="btn primary" onClick={async () => {
                try {
                  await downloadReceiptPdf(`staff-id-${idCardStaff.id}-${idCardStaff.employee_code}`, `ID-Card-${idCardStaff.employee_code}.pdf`);
                } catch (ex) {
                  notify(ex.message);
                }
              }}><Download size={14} /> Save PDF</button>
            </div>
          </div>
        </div>
      )}

      {/* STAFF PAYSLIP RECEIPT MODAL */}
      {payslipRow && (
        <div className="overlay center-modal" onClick={() => setPayslipRow(null)}>
          <div className="modal receipt-modal printable-payslip" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">SALARY PAYSLIP RECEIPT</span><h2>{payslipRow.full_name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => setPayslipRow(null)}><X /></button>
            </div>
            <div className="receipt-paper" id={`payslip-${payslipRow.staff_id}-${payrollData?.month || payrollData?.year || "statement"}`}>
              <div className="receipt-header">
                <h3>{restaurant.name}</h3>
                <small>Official Staff Payslip · {payrollData?.period_label}</small>
                <small>Generated: {new Date().toLocaleString()}</small>
              </div>
              <div className="receipt-meta">
                <span><b>Employee:</b> {payslipRow.full_name}</span>
                <span><b>Code:</b> {payslipRow.employee_code}</span>
                <span><b>Role:</b> {payslipRow.role}</span>
              </div>
              <div className="receipt-lines">
                <div><span>Salary Type</span><b>{payslipRow.salary_type}</b></div>
                <div><span>Base Salary / Rate</span><b>{money(payslipRow.base_salary, symbol)}</b></div>
                <div><span>Attendance ({payslipRow.present_days}P · {payslipRow.half_days}H · {payslipRow.paid_leaves}L)</span><b>{money(payslipRow.earned_base, symbol)}</b></div>
                <div><span>Overtime ({payslipRow.overtime_hours} hrs)</span><b>{money(payslipRow.overtime_pay, symbol)}</b></div>
                <div><span>Bonuses Paid</span><b>{money(payslipRow.bonuses_paid, symbol)}</b></div>
                <div><span>Deductions</span><b>-{money(payslipRow.deductions, symbol)}</b></div>
                <div><span>Total Earned</span><b>{money(payslipRow.total_earned, symbol)}</b></div>
                <div><span>Advance Paid</span><b>{money(payslipRow.advances_paid, symbol)}</b></div>
                <div><span>Salary Paid (All Installments)</span><b>{money(payslipRow.salary_paid, symbol)}</b></div>
                <div><span>Payment Status</span><b>{payslipRow.payment_status}</b></div>
                <div><span>Salary Due Date</span><b>{payslipRow.due_date || `Every month on ${payslipRow.salary_due_day}`}</b></div>
              </div>
              <div className="receipt-lines payout-detail">
                <h4>Payment / Payout History</h4>
                {(payrollData?.payments || []).filter((payment) => payment.staff_id === payslipRow.staff_id).map((payment) => (
                  <div key={payment.id}>
                    <span>{payment.payment_kind} · {payment.payment_date} · {payment.payment_method}{payment.reference ? ` · ${payment.reference}` : ""}</span>
                    <b>{money(payment.amount, symbol)}</b>
                  </div>
                ))}
                {!(payrollData?.payments || []).some((payment) => payment.staff_id === payslipRow.staff_id) && (
                  <div><span>No payout has been recorded for this period</span><b>{money(0, symbol)}</b></div>
                )}
              </div>
              <div className="receipt-totals">
                <div className="grand"><span>Net Balance Payable</span><b>{money(payslipRow.balance_due, symbol)}</b></div>
              </div>
              <div className="receipt-footer">Employee Signature: ____________________ &nbsp;&nbsp; Authorized Signature: ____________________</div>
            </div>
            <div className="receipt-action-grid">
              <button type="button" className="btn secondary" onClick={() => window.print()}>
                <Printer size={14} /> Print
              </button>
              <button type="button" className="btn secondary" onClick={async () => {
                try {
                  await viewReceiptPdf(`payslip-${payslipRow.staff_id}-${payrollData?.month || payrollData?.year || "statement"}`, `Payslip-${payslipRow.employee_code}-${payrollData?.month || payrollData?.year || "statement"}.pdf`);
                } catch (ex) {
                  notify(ex.message);
                }
              }}>
                <FileText size={14} /> View PDF
              </button>
              <button type="button" className="btn primary" onClick={async () => {
                try {
                  await downloadReceiptPdf(`payslip-${payslipRow.staff_id}-${payrollData?.month || payrollData?.year || "statement"}`, `Payslip-${payslipRow.employee_code}-${payrollData?.month || payrollData?.year || "statement"}.pdf`);
                } catch (ex) {
                  notify(ex.message);
                }
              }}>
                <Download size={14} /> Save PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RECORD SALARY / ADVANCE / BONUS PAYMENT MODAL */}
      {payModal && (
        <div className="overlay center-modal" onClick={() => setPayModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">PAYROLL TRANSACTION</span><h2>Pay {payModal.full_name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => setPayModal(null)}><X /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.payPayroll(slug, {
                    staff_id: payModal.staff_id,
                    payment_kind: payForm.payment_kind,
                    amount: Number(payForm.amount),
                    payment_method: payForm.payment_method,
                    payment_date: payForm.payment_date,
                    period_month: payForm.period_month,
                    reference: payForm.reference,
                    notes: payForm.notes,
                  });
                  setPayModal(null);
                  notify("Payroll transaction recorded");
                  loadPayroll();
                  onRefresh();
                } catch (ex) {
                  notify(ex.message);
                }
              }}
            >
              <div style={{ padding: "10px 12px", marginBottom: 10, border: "1px solid rgba(216,183,134,.2)", borderRadius: 10 }}>
                <b>Current Balance: {money(payModal.balance_due, symbol)}</b>
                <small style={{ display: "block", marginTop: 4 }}>
                  Earned {money(payModal.total_earned, symbol)} · Salary Paid {money(payModal.salary_paid, symbol)} · Due {payModal.due_date || "Monthly"}
                </small>
              </div>
              <label>Payment Type<select value={payForm.payment_kind} onChange={(e) => setPayForm({ ...payForm, payment_kind: e.target.value })}>
                <option value="SALARY">Salary Payout</option>
                <option value="ADVANCE">Salary Advance</option>
                <option value="BONUS">Festival / Performance Bonus</option>
                <option value="DEDUCTION">Penalty / Deduction</option>
              </select></label>
              <label>Amount ({symbol}) *<input required type="number" min="1" step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></label>
              <label>Payment Method<select value={payForm.payment_method} onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}>
                <option>UPI</option><option>Cash</option><option>Bank Transfer</option>
              </select></label>
              <label>For Salary Month<input type="month" value={payForm.period_month} onChange={(e) => setPayForm({ ...payForm, period_month: e.target.value })} /></label>
              <label>Payment Date<input type="date" value={payForm.payment_date} onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })} /></label>
              <label>Reference / UPI Ref<input placeholder="Optional Txn Ref" value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} /></label>
              <label>Notes<input placeholder="Optional note" value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} /></label>
              <button type="submit" className="btn primary full"><CheckCircle2 size={14} /> Confirm Payout</button>
            </form>
          </div>
        </div>
      )}

      {/* EDIT STAFF HR MODAL */}
      {editingStaff && (
        <div className="overlay center-modal" onClick={() => { setEditingStaff(null); setEditForm({}); }}>
          <div className="modal wide-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">STAFF HR &amp; ACCESS</span><h2>Manage {editingStaff.full_name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => { setEditingStaff(null); setEditForm({}); }}><X /></button>
            </div>
            <form className="reg-form-grid" onSubmit={updateStaffForm}>
              <label>Full Name *<input required minLength={2} value={editForm.full_name} onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })} /></label>
              <label>Email *<input type="email" required value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} /></label>
              <label>Phone<input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} /></label>
              <label>Employee Code<input value={editForm.employee_code} onChange={(e) => setEditForm({ ...editForm, employee_code: e.target.value })} /></label>
              <label>Govt ID Type<select value={editForm.id_doc_type} onChange={(e) => setEditForm({ ...editForm, id_doc_type: e.target.value })}>
                <option>Aadhaar</option><option>PAN</option><option>Passport</option><option>Driving License</option><option>Voter ID</option>
              </select></label>
              <label>Govt ID Number<input value={editForm.id_doc_number} onChange={(e) => setEditForm({ ...editForm, id_doc_number: e.target.value })} /></label>
              <label>Salary Type<select value={editForm.salary_type} onChange={(e) => setEditForm({ ...editForm, salary_type: e.target.value })}>
                <option value="MONTHLY">Monthly</option><option value="DAILY">Daily</option>
              </select></label>
              <label>Base Salary ({symbol})<input type="number" min="0" value={editForm.base_salary} onChange={(e) => setEditForm({ ...editForm, base_salary: e.target.value })} /></label>
              <label>Salary Due Day (1–31)<input type="number" min="1" max="31" value={editForm.salary_due_day} onChange={(e) => setEditForm({ ...editForm, salary_due_day: e.target.value })} /></label>
              <label>Bank / UPI ID<input value={editForm.bank_upi} onChange={(e) => setEditForm({ ...editForm, bank_upi: e.target.value })} /></label>
              <label>Joining Date<input type="date" value={editForm.joining_date} onChange={(e) => setEditForm({ ...editForm, joining_date: e.target.value })} /></label>
              <label>Emergency Contact<input value={editForm.emergency_contact} onChange={(e) => setEditForm({ ...editForm, emergency_contact: e.target.value })} /></label>
              <label>Address<input value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} /></label>
              <label>Branch<select value={editForm.branch_id} onChange={(e) => setEditForm({ ...editForm, branch_id: e.target.value })}>
                <option value="">All branches</option>
                {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} ({branch.code})</option>)}
              </select></label>
              <label>Role<select value={editForm.role} onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}>
                <option value="MANAGER">Manager</option><option value="WAITER">Waiter</option><option value="CHEF">Chef / Kitchen</option><option value="CASHIER">Cashier</option><option value="INVENTORY_MANAGER">Inventory Manager</option>
              </select></label>
              <label>Shift<input value={editForm.shift_name} onChange={(e) => setEditForm({ ...editForm, shift_name: e.target.value })} /></label>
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
              <button type="submit" className="btn primary full-span"><Shield size={14} /> Verify Owner &amp; Save Profile</button>
            </form>
          </div>
        </div>
      )}

      {/* REMOVE STAFF MODAL */}
      {removingStaff && (
        <div className="overlay center-modal" onClick={() => { setRemovingStaff(null); setRemoveApproval({ owner_email: "", owner_password: "" }); }}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div><span className="eyebrow">REMOVE STAFF ACCESS</span><h2>{removingStaff.full_name}</h2></div>
              <button type="button" className="icon-btn" onClick={() => { setRemovingStaff(null); setRemoveApproval({ owner_email: "", owner_password: "" }); }}><X /></button>
            </div>
            <p>Disables login access while preserving 1+ year payroll, attendance &amp; audit history.</p>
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
                <button type="button" className="btn secondary" onClick={() => setRemovingStaff(null)}>Cancel</button>
                <button type="submit" className="btn primary danger"><Trash2 size={14} /> Verify &amp; Remove</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

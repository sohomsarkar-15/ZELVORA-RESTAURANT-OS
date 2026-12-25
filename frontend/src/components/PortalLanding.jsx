import React, { useState } from "react";
import {
  Store,
  Sparkles,
  QrCode,
  Gamepad2,
  ChefHat,
  ArrowRight,
  Plus,
  ShieldCheck,
  UtensilsCrossed,
  X,
  LogIn,
  LogOut,
  Eye,
  EyeOff,
  Mail,
  Lock,
  Flame,
  Wine,
  Coffee,
  Award,
} from "lucide-react";
import { api } from "../api";
import ZelvoraLogo from "./ZelvoraLogo";

const BRAND_MARKS = [
  { key: "🍽️", label: "Atelier", Icon: UtensilsCrossed },
  { key: "🫒", label: "Bistro", Icon: Wine },
  { key: "🪷", label: "Royal", Icon: Award },
  { key: "🔥", label: "Grill", Icon: Flame },
  { key: "🥐", label: "Patisserie", Icon: Coffee },
  { key: "👨‍🍳", label: "Chef", Icon: ChefHat },
];

const ACCENTS = ["#C9824A", "#D8B786", "#91A78B", "#A86C4E", "#8B7355"];

const DEMO_ACCOUNTS = {
  "the-olive-room": { email: "owner@theoliveroom.in", pass: "Olive@1234" },
  "saffron-and-silk": { email: "kabir@saffronandsilk.in", pass: "Saffron@1234" },
};

const ROLE_QUICK_LOGINS = [
  { label: "Owner", email: "owner@theoliveroom.in", pass: "Olive@1234" },
  { label: "Manager", email: "manager@the-olive-room.zelvora", pass: "Staff@1234" },
  { label: "Waiter", email: "waiter@the-olive-room.zelvora", pass: "Staff@1234" },
  { label: "Chef (KDS)", email: "chef@the-olive-room.zelvora", pass: "Staff@1234" },
  { label: "Cashier (POS)", email: "cashier@the-olive-room.zelvora", pass: "Staff@1234" },
  { label: "Inventory", email: "stock@the-olive-room.zelvora", pass: "Staff@1234" },
];

export default function PortalLanding({
  restaurants = [],
  signedInRestaurant = null,
  onOpenDashboard,
  onAuthSuccess,
  onSignOut,
  onOpenCustomerQR,
}) {
  const [authTab, setAuthTab] = useState(""); // '' | 'signin' | 'signup'
  const [dirSearch, setDirSearch] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [err, setErr] = useState("");
  const [recoverySuccess, setRecoverySuccess] = useState("");

  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [recoveryForm, setRecoveryForm] = useState({ email: "", new_email: "", recovery_key: "", new_password: "" });
  const [signupForm, setSignupForm] = useState({
    name: "",
    owner_name: "",
    owner_email: "",
    password: "",
    confirmPassword: "",
    cuisine_type: "Contemporary Fine Dining",
    tagline: "Crafted fresh, served with warmth.",
    phone: "",
    address: "",
    gst_rate: "5",
    currency_symbol: "₹",
    logo_emoji: "🍽️",
    accent_color: "#C9824A",
    seed_sample_menu: true,
  });

  const openSignIn = (prefillEmail = "", prefillPass = "") => {
    setErr("");
    setRecoverySuccess("");
    setRecoveryForm({ email: "", new_email: "", recovery_key: "", new_password: "" });
    setShowPass(false);
    setLoginForm({ email: prefillEmail, password: prefillPass });
    setAuthTab("signin");
  };

  const openSignUp = () => {
    setErr("");
    setShowPass(false);
    setAuthTab("signup");
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const res = await api.login({
        email: loginForm.email.trim(),
        password: loginForm.password,
      });
      setAuthTab("");
      onAuthSuccess(res);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSuperAdminRecovery = async () => {
    setRecovering(true);
    setErr("");
    setRecoverySuccess("");
    try {
      const payload = {
        new_email: recoveryForm.new_email.trim(),
        recovery_key: recoveryForm.recovery_key,
        new_password: recoveryForm.new_password,
      };
      if (recoveryForm.email.trim()) {
        payload.email = recoveryForm.email.trim();
      }
      const result = await api.superAdminRecover(payload);
      setLoginForm((prev) => ({ ...prev, email: result.email || payload.new_email, password: "" }));
      setRecoveryForm({ email: "", new_email: "", recovery_key: "", new_password: "" });
      setRecoverySuccess(result.message || "Super Admin email and password updated. Sign in with your new credentials.");
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setRecovering(false);
    }
  };

  const handleSignUp = async (e) => {
    e.preventDefault();
    setErr("");
    if (signupForm.password.length < 6) {
      setErr("Password must be at least 6 characters.");
      return;
    }
    if (signupForm.password !== signupForm.confirmPassword) {
      setErr("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await api.signup({
        name: signupForm.name,
        owner_name: signupForm.owner_name,
        owner_email: signupForm.owner_email.trim(),
        password: signupForm.password,
        cuisine_type: signupForm.cuisine_type,
        tagline: signupForm.tagline,
        phone: signupForm.phone,
        address: signupForm.address,
        gst_rate: Number(signupForm.gst_rate || 5),
        currency_symbol: signupForm.currency_symbol,
        logo_emoji: signupForm.logo_emoji,
        accent_color: signupForm.accent_color,
        seed_sample_menu: signupForm.seed_sample_menu,
      });
      setAuthTab("");
      onAuthSuccess(res);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const passStrength =
    signupForm.password.length >= 10
      ? "Strong"
      : signupForm.password.length >= 6
      ? "Good"
      : signupForm.password.length > 0
      ? "Min 6 characters"
      : "";

  const activeRestaurants = restaurants.filter((restaurant) => restaurant.is_active !== false);
  const filteredRestaurants = activeRestaurants.filter((r) => {
    if (!dirSearch.trim()) return true;
    const q = dirSearch.toLowerCase();
    return `${r.name} ${r.cuisine_type} ${r.address} ${r.tagline}`.toLowerCase().includes(q);
  });

  return (
    <div className="portal-page">
      <header className="portal-nav">
        <ZelvoraLogo />

        <div className="portal-nav-actions">
          <button
            type="button"
            className="btn secondary"
            onClick={() => activeRestaurants[0] && onOpenCustomerQR(activeRestaurants[0].slug, "T01")}
          >
            <QrCode size={15} /> Experience Dining UI
          </button>

          {signedInRestaurant ? (
            <>
              <button type="button" className="btn primary" onClick={onOpenDashboard}>
                <Store size={15} /> Open {signedInRestaurant.name}
              </button>
              <button type="button" className="btn secondary" onClick={onSignOut}>
                <LogOut size={15} /> Sign Out
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn secondary" onClick={() => openSignIn()}>
                <LogIn size={15} /> Sign In
              </button>
              <button type="button" className="btn primary" onClick={openSignUp}>
                <Plus size={15} /> Sign Up Restaurant
              </button>
            </>
          )}
        </div>
      </header>

      <section className="portal-hero">
        <div className="hero-editorial-grid">
          <div className="hero-copy">
            <span className="hero-pill">
              <Sparkles size={12} /> LUXURY DINING &amp; RESTAURANT OS
            </span>
            <h1>
              Good Food. <span>Extraordinary</span> Moments.
            </h1>
            <p>
              A bespoke digital platform crafted for modern restaurants. Onboard your venue in seconds,
              present a tactile 3D menu, print table QR standees, orchestrate your kitchen, and delight
              guests with wait-time games.
            </p>
            <div className="hero-cta-row">
              {signedInRestaurant ? (
                <button type="button" className="btn primary large" onClick={onOpenDashboard}>
                  <Store size={17} /> Enter {signedInRestaurant.name}
                </button>
              ) : (
                <>
                  <button type="button" className="btn primary large" onClick={openSignUp}>
                    <Store size={17} /> Register Your Restaurant
                  </button>
                  <button type="button" className="btn secondary large" onClick={() => openSignIn()}>
                    <LogIn size={17} /> Owner Sign In
                  </button>
                </>
              )}
              {activeRestaurants[0] && (
                <button
                  type="button"
                  className="btn ghost large"
                  onClick={() => onOpenCustomerQR(activeRestaurants[0].slug, "T02")}
                >
                  <Gamepad2 size={17} /> Live Table QR + Games
                </button>
              )}
            </div>

            <div className="hero-features">
              <span><ShieldCheck size={14} /> Isolated Tenant Auth</span>
              <span><UtensilsCrossed size={14} /> Editorial 3D Menu</span>
              <span><QrCode size={14} /> Scannable Table QRs</span>
              <span><Gamepad2 size={14} /> Wait-Time Arcade</span>
              <span><ChefHat size={14} /> Live Kitchen Kanban</span>
            </div>
          </div>

          <div className="hero-visual-card">
            <img
              src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1200"
              alt="Curated culinary tasting table"
            />
            <div className="hero-visual-overlay">
              <span className="eyebrow">SEASONAL CURATION</span>
              <h3>Chef&apos;s Tasting Experience</h3>
              <p>Cinematic dish discovery, instant table ordering &amp; live kitchen telemetry.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="portal-directory">
        <div className="dir-head">
          <div>
            <span className="eyebrow">REGISTERED RESTAURANTS ON ZELVORA</span>
            <h2>Any restaurant can launch &amp; run their house here</h2>
          </div>
          <div className="portal-nav-actions">
            <div className="search" style={{ minWidth: 240 }}>
              <input
                placeholder="Search restaurant, cuisine, city..."
                value={dirSearch}
                onChange={(e) => setDirSearch(e.target.value)}
              />
            </div>
            <button type="button" className="btn secondary" onClick={openSignUp}>
              <Plus size={15} /> Register Restaurant
            </button>
          </div>
        </div>

        <div className="rest-grid">
          {filteredRestaurants.map((r) => {
            const isMine = signedInRestaurant?.id === r.id;
            const demo = DEMO_ACCOUNTS[r.slug];
            return (
              <div className="rest-card" key={r.id}>
                <div className="rest-card-top">
                  <div className="rest-monogram">
                    {(r.name || "Z").slice(0, 2)}
                  </div>
                  <div className="rest-title">
                    <h3>{r.name}</h3>
                    <small>{r.cuisine_type}</small>
                  </div>
                  <span className="rest-badge">
                    {isMine ? "ACTIVE" : r.is_demo ? "SHOWCASE" : "LIVE"}
                  </span>
                </div>
                <p className="rest-tagline">{r.tagline}</p>
                <div className="rest-meta">
                  <span>{r.menu_count || 0} Dishes</span>
                  <span>•</span>
                  <span>{r.table_count || 0} Tables</span>
                  <span>•</span>
                  <span>GST {r.gst_rate}%</span>
                </div>
                <div className="rest-actions">
                  {isMine ? (
                    <button type="button" className="btn primary" onClick={onOpenDashboard}>
                      Enter Console <ArrowRight size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => openSignIn(demo ? demo.email : "", "")}
                    >
                      <LogIn size={15} /> Owner Sign In
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => onOpenCustomerQR(r.slug, "T01")}
                  >
                    <QrCode size={15} /> Dine / QR
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => onOpenCustomerQR(r.slug, "Takeaway")}
                  >
                    Takeaway
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {authTab && (
        <div className="overlay center-modal" onClick={() => setAuthTab("")}>
          <div
            className={`modal ${authTab === "signup" ? "wide-modal" : ""}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-head">
              <div>
                <span className="eyebrow">
                  {authTab === "signin" ? "RESTAURANT OWNER ACCESS" : "CREATE YOUR VENUE"}
                </span>
                <h2>{authTab === "signin" ? "Sign in to Zelvora OS" : "Register Restaurant Account"}</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setAuthTab("")}>
                <X size={18} />
              </button>
            </div>

            <div className="auth-switch-tabs">
              <button
                type="button"
                className={authTab === "signin" ? "active" : ""}
                onClick={() => {
                  setErr("");
                  setAuthTab("signin");
                }}
              >
                <LogIn size={14} /> Sign In
              </button>
              <button
                type="button"
                className={authTab === "signup" ? "active" : ""}
                onClick={() => {
                  setErr("");
                  setAuthTab("signup");
                }}
              >
                <Store size={14} /> Sign Up Restaurant
              </button>
            </div>

            {err && <div className="error">{err}</div>}

            {authTab === "signin" ? (
              <div>
                <form onSubmit={handleSignIn}>
                  <label>
                    Owner Email Address
                    <div className="input-icon-wrap">
                      <Mail size={15} />
                      <input
                        type="email"
                        required
                        placeholder="owner@restaurant.com"
                        value={loginForm.email}
                        onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                        autoFocus
                      />
                    </div>
                  </label>

                  <label>
                    Password
                    <div className="input-icon-wrap">
                      <Lock size={15} />
                      <input
                        type="password"
                        required
                        placeholder="Enter your password"
                        value={loginForm.password}
                        onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                      />
                    </div>
                  </label>

                  <div className="demo-fill-box">
                    <small>Quick role sign-in (The Olive Room):</small>
                    <div className="demo-fill-btns">
                      {ROLE_QUICK_LOGINS.map((acc) => (
                        <button
                          key={acc.label}
                          type="button"
                          className="filter-pill"
                          onClick={() => setLoginForm({ email: acc.email, password: acc.pass })}
                        >
                          {acc.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button type="submit" disabled={busy} className="btn primary full">
                    {busy ? "Signing in..." : "Sign In to Console"}
                  </button>

                  <div className="auth-footer-link">
                    New venue on Zelvora?{" "}
                    <button type="button" className="text-btn" onClick={openSignUp}>
                      Create an account
                    </button>
                  </div>
                </form>

                <details className="super-admin-recovery">
                  <summary>Super Admin Recovery</summary>
                  <p>Reset both Super Admin email and password using the server recovery key.</p>
                  {recoverySuccess && <div className="success">{recoverySuccess}</div>}
                  <label>
                    Current Super Admin Email (optional)
                    <input
                      type="email"
                      autoComplete="off"
                      placeholder="Leave blank to match primary Super Admin"
                      value={recoveryForm.email}
                      onChange={(e) => setRecoveryForm({ ...recoveryForm, email: e.target.value })}
                    />
                  </label>
                  <label>
                    New Super Admin Email *
                    <input
                      type="email"
                      required
                      autoComplete="username"
                      placeholder="new-admin@domain.com"
                      value={recoveryForm.new_email}
                      onChange={(e) => setRecoveryForm({ ...recoveryForm, new_email: e.target.value })}
                    />
                  </label>
                  <label>
                    Server Recovery Key *
                    <input
                      type="password"
                      required
                      autoComplete="off"
                      value={recoveryForm.recovery_key}
                      onChange={(e) => setRecoveryForm({ ...recoveryForm, recovery_key: e.target.value })}
                    />
                  </label>
                  <label>
                    New Password * (min 10 characters)
                    <input
                      type="password"
                      required
                      minLength={10}
                      autoComplete="new-password"
                      value={recoveryForm.new_password}
                      onChange={(e) => setRecoveryForm({ ...recoveryForm, new_password: e.target.value })}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn secondary full"
                    disabled={
                      recovering ||
                      !recoveryForm.new_email.trim() ||
                      !recoveryForm.recovery_key.trim() ||
                      recoveryForm.new_password.length < 10
                    }
                    onClick={handleSuperAdminRecovery}
                  >
                    {recovering ? "Updating Super Admin..." : "Reset Super Admin Email & Password"}
                  </button>
                </details>
              </div>
            ) : (
              <form onSubmit={handleSignUp} className="reg-form-grid">
                <label>
                  Restaurant Name *
                  <input
                    required
                    placeholder="e.g., Atelier Ember"
                    value={signupForm.name}
                    onChange={(e) => setSignupForm({ ...signupForm, name: e.target.value })}
                  />
                </label>
                <label>
                  Owner Full Name *
                  <input
                    required
                    placeholder="e.g., Riya Verma"
                    value={signupForm.owner_name}
                    onChange={(e) => setSignupForm({ ...signupForm, owner_name: e.target.value })}
                  />
                </label>
                <label className="full-span">
                  Owner Email Address *
                  <div className="input-icon-wrap">
                    <Mail size={15} />
                    <input
                      type="email"
                      required
                      placeholder="you@yourrestaurant.com"
                      value={signupForm.owner_email}
                      onChange={(e) => setSignupForm({ ...signupForm, owner_email: e.target.value })}
                    />
                  </div>
                </label>

                <label>
                  Password * {passStrength && <em className="strength-tag">{passStrength}</em>}
                  <div className="input-icon-wrap">
                    <Lock size={15} />
                    <input
                      type={showPass ? "text" : "password"}
                      required
                      minLength={6}
                      placeholder="Min 6 characters"
                      value={signupForm.password}
                      onChange={(e) => setSignupForm({ ...signupForm, password: e.target.value })}
                    />
                    <button type="button" className="eye-btn" onClick={() => setShowPass((v) => !v)}>
                      {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </label>

                <label>
                  Confirm Password *
                  <div className="input-icon-wrap">
                    <Lock size={15} />
                    <input
                      type={showPass ? "text" : "password"}
                      required
                      placeholder="Re-enter password"
                      value={signupForm.confirmPassword}
                      onChange={(e) => setSignupForm({ ...signupForm, confirmPassword: e.target.value })}
                    />
                  </div>
                </label>

                <label>
                  Cuisine Type
                  <input
                    placeholder="e.g., Modern Indian, Bistro"
                    value={signupForm.cuisine_type}
                    onChange={(e) => setSignupForm({ ...signupForm, cuisine_type: e.target.value })}
                  />
                </label>
                <label>
                  Currency
                  <select
                    value={signupForm.currency_symbol}
                    onChange={(e) => setSignupForm({ ...signupForm, currency_symbol: e.target.value })}
                  >
                    <option value="₹">₹ INR (India)</option>
                    <option value="$">$ USD (US/Global)</option>
                    <option value="€">€ EUR (Europe)</option>
                    <option value="£">£ GBP (UK)</option>
                    <option value="AED ">AED (UAE)</option>
                  </select>
                </label>
                <label>
                  Tax / GST Rate (%)
                  <input
                    type="number"
                    min="0"
                    max="28"
                    step="0.5"
                    value={signupForm.gst_rate}
                    onChange={(e) => setSignupForm({ ...signupForm, gst_rate: e.target.value })}
                  />
                </label>

                <label>
                  Phone
                  <input
                    placeholder="+91 98..."
                    value={signupForm.phone}
                    onChange={(e) => setSignupForm({ ...signupForm, phone: e.target.value })}
                  />
                </label>
                <label>
                  Address
                  <input
                    placeholder="Street, Area, City"
                    value={signupForm.address}
                    onChange={(e) => setSignupForm({ ...signupForm, address: e.target.value })}
                  />
                </label>

                <div className="full-span picker-row">
                  <div>
                    <small>Culinary Emblem</small>
                    <div className="emoji-picker">
                      {BRAND_MARKS.map(({ key, label, Icon }) => (
                        <button
                          type="button"
                          key={key}
                          title={label}
                          className={signupForm.logo_emoji === key ? "active" : ""}
                          onClick={() => setSignupForm({ ...signupForm, logo_emoji: key })}
                        >
                          <Icon size={15} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <small>Brand Accent</small>
                    <div className="color-picker">
                      {ACCENTS.map((col) => (
                        <button
                          type="button"
                          key={col}
                          className={signupForm.accent_color === col ? "active" : ""}
                          style={{ background: col }}
                          onClick={() => setSignupForm({ ...signupForm, accent_color: col })}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <label className="checkbox-row full-span">
                  <input
                    type="checkbox"
                    checked={signupForm.seed_sample_menu}
                    onChange={(e) => setSignupForm({ ...signupForm, seed_sample_menu: e.target.checked })}
                  />
                  <span>Initialize with 6 curated dishes &amp; 8 QR tables</span>
                </label>

                <button type="submit" disabled={busy} className="btn primary full full-span">
                  {busy ? "Creating restaurant account..." : "Create Account & Launch Console"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

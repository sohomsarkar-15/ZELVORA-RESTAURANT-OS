import React, { useEffect, useMemo, useState } from "react";
import {
  ShoppingBag,
  Gamepad2,
  UtensilsCrossed,
  ArrowLeft,
  Sparkles,
  CheckCircle2,
  X,
  Tag,
  Bell,
  Clock,
  MapPin,
  Heart,
  Search,
  Star,
  Plus,
  User,
  Award,
  SlidersHorizontal,
  Receipt,
  MessageSquare,
} from "lucide-react";
import { api, connectRealtime, money } from "../api";
import MoveableMenu from "./MoveableMenu";
import WaitTimeGames from "./WaitTimeGames";
import DishDetailScreen from "./DishDetailScreen";
import { CategoryIcon, GourmetDishVisual, DietaryDot, getDishRating, getTimeGreeting } from "../utils/foodArt";

const AMENITY_TYPES = [
  "Waiter Assistance",
  "Chilled Water",
  "Extra Plate",
  "Cutlery & Napkins",
  "Extra Sauce",
  "Child Seat",
  "Wi-Fi Password",
  "Complaint / Issue",
];

export default function CustomerQRView({ slug, tableLabel = "T01", qrToken = "", onExit }) {
  const isTakeaway = tableLabel.toLowerCase() === "takeaway";
  const [restaurant, setRestaurant] = useState(null);
  const [menu, setMenu] = useState([]);
  const [session, setSession] = useState(null);
  const [sessionOrders, setSessionOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("menu"); // 'menu' | 'wishlist' | 'orders' | 'games'
  const [cart, setCart] = useState([]);
  const [wishlist, setWishlist] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`zaica_wish_${slug}`) || "[]");
    } catch {
      return [];
    }
  });
  const [activeDish, setActiveDish] = useState(null);
  const [showCart, setShowCart] = useState(false);
  const [showAmenities, setShowAmenities] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [pickupTime, setPickupTime] = useState("ASAP (20 mins)");
  const [packagingPref, setPackagingPref] = useState("Eco Biodegradable Box");
  const [notes, setNotes] = useState("");
  const [rewardCode, setRewardCode] = useState("");
  const [publicOffers, setPublicOffers] = useState({ game_rewards_enabled: false, coupons: [], game_rewards: [] });
  const [couponError, setCouponError] = useState("");

  const [fbForm, setFbForm] = useState({ rating: 5, category: "Food", comment: "" });
  const [amenityNote, setAmenityNote] = useState("");
  const [selectedAmenity, setSelectedAmenity] = useState("");
  const [customAmenity, setCustomAmenity] = useState("");
  const [sendingAmenity, setSendingAmenity] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [heroSearch, setHeroSearch] = useState("");
  const [heroCategory, setHeroCategory] = useState("All");
  const [heroDietary, setHeroDietary] = useState("All");

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    async function load() {
      try {
        const pubPromise = api.getPublicCoupons(slug).catch(() => null);
        if (isTakeaway) {
          const [r, m, pub] = await Promise.all([api.getRestaurant(slug), api.getMenu(slug), pubPromise]);
          if (!alive) return;
          setRestaurant(r);
          setMenu(m);
          if (pub) setPublicOffers(pub);
        } else {
          const [qrRes, m, pub] = await Promise.all([
            api.openQrSession(slug, {
              table_label: tableLabel,
              qr_token: qrToken,
              customer_name: `Table ${tableLabel} Guest`,
            }),
            api.getMenu(slug),
            pubPromise,
          ]);
          if (!alive) return;
          setRestaurant(qrRes.restaurant);
          setSession(qrRes.session);
          setSessionOrders(qrRes.orders || []);
          setMenu(m);
          if (pub) setPublicOffers(pub);
        }
      } catch (e) {
        if (alive) setError(e.message);
      } finally {
        if (alive) setLoading(false);
      }
    }
    load();
    return () => {
      alive = false;
    };
  }, [slug, tableLabel, qrToken, isTakeaway]);

  useEffect(() => {
    try {
      localStorage.setItem(`zaica_wish_${slug}`, JSON.stringify(wishlist));
    } catch {
      // ignore
    }
  }, [wishlist, slug]);

  const refreshActiveOrders = async () => {
    if (!sessionOrders.length) return;
    try {
      const updated = await Promise.all(
        sessionOrders.map((o) => api.trackOrder(slug, o.order_number).catch(() => o))
      );
      setSessionOrders(updated);
    } catch {
      // ignore
    }
  };

  // Real-time WebSocket + fallback polling for active orders
  useEffect(() => {
    const disconnect = connectRealtime(slug, (msg) => {
      if (msg.event === "order.updated" || msg.event === "payment.completed") {
        refreshActiveOrders();
      }
    });
    const timer = setInterval(refreshActiveOrders, 5000);
    return () => {
      disconnect();
      clearInterval(timer);
    };
  }, [slug, sessionOrders.length]);

  const activeOrder = sessionOrders[0] || null;

  const toggleWishlist = (dishId) => {
    setWishlist((prev) =>
      prev.includes(dishId) ? prev.filter((id) => id !== dishId) : [...prev, dishId]
    );
  };

  const addItem = (item, qtyDelta = 1) => {
    setCart((old) => {
      const found = old.find((x) => x.id === item.id);
      return found
        ? old.map((x) => (x.id === item.id ? { ...x, qty: x.qty + qtyDelta } : x))
        : [...old, { ...item, qty: qtyDelta, customization: "" }];
    });
    notify(`Added ${item.name} to your order`);
  };

  const addCustomizedItem = (item, qty, customPrice, customNotes) => {
    setCart((old) => {
      const found = old.find((x) => x.id === item.id);
      return found
        ? old.map((x) => (x.id === item.id ? { ...x, qty: x.qty + qty, customization: customNotes } : x))
        : [...old, { ...item, qty, customization: customNotes }];
    });
    notify(`Customized ${item.name} added (${qty})`);
  };

  const removeItem = (item) => {
    setCart((old) =>
      old
        .map((x) => (x.id === item.id ? { ...x, qty: x.qty - 1 } : x))
        .filter((x) => x.qty > 0)
    );
  };

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(menu.map((x) => x.category).filter(Boolean)))],
    [menu]
  );

  const featuredDishes = useMemo(
    () => menu.filter((m) => m.is_featured || m.badge).slice(0, 6),
    [menu]
  );

  const bestSellers = useMemo(() => menu.filter((m) => m.available).slice(0, 4), [menu]);
  const wishlistItems = useMemo(() => menu.filter((m) => wishlist.includes(m.id)), [menu, wishlist]);

  const gstRate = restaurant?.gst_rate ?? 5;
  const symbol = restaurant?.currency_symbol || "₹";
  const subtotal = cart.reduce((s, x) => s + (x.discounted_price || x.price) * x.qty, 0);
  const codeUp = rewardCode.trim().toUpperCase();
  const matchedCoupon = (publicOffers.coupons || []).find((c) => c.code === codeUp);
  let discount = 0;
  if (matchedCoupon && subtotal >= (matchedCoupon.min_order_amount || 0)) {
    if (matchedCoupon.discount_type === "FLAT") {
      discount = Math.min(subtotal, Number(matchedCoupon.discount_value || 0));
    } else {
      discount = Math.round(subtotal * (Number(matchedCoupon.discount_value || 0) / 100) * 100) / 100;
      if (matchedCoupon.max_discount > 0) {
        discount = Math.min(discount, Number(matchedCoupon.max_discount));
      }
    }
  }
  const taxable = Math.max(0, subtotal - discount);
  const tax = taxable * (gstRate / 100);
  const total = taxable + tax;
  const itemCount = cart.reduce((s, x) => s + x.qty, 0);

  const placeOrder = async (e) => {
    e.preventDefault();
    if (!cart.length) return;
    setBusy(true);
    try {
      const order = await api.createOrder(slug, {
        table_label: isTakeaway ? "Takeaway" : tableLabel,
        customer: customerName.trim() || (isTakeaway ? "Takeaway Guest" : `Table ${tableLabel} Guest`),
        customer_phone: customerPhone,
        order_type: isTakeaway ? "TAKEAWAY" : "DINE_IN",
        source: isTakeaway ? "TAKEAWAY_WEB" : "QR",
        qr_token: qrToken,
        session_token: session?.session_token || "",
        pickup_time: isTakeaway ? pickupTime : "",
        packaging_pref: isTakeaway ? packagingPref : "",
        notes,
        reward_code: rewardCode,
        items: cart.map((x) => ({ item_id: x.id, quantity: x.qty, customization: x.customization || "" })),
      });
      setSessionOrders((prev) => [order, ...prev]);
      setCart([]);
      setShowCart(false);
      setTab("games");
      notify(
        isTakeaway
          ? `Takeaway order ${order.order_number} placed! Pickup OTP: ${order.pickup_otp}`
          : `Order ${order.order_number} sent to your waiter for verification`
      );
    } catch (ex) {
      notify(ex.message);
    } finally {
      setBusy(false);
    }
  };

  const sendAmenity = async () => {
    const requestType = customAmenity.trim() || selectedAmenity;
    if (!requestType || sendingAmenity) return;
    setSendingAmenity(true);
    try {
      await api.createAmenity(slug, {
        table_label: tableLabel,
        session_token: session?.session_token || "",
        request_type: requestType,
        priority: requestType === "Complaint / Issue" ? "HIGH" : "NORMAL",
        notes: amenityNote.trim(),
      });
      setAmenityNote("");
      setSelectedAmenity("");
      setCustomAmenity("");
      setShowAmenities(false);
      notify(`${requestType} sent to your table waiter`);
    } catch (ex) {
      notify(ex.message);
    } finally {
      setSendingAmenity(false);
    }
  };

  const requestBill = async () => {
    if (!session?.session_token) {
      notify("Place an order first or ask your waiter for assistance.");
      return;
    }
    try {
      await api.requestSessionBill(slug, session.session_token);
      refreshActiveOrders();
      notify("Bill requested — waiter & cashier notified!");
    } catch (ex) {
      notify(ex.message);
    }
  };

  if (error) {
    return (
      <div className="customer-shell">
        <div className="panel" style={{ maxWidth: 520, margin: "60px auto" }}>
          <h3>QR Session Notice</h3>
          <p>{error}</p>
          {onExit && (
            <button type="button" className="btn primary" onClick={onExit}>
              Return to Portal
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="customer-shell">
      <header className="customer-topbar">
        <div className="cust-brand-wrap">
          {onExit && (
            <button type="button" className="icon-btn" onClick={onExit} title="Back">
              <ArrowLeft size={17} />
            </button>
          )}
          <div className="rest-monogram small">{(restaurant?.name || "Z").slice(0, 2)}</div>
          <div>
            <b>{restaurant?.name || "Loading Venue"}</b>
            <small className="location-line">
              <MapPin size={11} /> {isTakeaway ? "Takeaway & Pickup Counter" : restaurant?.address || `Table ${tableLabel}`}
            </small>
          </div>
        </div>

        <div className="cust-right-pills">
          <span className="table-qr-pill">{isTakeaway ? "TAKEAWAY" : `TABLE ${tableLabel}`}</span>
          {!isTakeaway && (
            <button
              type="button"
              className="btn secondary compact"
              onClick={() => setShowAmenities(true)}
            >
              <Bell size={14} /> Amenities
            </button>
          )}
          <button type="button" className="icon-btn" onClick={() => setTab("wishlist")} title="Saved favorites">
            <Heart size={16} />
            {wishlist.length > 0 && <em className="dot-count">{wishlist.length}</em>}
          </button>
          <button type="button" className="icon-btn" onClick={() => setShowFeedback(true)} title="Feedback">
            <MessageSquare size={15} />
          </button>
        </div>
      </header>

      <div className="customer-nav-tabs">
        <button type="button" className={tab === "menu" ? "active" : ""} onClick={() => setTab("menu")}>
          <UtensilsCrossed size={15} /> Curated Menu
        </button>
        <button type="button" className={tab === "orders" ? "active" : ""} onClick={() => setTab("orders")}>
          <Receipt size={15} /> Orders ({sessionOrders.length})
        </button>
        <button type="button" className={tab === "wishlist" ? "active" : ""} onClick={() => setTab("wishlist")}>
          <Heart size={15} /> Favorites ({wishlist.length})
        </button>
        <button type="button" className={tab === "games" ? "active" : ""} onClick={() => setTab("games")}>
          <Gamepad2 size={15} />
          <span>{activeOrder ? "Live Tracker & Arcade" : "Lounge Arcade"}</span>
          {activeOrder && <em className="pulse-badge">{activeOrder.status.replaceAll("_", " ")}</em>}
        </button>
      </div>

      <main className="customer-content">
        {activeOrder && tab === "menu" && (
          <div className="active-order-strip" onClick={() => setTab("games")}>
            <Clock size={16} />
            <span>
              Order <b>{activeOrder.order_number}</b> · <b>{activeOrder.status.replaceAll("_", " ")}</b>
              {activeOrder.pickup_otp ? ` · Pickup OTP: ${activeOrder.pickup_otp}` : ""}
            </span>
            <button type="button" className="btn primary compact">
              Track &amp; Play
            </button>
          </div>
        )}

        {loading ? (
          <div className="skeleton-wrap">
            <div className="skeleton-hero" />
            <div className="gourmet-grid">
              {[1, 2, 3, 4].map((n) => (
                <div className="skeleton-card" key={n} />
              ))}
            </div>
          </div>
        ) : tab === "menu" ? (
          <>
            <section className="discovery-hero">
              <div className="greeting-row">
                <div>
                  <span className="eyebrow">
                    {getTimeGreeting().toUpperCase()} · {isTakeaway ? "EXPRESS TAKEAWAY" : `TABLE ${tableLabel} SESSION`}
                  </span>
                  <h1 className="editorial-headline">Good Food. Extraordinary Moments.</h1>
                </div>
                <div className="head-buttons">
                  {!isTakeaway && sessionOrders.length > 0 && (
                    <button type="button" className="btn secondary" onClick={requestBill}>
                      <Receipt size={15} /> Request Bill
                    </button>
                  )}
                  <button type="button" className="btn secondary" onClick={() => setTab("games")}>
                    <Sparkles size={15} /> Lounge Arcade
                  </button>
                </div>
              </div>

              <div className="hero-search-row">
                <div className="rounded-search">
                  <Search size={17} />
                  <input
                    placeholder="Search dishes, ingredients, allergens..."
                    value={heroSearch}
                    onChange={(e) => setHeroSearch(e.target.value)}
                  />
                  {heroSearch && (
                    <button type="button" className="clear-search-btn" onClick={() => setHeroSearch("")}>
                      <X size={14} />
                    </button>
                  )}
                </div>
                <div className="dietary-pills">
                  <SlidersHorizontal size={14} className="filter-icon-muted" />
                  {["All", "Veg", "Non-Veg", "Vegan"].map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={heroDietary === d ? "filter-pill active" : "filter-pill"}
                      onClick={() => setHeroDietary(d)}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cat-icon-strip">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={heroCategory === cat ? "cat-icon-pill active" : "cat-icon-pill"}
                    onClick={() => setHeroCategory(cat)}
                  >
                    <span className="cat-icon-circle">
                      <CategoryIcon category={cat} size={15} />
                    </span>
                    <span>{cat}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="seasonal-banner">
              <img
                src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=1400"
                alt="Seasonal Tasting Menu"
              />
              <div className="seasonal-overlay">
                <div className="seasonal-copy">
                  <span className="luxury-badge">
                    <Award size={12} /> SEASONAL CHEF&apos;S COLLECTION
                  </span>
                  <h2>Autumn Harvest &amp; Wood-Fired Pairing</h2>
                  <p>
                    Enjoy 5% off with <b>WELCOME5</b>, or unlock up to 10% off in our Wait-Time Lounge Arcade.
                  </p>
                  <div className="seasonal-actions">
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => {
                        setRewardCode("WELCOME5");
                        notify("WELCOME5 applied to your plate");
                      }}
                    >
                      Apply WELCOME5
                    </button>
                    {featuredDishes[0] && (
                      <button type="button" className="btn secondary" onClick={() => setActiveDish(featuredDishes[0])}>
                        Explore Signature Dish
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {featuredDishes.length > 0 && heroCategory === "All" && !heroSearch && (
              <section className="editorial-section">
                <div className="section-title-row">
                  <div>
                    <span className="eyebrow">CURATED SELECTION</span>
                    <h2>Chef&apos;s Recommendations</h2>
                  </div>
                  <span className="section-sub">Tap any dish for ingredients, allergens &amp; customization</span>
                </div>
                <div className="horizontal-showcase">
                  {featuredDishes.map((item) => (
                    <div className="showcase-mini-card" key={item.id} onClick={() => setActiveDish(item)}>
                      <div className="showcase-mini-img">
                        <GourmetDishVisual src={item.image} category={item.category} name={item.name} />
                        <button
                          type="button"
                          className={`wish-btn-float ${wishlist.includes(item.id) ? "liked" : ""}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleWishlist(item.id);
                          }}
                          aria-label="Toggle favorite"
                        >
                          <Heart size={14} fill={wishlist.includes(item.id) ? "currentColor" : "none"} />
                        </button>
                      </div>
                      <div className="showcase-mini-body">
                        <div className="gourmet-cat-row">
                          <DietaryDot dietary={item.dietary} />
                          <span className="rating-mini">
                            <Star size={11} fill="currentColor" /> {getDishRating(item)}
                          </span>
                        </div>
                        <h4>{item.name}</h4>
                        <div className="showcase-mini-foot">
                          <strong>{money(item.price, symbol)}</strong>
                          <button
                            type="button"
                            className="mini-add-circle"
                            onClick={(e) => {
                              e.stopPropagation();
                              addItem(item);
                            }}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="editorial-section">
              <div className="section-title-row">
                <div>
                  <span className="eyebrow">COMPLETE COLLECTION</span>
                  <h2>Explore &amp; Place Additional Orders Anytime</h2>
                </div>
                <span className="section-sub">3D Grid, Orbit Stage &amp; Moveable Board</span>
              </div>

              <MoveableMenu
                items={menu}
                cart={cart}
                mode="customer"
                currencySymbol={symbol}
                externalSearch={heroSearch}
                onExternalSearchChange={setHeroSearch}
                externalCategory={heroCategory}
                onExternalCategoryChange={setHeroCategory}
                externalDietary={heroDietary}
                onExternalDietaryChange={setHeroDietary}
                wishlist={wishlist}
                onToggleWishlist={toggleWishlist}
                onInspectDish={(item) => setActiveDish(item)}
                onAdd={addItem}
                onRemove={removeItem}
              />
            </section>
          </>
        ) : tab === "orders" ? (
          <section className="editorial-section">
            <div className="section-title-row">
              <div>
                <span className="eyebrow">{isTakeaway ? "TAKEAWAY ORDERS" : `TABLE ${tableLabel} SESSION`}</span>
                <h2>Your Current Orders</h2>
              </div>
              <div className="head-buttons">
                {!isTakeaway && sessionOrders.length > 0 && (
                  <button type="button" className="btn primary" onClick={requestBill}>
                    <Receipt size={15} /> Request Bill
                  </button>
                )}
                <button type="button" className="btn secondary" onClick={() => setTab("menu")}>
                  + Add More Dishes
                </button>
              </div>
            </div>

            {sessionOrders.length ? (
              <div className="orders-list">
                {sessionOrders.map((o) => (
                  <div className="order-card" key={o.id}>
                    <div className="order-card-top">
                      <div>
                        <b>{o.order_number}</b>
                        <small>{new Date(o.created_at).toLocaleTimeString()}</small>
                      </div>
                      <span className="status">{o.status.replaceAll("_", " ")}</span>
                    </div>
                    {o.pickup_otp && (
                      <div className="order-note">Takeaway Handover OTP: <b>{o.pickup_otp}</b> · {o.pickup_time}</div>
                    )}
                    <div className="order-lines">
                      {JSON.parse(o.items_json || "[]").map((x, i) => (
                        <span key={i}>{x.quantity} × {x.name}</span>
                      ))}
                    </div>
                    <div className="order-card-bottom">
                      <b>{money(o.total, symbol)}</b>
                      <span className={o.payment_status === "PAID" ? "paid" : "unpaid"}>{o.payment_status}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="panel empty">No orders placed in this session yet.</div>
            )}
          </section>
        ) : tab === "wishlist" ? (
          <section className="editorial-section">
            <div className="section-title-row">
              <div>
                <span className="eyebrow">SAVED FOR YOUR TABLE</span>
                <h2>Your Favorite Dishes</h2>
              </div>
              <button type="button" className="btn secondary" onClick={() => setTab("menu")}>
                Browse Full Menu
              </button>
            </div>
            {wishlistItems.length ? (
              <MoveableMenu
                items={wishlistItems}
                cart={cart}
                mode="customer"
                currencySymbol={symbol}
                wishlist={wishlist}
                onToggleWishlist={toggleWishlist}
                onInspectDish={(item) => setActiveDish(item)}
                onAdd={addItem}
                onRemove={removeItem}
              />
            ) : (
              <div className="panel empty">Tap the heart icon on any dish to save your favorites.</div>
            )}
          </section>
        ) : (
          <WaitTimeGames
            slug={slug}
            tableLabel={tableLabel}
            customerName={customerName || `Table ${tableLabel}`}
            activeOrder={activeOrder}
            publicOffers={publicOffers}
            onApplyReward={(code) => {
              setRewardCode(code);
              setTab("menu");
              setShowCart(true);
              notify(`Voucher ${code} applied to your order`);
            }}
          />
        )}
      </main>

      {itemCount > 0 && (
        <div className="floating-cart-bar" onClick={() => setShowCart(true)}>
          <div>
            <b>{itemCount} {itemCount === 1 ? "dish" : "dishes"} on your plate</b>
            <small>{isTakeaway ? "Takeaway" : `Table ${tableLabel}`} · Incl. {gstRate}% GST</small>
          </div>
          <button type="button" className="btn primary">
            <ShoppingBag size={15} /> View Plate · {money(total, symbol)}
          </button>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label="Dining Navigation">
        <button type="button" className={tab === "menu" ? "active" : ""} onClick={() => setTab("menu")}>
          <UtensilsCrossed size={18} />
          <span>Menu</span>
        </button>
        <button type="button" className={tab === "orders" ? "active" : ""} onClick={() => setTab("orders")}>
          <Receipt size={18} />
          <span>Orders</span>
        </button>
        <button type="button" className={tab === "games" ? "active" : ""} onClick={() => setTab("games")}>
          <Gamepad2 size={18} />
          <span>Arcade</span>
        </button>
        <button type="button" className={showCart ? "active" : ""} onClick={() => setShowCart(true)}>
          <ShoppingBag size={18} />
          <span>Plate ({itemCount})</span>
        </button>
      </nav>

      {activeDish && (
        <DishDetailScreen
          item={activeDish}
          currencySymbol={symbol}
          isWishlisted={wishlist.includes(activeDish.id)}
          onToggleWishlist={toggleWishlist}
          onAddCustomized={addCustomizedItem}
          onClose={() => setActiveDish(null)}
        />
      )}

      {/* CHECKOUT DRAWER */}
      {showCart && (
        <div className="overlay" onClick={() => setShowCart(false)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <span className="eyebrow">{isTakeaway ? "EXPRESS TAKEAWAY" : `TABLE ${tableLabel} ORDER`}</span>
                <h2>Your Table Plate</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowCart(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="pos-menu">
              {cart.length ? (
                cart.map((x) => (
                  <div className="cart-line detailed" key={x.id}>
                    <div>
                      <b>{x.name}</b>
                      <small>{money(x.price, symbol)} × {x.qty} {x.customization ? `· ${x.customization}` : ""}</small>
                    </div>
                    <div className="qty-stepper small">
                      <button type="button" onClick={() => removeItem(x)}>-</button>
                      <span>{x.qty}</span>
                      <button type="button" onClick={() => addItem(x)}>+</button>
                    </div>
                    <strong>{money(x.price * x.qty, symbol)}</strong>
                  </div>
                ))
              ) : (
                <div className="empty">Your plate is empty.</div>
              )}
            </div>

            <form onSubmit={placeOrder} className="cart">
              <div className="pos-top-fields">
                <label className="field-label">
                  Your Name
                  <input placeholder="e.g., Aarav" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                </label>
                <label className="field-label">
                  Phone (Loyalty)
                  <input placeholder="+91 98..." value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
                </label>
              </div>
              {isTakeaway && (
                <div className="pos-top-fields">
                  <label className="field-label">
                    Pickup Window
                    <select value={pickupTime} onChange={(e) => setPickupTime(e.target.value)}>
                      <option>ASAP (20 mins)</option>
                      <option>In 45 mins</option>
                      <option>In 1 hour</option>
                    </select>
                  </label>
                  <label className="field-label">
                    Packaging
                    <select value={packagingPref} onChange={(e) => setPackagingPref(e.target.value)}>
                      <option>Eco Biodegradable Box</option>
                      <option>Zero Cutlery</option>
                      <option>Gift Pack</option>
                    </select>
                  </label>
                </div>
              )}
              <label className="field-label">
                Kitchen Instructions
                <input placeholder="Allergies, spice preference..." value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
              <label className="field-label">
                Coupon / Offer Code
                <div className="promo-input-row">
                  <Tag size={14} />
                  <input
                    placeholder={(publicOffers.coupons || []).length ? "Enter or pick an offer below" : "Enter coupon code (optional)"}
                    value={rewardCode}
                    onChange={(e) => {
                      setRewardCode(e.target.value.toUpperCase());
                      setCouponError("");
                    }}
                  />
                  {rewardCode.trim() && (
                    <button
                      type="button"
                      className="btn secondary compact"
                      onClick={async () => {
                        try {
                          const res = await api.validateCoupon(slug, { code: rewardCode.trim(), subtotal });
                          setCouponError("");
                          notify(`Coupon ${res.coupon.code} applied (-${money(res.discount, symbol)})`);
                        } catch (ex) {
                          setCouponError(ex.message);
                        }
                      }}
                    >
                      Verify
                    </button>
                  )}
                </div>
              </label>
              {couponError && <small style={{ color: "var(--error)", display: "block", marginBottom: 6 }}>{couponError}</small>}
              {(publicOffers.coupons || []).length > 0 && (
                <div className="dietary-pills" style={{ marginBottom: 10 }}>
                  {publicOffers.coupons.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`filter-pill ${codeUp === c.code ? "active" : ""}`}
                      onClick={() => {
                        setRewardCode(c.code);
                        setCouponError("");
                      }}
                    >
                      {c.code} · {c.discount_type === "FLAT" ? money(c.discount_value, symbol) : `${c.discount_value}%`} off
                    </button>
                  ))}
                </div>
              )}

              <div className="cart-totals">
                <div><span>Subtotal</span><b>{money(subtotal, symbol)}</b></div>
                {discount > 0 && <div className="discount-row"><span>Coupon ({codeUp})</span><b>−{money(discount, symbol)}</b></div>}
                <div><span>GST ({gstRate}%)</span><b>{money(tax, symbol)}</b></div>
                <div className="grand"><span>Total</span><b>{money(total, symbol)}</b></div>
              </div>

              <button type="submit" disabled={busy || !cart.length} className="btn primary full">
                {busy ? "Sending order..." : `Place Order · ${money(total, symbol)}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CUSTOMER AMENITIES MODAL */}
      {showAmenities && (
        <div className="overlay center-modal" onClick={() => setShowAmenities(false)}>
          <div className="modal wide-modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <span className="eyebrow">TABLE {tableLabel} HOSPITALITY</span>
                <h2>Request Table Amenities</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowAmenities(false)}><X /></button>
            </div>
            <p style={{ margin: "0 0 10px", color: "var(--text-secondary)" }}>
              Select an option or type your own request.
            </p>
            <label style={{ marginBottom: 14 }}>
              Type your request
              <input
                placeholder="e.g., Please bring a high chair"
                value={customAmenity}
                maxLength={60}
                onChange={(e) => {
                  setCustomAmenity(e.target.value);
                  if (e.target.value.trim()) setSelectedAmenity("");
                }}
              />
            </label>
            <div className="custom-chips">
              {AMENITY_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`custom-chip ${selectedAmenity === type ? "selected" : ""}`}
                  onClick={() => {
                    setSelectedAmenity(type);
                    setCustomAmenity("");
                  }}
                  aria-pressed={selectedAmenity === type}
                >
                  <Bell size={13} /> {type}
                </button>
              ))}
            </div>
            <label style={{ marginTop: 14 }}>
              Optional Note for Waiter
              <input
                placeholder="e.g., For the child at our table"
                value={amenityNote}
                onChange={(e) => setAmenityNote(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn primary full"
              style={{ marginTop: 14 }}
              onClick={sendAmenity}
              disabled={!(customAmenity.trim() || selectedAmenity) || sendingAmenity}
            >
              {sendingAmenity ? "Sending..." : "Send Request"}
            </button>
          </div>
        </div>
      )}

      {/* CUSTOMER FEEDBACK MODAL */}
      {showFeedback && (
        <div className="overlay center-modal" onClick={() => setShowFeedback(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-head">
              <div>
                <span className="eyebrow">GUEST EXPERIENCE</span>
                <h2>Share Feedback</h2>
              </div>
              <button type="button" className="icon-btn" onClick={() => setShowFeedback(false)}><X /></button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await api.submitFeedback(slug, {
                  order_number: activeOrder?.order_number || "",
                  table_label: tableLabel,
                  customer_name: customerName || `Table ${tableLabel} Guest`,
                  rating: Number(fbForm.rating),
                  category: fbForm.category,
                  comment: fbForm.comment,
                });
                setFbForm({ rating: 5, category: "Food", comment: "" });
                setShowFeedback(false);
                notify("Thank you for your valuable feedback!");
              }}
            >
              <label>
                Rating (1-5)
                <select value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: e.target.value })}>
                  <option value={5}>5 Stars — Extraordinary</option>
                  <option value={4}>4 Stars — Very Good</option>
                  <option value={3}>3 Stars — Good</option>
                  <option value={2}>2 Stars — Needs Care</option>
                  <option value={1}>1 Star — Escalate Complaint</option>
                </select>
              </label>
              <label>
                Category
                <select value={fbForm.category} onChange={(e) => setFbForm({ ...fbForm, category: e.target.value })}>
                  <option>Food</option>
                  <option>Service</option>
                  <option>Ambiance</option>
                  <option>Complaint</option>
                </select>
              </label>
              <label>
                Comments
                <input required value={fbForm.comment} onChange={(e) => setFbForm({ ...fbForm, comment: e.target.value })} placeholder="Tell us about your meal..." />
              </label>
              <button type="submit" className="btn primary full">Submit Review</button>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast">
          <CheckCircle2 size={17} /> {toast}
        </div>
      )}
    </div>
  );
}

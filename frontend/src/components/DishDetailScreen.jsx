import React, { useState } from "react";
import {
  ArrowLeft,
  Heart,
  Star,
  Clock,
  Flame,
  Plus,
  Minus,
  Check,
  Sparkles,
  ShoppingBag,
} from "lucide-react";
import { GourmetDishVisual, DietaryDot, getDishRating } from "../utils/foodArt";
import { money } from "../api";

const PORTIONS = [
  { label: "Classic Tasting", delta: 0 },
  { label: "Chef's Share", delta: 120 },
  { label: "Petite Portion", delta: -60 },
];

const SPICE_OPTS = ["Gentle", "Balanced", "Signature Heat"];

const EXTRAS = [
  { label: "Black Truffle Butter", price: 45 },
  { label: "Aged Parmesan Crisp", price: 40 },
  { label: "Artisanal Herb Dip", price: 35 },
];

export default function DishDetailScreen({
  item,
  currencySymbol = "₹",
  isWishlisted = false,
  onToggleWishlist,
  onAddCustomized,
  onClose,
}) {
  const [portionIdx, setPortionIdx] = useState(0);
  const [spice, setSpice] = useState(
    item.spice_level === "Spicy" ? "Signature Heat" : item.spice_level === "Medium" ? "Balanced" : "Gentle"
  );
  const [selectedExtras, setSelectedExtras] = useState([]);
  const [qty, setQty] = useState(1);

  if (!item) return null;

  const portion = PORTIONS[portionIdx];
  const extrasTotal = selectedExtras.reduce((s, e) => s + e.price, 0);
  const unitPrice = Math.max(49, Number(item.price) + portion.delta + extrasTotal);
  const totalPrice = unitPrice * qty;
  const rating = getDishRating(item);

  const toggleExtra = (ext) => {
    setSelectedExtras((prev) =>
      prev.some((x) => x.label === ext.label)
        ? prev.filter((x) => x.label !== ext.label)
        : [...prev, ext]
    );
  };

  const handleAdd = () => {
    const noteParts = [portion.label, `Spice: ${spice}`];
    if (selectedExtras.length) {
      noteParts.push(`Extras: ${selectedExtras.map((e) => e.label).join(", ")}`);
    }
    onAddCustomized(item, qty, unitPrice, noteParts.join(" · "));
    onClose();
  };

  return (
    <div className="detail-backdrop" onClick={onClose}>
      <div className="detail-screen" onClick={(e) => e.stopPropagation()}>
        <div className="detail-hero">
          <GourmetDishVisual src={item.image} category={item.category} name={item.name} />
          <div className="detail-hero-vignette" />

          <div className="detail-hero-nav">
            <button type="button" className="glass-circle-btn" onClick={onClose} aria-label="Back">
              <ArrowLeft size={18} />
            </button>
            <button
              type="button"
              className={`glass-circle-btn ${isWishlisted ? "liked" : ""}`}
              onClick={() => onToggleWishlist && onToggleWishlist(item.id)}
              aria-label="Favorite"
            >
              <Heart size={18} fill={isWishlisted ? "currentColor" : "none"} />
            </button>
          </div>

          <div className="detail-hero-badges">
            {item.badge && (
              <span className="luxury-badge">
                <Sparkles size={11} /> {item.badge}
              </span>
            )}
            <span className="luxury-meta-pill">
              <Star size={11} fill="currentColor" /> {rating} (120+ reviews)
            </span>
          </div>
        </div>

        <div className="detail-body">
          <div className="detail-head-row">
            <div>
              <div className="detail-cat-line">
                <DietaryDot dietary={item.dietary} />
                <span>{item.category}</span>
                <span>•</span>
                <span>{item.dietary || "Veg"}</span>
              </div>
              <h1>{item.name}</h1>
            </div>
            <div className="detail-price-tag">
              <small>BASE PRICE</small>
              <strong>{money(item.price, currencySymbol)}</strong>
            </div>
          </div>

          <p className="detail-desc">
            {item.description ||
              "Thoughtfully composed in our kitchen using seasonal produce, slow-roasted aromatics, and artisanal finishing oils."}
          </p>

          <div className="detail-specs">
            <div>
              <Clock size={14} />
              <span>{item.prep_time || 15} mins prep</span>
            </div>
            <div>
              <Flame size={14} />
              <span>{item.spice_level || "Mild"} profile</span>
            </div>
            <div>
              <Sparkles size={14} />
              <span>{item.calories || 420} kcal · {item.weight || "320g"}</span>
            </div>
          </div>

          {(item.ingredients || item.allergens) && (
            <div className="detail-ing-box">
              {item.ingredients && (
                <p><b>Ingredients:</b> {item.ingredients}</p>
              )}
              {item.allergens && item.allergens !== "None" && (
                <p className="allergen-warn"><b>Allergens:</b> {item.allergens}</p>
              )}
            </div>
          )}

          <div className="custom-section">
            <h4>Portion Size</h4>
            <div className="custom-chips">
              {PORTIONS.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  className={portionIdx === idx ? "custom-chip active" : "custom-chip"}
                  onClick={() => setPortionIdx(idx)}
                >
                  <span>{p.label}</span>
                  {p.delta !== 0 && (
                    <small>
                      {p.delta > 0 ? `+${money(p.delta, currencySymbol)}` : `-${money(Math.abs(p.delta), currencySymbol)}`}
                    </small>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="custom-section">
            <h4>Spice Calibration</h4>
            <div className="custom-chips">
              {SPICE_OPTS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={spice === opt ? "custom-chip active" : "custom-chip"}
                  onClick={() => setSpice(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div className="custom-section">
            <h4>Artisanal Additions</h4>
            <div className="extras-list">
              {EXTRAS.map((ext) => {
                const picked = selectedExtras.some((x) => x.label === ext.label);
                return (
                  <button
                    key={ext.label}
                    type="button"
                    className={picked ? "extra-row active" : "extra-row"}
                    onClick={() => toggleExtra(ext)}
                  >
                    <span className="extra-check">{picked && <Check size={12} />}</span>
                    <span className="extra-name">{ext.label}</span>
                    <b>+{money(ext.price, currencySymbol)}</b>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="detail-sticky-foot">
          <div className="qty-stepper luxury">
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Decrease">
              <Minus size={15} />
            </button>
            <span>{qty}</span>
            <button type="button" onClick={() => setQty((q) => q + 1)} aria-label="Increase">
              <Plus size={15} />
            </button>
          </div>
          <button
            type="button"
            className="btn primary large detail-add-btn"
            disabled={!item.available}
            onClick={handleAdd}
          >
            <ShoppingBag size={16} />
            {item.available ? `Add to Order · ${money(totalPrice, currencySymbol)}` : "Currently Unavailable"}
          </button>
        </div>
      </div>
    </div>
  );
}

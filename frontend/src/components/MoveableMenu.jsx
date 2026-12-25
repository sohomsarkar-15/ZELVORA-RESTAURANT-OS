import React, { useMemo, useRef, useState } from "react";
import {
  Flame,
  Clock,
  Sparkles,
  Plus,
  Minus,
  GripVertical,
  LayoutGrid,
  GalleryHorizontalEnd,
  Move,
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Utensils,
  Search,
  Heart,
  Star,
} from "lucide-react";
import { GourmetDishVisual, DietaryDot, getDishRating } from "../utils/foodArt";
import { money } from "../api";

function TiltDishCard({
  item,
  qty = 0,
  mode = "customer",
  viewMode = "grid",
  currencySymbol = "₹",
  isWishlisted = false,
  onToggleWishlist,
  onAdd,
  onRemove,
  onInspect,
  onEdit,
  onDelete,
  onToggleAvailable,
  onDragStartItem,
  onDragOverItem,
  onDropOnItem,
  isDragging,
  isDragOver,
}) {
  const cardRef = useRef(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  const [pulseAdd, setPulseAdd] = useState(false);

  const handleMove = (e) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const px = (clientX - rect.left) / rect.width;
    const py = (clientY - rect.top) / rect.height;
    const ry = (px - 0.5) * 10;
    const rx = (0.5 - py) * 10;
    setTilt({ rx, ry, gx: px * 100, gy: py * 100, active: true });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const spiceCount = item.spice_level === "Spicy" ? 3 : item.spice_level === "Medium" ? 2 : 1;
  const rating = getDishRating(item);

  const triggerAdd = () => {
    setPulseAdd(true);
    setTimeout(() => setPulseAdd(false), 260);
    onAdd && onAdd(item);
  };

  return (
    <div
      ref={cardRef}
      draggable={viewMode === "move" || mode === "admin"}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", String(item.id));
        onDragStartItem && onDragStartItem(item);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOverItem && onDragOverItem(item);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnItem && onDropOnItem(item);
      }}
      onMouseMove={handleMove}
      onMouseLeave={resetTilt}
      className={[
        "gourmet-card",
        !item.available ? "sold-out" : "",
        isDragging ? "dragging" : "",
        isDragOver ? "drag-over" : "",
        viewMode === "move" ? "moveable-card" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        transform: tilt.active
          ? `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateY(-5px) scale(1.01)`
          : undefined,
      }}
    >
      <div
        className="card-sheen"
        style={{
          opacity: tilt.active ? 1 : 0,
          background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(216,183,134,0.16), transparent 58%)`,
        }}
      />

      <div className="gourmet-media" onClick={() => onInspect && onInspect(item)}>
        <GourmetDishVisual src={item.image} category={item.category} name={item.name} />
        <div className="media-gradient-scrim" />

        <div className="media-overlay-top">
          <div className="pill-row">
            <DietaryDot dietary={item.dietary} />
            {item.badge && (
              <span className="dish-badge">
                <Sparkles size={10} /> {item.badge}
              </span>
            )}
          </div>

          <div className="pill-row">
            {mode === "customer" && onToggleWishlist && (
              <button
                type="button"
                className={`wish-btn-float ${isWishlisted ? "liked" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleWishlist(item.id);
                }}
                aria-label="Wishlist"
              >
                <Heart size={13} fill={isWishlisted ? "currentColor" : "none"} />
              </button>
            )}
            {(viewMode === "move" || mode === "admin") && (
              <span className="drag-handle" title="Drag to move / reorder">
                <GripVertical size={14} />
              </span>
            )}
          </div>
        </div>

        <div className="media-overlay-bottom">
          <span className="meta-chip rating">
            <Star size={10} fill="currentColor" /> {rating}
          </span>
          <span className="meta-chip">
            <Clock size={10} /> {item.prep_time || 15}m
          </span>
          {spiceCount > 1 && (
            <span className="meta-chip spice" title={`${item.spice_level} spice`}>
              {Array.from({ length: spiceCount }).map((_, i) => (
                <Flame key={i} size={10} />
              ))}
            </span>
          )}
        </div>
        {!item.available && <div className="sold-out-ribbon">UNAVAILABLE</div>}
      </div>

      <div className="gourmet-body">
        <div className="gourmet-cat-row">
          <span className="dish-category">{item.category}</span>
          <span className="cal-text">{item.calories || 400} kcal</span>
        </div>
        <h4 onClick={() => onInspect && onInspect(item)}>{item.name}</h4>
        <p>{item.description || "Prepared fresh to order by our kitchen team."}</p>

        <div className="gourmet-foot">
          <div className="price-wrap">
            <strong>{money(item.price, currencySymbol)}</strong>
          </div>

          {mode === "customer" ? (
            item.available ? (
              qty > 0 ? (
                <div className="qty-stepper">
                  <button type="button" onClick={() => onRemove && onRemove(item)} aria-label="Decrease">
                    <Minus size={13} />
                  </button>
                  <span>{qty}</span>
                  <button type="button" onClick={triggerAdd} aria-label="Increase">
                    <Plus size={13} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`add-pill-btn ${pulseAdd ? "pulse-pop" : ""}`}
                  onClick={triggerAdd}
                >
                  <Plus size={14} /> Add
                </button>
              )
            ) : (
              <span className="unavail-pill">Sold out</span>
            )
          ) : (
            <div className="admin-card-actions">
              <button
                type="button"
                className="mini-icon-btn"
                title={item.available ? "Mark Sold Out" : "Mark Available"}
                onClick={() => onToggleAvailable && onToggleAvailable(item)}
              >
                {item.available ? <Eye size={14} /> : <EyeOff size={14} />}
              </button>
              <button type="button" className="mini-icon-btn" title="Edit Dish" onClick={() => onEdit && onEdit(item)}>
                <Edit3 size={14} />
              </button>
              <button
                type="button"
                className="mini-icon-btn danger"
                title="Delete Dish"
                onClick={() => onDelete && onDelete(item)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function MoveableMenu({
  items = [],
  cart = [],
  mode = "customer",
  currencySymbol = "₹",
  externalSearch,
  onExternalSearchChange,
  externalCategory,
  onExternalCategoryChange,
  externalDietary,
  onExternalDietaryChange,
  wishlist = [],
  onToggleWishlist,
  onInspectDish,
  onAdd,
  onRemove,
  onReorder,
  onEdit,
  onDelete,
  onToggleAvailable,
}) {
  const [viewMode, setViewMode] = useState("grid"); // 'grid' | 'carousel' | 'move'
  const [innerCategory, setInnerCategory] = useState("All");
  const [innerDietary, setInnerDietary] = useState("All");
  const [innerSearch, setInnerSearch] = useState("");
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [plateHover, setPlateHover] = useState(false);
  const [localOrder, setLocalOrder] = useState(null);
  const [carouselIdx, setCarouselIdx] = useState(0);

  const search = externalSearch !== undefined ? externalSearch : innerSearch;
  const setSearch = onExternalSearchChange || setInnerSearch;
  const category = externalCategory !== undefined ? externalCategory : innerCategory;
  const setCategory = onExternalCategoryChange || setInnerCategory;
  const dietary = externalDietary !== undefined ? externalDietary : innerDietary;
  const setDietary = onExternalDietaryChange || setInnerDietary;

  const orderedItems = useMemo(() => {
    if (!localOrder) return items;
    const map = new Map(items.map((x) => [x.id, x]));
    const res = localOrder.map((id) => map.get(id)).filter(Boolean);
    for (const item of items) {
      if (!localOrder.includes(item.id)) res.push(item);
    }
    return res;
  }, [items, localOrder]);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(orderedItems.map((x) => x.category).filter(Boolean)))],
    [orderedItems]
  );

  const filtered = useMemo(() => {
    return orderedItems.filter((item) => {
      if (category !== "All" && item.category !== category) return false;
      if (dietary !== "All" && (item.dietary || "Veg") !== dietary) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${item.name} ${item.category} ${item.description} ${item.badge}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [orderedItems, category, dietary, search]);

  const qtyOf = (id) => cart.find((c) => c.id === id)?.qty || 0;

  const handleDropReorder = (targetItem) => {
    if (!draggingId || draggingId === targetItem.id) {
      setDraggingId(null);
      setDragOverId(null);
      return;
    }
    const baseIds = orderedItems.map((x) => x.id);
    const fromIdx = baseIds.indexOf(draggingId);
    const toIdx = baseIds.indexOf(targetItem.id);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...baseIds];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setLocalOrder(next);
    setDraggingId(null);
    setDragOverId(null);
    if (mode === "admin" && onReorder) {
      onReorder(next);
    }
  };

  const handleDropToPlate = (e) => {
    e.preventDefault();
    setPlateHover(false);
    const rawId = Number(e.dataTransfer.getData("text/plain") || draggingId);
    const item = orderedItems.find((x) => x.id === rawId);
    if (item && item.available && onAdd) {
      onAdd(item);
    }
    setDraggingId(null);
  };

  const safeCarouselIdx = filtered.length ? Math.min(carouselIdx, filtered.length - 1) : 0;

  return (
    <div className="moveable-menu-wrap">
      <div className="menu-controls-bar">
        {externalSearch === undefined && (
          <div className="search menu-search">
            <Search size={16} />
            <input
              placeholder="Search dishes, categories, notes..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        )}

        {externalDietary === undefined && (
          <div className="dietary-pills">
            {["All", "Veg", "Non-Veg", "Vegan"].map((d) => (
              <button
                key={d}
                type="button"
                className={dietary === d ? "filter-pill active" : "filter-pill"}
                onClick={() => setDietary(d)}
              >
                {d}
              </button>
            ))}
          </div>
        )}

        <div className="view-switcher">
          <button
            type="button"
            className={viewMode === "grid" ? "active" : ""}
            onClick={() => setViewMode("grid")}
          >
            <LayoutGrid size={14} /> <span>3D Grid</span>
          </button>
          <button
            type="button"
            className={viewMode === "carousel" ? "active" : ""}
            onClick={() => setViewMode("carousel")}
          >
            <GalleryHorizontalEnd size={14} /> <span>Orbit Stage</span>
          </button>
          <button
            type="button"
            className={viewMode === "move" ? "active" : ""}
            onClick={() => setViewMode("move")}
          >
            <Move size={14} /> <span>Moveable</span>
          </button>
        </div>
      </div>

      {externalCategory === undefined && (
        <div className="cat-tabs">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={category === cat ? "cat-tab active" : "cat-tab"}
              onClick={() => {
                setCategory(cat);
                setCarouselIdx(0);
              }}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {viewMode === "move" && (
        <div className="move-hint-banner">
          <div className="move-hint-text">
            <Move size={15} />
            <span>
              {mode === "admin"
                ? "Drag any dish card onto another to persist your live menu sequence."
                : "Interactive Board: Drag dish cards to arrange your tasting or drop directly onto your Table Plate."}
            </span>
          </div>
          {mode === "customer" && (
            <div
              className={plateHover ? "drop-plate-zone active" : "drop-plate-zone"}
              onDragOver={(e) => {
                e.preventDefault();
                setPlateHover(true);
              }}
              onDragLeave={() => setPlateHover(false)}
              onDrop={handleDropToPlate}
            >
              <Utensils size={16} />
              <span>Drop to Add ({cart.reduce((s, x) => s + x.qty, 0)} selected)</span>
            </div>
          )}
        </div>
      )}

      {!filtered.length ? (
        <div className="empty">No dishes match your current selection.</div>
      ) : viewMode === "carousel" ? (
        <div className="orbit-stage">
          <button
            type="button"
            className="orbit-arrow left"
            onClick={() => setCarouselIdx((i) => (i - 1 + filtered.length) % filtered.length)}
            aria-label="Previous dish"
          >
            <ChevronLeft size={19} />
          </button>

          <div className="orbit-track">
            {filtered.map((item, idx) => {
              const offset = idx - safeCarouselIdx;
              const abs = Math.abs(offset);
              if (abs > 2) return null;
              return (
                <div
                  key={item.id}
                  className={`orbit-slot ${offset === 0 ? "center" : ""}`}
                  style={{
                    transform: `translateX(${offset * 290}px) scale(${offset === 0 ? 1 : 0.84}) rotateY(${
                      offset * -14
                    }deg)`,
                    zIndex: 10 - abs,
                    opacity: abs === 2 ? 0.55 : 1,
                  }}
                  onClick={() => offset !== 0 && setCarouselIdx(idx)}
                >
                  <TiltDishCard
                    item={item}
                    qty={qtyOf(item.id)}
                    mode={mode}
                    viewMode="carousel"
                    currencySymbol={currencySymbol}
                    isWishlisted={wishlist.includes(item.id)}
                    onToggleWishlist={onToggleWishlist}
                    onAdd={onAdd}
                    onRemove={onRemove}
                    onInspect={onInspectDish}
                    onEdit={onEdit}
                    onDelete={onDelete}
                    onToggleAvailable={onToggleAvailable}
                  />
                </div>
              );
            })}
          </div>

          <button
            type="button"
            className="orbit-arrow right"
            onClick={() => setCarouselIdx((i) => (i + 1) % filtered.length)}
            aria-label="Next dish"
          >
            <ChevronRight size={19} />
          </button>
        </div>
      ) : (
        <div className="gourmet-grid">
          {filtered.map((item) => (
            <TiltDishCard
              key={item.id}
              item={item}
              qty={qtyOf(item.id)}
              mode={mode}
              viewMode={viewMode}
              currencySymbol={currencySymbol}
              isWishlisted={wishlist.includes(item.id)}
              onToggleWishlist={onToggleWishlist}
              onAdd={onAdd}
              onRemove={onRemove}
              onInspect={onInspectDish}
              onEdit={onEdit}
              onDelete={onDelete}
              onToggleAvailable={onToggleAvailable}
              onDragStartItem={(it) => setDraggingId(it.id)}
              onDragOverItem={(it) => setDragOverId(it.id)}
              onDropOnItem={handleDropReorder}
              isDragging={draggingId === item.id}
              isDragOver={dragOverId === item.id && draggingId !== item.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from "react";
import {
  UtensilsCrossed,
  Flame,
  Coffee,
  Wine,
  Soup,
  Salad,
  CakeSlice,
  ChefHat,
  Sparkles,
  Pizza,
  Wheat,
} from "lucide-react";

const CATEGORY_THEMES = {
  pizza: {
    bg: "radial-gradient(circle at 30% 25%, #3d2c22 0%, #241d19 65%, #171411 100%)",
    Icon: Pizza,
    accent: "#C9824A",
  },
  pasta: {
    bg: "radial-gradient(circle at 30% 25%, #3b3022 0%, #241f1a 65%, #171411 100%)",
    Icon: Wheat,
    accent: "#D8B786",
  },
  biryani: {
    bg: "radial-gradient(circle at 30% 25%, #3e2b1f 0%, #241d18 65%, #171411 100%)",
    Icon: Flame,
    accent: "#C9824A",
  },
  mains: {
    bg: "radial-gradient(circle at 30% 25%, #332a23 0%, #221d1a 65%, #171411 100%)",
    Icon: Soup,
    accent: "#D8B786",
  },
  bowls: {
    bg: "radial-gradient(circle at 30% 25%, #2a3027 0%, #1e211c 65%, #171411 100%)",
    Icon: Salad,
    accent: "#91A78B",
  },
  dessert: {
    bg: "radial-gradient(circle at 30% 25%, #3a2725 0%, #231b19 65%, #171411 100%)",
    Icon: CakeSlice,
    accent: "#D8B786",
  },
  drink: {
    bg: "radial-gradient(circle at 30% 25%, #282e30 0%, #1c1f20 65%, #171411 100%)",
    Icon: Wine,
    accent: "#D8B786",
  },
  bread: {
    bg: "radial-gradient(circle at 30% 25%, #3a2f24 0%, #241e19 65%, #171411 100%)",
    Icon: ChefHat,
    accent: "#C9824A",
  },
  small: {
    bg: "radial-gradient(circle at 30% 25%, #382c22 0%, #231d19 65%, #171411 100%)",
    Icon: Sparkles,
    accent: "#D8B786",
  },
  default: {
    bg: "radial-gradient(circle at 30% 25%, #322923 0%, #221d1a 65%, #171411 100%)",
    Icon: UtensilsCrossed,
    accent: "#C9824A",
  },
};

export function getFoodTheme(category = "", name = "") {
  const hay = `${category} ${name}`.toLowerCase();
  if (hay.includes("pizza")) return CATEGORY_THEMES.pizza;
  if (hay.includes("pasta") || hay.includes("tagliatelle") || hay.includes("penne")) return CATEGORY_THEMES.pasta;
  if (hay.includes("biryani") || hay.includes("rice")) return CATEGORY_THEMES.biryani;
  if (hay.includes("bowl") || hay.includes("salad")) return CATEGORY_THEMES.bowls;
  if (hay.includes("dessert") || hay.includes("chocolate") || hay.includes("fondant") || hay.includes("rasmalai")) return CATEGORY_THEMES.dessert;
  if (hay.includes("drink") || hay.includes("cooler") || hay.includes("lassi") || hay.includes("beverage") || hay.includes("coffee")) return CATEGORY_THEMES.drink;
  if (hay.includes("naan") || hay.includes("bread") || hay.includes("roti")) return CATEGORY_THEMES.bread;
  if (hay.includes("fries") || hay.includes("small") || hay.includes("starter") || hay.includes("crispy")) return CATEGORY_THEMES.small;
  if (hay.includes("main") || hay.includes("chicken") || hay.includes("dal") || hay.includes("paneer")) return CATEGORY_THEMES.mains;
  return CATEGORY_THEMES.default;
}

export function CategoryIcon({ category = "", size = 15 }) {
  const { Icon } = getFoodTheme(category, category);
  return <Icon size={size} />;
}

export function normalizeDishImageSource(src = "") {
  const value = String(src || "").trim().replace(/^["']|["']$/g, "");
  if (!value) return "";
  if (/^(data:image\/|blob:)/i.test(value)) return value;
  if (/^(\/|\.\/|\.\.\/)/.test(value)) return value;

  const urlValue = value.startsWith("//")
    ? `https:${value}`
    : /^[a-z][a-z0-9+.-]*:\/\//i.test(value)
    ? value
    : `https://${value}`;

  try {
    const url = new URL(urlValue);
    if (url.hostname === "drive.google.com" || url.hostname === "docs.google.com") {
      const fileId = url.pathname.match(/\/file\/d\/([^/]+)/)?.[1] || url.searchParams.get("id");
      if (fileId) return `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`;
    }
    return url.href;
  } catch {
    return value;
  }
}

export function GourmetDishVisual({ src, category, name, className = "" }) {
  const [failed, setFailed] = useState(false);
  const { bg, Icon, accent } = getFoodTheme(category, name);
  const imageSource = normalizeDishImageSource(src);
  useEffect(() => setFailed(false), [imageSource]);

  if (!imageSource || failed) {
    return (
      <div className={`dish-art-fallback ${className}`} style={{ background: bg }}>
        <div className="art-ring" style={{ borderColor: `${accent}26` }} />
        <div className="art-ring inner" style={{ borderColor: `${accent}48` }} />
        <div className="art-icon-badge" style={{ color: accent, borderColor: `${accent}40` }}>
          <Icon size={28} strokeWidth={1.6} />
        </div>
        <span className="art-label" style={{ color: accent }}>
          {category || "Atelier Kitchen"}
        </span>
      </div>
    );
  }

  return (
    <img
      src={imageSource}
      alt={name}
      className={className}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export function DietaryDot({ dietary = "Veg" }) {
  const type = (dietary || "Veg").toLowerCase();
  const color =
    type === "non-veg"
      ? "#D87972"
      : type === "egg"
      ? "#D8B786"
      : "#91A78B";
  return (
    <span className="dietary-mark" title={dietary} style={{ borderColor: color }}>
      <i style={{ background: color }} />
    </span>
  );
}

export function getDishRating(item) {
  const seed = Number(item?.id || 1) * 7 + (item?.name?.length || 5);
  return (4.6 + ((seed % 4) * 0.1)).toFixed(1);
}

export function getTimeGreeting(date = new Date()) {
  const hr = date.getHours();
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

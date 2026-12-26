import React, { useEffect, useRef, useState } from "react";
import {
  Trophy,
  Sparkles,
  Play,
  RotateCcw,
  Gift,
  Clock,
  CheckCircle2,
  ChefHat,
  Zap,
  Pizza,
  Wine,
  Coffee,
  CakeSlice,
  Soup,
  Salad,
  Heart,
} from "lucide-react";
import { api } from "../api";

const ORDER_STEPS = [
  { key: "ORDER_PLACED", label: "Placed" },
  { key: "WAITER_CONFIRMED", label: "Waiter" },
  { key: "KITCHEN_CONFIRMED", label: "Accepted" },
  { key: "PREPARING", label: "Preparing" },
  { key: "READY_FOR_PICKUP", label: "Ready" },
  { key: "ON_THE_WAY", label: "On Way" },
  { key: "SERVED", label: "Served" },
  { key: "PAYMENT_COMPLETED", label: "Paid" },
];

const STATUS_MESSAGES = {
  ORDER_PLACED: "Order received — your waiter is verifying your table preferences.",
  WAITER_CONFIRMED: "Waiter confirmed — sent straight to the kitchen line.",
  KITCHEN_CONFIRMED: "Chef has accepted your order.",
  PREPARING: "Your food is being freshly prepared.",
  READY_FOR_PICKUP: "Freshly plated — your waiter is collecting your order.",
  ON_THE_WAY: "Your order is on the way to your table.",
  SERVED: "Your order has been served. Enjoy your meal!",
  BILL_REQUESTED: "Bill requested — your waiter and cashier have been notified.",
  PAYMENT_PENDING: "Payment processing — awaiting final settlement.",
  PAYMENT_COMPLETED: "Thank You For Choosing Us. We Hope To See You Again!",
  CANCELLED: "This order was cancelled.",
};

function OrderStatusBanner({ order }) {
  if (!order) return null;
  const idx = ORDER_STEPS.findIndex((s) => s.key === order.status);
  const progress = idx === -1 ? 15 : Math.min(100, ((idx + 1) / ORDER_STEPS.length) * 100);
  const isReady = ["READY_FOR_PICKUP", "ON_THE_WAY", "SERVED", "PAYMENT_COMPLETED"].includes(order.status);

  return (
    <div className={`wait-tracker-card ${isReady ? "ready" : ""}`}>
      <div className="wait-tracker-top">
        <div>
          <span className="eyebrow">
            {order.order_type === "TAKEAWAY" && order.pickup_otp
              ? `TAKEAWAY OTP: ${order.pickup_otp} · ${order.order_number}`
              : `LIVE TELEMETRY · ${order.order_number}`}
          </span>
          <h3>{STATUS_MESSAGES[order.status] || order.status}</h3>
        </div>
        <div className="eta-badge">
          <Clock size={14} />
          <span>{isReady ? order.status.replaceAll("_", " ") : `~${order.estimated_mins || 15} min`}</span>
        </div>
      </div>

      <div className="tracker-bar">
        <div className="tracker-fill" style={{ width: `${progress}%` }} />
      </div>

      <div className="tracker-steps" style={{ gridTemplateColumns: `repeat(${ORDER_STEPS.length}, 1fr)` }}>
        {ORDER_STEPS.map((step, i) => (
          <div key={step.key} className={`tracker-step ${i <= idx ? "done" : ""} ${i === idx ? "current" : ""}`}>
            <span className="step-dot">{i < idx ? <CheckCircle2 size={12} /> : i + 1}</span>
            <small>{step.label}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------- GAME 1: CHEF CATCH (Vector Canvas) ----------------
function ChefCatchGame({ onFinish, rewardHint = "" }) {
  const canvasRef = useRef(null);
  const [running, setRunning] = useState(false);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(0);
  const [gameOver, setGameOver] = useState(false);

  const stateRef = useRef({
    panX: 210,
    panW: 88,
    items: [],
    particles: [],
    score: 0,
    lives: 3,
    combo: 0,
    tick: 0,
    keys: { left: false, right: false },
  });

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") stateRef.current.keys.left = true;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") stateRef.current.keys.right = true;
    };
    const onKeyUp = (e) => {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") stateRef.current.keys.left = false;
      if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") stateRef.current.keys.right = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useEffect(() => {
    if (!running) return;
    let rafId;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;

    const GOOD = [
      { label: "TRUFFLE", pts: 15, color: "#D8B786" },
      { label: "HERB", pts: 20, color: "#91A78B" },
      { label: "SAFFRON", pts: 30, color: "#C9824A" },
      { label: "STAR", pts: 50, color: "#F6F0E8", star: true },
    ];
    const BAD = { label: "BURN", pts: 0, bad: true, color: "#D87972" };

    const drawStar = (cx, cy, r) => {
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * 4 * Math.PI) / 5 - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    };

    const loop = () => {
      const st = stateRef.current;
      st.tick++;

      if (st.keys.left) st.panX = Math.max(10, st.panX - 7.5);
      if (st.keys.right) st.panX = Math.min(W - st.panW - 10, st.panX + 7.5);

      const spawnRate = Math.max(18, 38 - Math.floor(st.score / 50));
      if (st.tick % spawnRate === 0) {
        const isBad = Math.random() < Math.min(0.28, 0.14 + st.score / 1200);
        const pick = isBad ? BAD : GOOD[Math.floor(Math.random() * GOOD.length)];
        st.items.push({
          x: 26 + Math.random() * (W - 52),
          y: -18,
          vy: 2.5 + Math.random() * 1.7 + Math.min(3.5, st.score / 120),
          ...pick,
        });
      }

      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, "#171411");
      grad.addColorStop(1, "#24201D");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = "rgba(216,183,134,0.06)";
      for (let gx = 20; gx < W; gx += 36) {
        for (let gy = 20; gy < H; gy += 36) {
          ctx.fillRect(gx, gy, 2, 2);
        }
      }

      const panY = H - 38;
      for (let i = st.items.length - 1; i >= 0; i--) {
        const it = st.items[i];
        it.y += it.vy;

        ctx.save();
        if (it.bad) {
          ctx.strokeStyle = it.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(it.x, it.y, 13, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(it.x - 6, it.y - 6);
          ctx.lineTo(it.x + 6, it.y + 6);
          ctx.moveTo(it.x + 6, it.y - 6);
          ctx.lineTo(it.x - 6, it.y + 6);
          ctx.stroke();
        } else if (it.star) {
          ctx.fillStyle = "#D8B786";
          drawStar(it.x, it.y, 14);
        } else {
          ctx.fillStyle = "#302823";
          ctx.strokeStyle = it.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(it.x, it.y, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = it.color;
          ctx.font = "700 10px Manrope, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(`+${it.pts}`, it.x, it.y);
        }
        ctx.restore();

        if (it.y >= panY - 12 && it.y <= panY + 18 && it.x >= st.panX - 10 && it.x <= st.panX + st.panW + 10) {
          if (it.bad) {
            st.lives -= 1;
            st.combo = 0;
            for (let p = 0; p < 10; p++) {
              st.particles.push({ x: it.x, y: panY, vx: (Math.random() - 0.5) * 6, vy: -Math.random() * 5, color: "#D87972", life: 22 });
            }
          } else {
            st.combo += 1;
            const bonus = it.pts + Math.min(25, st.combo * 2);
            st.score += bonus;
            for (let p = 0; p < 8; p++) {
              st.particles.push({ x: it.x, y: panY, vx: (Math.random() - 0.5) * 5, vy: -Math.random() * 5, color: "#D8B786", life: 20 });
            }
          }
          setScore(st.score);
          setLives(st.lives);
          setCombo(st.combo);
          st.items.splice(i, 1);
          if (st.lives <= 0) {
            setRunning(false);
            setGameOver(true);
            onFinish("Chef Catch", st.score);
            return;
          }
          continue;
        }

        if (it.y > H + 25) {
          if (!it.bad) st.combo = 0;
          st.items.splice(i, 1);
        }
      }

      for (let i = st.particles.length - 1; i >= 0; i--) {
        const p = st.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life--;
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.life / 22);
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        if (p.life <= 0) st.particles.splice(i, 1);
      }

      // Burnished Copper Chef Pan
      ctx.fillStyle = "#C9824A";
      ctx.beginPath();
      ctx.roundRect(st.panX, panY, st.panW, 13, 7);
      ctx.fill();
      ctx.fillStyle = "#D8B786";
      ctx.fillRect(st.panX + 12, panY + 3, st.panW - 24, 2.5);
      ctx.fillStyle = "#8C5831";
      ctx.fillRect(st.panX + st.panW - 3, panY + 4, 20, 5);

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [running, onFinish]);

  const startGame = () => {
    stateRef.current = {
      panX: 200,
      panW: 88,
      items: [],
      particles: [],
      score: 0,
      lives: 3,
      combo: 0,
      tick: 0,
      keys: { left: false, right: false },
    };
    setScore(0);
    setLives(3);
    setCombo(0);
    setGameOver(false);
    setRunning(true);
  };

  const movePointer = (clientX) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const relX = ((clientX - rect.left) / rect.width) * canvas.width;
    stateRef.current.panX = Math.max(6, Math.min(canvas.width - stateRef.current.panW - 6, relX - stateRef.current.panW / 2));
  };

  return (
    <div className="game-stage">
      <div className="game-hud">
        <span>Score: <b>{score}</b></span>
        <span>Combo: <b>{combo}x</b></span>
        <span className="lives-row">
          Lives:
          {Array.from({ length: Math.max(0, lives) }).map((_, i) => (
            <Heart key={i} size={13} fill="#D87972" color="#D87972" />
          ))}
        </span>
      </div>
      <div className="canvas-box">
        <canvas
          ref={canvasRef}
          width={500}
          height={310}
          onMouseMove={(e) => running && movePointer(e.clientX)}
          onTouchMove={(e) => running && e.touches[0] && movePointer(e.touches[0].clientX)}
        />
        {!running && (
          <div className="canvas-overlay">
            {gameOver ? (
              <>
                <h4>Service Complete · Score {score}</h4>
                <p>
                  {rewardHint || "Great round! Play again anytime while your meal is freshly prepared."}
                </p>
              </>
            ) : (
              <>
                <h4>Chef Catch</h4>
                <p>Glide the copper pan via cursor, touch, or arrow keys to collect ingredients. Avoid crimson hazards.</p>
              </>
            )}
            <button type="button" className="btn primary" onClick={startGame}>
              {gameOver ? <RotateCcw size={15} /> : <Play size={15} />}
              {gameOver ? "Play Again" : "Start Service"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------- GAME 2: SPICE & CULINARY MEMORY ----------------
const MEMORY_TOKENS = [
  { key: "pizza", Icon: Pizza },
  { key: "wine", Icon: Wine },
  { key: "coffee", Icon: Coffee },
  { key: "cake", Icon: CakeSlice },
  { key: "soup", Icon: Soup },
  { key: "salad", Icon: Salad },
];

function buildDeck() {
  return [...MEMORY_TOKENS, ...MEMORY_TOKENS]
    .sort(() => Math.random() - 0.5)
    .map((tok, idx) => ({ id: idx, key: tok.key, Icon: tok.Icon, flipped: false, matched: false }));
}

function SpiceMatchGame({ onFinish }) {
  const [cards, setCards] = useState(buildDeck);
  const [selected, setSelected] = useState([]);
  const [moves, setMoves] = useState(0);
  const [won, setWon] = useState(false);

  const flipCard = (idx) => {
    if (won || selected.length === 2 || cards[idx].flipped || cards[idx].matched) return;
    const next = cards.map((c, i) => (i === idx ? { ...c, flipped: true } : c));
    setCards(next);
    const newSel = [...selected, idx];
    setSelected(newSel);

    if (newSel.length === 2) {
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      const [a, b] = newSel;
      if (next[a].key === next[b].key) {
        setTimeout(() => {
          setCards((prev) => {
            const updated = prev.map((c, i) => (i === a || i === b ? { ...c, matched: true } : c));
            if (updated.every((c) => c.matched)) {
              const finalScore = Math.max(80, 320 - nextMoves * 14);
              setWon(true);
              onFinish("Spice Match", finalScore);
            }
            return updated;
          });
          setSelected([]);
        }, 280);
      } else {
        setTimeout(() => {
          setCards((prev) => prev.map((c, i) => (i === a || i === b ? { ...c, flipped: false } : c)));
          setSelected([]);
        }, 620);
      }
    }
  };

  const reset = () => {
    setCards(buildDeck());
    setSelected([]);
    setMoves(0);
    setWon(false);
  };

  return (
    <div className="game-stage">
      <div className="game-hud">
        <span>Moves: <b>{moves}</b></span>
        <span>Pairs: <b>{cards.filter((c) => c.matched).length / 2} / {MEMORY_TOKENS.length}</b></span>
        <button type="button" className="text-btn" onClick={reset}>Reset Board</button>
      </div>
      <div className="memory-grid">
        {cards.map((c, idx) => {
          const Icon = c.Icon;
          return (
            <button
              key={c.id}
              type="button"
              className={`memory-card ${c.flipped || c.matched ? "open" : ""} ${c.matched ? "matched" : ""}`}
              onClick={() => flipCard(idx)}
            >
              {c.flipped || c.matched ? <Icon size={24} /> : <Sparkles size={16} />}
            </button>
          );
        })}
      </div>
      {won && (
        <div className="game-win-banner">
          <Trophy size={17} />
          <span>Completed in {moves} moves — score recorded on leaderboard.</span>
          <button type="button" className="btn secondary compact" onClick={reset}>Play Again</button>
        </div>
      )}
    </div>
  );
}

// ---------------- GAME 3: CULINARY TRIVIA ----------------
const TRIVIA = [
  { q: "Which spice is prized as 'Red Gold' and infuses royal biryani with its aroma?", opts: ["Cardamom", "Saffron", "Nutmeg", "Clove"], ans: 1 },
  { q: "Neapolitan Margherita pizza traditionally honors the colors of which flag?", opts: ["Spain", "France", "Italy", "Greece"], ans: 2 },
  { q: "Which artisanal cheese has a firm mozzarella shell with a rich stracciatella cream center?", opts: ["Burrata", "Cheddar", "Feta", "Gouda"], ans: 0 },
  { q: "What gives authentic wood-fired pizza its signature leopard-spotted crust?", opts: ["Steaming", "450°C radiant deck heat", "Deep frying", "Cold resting only"], ans: 1 },
];

function FoodieTriviaGame({ onFinish }) {
  const [idx, setIdx] = useState(0);
  const [pts, setPts] = useState(0);
  const [done, setDone] = useState(false);
  const [picked, setPicked] = useState(null);

  const cur = TRIVIA[idx];

  const answer = (optIdx) => {
    if (picked !== null) return;
    setPicked(optIdx);
    const gained = optIdx === cur.ans ? 65 : 15;
    const nextPts = pts + gained;
    setPts(nextPts);
    setTimeout(() => {
      setPicked(null);
      if (idx + 1 >= TRIVIA.length) {
        setDone(true);
        onFinish("Foodie Trivia", nextPts);
      } else {
        setIdx(idx + 1);
      }
    }, 650);
  };

  const restart = () => {
    setIdx(0);
    setPts(0);
    setDone(false);
    setPicked(null);
  };

  if (done) {
    return (
      <div className="trivia-done">
        <Trophy size={32} />
        <h4>Tasting Quiz Complete · {pts} pts</h4>
        <p>
          {pts >= 200
            ? "Privilege unlocked: ZELVORA10"
            : pts >= 100
            ? "Privilege unlocked: CHEF50"
            : "Score 100+ points to unlock a dining reward."}
        </p>
        <button type="button" className="btn primary" onClick={restart}>Play Again</button>
      </div>
    );
  }

  return (
    <div className="trivia-box">
      <div className="game-hud">
        <span>Question {idx + 1} of {TRIVIA.length}</span>
        <span>Score: <b>{pts}</b></span>
      </div>
      <h4>{cur.q}</h4>
      <div className="trivia-opts">
        {cur.opts.map((opt, i) => (
          <button
            key={opt}
            type="button"
            className={`trivia-opt ${picked !== null ? (i === cur.ans ? "correct" : i === picked ? "wrong" : "") : ""}`}
            onClick={() => answer(i)}
          >
            {opt}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function WaitTimeGames({
  slug,
  tableLabel = "T01",
  customerName = "Table Guest",
  activeOrder = null,
  publicOffers = null,
  onApplyReward,
}) {
  const [gameTab, setGameTab] = useState("catch");
  const [leaderboard, setLeaderboard] = useState([]);
  const [unlockedCode, setUnlockedCode] = useState("");
  const [unlockedTitle, setUnlockedTitle] = useState("");
  const [offers, setOffers] = useState(publicOffers || { game_rewards_enabled: false, game_rewards: [] });

  const loadBoard = async () => {
    try {
      const [rows, pub] = await Promise.all([
        api.getLeaderboard(slug),
        publicOffers ? Promise.resolve(publicOffers) : api.getPublicCoupons(slug).catch(() => null),
      ]);
      setLeaderboard(rows);
      if (pub) setOffers(pub);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (publicOffers) setOffers(publicOffers);
  }, [publicOffers]);

  useEffect(() => {
    if (slug) loadBoard();
  }, [slug]);

  const handleFinish = async (gameName, score) => {
    try {
      const saved = await api.submitScore(slug, {
        table_label: tableLabel,
        player_name: customerName || "Table Guest",
        game_name: gameName,
        score,
      });
      if (saved.reward_code) {
        setUnlockedCode(saved.reward_code);
        setUnlockedTitle(saved.reward_title || "");
      }
      loadBoard();
    } catch {
      // ignore
    }
  };

  const gameRewardsActive = Boolean(offers?.game_rewards_enabled) && (offers?.game_rewards || []).length > 0;
  const rewardSummaryText = gameRewardsActive
    ? offers.game_rewards
        .map((c) => `${c.min_game_score}+ pts → ${c.code} (${c.discount_type === "FLAT" ? `₹${c.discount_value}` : `${c.discount_value}%`} off)`)
        .join(" · ")
    : "";

  return (
    <div className="arcade-shell">
      <OrderStatusBanner order={activeOrder} />

      <div className="arcade-header">
        <div>
          <span className="eyebrow">TABLE {tableLabel} · LOUNGE ARCADE</span>
          <h2>Enjoy while your course is prepared</h2>
          <p>
            {gameRewardsActive
              ? <>Unlockable rewards: <b>{rewardSummaryText}</b></>
              : "Play mini-games & climb the table leaderboard while your meal is freshly prepared."}
          </p>
        </div>
        {unlockedCode && (
          <div className="reward-pill-box">
            <Gift size={18} />
            <div>
              <small>UNLOCKED PRIVILEGE</small>
              <b>{unlockedCode} {unlockedTitle ? `· ${unlockedTitle}` : ""}</b>
            </div>
            {onApplyReward && (
              <button type="button" className="btn primary compact" onClick={() => onApplyReward(unlockedCode)}>
                Apply to Plate
              </button>
            )}
          </div>
        )}
      </div>

      <div className="arcade-tabs">
        <button type="button" className={gameTab === "catch" ? "active" : ""} onClick={() => setGameTab("catch")}>
          <ChefHat size={15} /> Chef Catch
        </button>
        <button type="button" className={gameTab === "memory" ? "active" : ""} onClick={() => setGameTab("memory")}>
          <Sparkles size={15} /> Spice Match
        </button>
        <button type="button" className={gameTab === "trivia" ? "active" : ""} onClick={() => setGameTab("trivia")}>
          <Zap size={15} /> Culinary Trivia
        </button>
        <button type="button" className={gameTab === "board" ? "active" : ""} onClick={() => setGameTab("board")}>
          <Trophy size={15} /> Leaderboard ({leaderboard.length})
        </button>
      </div>

      <div className="arcade-body">
        {gameTab === "catch" && <ChefCatchGame onFinish={handleFinish} rewardHint={rewardSummaryText} />}
        {gameTab === "memory" && <SpiceMatchGame onFinish={handleFinish} />}
        {gameTab === "trivia" && <FoodieTriviaGame onFinish={handleFinish} />}
        {gameTab === "board" && (
          <div className="leaderboard-list">
            {leaderboard.length ? (
              leaderboard.map((row, idx) => (
                <div className="leader-row" key={row.id}>
                  <span className="rank">#{idx + 1}</span>
                  <div className="leader-info">
                    <b>{row.player_name} · Table {row.table_label}</b>
                    <small>{row.game_name}</small>
                  </div>
                  {row.reward_code && <span className="reward-chip">{row.reward_code}</span>}
                  <strong className="leader-score">{row.score} pts</strong>
                </div>
              ))
            ) : (
              <div className="empty">No scores recorded yet — claim the top spot for your table.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

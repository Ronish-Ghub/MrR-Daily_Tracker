import { useState, useEffect, useRef, useCallback } from "react";
import {
  Sun, Moon, Utensils, Dumbbell, Droplet, Camera, TrendingUp,
  Settings as SettingsIcon, Check, Footprints, Bell, BellOff,
  ListChecks, Plus, X, Loader2, Sparkles
} from "lucide-react";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { loadJSON, saveJSON } from "./storage.js";

/* ---------------------------------------------------------------- */
/* Tokens                                                            */
/* ---------------------------------------------------------------- */
const T = {
  bg: "#EEF2EF",
  surface: "#FFFFFF",
  ink: "#1B2825",
  inkSoft: "#5C6F69",
  line: "#DCE4DF",
  teal: "#2F6F5E",
  tealSoft: "#E4EFEB",
  amber: "#DB9A2C",
  amberSoft: "#FBF0DB",
  coral: "#C75B4A",
  coralSoft: "#F7E4E0",
  slate: "#5A6B85",
  slateSoft: "#E7EBF3",
};

const CATS = {
  wake: { label: "Wake", color: T.amber, soft: T.amberSoft, Icon: Sun },
  food: { label: "Food", color: T.coral, soft: T.coralSoft, Icon: Utensils },
  work: { label: "Office", color: T.slate, soft: T.slateSoft, Icon: ListChecks },
  move: { label: "Move", color: T.teal, soft: T.tealSoft, Icon: Dumbbell },
  focus: { label: "Focus", color: T.slate, soft: T.slateSoft, Icon: Sparkles },
  sleep: { label: "Sleep", color: T.ink, soft: "#E7E9E8", Icon: Moon },
};

const DEFAULT_SETTINGS = {
  wakeTime: "07:30",
  breakfastEnd: "09:00",
  officeStart: "10:00",
  officeEnd: "19:00",
  workoutStart: "19:30",
  dinnerTime: "21:30",
  sleepTime: "00:00",
  waterIntervalMin: 60,
  walkIntervalMin: 120,
  calorieTarget: 1900,
  proteinTarget: 130,
  cookDayRef: todayStr(),
  weightGoalKg: 74,
  heightCm: 170,
  startWeightKg: 84,
};

function todayStr(d = new Date()) {
  return d.toISOString().slice(0, 10);
}
function timeToMin(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
function minToLabel(mins) {
  mins = ((mins % 1440) + 1440) % 1440;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}
function isCookDay(dateStr, refStr) {
  const a = new Date(dateStr + "T00:00:00");
  const b = new Date(refStr + "T00:00:00");
  const diffDays = Math.round((a - b) / 86400000);
  return diffDays % 2 === 0;
}
function workoutForDow(dow) {
  // 0 Sun .. 6 Sat
  if (dow === 0) return { label: "Rest / stretch", mins: 20, type: "rest" };
  if ([1, 3, 5].includes(dow)) return { label: "Full body strength", mins: 45, type: "strength" };
  return { label: "Cardio", mins: 35, type: "cardio" };
}

function buildChecklist(dateStr, settings) {
  const d = new Date(dateStr + "T00:00:00");
  const dow = d.getDay();
  const cookDay = isCookDay(dateStr, settings.cookDayRef);
  const workout = workoutForDow(dow);
  const items = [
    { id: "wake", cat: "wake", time: settings.wakeTime, label: "Wake up" },
    { id: "breakfast", cat: "food", time: settings.wakeTime, label: cookDay ? "Cook & eat breakfast, pack lunch" : "Quick breakfast (leftovers), pack lunch" },
    { id: "ready", cat: "wake", time: minToLabel(timeToMin(settings.breakfastEnd)), label: "Get ready & travel to office" },
    { id: "office", cat: "work", time: settings.officeStart, label: "Office" },
    { id: "workout", cat: "move", time: settings.workoutStart, label: `Workout — ${workout.label} (${workout.mins} min)` },
    { id: "dinnercook", cat: "food", time: minToLabel(timeToMin(settings.workoutStart) + workout.mins + 15), label: cookDay ? "Cook dinner" : "Plate up leftovers" },
    { id: "dinner", cat: "food", time: settings.dinnerTime, label: "Dinner" },
    { id: "focus", cat: "focus", time: minToLabel(timeToMin(settings.dinnerTime) + 30), label: "Productive / focus time" },
    { id: "winddown", cat: "sleep", time: minToLabel(timeToMin(settings.sleepTime) - 30), label: "Wind down, screens off" },
    { id: "sleep", cat: "sleep", time: settings.sleepTime, label: "Sleep" },
  ];
  return { items, cookDay, workout };
}

function createReminderState(settings, baseTime = Date.now()) {
  return {
    waterCount: 0,
    walkCount: 0,
    nextWaterAt: baseTime + settings.waterIntervalMin * 60000,
    nextWalkAt: baseTime + settings.walkIntervalMin * 60000,
  };
}

/* ---------------------------------------------------------------- */
/* Sound + notification                                              */
/* ---------------------------------------------------------------- */
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 720;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.55);
  } catch {}
}
function notify(title, body) {
  beep();
  try {
    if (window.Notification && Notification.permission === "granted") {
      new Notification(title, { body });
    }
  } catch {}
}

/* ---------------------------------------------------------------- */
/* Day rail (signature element)                                      */
/* ---------------------------------------------------------------- */
function DayRail({ items, settings }) {
  const start = timeToMin(settings.wakeTime);
  let end = timeToMin(settings.sleepTime);
  if (end <= start) end += 1440;
  const span = end - start;
  const now = new Date();
  let nowMin = now.getHours() * 60 + now.getMinutes();
  if (nowMin < start) nowMin += 1440;
  const nowPct = Math.min(100, Math.max(0, ((nowMin - start) / span) * 100));

  const segs = items.map((it, i) => {
    let t = timeToMin(it.time);
    if (t < start) t += 1440;
    const next = items[i + 1];
    let t2 = next ? timeToMin(next.time) : end;
    if (t2 < start) t2 += 1440;
    if (t2 <= t) t2 = t + 20;
    const left = ((t - start) / span) * 100;
    const width = Math.max(2, ((t2 - t) / span) * 100);
    return { ...it, left, width };
  });

  return (
    <div style={{ width: "100%" }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: T.inkSoft, marginBottom: 6 }}>
        <span>{minToLabel(start)}</span>
        <span>{minToLabel(end)}</span>
      </div>
      <div style={{ position: "relative", height: 34, borderRadius: 8, overflow: "hidden", background: T.line }}>
        {segs.map((s) => (
          <div
            key={s.id}
            title={`${s.label} · ${s.time}`}
            style={{
              position: "absolute",
              left: `${s.left}%`,
              width: `${s.width}%`,
              top: 0,
              bottom: 0,
              background: CATS[s.cat].color,
              opacity: 0.85,
              borderRight: `2px solid ${T.bg}`,
            }}
          />
        ))}
        <div
          style={{
            position: "absolute",
            left: `${nowPct}%`,
            top: -4,
            bottom: -4,
            width: 2,
            background: T.ink,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: `calc(${nowPct}% - 3px)`,
            top: -8,
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: T.ink,
          }}
        />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Tab: Today                                                        */
/* ---------------------------------------------------------------- */
function TodayTab({ settings }) {
  const date = todayStr();
  const [checks, setChecks] = useState({});
  const [loaded, setLoaded] = useState(false);
  const { items, cookDay, workout } = buildChecklist(date, settings);

  useEffect(() => {
    loadJSON(`checklist:${date}`, {}).then((v) => {
      setChecks(v);
      setLoaded(true);
    });
  }, [date]);

  const toggle = (id) => {
    const next = { ...checks, [id]: !checks[id] };
    setChecks(next);
    saveJSON(`checklist:${date}`, next);
  };

  const doneCount = items.filter((i) => checks[i.id]).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ background: T.surface, borderRadius: 16, padding: 20, border: `1px solid ${T.line}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
          <div>
            <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 20, color: T.ink }}>Today's rail</div>
            <div style={{ fontSize: 13, color: T.inkSoft }}>
              {new Date(date + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
              {" · "}
              <span style={{ fontWeight: 600, color: cookDay ? T.teal : T.coral }}>{cookDay ? "Cook day" : "No-cook day"}</span>
              {" · "}
              <span style={{ fontWeight: 600 }}>{workout.label}</span>
            </div>
          </div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13, color: T.inkSoft }}>
            {doneCount}/{items.length} done
          </div>
        </div>
        <DayRail items={items} settings={settings} />
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 12 }}>
          {Object.entries(CATS).map(([k, c]) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: T.inkSoft }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: c.color, display: "inline-block" }} />
              {c.label}
            </div>
          ))}
        </div>
      </div>

      <div style={{ background: T.surface, borderRadius: 16, border: `1px solid ${T.line}`, overflow: "hidden" }}>
        {loaded && items.map((it, idx) => {
          const cat = CATS[it.cat];
          const done = !!checks[it.id];
          return (
            <div
              key={it.id}
              onClick={() => toggle(it.id)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "14px 18px",
                borderBottom: idx === items.length - 1 ? "none" : `1px solid ${T.line}`,
                cursor: "pointer",
                background: done ? T.bg : "transparent",
              }}
            >
              <div
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: `2px solid ${done ? cat.color : T.line}`,
                  background: done ? cat.color : "transparent",
                  flexShrink: 0,
                }}
              >
                {done && <Check size={16} color="#fff" strokeWidth={3} />}
              </div>
              <div style={{ width: 30, height: 30, borderRadius: 8, background: cat.soft, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <cat.Icon size={16} color={cat.color} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 14.5, fontWeight: 500, color: done ? T.inkSoft : T.ink, textDecoration: done ? "line-through" : "none" }}>{it.label}</div>
              </div>
              <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: T.inkSoft }}>{it.time}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Tab: Water & Breaks                                               */
/* ---------------------------------------------------------------- */
function ReminderTab({ settings, reminderState, setReminderState, notifPerm, setNotifPerm }) {
  const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const now = Date.now();
  const secLeftWater = Math.max(0, Math.ceil((reminderState.nextWaterAt - now) / 1000));
  const secLeftWalk = Math.max(0, Math.ceil((reminderState.nextWalkAt - now) / 1000));

  const logWater = () => {
    setReminderState((prev) => ({
      ...prev,
      waterCount: prev.waterCount + 1,
      nextWaterAt: Date.now() + settings.waterIntervalMin * 60000,
    }));
  };
  const logWalk = () => {
    setReminderState((prev) => ({
      ...prev,
      walkCount: prev.walkCount + 1,
      nextWalkAt: Date.now() + settings.walkIntervalMin * 60000,
    }));
  };
  const enableNotif = async () => {
    try {
      const p = await Notification.requestPermission();
      setNotifPerm(p);
    } catch {}
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {notifPerm !== "granted" && notifPerm !== "unsupported" && (
        <button onClick={enableNotif} style={{ display: "flex", alignItems: "center", gap: 8, background: T.ink, color: "#fff", border: "none", borderRadius: 10, padding: "10px 16px", fontSize: 13.5, fontWeight: 600, cursor: "pointer", alignSelf: "flex-start" }}>
          <Bell size={15} /> Enable browser notifications
        </button>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <Droplet size={18} color={T.teal} />
            <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 16 }}>Water</span>
          </div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 32, color: T.ink, margin: "10px 0" }}>{fmt(secLeftWater)}</div>
          <div style={{ fontSize: 12.5, color: T.inkSoft, marginBottom: 14 }}>until next reminder · every {settings.waterIntervalMin} min</div>
          <div style={{ fontSize: 13, color: T.inkSoft, marginBottom: 10 }}>{reminderState.waterCount} glasses logged today</div>
          <button onClick={logWater} style={{ width: "100%", background: T.teal, color: "#fff", border: "none", borderRadius: 10, padding: "10px 0", fontWeight: 600, fontSize: 14, cursor: "pointer" }}>+ Log a glass</button>
        </div>
        <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
            <Footprints size={18} color={T.amber} />
            <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 16 }}>Walk break</span>
          </div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 32, color: T.ink, margin: "10px 0" }}>{fmt(secLeftWalk)}</div>
          <div style={{ fontSize: 12.5, color: T.inkSoft, marginBottom: 14 }}>until next reminder · every {settings.walkIntervalMin} min</div>
          <div style={{ fontSize: 13, color: T.inkSoft, marginBottom: 10 }}>{reminderState.walkCount} walks logged today</div>
          <button onClick={logWalk} style={{ width: "100%", background: T.amber, color: "#fff", border: "none", borderRadius: 10, padding: "10px 0", fontWeight: 600, fontSize: 14, cursor: "pointer" }}>+ Log a walk</button>
        </div>
      </div>
      <div style={{ fontSize: 12.5, color: T.inkSoft, background: T.tealSoft, borderRadius: 10, padding: 12 }}>
        Reminders fire while this tab stays open in your browser — keep it in the background during office hours to get pinged.
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Tab: Food log                                                     */
/* ---------------------------------------------------------------- */
function FoodTab({ settings }) {
  const date = todayStr();
  const [log, setLog] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => {
    loadJSON(`food-log:${date}`, []).then(setLog);
  }, [date]);

  const totals = log.reduce((a, e) => ({ cal: a.cal + (e.estimatedCalories || 0), pro: a.pro + (e.estimatedProteinGrams || 0) }), { cal: 0, pro: 0 });

  const handleFile = async (file) => {
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const base64 = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result.split(",")[1]);
        r.onerror = () => rej(new Error("read failed"));
        r.readAsDataURL(file);
      });
      setPreview(`data:${file.type};base64,${base64}`);
      const nowLabel = new Date().toLocaleTimeString();
      const prompt = `You are a nutrition assistant helping a 27-year-old male software engineer, 84kg, 170cm, aiming to lose about 10kg through a moderate calorie deficit and evening bodyweight workouts. Current time: ${nowLabel}. Daily target: ~${settings.calorieTarget} kcal, ~${settings.proteinTarget}g protein.
Look at the attached plate photo and respond with ONLY raw JSON, no markdown fences, no preamble, matching exactly this shape:
{"foodItems": ["item1","item2"], "estimatedCalories": number, "estimatedProteinGrams": number, "portionAssessment": "one short sentence on whether the portion looks right for this time of day and his goal", "suggestion": "one short practical suggestion to improve this plate for fat loss"}`;

      // Calls your own serverless function (see /api/analyze-food.js) instead
      // of api.anthropic.com directly — that keeps your Anthropic API key on
      // the server, never shipped to the phone's browser.
      const resp = await fetch("/api/analyze-food", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ base64, mediaType: file.type || "image/jpeg", prompt }),
      });
      if (!resp.ok) throw new Error(`server responded ${resp.status}`);
      const parsed = await resp.json();
      const entry = { ...parsed, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) };
      const next = [entry, ...log];
      setLog(next);
      saveJSON(`food-log:${date}`, next);
    } catch (e) {
      console.error(e);
      setError("Couldn't read that plate — try another photo with clearer lighting.");
    } finally {
      setBusy(false);
      setPreview(null);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 18 }}>
          <div style={{ fontSize: 12, color: T.inkSoft, marginBottom: 4 }}>Calories today</div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 26, fontWeight: 700, color: T.ink }}>{Math.round(totals.cal)} <span style={{ fontSize: 14, color: T.inkSoft, fontWeight: 400 }}>/ {settings.calorieTarget}</span></div>
        </div>
        <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 18 }}>
          <div style={{ fontSize: 12, color: T.inkSoft, marginBottom: 4 }}>Protein today</div>
          <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 26, fontWeight: 700, color: T.ink }}>{Math.round(totals.pro)}g <span style={{ fontSize: 14, color: T.inkSoft, fontWeight: 400 }}>/ {settings.proteinTarget}g</span></div>
        </div>
      </div>

      <input ref={fileRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={(e) => handleFile(e.target.files?.[0])} />
      <button
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, background: T.coral, color: "#fff", border: "none", borderRadius: 12, padding: "16px 0", fontWeight: 700, fontSize: 15, cursor: busy ? "default" : "pointer", opacity: busy ? 0.7 : 1 }}
      >
        {busy ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
        {busy ? "Analyzing your plate..." : "Snap a photo of your plate"}
      </button>
      {preview && <img src={preview} alt="preview" style={{ width: 80, borderRadius: 8, opacity: 0.6 }} />}
      {error && <div style={{ fontSize: 13, color: T.coral }}>{error}</div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {log.map((e, i) => (
          <div key={i} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 14, padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span style={{ fontWeight: 600, fontSize: 14 }}>{(e.foodItems || []).join(", ")}</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, color: T.inkSoft }}>{e.time}</span>
            </div>
            <div style={{ display: "flex", gap: 14, fontFamily: "'JetBrains Mono', monospace", fontSize: 13, color: T.teal, marginBottom: 8 }}>
              <span>{Math.round(e.estimatedCalories)} kcal</span>
              <span>{Math.round(e.estimatedProteinGrams)}g protein</span>
            </div>
            {e.portionAssessment && <div style={{ fontSize: 13, color: T.inkSoft, marginBottom: 4 }}>{e.portionAssessment}</div>}
            {e.suggestion && <div style={{ fontSize: 13, color: T.ink, background: T.tealSoft, borderRadius: 8, padding: "8px 10px" }}>{e.suggestion}</div>}
          </div>
        ))}
        {log.length === 0 && <div style={{ fontSize: 13, color: T.inkSoft, textAlign: "center", padding: "20px 0" }}>No meals logged yet today.</div>}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Tab: Progress                                                     */
/* ---------------------------------------------------------------- */
function ProgressTab({ settings }) {
  const [log, setLog] = useState([]);
  const [weight, setWeight] = useState("");
  const [chest, setChest] = useState("");
  const [waist, setWaist] = useState("");

  useEffect(() => {
    loadJSON("weight-log", []).then(setLog);
  }, []);

  const add = () => {
    if (!weight) return;
    const entry = { date: todayStr(), weight: parseFloat(weight), chest: chest ? parseFloat(chest) : undefined, waist: waist ? parseFloat(waist) : undefined };
    const next = [...log.filter((e) => e.date !== entry.date), entry].sort((a, b) => a.date.localeCompare(b.date));
    setLog(next);
    saveJSON("weight-log", next);
    setWeight(""); setChest(""); setWaist("");
  };

  const latest = log[log.length - 1];
  const bmi = latest ? (latest.weight / ((settings.heightCm / 100) ** 2)).toFixed(1) : null;
  const delta = latest ? (settings.startWeightKg - latest.weight).toFixed(1) : "0.0";

  const chartData = log.map((e) => ({ date: e.date.slice(5), weight: e.weight }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <Stat label="Current" value={latest ? `${latest.weight} kg` : "—"} />
        <Stat label="Lost so far" value={`${delta} kg`} accent={T.teal} />
        <Stat label="BMI" value={bmi || "—"} />
      </div>

      <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 18, height: 240 }}>
        {chartData.length > 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid stroke={T.line} strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }} stroke={T.inkSoft} />
              <YAxis domain={["dataMin - 2", "dataMax + 2"]} tick={{ fontSize: 11, fontFamily: "'JetBrains Mono', monospace" }} stroke={T.inkSoft} />
              <Tooltip contentStyle={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 12, borderRadius: 8, border: `1px solid ${T.line}` }} />
              <ReferenceLine y={settings.weightGoalKg} stroke={T.amber} strokeDasharray="4 4" label={{ value: "goal", fontSize: 11, fill: T.amber }} />
              <Line type="monotone" dataKey="weight" stroke={T.teal} strokeWidth={2.5} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: T.inkSoft, fontSize: 13 }}>Log at least two entries to see your trend.</div>
        )}
      </div>

      <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 18 }}>
        <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 12, fontFamily: "'Space Grotesk', sans-serif" }}>Log today's numbers</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 12 }}>
          <Field label="Weight (kg)" value={weight} onChange={setWeight} />
          <Field label="Chest (cm)" value={chest} onChange={setChest} />
          <Field label="Waist (cm)" value={waist} onChange={setWaist} />
        </div>
        <button onClick={add} style={{ background: T.ink, color: "#fff", border: "none", borderRadius: 10, padding: "10px 18px", fontWeight: 600, fontSize: 13.5, cursor: "pointer" }}>Save entry</button>
      </div>
    </div>
  );
}
function Stat({ label, value, accent }) {
  return (
    <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 14, padding: "14px 12px", textAlign: "center" }}>
      <div style={{ fontSize: 11, color: T.inkSoft, marginBottom: 4 }}>{label}</div>
      <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 18, fontWeight: 700, color: accent || T.ink }}>{value}</div>
    </div>
  );
}
function Field({ label, value, onChange, type = "number" }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11.5, color: T.inkSoft }}>
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ border: `1px solid ${T.line}`, borderRadius: 8, padding: "8px 10px", fontFamily: "'JetBrains Mono', monospace", fontSize: 13, color: T.ink }}
      />
    </label>
  );
}

/* ---------------------------------------------------------------- */
/* Tab: Settings                                                     */
/* ---------------------------------------------------------------- */
function SettingsTab({ settings, setSettings }) {
  const [local, setLocal] = useState(settings);
  useEffect(() => setLocal(settings), [settings]);

  const set = (k, v) => setLocal((s) => ({ ...s, [k]: v }));
  const save = () => { setSettings(local); saveJSON("settings", local); };

  const fields = [
    ["wakeTime", "Wake time", "time"],
    ["breakfastEnd", "Ready-to-leave time", "time"],
    ["officeStart", "Office start", "time"],
    ["officeEnd", "Office end", "time"],
    ["workoutStart", "Workout start", "time"],
    ["dinnerTime", "Dinner time", "time"],
    ["sleepTime", "Sleep time", "time"],
  ];
  const numFields = [
    ["waterIntervalMin", "Water reminder (min)"],
    ["walkIntervalMin", "Walk break reminder (min)"],
    ["calorieTarget", "Calorie target (kcal)"],
    ["proteinTarget", "Protein target (g)"],
    ["weightGoalKg", "Goal weight (kg)"],
    ["startWeightKg", "Start weight (kg)"],
    ["heightCm", "Height (cm)"],
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 20 }}>
        <div style={{ fontWeight: 700, fontFamily: "'Space Grotesk', sans-serif", fontSize: 16, marginBottom: 14 }}>Daily anchors</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {fields.map(([k, label]) => (
            <label key={k} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: T.inkSoft }}>
              {label}
              <input type="time" value={local[k]} onChange={(e) => set(k, e.target.value)} style={{ border: `1px solid ${T.line}`, borderRadius: 8, padding: "8px 10px", fontFamily: "'JetBrains Mono', monospace", fontSize: 13 }} />
            </label>
          ))}
        </div>
      </div>
      <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 16, padding: 20 }}>
        <div style={{ fontWeight: 700, fontFamily: "'Space Grotesk', sans-serif", fontSize: 16, marginBottom: 14 }}>Targets & reminders</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {numFields.map(([k, label]) => (
            <label key={k} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: T.inkSoft }}>
              {label}
              <input type="number" value={local[k]} onChange={(e) => set(k, Number(e.target.value))} style={{ border: `1px solid ${T.line}`, borderRadius: 8, padding: "8px 10px", fontFamily: "'JetBrains Mono', monospace", fontSize: 13 }} />
            </label>
          ))}
        </div>
      </div>
      <button onClick={save} style={{ alignSelf: "flex-start", background: T.teal, color: "#fff", border: "none", borderRadius: 10, padding: "12px 24px", fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Save settings</button>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Root                                                               */
/* ---------------------------------------------------------------- */
export default function DailyForge() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState("today");
  const [notifPerm, setNotifPerm] = useState(typeof Notification !== "undefined" ? Notification.permission : "unsupported");
  const [reminderState, setReminderState] = useState(() => createReminderState(DEFAULT_SETTINGS));

  useEffect(() => {
    loadJSON("settings", DEFAULT_SETTINGS).then((s) => {
      const merged = { ...DEFAULT_SETTINGS, ...s };
      setSettings(merged);
      setReady(true);
    });
  }, []);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const dateKey = `reminder-state:${todayStr()}`;
    loadJSON(dateKey, null).then((stored) => {
      if (cancelled) return;
      if (stored && typeof stored === "object") {
        setReminderState({
          waterCount: stored.waterCount ?? 0,
          walkCount: stored.walkCount ?? 0,
          nextWaterAt: stored.nextWaterAt ?? Date.now() + settings.waterIntervalMin * 60000,
          nextWalkAt: stored.nextWalkAt ?? Date.now() + settings.walkIntervalMin * 60000,
        });
      } else {
        setReminderState(createReminderState(settings));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ready, settings.waterIntervalMin, settings.walkIntervalMin]);

  useEffect(() => {
    if (!ready) return;
    const iv = setInterval(() => {
      const now = Date.now();
      setReminderState((prev) => {
        let next = { ...prev };
        if (prev.nextWaterAt <= now) {
          notify("Time to hydrate 💧", "Drink a glass of water.");
          next.nextWaterAt = now + settings.waterIntervalMin * 60000;
        }
        if (prev.nextWalkAt <= now) {
          notify("Short walk ⏱", "Get up and take a 5 minute walk break.");
          next.nextWalkAt = now + settings.walkIntervalMin * 60000;
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [ready, settings.waterIntervalMin, settings.walkIntervalMin]);

  useEffect(() => {
    if (!ready) return;
    saveJSON(`reminder-state:${todayStr()}`, reminderState);
  }, [ready, reminderState]);

  const TABS = [
    { id: "today", label: "Today", Icon: ListChecks },
    { id: "water", label: "Reminders", Icon: Droplet },
    { id: "food", label: "Food", Icon: Camera },
    { id: "progress", label: "Progress", Icon: TrendingUp },
    { id: "settings", label: "Settings", Icon: SettingsIcon },
  ];

  if (!ready) {
    return <div style={{ padding: 40, textAlign: "center", color: T.inkSoft }}>Loading...</div>;
  }

  return (
    <div style={{ background: T.bg, minHeight: 640, fontFamily: "'Inter', sans-serif", color: T.ink }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500;700&display=swap');
        * { box-sizing: border-box; }
        input:focus { outline: 2px solid ${T.teal}; outline-offset: 1px; }
        button:focus-visible { outline: 2px solid ${T.teal}; outline-offset: 2px; }
        .animate-spin { animation: spin 1s linear infinite; }
        @keyframes spin { from { transform: rotate(0deg);} to { transform: rotate(360deg);} }
      `}</style>

      <div style={{ maxWidth: 620, margin: "0 auto", padding: "28px 18px 100px" }}>
        <div style={{ marginBottom: 22 }}>
          <div style={{ fontFamily: "'Space Grotesk', sans-serif", fontWeight: 700, fontSize: 26, letterSpacing: -0.5 }}>DailyForge</div>
          <div style={{ fontSize: 13, color: T.inkSoft }}>Your routine, workouts, meals & progress — one rail at a time.</div>
        </div>

        <div style={{ display: "flex", gap: 6, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: 5, marginBottom: 20, overflowX: "auto" }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              style={{
                display: "flex", alignItems: "center", gap: 6, flex: "1 0 auto",
                justifyContent: "center", padding: "9px 10px", borderRadius: 8, border: "none",
                background: tab === t.id ? T.ink : "transparent",
                color: tab === t.id ? "#fff" : T.inkSoft,
                fontSize: 12.5, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap",
              }}
            >
              <t.Icon size={14} /> {t.label}
            </button>
          ))}
        </div>

        {tab === "today" && <TodayTab settings={settings} />}
        {tab === "water" && <ReminderTab settings={settings} reminderState={reminderState} setReminderState={setReminderState} notifPerm={notifPerm} setNotifPerm={setNotifPerm} />}
        {tab === "food" && <FoodTab settings={settings} />}
        {tab === "progress" && <ProgressTab settings={settings} />}
        {tab === "settings" && <SettingsTab settings={settings} setSettings={setSettings} />}
      </div>
    </div>
  );
}

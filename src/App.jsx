import { useState, useMemo, useEffect, useCallback } from "react";

const LAMBDA_URL =
  "https://fsjflk3pbwx5krvm32eygl7fj40nkxuq.lambda-url.ap-southeast-2.on.aws/";

const TRANSFER_PROFILES = [
  { id: "same_platform", label: "Same Platform", baseMin: 10, desc: "Quick walk across platform" },
  { id: "overbridge", label: "Foot Overbridge", baseMin: 20, desc: "Different platform change" },
  { id: "luggage_family", label: "Luggage / Family", baseMin: 30, desc: "Extra time for bags or seniors" },
];

const ROUTE_PRESETS = [
  {
    id: "jbp-del",
    label: "Jabalpur → Delhi",
    tripId: "trip-101",
    train1Number: "12192",
    train1Name: "Jabalpur SF Express",
    train1Arrival: "18:30",
    train2Number: "12061",
    train2Name: "Jan Shatabdi",
    train2Departure: "19:15",
    backupNumber: "12181",
    backupName: "Dayodaya Express",
    backupDeparture: "21:05",
  },
  {
    id: "lko-pat",
    label: "Lucknow → Patna",
    tripId: "trip-102",
    train1Number: "12392",
    train1Name: "Shramjeevi Express",
    train1Arrival: "06:15",
    train2Number: "12424",
    train2Name: "Rajdhani Express",
    train2Departure: "07:05",
    backupNumber: "12310",
    backupName: "Tejas Rajdhani",
    backupDeparture: "09:10",
  },
  {
    id: "bpl-agc",
    label: "Bhopal → Agra",
    tripId: "trip-103",
    train1Number: "12155",
    train1Name: "Bhopal Express",
    train1Arrival: "04:40",
    train2Number: "12002",
    train2Name: "New Delhi Shatabdi",
    train2Departure: "05:30",
    backupNumber: "12627",
    backupName: "Karnataka Express",
    backupDeparture: "07:15",
  },
];

function addMinutes(hhmm, minutesToAdd) {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + minutesToAdd;
  const newH = Math.floor((((total % 1440) + 1440) % 1440) / 60);
  const newM = ((total % 60) + 60) % 60;
  return `${String(newH).padStart(2, "0")}:${String(newM).padStart(2, "0")}`;
}

function diffMinutes(startHHMM, endHHMM) {
  const [sh, sm] = startHHMM.split(":").map(Number);
  const [eh, em] = endHHMM.split(":").map(Number);
  return eh * 60 + em - (sh * 60 + sm);
}

export default function App() {
  const [trip, setTrip] = useState({
    ...ROUTE_PRESETS[0],
    userEmail: "baidehiumang@gmail.com",
    transferType: "overbridge",
    minutesSinceUpdate: 5,
  });

  const [fogDelay, setFogDelay] = useState(0);
  const [alertSent, setAlertSent] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [savedTrips, setSavedTrips] = useState([]);
  const [syncError, setSyncError] = useState("");
  const [toast, setToast] = useState("");
  const [lastDispatchedAlert, setLastDispatchedAlert] = useState(null);
  const fetchSavedTrips = useCallback(async () => {
    try {
      setSyncError("");
      const res = await fetch(LAMBDA_URL, { method: "GET" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setSavedTrips(data.trips || []);
    } catch (err) {
      console.error("Failed to fetch DynamoDB trips:", err);
      setSyncError("Could not load saved trips (make sure GET is enabled in Lambda CORS).");
    }
  }, []);

  useEffect(() => {
    fetchSavedTrips();
  }, [fetchSavedTrips]);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const analysis = useMemo(() => {
    const profile =
      TRANSFER_PROFILES.find((p) => p.id === trip.transferType) || TRANSFER_PROFILES[1];
    const baseMin = profile.baseMin;

    let signalPenalty = 0;
    let confidenceLabel = "HIGH";
    let confidenceColor = "text-emerald-400";

    if (trip.minutesSinceUpdate > 25) {
      signalPenalty = 15;
      confidenceLabel = "LOW • PATCHY SIGNAL";
      confidenceColor = "text-rose-400";
    } else if (trip.minutesSinceUpdate > 10) {
      signalPenalty = 5;
      confidenceLabel = "MEDIUM • AGING DATA";
      confidenceColor = "text-amber-400";
    }

    const effectiveMin = baseMin + signalPenalty;
    const newEta = addMinutes(trip.train1Arrival, fogDelay);
    const totalWindow = Math.max(diffMinutes(trip.train1Arrival, trip.train2Departure), 1);
    const bufferMinutes = diffMinutes(newEta, trip.train2Departure);
    const delayPct = Math.min(Math.max((fogDelay / totalWindow) * 100, 0), 100);
    const bufferPct = Math.max(100 - delayPct, 0);

    let status = "ON_TIME";
    if (bufferMinutes < effectiveMin) {
      status = bufferMinutes < 0 ? "MISSED" : "AT_RISK";
    } else if (bufferMinutes < effectiveMin + 15) {
      status = "TIGHT";
    }

    return {
      baseMin,
      signalPenalty,
      effectiveMin,
      confidenceLabel,
      confidenceColor,
      newEta,
      bufferMinutes,
      delayPct,
      bufferPct,
      status,
    };
  }, [trip, fogDelay]);

  const handleApplyPreset = (preset) => {
    setTrip((prev) => ({ ...prev, ...preset }));
    setFogDelay(0);
    setAlertSent(false);
    showToast(`Loaded corridor: ${preset.label}`);
  };

  const handleNewTrip = () => {
    const newId = `trip-${Math.floor(1000 + Math.random() * 9000)}`;
    setTrip((prev) => ({ ...prev, tripId: newId }));
    setFogDelay(0);
    setAlertSent(false);
    showToast(`Created new Trip ID: ${newId} (edit trains & save to DynamoDB)`);
  };

  const handleSimulateAlert = async () => {
    const delayToSend = fogDelay < 15 && analysis.status === "ON_TIME" ? 30 : fogDelay;
    if (delayToSend !== fogDelay) setFogDelay(delayToSend);

    setIsSending(true);
    try {
      const res = await fetch(LAMBDA_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          simulatedDelay: delayToSend,
          trip: {
            ...trip,
            minTransferMinutes: analysis.effectiveMin,
          },
        }),
      });
      const data = await res.json();
      if (data.dispatchedAlerts && data.dispatchedAlerts.length > 0) {
        setLastDispatchedAlert(data.dispatchedAlerts[0]);
      } else {
        setLastDispatchedAlert(null);
      }
      setAlertSent(true);
      showToast(
        data.alertsTriggered > 0
          ? `SNS Alert sent & saved to DynamoDB (${trip.tripId})`
          : `Synced ${trip.tripId} to DynamoDB (safe buffer)`
      );
      fetchSavedTrips();
    } catch (err) {
      console.error("Failed to call AWS Lambda:", err);
      showToast("Error calling AWS Lambda");
    } finally {
      setIsSending(false);
    }
  };

  const handleResetTrip = async (tripIdToReset = trip.tripId) => {
    setIsResetting(true);
    try {
      const res = await fetch(LAMBDA_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset", tripId: tripIdToReset }),
      });
      await res.json();
      setFogDelay(0);
      setAlertSent(false);
      setLastDispatchedAlert(null);
      showToast(`Reset ${tripIdToReset} to ON_TIME in DynamoDB`);
      fetchSavedTrips();
    } catch (err) {
      console.error("Failed to reset trip:", err);
      showToast("Error resetting trip");
    } finally {
      setIsResetting(false);
    }
  };

  const handleDeleteTrip = async (tripIdToDelete) => {
    try {
      const res = await fetch(LAMBDA_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", tripId: tripIdToDelete }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      showToast(`Deleted ${tripIdToDelete} from DynamoDB`);
      fetchSavedTrips();
    } catch (err) {
      console.error("Failed to delete trip:", err);
      showToast("Error deleting trip");
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setTrip((prev) => ({
      ...prev,
      [name]: name === "minutesSinceUpdate" ? Number(value) : value,
    }));
    setAlertSent(false);
  };

  const statusStyles = {
    ON_TIME: {
      badge: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
      bar: "bg-emerald-500",
      label: "ON TIME",
      desc: "Your connection is safe within the smart transfer buffer.",
    },
    TIGHT: {
      badge: "bg-amber-500/20 text-amber-300 border-amber-500/40",
      bar: "bg-amber-500",
      label: "TIGHT CONNECTION",
      desc: "Buffer is close to your required smart transfer window. Stay ready.",
    },
    AT_RISK: {
      badge: "bg-orange-500/20 text-orange-300 border-orange-500/40",
      bar: "bg-orange-500",
      label: "AT RISK",
      desc: "Buffer dropped below your smart transfer + patchy-signal threshold!",
    },
    MISSED: {
      badge: "bg-rose-500/20 text-rose-300 border-rose-500/40",
      bar: "bg-rose-500",
      label: "CONNECTION MISSED",
      desc: "Train 1 arrives after Train 2 departs. Switch to the backup train below.",
    },
  }[analysis.status];

  const isRisky = analysis.status === "AT_RISK" || analysis.status === "MISSED";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans">
      {/* Header with crisp inline SVG icon + Quick Send Alert button */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-900/90 backdrop-blur">
        <div className="max-w-full mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300">
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 15h18M5 19h14M6 11a6 6 0 1112 0"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white leading-tight">
                Fog Mode
              </h1>
              <p className="text-[11px] text-slate-400">
                Smart Transfer Buffer & Patchy-Signal Protection Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold border ${statusStyles.badge}`}
            >
              {statusStyles.label}
            </span>
            <button
              onClick={handleSimulateAlert}
              disabled={isSending}
              className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-xs transition cursor-pointer"
            >
              {isSending ? "Sending..." : "Send Alert"}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-full mx-auto px-6 py-6 space-y-5">
        {toast && (
          <div className="bg-sky-500/15 border border-sky-400/40 text-sky-200 text-xs font-medium px-4 py-2.5 rounded-xl">
            {toast}
          </div>
        )}

        {/* Quick Route Presets + New Trip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400 mr-1">Winter Fog Corridors:</span>
            {ROUTE_PRESETS.map((p) => {
              const active = trip.tripId === p.tripId;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleApplyPreset(p)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${active
                    ? "bg-sky-500/20 border-sky-400 text-sky-200"
                    : "bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600"
                    }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={handleNewTrip}
            className="px-3 py-1.5 rounded-lg bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/30 text-xs font-semibold cursor-pointer"
          >
            + New Custom Trip
          </button>
        </div>

        {/* Visual Route Timeline */}
        {/* <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wider text-slate-400">
              Live Connection Timeline
            </span>
            <span className="text-slate-300">
              Train 1 ETA: <strong className="text-white">{analysis.newEta}</strong>
              {" • "}
              Train 2 Departs: <strong className="text-white">{trip.train2Departure}</strong>
              {" • "}
              Buffer:{" "}
              <strong className={isRisky ? "text-rose-400" : "text-emerald-400"}>
                {analysis.bufferMinutes} min
              </strong>{" "}
              (need {analysis.effectiveMin} min)
            </span>
          </div> */}
        {/* Commented */}
        {/* <div className="w-full h-4 rounded-full bg-slate-950 border border-slate-800 overflow-hidden flex">
            {analysis.delayPct > 0 && (
              <div
                className="h-full bg-rose-500/80 transition-all duration-300"
                style={{ width: `${analysis.delayPct}%` }}
                title={`Delay: +${fogDelay} min`}
              />
            )}
            <div
              className={`h-full transition-all duration-300 ${statusStyles.bar}`}
              style={{ width: `${analysis.bufferPct}%` }}
              title={`Remaining Buffer: ${analysis.bufferMinutes} min`}
            />
          </div> */}

        {/* <div className="relative w-full h-4 rounded-full bg-slate-950 border border-slate-800 overflow-hidden flex">
            {analysis.delayPct > 0 && (
              <div
                className="h-full bg-rose-500/80 transition-all duration-300"
                style={{ width: `${analysis.delayPct}%` }}
                title={`Delay: +${fogDelay} min`}
              />
            )}
            <div
              className={`h-full transition-all duration-300 ${statusStyles.bar}`}
              style={{ width: `${analysis.bufferPct}%` }}
              title={`Remaining Buffer: ${analysis.bufferMinutes} min`}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)] transition-all duration-300"
              style={{
                left: `${Math.max(
                  0,
                  Math.min(
                    100,
                    100 -
                      (analysis.effectiveMin /
                        Math.max(diffMinutes(trip.train1Arrival, trip.train2Departure), 1)) *
                        100
                  )
                )}%`,
              }}
              title={`Danger Line: need ${analysis.effectiveMin} min buffer`}
            />
          </div>

          <div className="flex justify-between text-[11px] text-slate-400">
            <span>Scheduled Arrival ({trip.train1Arrival})</span>
            <span className={fogDelay > 0 ? "text-rose-400 font-semibold" : ""}>
              {fogDelay > 0 ? `Delayed +${fogDelay}m → ${analysis.newEta}` : "No delay"}
            </span>
            <span>Train 2 Departure ({trip.train2Departure})</span>
          </div>
        </section> */}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column */}
          <section className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 lg:sticky lg:top-24 lg:self-start">
            {/* Trip ID + Alert Email Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* <div>
                <label className="block text-[11px] text-slate-400 mb-1">Trip ID</label>
                <input
                  name="tripId"
                  value={trip.tripId}
                  onChange={handleChange}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-mono text-sky-300 focus:outline-none focus:border-sky-400"
                />
              </div> */}
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Trip ID
                </label>
                <div className="w-full bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-sky-300 select-none">
                  {trip.tripId}
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] text-slate-400 mb-1">
                  Alert Email
                </label>
                <input
                  type="email"
                  name="userEmail"
                  value={trip.userEmail}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-sky-400">
                  Leg 1 • First Train
                </div>
                <input
                  name="train1Number"
                  value={trip.train1Number}
                  onChange={handleChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-sky-400"
                />
                <input
                  name="train1Name"
                  value={trip.train1Name}
                  onChange={handleChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-sky-400"
                />
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Scheduled Arrival
                  </label>
                  <input
                    type="time"
                    name="train1Arrival"
                    value={trip.train1Arrival}
                    onChange={handleChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                  Leg 2 • Connecting Train
                </div>
                <input
                  name="train2Number"
                  value={trip.train2Number}
                  onChange={handleChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-400"
                />
                <input
                  name="train2Name"
                  value={trip.train2Name}
                  onChange={handleChange}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-400"
                />
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Scheduled Departure
                  </label>
                  <input
                    type="time"
                    name="train2Departure"
                    value={trip.train2Departure}
                    onChange={handleChange}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>
            </div>

            {/* Smart Transfer Profile */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  Platform Transfer Profile
                </h3>
                <span className="text-xs text-sky-400 font-medium">
                  Base: {analysis.baseMin} min
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {TRANSFER_PROFILES.map((p) => {
                  const active = trip.transferType === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setTrip((prev) => ({ ...prev, transferType: p.id }));
                        setAlertSent(false);
                      }}
                      className={`text-left p-3 rounded-xl border transition cursor-pointer ${active
                        ? "bg-sky-500/15 border-sky-400 text-white"
                        : "bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600"
                        }`}
                    >
                      <div className="text-sm font-semibold">{p.label}</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {p.baseMin} min • {p.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <section className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold uppercase tracking-wider text-slate-400">
                  Live Connection Timeline
                </span>
                <span className="text-slate-300">
                  Train 1 ETA: <strong className="text-white">{analysis.newEta}</strong>
                  {" • "}
                  Train 2 Departs: <strong className="text-white">{trip.train2Departure}</strong>
                  {" • "}
                  Buffer:{" "}
                  <strong className={isRisky ? "text-rose-400" : "text-emerald-400"}>
                    {analysis.bufferMinutes} min
                  </strong>{" "}
                  (need {analysis.effectiveMin} min)
                </span>
              </div>

              {/* <div className="w-full h-4 rounded-full bg-slate-950 border border-slate-800 overflow-hidden flex">
            {analysis.delayPct > 0 && (
              <div
                className="h-full bg-rose-500/80 transition-all duration-300"
                style={{ width: `${analysis.delayPct}%` }}
                title={`Delay: +${fogDelay} min`}
              />
            )}
            <div
              className={`h-full transition-all duration-300 ${statusStyles.bar}`}
              style={{ width: `${analysis.bufferPct}%` }}
              title={`Remaining Buffer: ${analysis.bufferMinutes} min`}
            />
          </div> */}

              <div className="relative w-full h-4 rounded-full bg-slate-950 border border-slate-800 overflow-hidden flex">
                {analysis.delayPct > 0 && (
                  <div
                    className="h-full bg-rose-500/80 transition-all duration-300"
                    style={{ width: `${analysis.delayPct}%` }}
                    title={`Delay: +${fogDelay} min`}
                  />
                )}
                <div
                  className={`h-full transition-all duration-300 ${statusStyles.bar}`}
                  style={{ width: `${analysis.bufferPct}%` }}
                  title={`Remaining Buffer: ${analysis.bufferMinutes} min`}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_6px_rgba(255,255,255,0.9)] transition-all duration-300"
                  style={{
                    left: `${Math.max(
                      0,
                      Math.min(
                        100,
                        100 -
                        (analysis.effectiveMin /
                          Math.max(diffMinutes(trip.train1Arrival, trip.train2Departure), 1)) *
                        100
                      )
                    )}%`,
                  }}
                  title={`Danger Line: need ${analysis.effectiveMin} min buffer`}
                />
              </div>

              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Scheduled Arrival ({trip.train1Arrival})</span>
                <span className={fogDelay > 0 ? "text-rose-400 font-semibold" : ""}>
                  {fogDelay > 0 ? `Delayed +${fogDelay}m → ${analysis.newEta}` : "No delay"}
                </span>
                <span>Train 2 Departure ({trip.train2Departure})</span>
              </div>
            </section>

            {/* Sliders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Fog Delay Simulator</h3>
                  <span className="text-lg font-bold text-sky-400">+{fogDelay} min</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="120"
                  step="5"
                  value={fogDelay}
                  onChange={(e) => {
                    setFogDelay(Number(e.target.value));
                    setAlertSent(false);
                  }}
                  className="w-full accent-sky-400 cursor-pointer"
                />
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Clear</span>
                  <span>Dense Fog</span>
                  <span>Severe</span>
                </div>
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Last Signal Update</h3>
                  <span className={`text-lg font-bold ${analysis.confidenceColor}`}>
                    {trip.minutesSinceUpdate}m ago
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="60"
                  step="5"
                  value={trip.minutesSinceUpdate}
                  onChange={(e) => {
                    setTrip((prev) => ({
                      ...prev,
                      minutesSinceUpdate: Number(e.target.value),
                    }));
                    setAlertSent(false);
                  }}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                <div className="flex justify-between text-xs">
                  <span className="text-emerald-400">Live (+0m)</span>
                  <span className="text-amber-400">Aging (+30m)</span>
                  <span className="text-rose-400">Patchy (+60m)</span>
                </div>
              </div>
            </div>
          </section>

          {/* Right Column */}
          <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                Smart Buffer Analysis
              </h2>

              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="bg-slate-950 rounded-xl p-3 border border-slate-800">
                  <div className="text-xs text-slate-400">Buffer Left</div>
                  <div
                    className={`text-xl font-bold mt-1 ${isRisky ? "text-rose-400" : "text-emerald-400"
                      }`}
                  >
                    {analysis.bufferMinutes} min
                  </div>
                </div>
                <div className="bg-slate-950 rounded-xl p-3 border border-slate-800">
                  <div className="text-xs text-slate-400">Required</div>
                  <div className="text-xl font-bold text-white mt-1">
                    {analysis.effectiveMin} min
                  </div>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs space-y-1.5">
                <div className="flex justify-between text-slate-300">
                  <span>Platform transfer</span>
                  <span>{analysis.baseMin} min</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Patchy-signal cushion</span>
                  <span
                    className={
                      analysis.signalPenalty > 0
                        ? "text-amber-400 font-semibold"
                        : "text-emerald-400"
                    }
                  >
                    +{analysis.signalPenalty} min
                  </span>
                </div>
                <div className="border-t border-slate-800 pt-1.5 flex justify-between font-semibold">
                  <span className="text-slate-400">Confidence</span>
                  <span className={analysis.confidenceColor}>{analysis.confidenceLabel}</span>
                </div>
              </div>

              <p className="text-sm text-slate-300">{statusStyles.desc}</p>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Standard tracker (flat 20m):</span>
                  <span className={analysis.bufferMinutes < 20 ? "text-rose-400 font-semibold" : "text-emerald-400 font-semibold"}>
                    {analysis.bufferMinutes < 20 ? "AT RISK" : "SAFE"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Fog Mode (smart {analysis.effectiveMin}m):</span>
                  <span className={isRisky ? "text-rose-400 font-semibold" : analysis.status === "TIGHT" ? "text-amber-400 font-semibold" : "text-emerald-400 font-semibold"}>
                    {statusStyles.label}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  onClick={handleSimulateAlert}
                  disabled={isSending}
                  className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition cursor-pointer"
                >
                  {isSending ? "Sending to AWS Lambda..." : "Send Alert"}
                </button>
                <button
                  onClick={() => handleResetTrip(trip.tripId)}
                  disabled={isResetting}
                  className="w-full py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-slate-200 font-medium text-xs transition cursor-pointer"
                >
                  {isResetting ? "Resetting..." : `Reset Alert Flag (${trip.tripId})`}
                </button>
              </div>

              {alertSent && (
                <div className="text-xs bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 rounded-lg p-3">
                  Synced
                </div>
              )}
            </div>

            {lastDispatchedAlert && (
              <div className="bg-slate-950 border border-sky-500/40 rounded-xl p-3 space-y-1.5 text-left">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-sky-400">Live SNS Payload Dispatched</span>
                  <span className="text-slate-500">{lastDispatchedAlert.dispatchedAt}</span>
                </div>
                <div className="text-xs font-semibold text-white">
                  {lastDispatchedAlert.subject}
                </div>
                <pre className="text-[11px] text-slate-300 whitespace-pre-wrap font-sans leading-relaxed">
                  {lastDispatchedAlert.message}
                </pre>
              </div>
            )}

            <div
              className={`rounded-2xl p-6 border transition ${isRisky
                ? "bg-orange-950/30 border-orange-500/50"
                : "bg-slate-900 border-slate-800"
                }`}
            >
              <div className="text-xs font-semibold uppercase tracking-wider text-orange-400 mb-2">
                {isRisky ? "Recommended Backup Train" : "Backup Option Ready"}
              </div>
              <div className="text-lg font-bold text-white">
                {trip.backupNumber} • {trip.backupName}
              </div>
              <div className="text-sm text-slate-300 mt-1">
                Departs at <strong className="text-white">{trip.backupDeparture}</strong>
              </div>
            </div>
          </aside>
        </div>

        {/* Live DynamoDB Trips Table */}
        <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
                Live Trips
              </h2>
              <p className="text-xs text-slate-500">
                FogMode Trips
              </p>
            </div>
            <button
              onClick={fetchSavedTrips}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
            >
              Refresh Sync
            </button>
          </div>

          {syncError ? (
            <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
              {syncError}
            </div>
          ) : savedTrips.length === 0 ? (
            <div className="text-xs text-slate-400 py-4 text-center">
              No trips saved yet. Click "Send Alert" to save your first trip.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-4">Trip ID</th>
                    <th className="py-2 pr-4">Leg 1 → Leg 2</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Delay</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Throttling</th>
                    <th className="py-2 pr-4">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {savedTrips.map((item) => (
                    <tr key={item.tripId} className="text-slate-200">
                      <td className="py-2.5 pr-4 font-mono text-sky-400">{item.tripId}</td>
                      <td className="py-2.5 pr-4">
                        {item.train1?.number} → {item.train2?.number}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-400">
                        {item.userEmail || "—"}
                      </td>
                      <td className="py-2.5 pr-4">+{item.train1?.delayMinutes ?? 0} min</td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${item.status === "MISSED"
                              ? "bg-rose-500/20 text-rose-300"
                              : item.status === "AT_RISK"
                                ? "bg-orange-500/20 text-orange-300"
                                : "bg-emerald-500/20 text-emerald-300"
                            }`}
                        >
                          {item.status || "ON_TIME"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-400">
                        {item.alertSent ? "alertSent: true" : "Ready"}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-400 space-x-3">
                        <button
                          onClick={() => handleResetTrip(item.tripId)}
                          className="text-sky-400 hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                        <button
                          onClick={() => handleDeleteTrip(item.tripId)}
                          className="text-rose-400 hover:underline cursor-pointer"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      <footer className="max-w-full mx-auto px-6 pb-8">
        <div className="border border-slate-800 bg-slate-900/50 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>
            AWS Stack:{" "}
            <strong className="text-slate-200">
              EventBridge Scheduler → Lambda → DynamoDB → Amazon SNS
            </strong>
          </span>
          <span>Winter Hacks 2026 • Team TechNova</span>
        </div>
      </footer>
    </div>
  );
}
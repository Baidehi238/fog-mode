# Fog Mode 🌫️🚆

**Smart Transfer Buffer & Patchy-Signal Protection Platform for Winter Train Connections**

Built for **Winter Hacks 2026**, Fog Mode is a serverless train connection risk monitor designed for winter travellers in India facing dense fog delays and patchy GPS updates.

🔗 **Live Demo:** https://fog-mode-seven.vercel.app  
🎥 **Demo Video:** https://youtu.be/_yWUgvoJbIE  
📂 **Repository:** https://github.com/Baidehi238/fog-mode

---

## 🚨 The Problem
Standard train trackers rely on static transfer buffers and assume live GPS location data is always fresh. During winter fog, when a delayed first train meets a stale signal update, travellers end up stranded after missing their connecting train.

## ✨ What Fog Mode Does
- **Pre-filled & Custom Trips:** Loads immediately with realistic winter fog corridors (`Jabalpur → Delhi`, `Lucknow → Patna`, `Bhopal → Agra`) and lets users add their own two-leg journeys via **+ New Custom Trip**.
- **Dynamic Smart Buffer:** Adapts the required transfer buffer based on the platform transfer profile (e.g., *Foot Overbridge: 20 min*) and adds a **+15 min patchy-signal cushion** whenever GPS updates become stale.
- **Interactive Fog & Signal Simulator:** Test fog delays (`+0` to `+110 min`) and signal aging (`Live` → `Aging` → `Patchy`), watching real-time **Signal Confidence** update and flag **CONNECTION MISSED** before it's too late.
- **Backup Train Recommendations & Automated Alerts:** Immediately recommends the next viable backup train (e.g., `12181 • Dayodaya Express`) and dispatches an email alert with the new ETA, required buffer, and backup option.
- **Live Trips Sync & Throttling:** Pulls live trip state from DynamoDB with an `alertSent: true` flag to prevent duplicate alert spam.

---

## ☁️ AWS Architecture & Tech Stack

**Serverless AWS Backend**
- **AWS Lambda (Function URL):** Evaluates fog delay and signal-aging parameters, computes dynamic transfer buffers, manages trip state, and triggers alerts without managing servers.
- **Amazon DynamoDB:** Stores trip records, current delay/status state, and the `alertSent: true` throttling flag.
- **Amazon SNS (Simple Notification Service):** Dispatches real-time email alerts containing the new ETA, actual vs. required smart buffer, signal confidence, and recommended backup train.
- **Amazon EventBridge Scheduler:** Coordinates periodic evaluation and sync workflows alongside the DynamoDB throttling flag.

**Frontend & Tooling**
- **React** + **Vite** + **Tailwind CSS** (deployed on **Vercel**)
- **Oxlint** for linting

---

## 🚀 Run Locally

```bash
# 1. Clone the repository
git clone [https://github.com/Baidehi238/fog-mode.git](https://github.com/Baidehi238/fog-mode.git)
cd fog-mode

# 2. Install dependencies
npm install

# 3. Start the dev server
npm run dev
```
👩‍💻 Author
Baidehi Urmaliya (@Baidehi238)

Built solo for WeMakeDevs × AWS Winter Hacks 2026

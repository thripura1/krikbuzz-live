# Krikbuzz Live
Live cricket match centre with real-time score, ball-by-ball feed, predictions, leaderboard, fan chat and Ask the Match.

## Run locally
npm install
npm start
Open http://localhost:3000

## Env
Copy .env.example to .env
PORT, JWT_SECRET, GROQ_API_KEY (optional, app works without it with grounded template fallback)

## Test logins
Admin: admin@krikbuzz.live / admin123
Fan: sign up with any email, or fan@test.com / 123456 after signup

## Features
M1 Auth + fan/admin roles - Done
M2 Live sequenced balls, correct score/overs/run-rate - Done
M3 WebSocket fan-out + reconnect replay using since=seq - Done
M4 Predictions locked at over start, one per over, 10/3 scoring, leaderboard - Done
M5 Chat, 5 msgs/10s rate limit, AI/blocklist moderation 422 - Done
M6 AI commentary per ball (async, never blocks), Ask the Match grounded in stored data - Done
M7 Mobile responsive UI, loading/empty/error states, aria-live - Done
G2 Innings summary with 3 highlights - Done

## API
GET /api/health, POST /api/auth/signup, POST /api/auth/login,
GET /api/matches, GET /api/matches/:id/balls?since=,
POST /api/matches/:id/predictions, GET /api/matches/:id/leaderboard,
POST /api/matches/:id/chat, POST /api/matches/:id/ask,
POST /api/matches/:id/simulate (admin), WS /ws?matchId=demo&since=

## AI usage log
AI used for code generation and debugging. Commentary/Ask use Groq if GROQ_API_KEY is set, with facts-only prompt and temperature 0. Without key, grounded templates from ball data are used so numbers are never invented.
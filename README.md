# JobDM — AI Mock Interview Platform

An AI-powered mock interview platform that generates adaptive technical and HR interview questions, evaluates your answers with detailed feedback, and tracks your progress over time.

---

## Quick Start

### Prerequisites

- Node.js 18+
- npm 9+
- A PostgreSQL database (Supabase recommended — see below)
- A Google Gemini API key (optional — app works without one using the offline fallback)

### 1. Clone and install

```bash
# Install frontend dependencies
npm install

# Install backend dependencies
cd server && npm install && cd ..
```

### 2. Configure environment variables

Copy the example file and fill in your values:

```bash
cp .env.example .env
```

Edit `.env`:

```env
# PostgreSQL connection string from Supabase:
# Dashboard → Settings → Database → Connection string → URI
DATABASE_URL=postgresql://postgres.xxxx:YOUR_PASSWORD@aws-0-region.pooler.supabase.com:6543/postgres

# A long random string for signing JWTs (generate with: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
JWT_SECRET=your_long_random_secret_here

# Optional — AI-powered questions (get key at https://aistudio.google.com/app/apikey)
# Key must start with "AIza". App works without this using the offline question bank.
GEMINI_API_KEY=AIzaYourKeyHere

PORT=3001
VITE_API_URL=http://localhost:3001/api
```

### 3. Set up the database

Run the base schema and all numbered migrations (including `016_teacher_student_interconnection.js`, which creates the classes, connections, assignments, question attempts, feedback, AI recommendations, learning plans, chat, notifications, and Supabase RLS policies):

```bash
npm run migrate
```

To run only the Teacher–Student Mentorship migration:

```bash
node server/migrations/016_teacher_student_interconnection.js
```

### 4. Start the application

```bash
# Starts both frontend (Vite) and backend (port 3001) concurrently
npm run dev
```

To verify the production frontend build and the end-to-end Teacher–Student workflow (including API RBAC and PostgreSQL RLS enforcement):

```bash
npm run build
node server/test_teacher_student_interconnection.js
```

---

## Teacher–Student Interconnection & AI Mentorship

- **Classes & Connections**: Teachers create classes with unique invite codes (`IQ-XXXXXX`) and shareable invite links (`/?joinCode=IQ-XXXXXX`). Students join by code or send connection requests; teachers approve, reject, or remove connections.
- **Daily Tasks & Assignments**: Teachers assign MCQ, Coding, Conceptual, or Mixed practice tasks to a class, selected students, or an individual student. Tasks pull from the existing `aptitude_questions` and `coding_problems` banks and generate remaining questions server-side via Gemini AI.
- **Genuine Attempt Tracking & Monitoring**: Every answered question is saved in `question_attempts`; unanswered questions never count as completed, and tasks can only be submitted once all assigned questions are attempted. Teachers inspect per-student daily task history, accuracy, weak/strong topics, and individual submitted answers.
- **Teacher Feedback & Follow-Through**: Teachers send structured feedback with weak topics, study materials, and goals; students acknowledge feedback and update follow-through status without altering teacher feedback text.
- **Real-Time Chat & Notifications**: 1-to-1 conversations (`conversations`, `messages`) and persistent notifications (`notifications`) are delivered live over Server-Sent Events (`/api/mentorship/stream`) and backed by Supabase Realtime publication tables with read receipts.
- **AI Weak-Topic Analysis & Assistants**: Uses real recorded attempt data to detect weak topics, generate personalized recommendations and learning plans (drafts require teacher review/approval before becoming official assignments), and power the Teacher AI Teaching Assistant and Student AI Study Assistant.
- **Row Level Security**: Migration `016` enables PostgreSQL RLS policies on all mentorship tables for the `authenticated` role using `public.current_actor_id()`.

---

## Architecture

```
c:\interviewiq\
├── src/                    # React frontend (Vite)
│   ├── context/            # AuthContext, InterviewContext
│   ├── pages/              # Dashboard, NewInterview, InterviewSession, etc.
│   ├── components/         # Navbar, Sidebar, AuthModal, etc.
│   ├── services/           # Speech, metrics, resume parser (client-side)
│   └── mock/               # mockData.js — interview categories & fallback questions
├── server/                 # Express backend (Node.js)
│   ├── routes/             # auth.js, interviews.js
│   ├── services/           # aiEngine.js — Gemini AI + offline fallback
│   ├── db.js               # PostgreSQL pool (via pg)
│   └── server.js           # Entry point
├── backend_schema.sql      # PostgreSQL schema
├── .env                    # Local environment variables (git-ignored)
└── .env.example            # Sanitized template
```

---

## Required Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes* | PostgreSQL connection URI (must start with `postgresql://`) |
| `JWT_SECRET` | Yes | Random string for JWT signing |
| `GEMINI_API_KEY` | Optional | Google Gemini API key (must start with `AIza` or `AQ.`). Falls back to offline questions. |
| `PORT` | No | Backend port (default: 3001) |
| `VITE_API_URL` | No | Frontend API base URL (default: `http://localhost:3001/api`) |

*Without `DATABASE_URL`, interviews run in ephemeral mode (questions work, history is not saved).

---

## Getting your Supabase credentials

1. Go to [supabase.com](https://supabase.com) and open your project
2. **Database URL**: Settings → Database → Connection string → **URI** tab
   - It looks like: `postgresql://postgres.xxxx:password@aws-0-us-east-1.pooler.supabase.com:6543/postgres`
   - ⚠️ Do NOT use the Supabase REST URL (`https://xxxx.supabase.co`) — that's for the REST API, not PostgreSQL
3. **Anon/Service key**: Settings → API (if needed for future Supabase Auth migration)

---

## Known Issues & Configuration Requirements

### "Forbidden" error on interview start
This means your `GEMINI_API_KEY` is invalid. The app now automatically detects this and falls back to offline questions. To use real AI:
- Get a valid key at https://aistudio.google.com/app/apikey
- Keys must start with `AIza` or `AQ.`

### Database connection errors
Your `DATABASE_URL` must be a PostgreSQL URI, not the Supabase HTTPS URL. See "Getting your Supabase credentials" above.

### Auth & history not working
Registration and login require a connected PostgreSQL database with the schema applied (`backend_schema.sql`).

---

## Security

- The Gemini API key is kept **server-side only** — never exposed to the browser
- JWT secrets stay in `.env` — never committed to git
- `.env` is in `.gitignore`
- Use `.env.example` as the only committed configuration template
# jobdm

# StudySwap — peer study-session booking

A responsive full-stack booking app built for the CareerSwami Project 1 brief. It lists study sessions, shows session details, books seats using fictional aliases, and cancels bookings. SQLite persists bookings across restarts.

## Requirements

- Node.js **22.13.0 or newer** (uses the built-in `node:sqlite` module; no npm dependencies or database server required)
- npm (included with Node.js)

Check versions:

```bash
node --version
npm --version
```

## Run locally

```bash
# 1. Move into the project folder
cd studyswap

# 2. Start the app (no npm install is required)
npm start
```

Open **http://localhost:3000**. The SQLite database is created automatically at `data/studyswap.sqlite`; the three seed sessions are inserted on first start. Stop with `Ctrl+C`, then run `npm start` again: confirmed bookings remain.

For development with automatic restarts:

```bash
npm run dev
```

To use a different database file:

```bash
DB_PATH=/absolute/path/to/studyswap.sqlite npm start
```

## Seed sessions

| ID | Session | Start | Capacity |
|---|---|---|---:|
| S1 | Algebra | Monday · 16:00 | 3 |
| S2 | Resume review | Tuesday · 17:00 | 2 |
| S3 | Python | Wednesday · 16:00 | 4 |

Seed data is inserted with `INSERT OR IGNORE`, so restarting does not overwrite existing bookings or session changes.

## API contract

All API responses are JSON. Error shape: `{ "error": "stable_error_code", "message": "Readable explanation." }`.

| Method | Path | Input | Success | Errors |
|---|---|---|---|---|
| GET | `/api/health` | — | `200 {status:"ok", service:"StudySwap API"}` | — |
| GET | `/api/sessions` | — | `200 {sessions:[...]}` | `500 internal_error` |
| GET | `/api/sessions/:id` | Session ID in path | `200 {session:{...}}` | `404 session_not_found` |
| POST | `/api/bookings` | JSON `{ "sessionId":"S1", "alias":"owl42" }` | `201` with booking and updated session | `400 invalid_json`, `400 session_id_required`, `400 invalid_alias`, `404 session_not_found`, `409 duplicate_booking`, `409 session_full`, `409 booking_conflict`, `500 internal_error` |
| GET | `/api/bookings?alias=owl42` | Fictional alias query | `200 {bookings:[...]}` | `400 alias_required`, `500 internal_error` |
| POST | `/api/bookings/:id/cancel` | JSON `{ "alias":"owl42" }` | `200` with cancelled booking and updated session | `400 invalid_json`, `400 alias_required`, `404 booking_not_found` |

Aliases are case-insensitive for duplicate detection and booking lookup. They must be 2–24 characters and contain only letters, numbers, underscores or hyphens. A person may have one active booking per session. After cancellation, the alias may book that session again. Cancellation requires the alias used for the booking.

## Data model and capacity enforcement

```mermaid
erDiagram
  SESSIONS ||--|{ SESSION_SLOTS : has
  SESSION_SLOTS ||--o| BOOKINGS : occupied_by
  SESSIONS ||--o{ BOOKINGS : receives
  SESSIONS {
    text id PK
    text title
    text start
    text description
    text category
    integer capacity
  }
  SESSION_SLOTS {
    text session_id FK
    integer slot_no
  }
  BOOKINGS {
    text id PK
    text session_id FK
    integer slot_no FK
    text alias
    text status
    text created_at
  }
```

**Capacity is enforced in the database, not by a UI-only check.** Each session has exactly `capacity` rows in `session_slots`. A booking must occupy one of those slots through a composite foreign key. A partial unique index on `(session_id, slot_no)` for confirmed bookings ensures a seat cannot be occupied twice. The booking handler uses `BEGIN IMMEDIATE` and a single `INSERT ... SELECT` to allocate an unoccupied slot; SQLite serializes competing writers. The partial unique index is the final integrity guard. A second partial unique index prevents duplicate active bookings by the same alias in one session.

Cancellation changes the booking status to `cancelled`. The unique index applies only to confirmed rows, so that slot can be allocated again. Foreign keys are enabled on every connection.

## Tests

```bash
npm test
```

The automated tests start the server against a temporary SQLite file and check health, listing, detail, successful booking, duplicate-alias rejection, unknown-session rejection, full-capacity rejection, cancellation and rebooking, plus persistence after a server restart.

## Project structure

```text
studyswap/
├── public/
│   ├── index.html       # Accessible responsive UI
│   ├── styles.css       # Layout, cards, dialog and mobile styles
│   └── app.js           # Search, filters, booking and cancellation flows
├── src/
│   ├── db.js            # SQLite schema, seed and query helpers
│   └── server.js        # HTTP server and JSON API
├── tests/
│   └── api.test.js      # End-to-end API tests
├── docs/
│   ├── API_EXAMPLES.md  # Worked request/response examples
│   └── EVIDENCE.md      # Test evidence and limitations
├── data/                # Runtime database (gitignored)
├── package.json
└── README.md
```

## Safety, scope and AI assistance

This project uses fictional aliases only. It has no accounts, passwords, payments, real-person data, or public hosting requirement. Do not add real student names, email addresses, student numbers, credentials or identity documents. This implementation was prepared with AI assistance; review the code, run the tests yourself, and disclose the assistance in your submission as the brief requests. The tests demonstrate the listed API behaviours locally; they are not a substitute for a production security review or a distributed multi-server load test.

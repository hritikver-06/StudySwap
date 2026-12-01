# Validation and evidence log

## Automated validation

Run from the project root:

```bash
npm test
```

The end-to-end test creates a temporary SQLite database and launches the actual HTTP server. It verifies:

- Health endpoint responds successfully.
- All three seed sessions are returned.
- Existing and missing session detail requests behave correctly.
- Unknown session IDs and invalid aliases are rejected.
- Four overlapping booking requests for S1 (capacity 3) produce exactly three `201 Created` responses and one `409 session_full` response.
- A duplicate active alias is rejected case-insensitively.
- The confirmed count remains at capacity, then cancellation releases one seat and rebooking succeeds.
- A booking remains present after stopping and restarting the server process.

## Captured output

The test runner's actual output is produced when `npm test` is run. Do not replace it with a fabricated screenshot or manually claim an unrun test. Save the terminal output or take a terminal screenshot after running the test on your own machine if the reviewer asks for local evidence.

## What this evidence does not establish

- It is not a distributed multi-instance load test. The app is designed for one local Node process using SQLite's write locking and database constraints.
- It is not a penetration test or production security review.
- It does not demonstrate public deployment (the brief says public hosting is not required).
- It does not prove the app was run on a separate clean machine; follow the README setup steps on your own system before submission.

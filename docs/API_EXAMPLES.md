# Worked API examples

These examples describe the local API contract. The automated test suite exercises the same success and refusal cases against a real local server (`npm test`). IDs and timestamps below are illustrative; generated booking UUIDs vary.

## 1. List sessions

```http
GET /api/sessions
```

```json
{
  "sessions": [
    {"id":"S1","title":"Algebra","start":"Monday · 16:00","capacity":3,"booked":0,"available":3},
    {"id":"S2","title":"Resume review","start":"Tuesday · 17:00","capacity":2,"booked":0,"available":2},
    {"id":"S3","title":"Python","start":"Wednesday · 16:00","capacity":4,"booked":0,"available":4}
  ]
}
```

The API also returns each session's description and category.

## 2. Book a seat successfully

```http
POST /api/bookings
Content-Type: application/json

{"sessionId":"S1","alias":"owl42"}
```

```http
HTTP/1.1 201 Created
```

```json
{
  "message":"Your place is confirmed!",
  "booking":{"id":"generated-uuid","sessionId":"S1","alias":"owl42","status":"confirmed"},
  "session":{"id":"S1","title":"Algebra","capacity":3,"booked":1,"available":2}
}
```

## 3. Reject the fourth booking (required case)

Given S1 already has three confirmed bookings:

```http
POST /api/bookings
Content-Type: application/json

{"sessionId":"S1","alias":"owl99"}
```

```http
HTTP/1.1 409 Conflict
```

```json
{"error":"session_full","message":"This session has no places left."}
```

The booking insert affects zero rows because every slot is occupied. The transaction is rolled back; the confirmed booking count remains three.

## 4. Reject a session that does not exist

```http
POST /api/bookings
Content-Type: application/json

{"sessionId":"S99","alias":"owl42"}
```

```http
HTTP/1.1 404 Not Found
```

```json
{"error":"session_not_found","message":"That study session does not exist."}
```

## 5. Reject a duplicate active alias

```http
POST /api/bookings
Content-Type: application/json

{"sessionId":"S1","alias":"OWL42"}
```

```http
HTTP/1.1 409 Conflict
```

```json
{"error":"duplicate_booking","message":"This alias already has a booking for this session."}
```

Alias matching is case-insensitive. A cancelled booking does not block a later booking by that alias.

## 6. Cancel and reuse the seat

```http
POST /api/bookings/generated-uuid/cancel
Content-Type: application/json

{"alias":"owl42"}
```

```http
HTTP/1.1 200 OK
```

```json
{
  "message":"Booking cancelled. The place is available again.",
  "booking":{"id":"generated-uuid","sessionId":"S1","status":"cancelled"},
  "session":{"id":"S1","title":"Algebra","capacity":3,"booked":2,"available":1}
}
```

A new booking can now occupy the released slot.

## 7. Health check

```http
GET /api/health
```

```json
{"status":"ok","service":"StudySwap API"}
```

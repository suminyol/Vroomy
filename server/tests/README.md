# API regression checks

`api.check.mjs` calls the running API over HTTP and checks the bugs fixed on this branch stay fixed:

| Check | What it proves |
|---|---|
| Forged token → 401 | Tokens are verified with the secret (`jwt.verify`), not just decoded |
| Missing token → 401 | Protected routes return a real status code |
| Another user cancels my booking → 403 | Ownership check on cancel |
| Owner booking list has no `password` | Renter password hashes are not leaked |
| Cancelled booking frees the dates | Availability ignores cancelled bookings |
| Return ≤ pickup, past pickup, invalid date → 400 | Date validation; no zero/negative prices |
| Deleted car not listed | Soft delete really hides the car |
| 5 parallel bookings → at most 1 stored | No double booking under concurrency |
| Date-overlap boundaries | Booking that starts on another's return day (or ends on its pickup day) is blocked |
| Unknown booking → 404 | Missing records don't crash the handler |

## Run

Start the server against a **local or test** MongoDB, then:

```bash
cd server
API_URL=http://127.0.0.1:3000 MONGODB_URI=mongodb://127.0.0.1:27017 npm run test:api
```

It tags everything it creates with a random run id and deletes only that data at the end. Don't point it at production.

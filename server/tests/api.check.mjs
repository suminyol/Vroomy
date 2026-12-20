// API regression checks for Vroomy (black-box, over HTTP).
//
// Usage (server running locally against a LOCAL/test MongoDB):
//   API_URL=http://127.0.0.1:3000 MONGODB_URI=mongodb://127.0.0.1:27017 npm run test:api
//
// Every user, car and booking it creates is tagged with a random run id and deleted at the end,
// so it never touches existing data. Still: do not point it at production.
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import 'dotenv/config';

const BASE = process.env.API_URL || 'http://127.0.0.1:3000';
const RUN = Math.random().toString(36).slice(2, 8);
await mongoose.connect(`${process.env.MONGODB_URI}/car-rental`);
const db = mongoose.connection.db;

const call = async (method, path, body, token) => {
  const r = await fetch(BASE + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data; try { data = await r.json(); } catch { data = null; }
  return { status: r.status, data };
};
const reg = async (name) => (await call('POST', '/api/user/register', { name, email: `${name}.${RUN}@vroomy-test.local`, password: 'pw123456' })).data.token;

const owner = await reg('owner'); const alice = await reg('alice'); const bob = await reg('bob');
await call('POST', '/api/owner/change-role', null, owner);
const ownerId = (await db.collection('users').findOne({ email: `owner.${RUN}@vroomy-test.local` }))._id;
const aliceId = (await db.collection('users').findOne({ email: `alice.${RUN}@vroomy-test.local` }))._id;
const mkCar = async (brand) => (await db.collection('cars').insertOne({ owner: ownerId, brand, model: 'M', image: 'x', year: 2022, category: 'SUV', seating_capacity: 5, fuel_type: 'Petrol', transmission: 'Manual', pricePerDay: 1000, location: `test-${RUN}`, description: 'd', isAvailable: true, createdAt: new Date(), updatedAt: new Date() })).insertedId.toString();
const car1 = await mkCar('A'), car2 = await mkCar('B'), car3 = await mkCar('C'), car4 = await mkCar('D');
const d = (n) => { const t = new Date(); t.setUTCHours(0,0,0,0); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

const results = [];
const check = (name, ok, info) => { results.push([ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(info)]); };

// 1. forged token: signed with the wrong secret
const forged = jwt.sign(aliceId.toString(), 'not-the-secret');
let r = await call('GET', '/api/user/data', null, forged);
check('1 forged token rejected with 401', r.status === 401 && !r.data?.success, r);

// 6. no token -> 401
r = await call('GET', '/api/bookings/user');
check('6 missing token gives 401', r.status === 401, r);

// booking 10..15 for alice on car1
r = await call('POST', '/api/bookings/create', { car: car1, pickupDate: d(10), returnDate: d(15) }, alice);
check('happy path booking created (201/200)', r.data?.success === true, r);
const bk = await db.collection('bookings').findOne({ car: new mongoose.Types.ObjectId(car1) });
check('price = 5 days x 1000', bk?.price === 5000, bk);

// overlap boundaries
r = await call('POST', '/api/bookings/create', { car: car1, pickupDate: d(15), returnDate: d(18) }, bob);
check('BVA: starts on existing return day -> blocked', r.data?.success === false, r);
r = await call('POST', '/api/bookings/create', { car: car1, pickupDate: d(5), returnDate: d(10) }, bob);
check('BVA: ends on existing pickup day -> blocked', r.data?.success === false, r);

// 2. bob cancels alice's booking
r = await call('POST', '/api/bookings/cancel', { bookingId: bk._id.toString() }, bob);
const after = await db.collection('bookings').findOne({ _id: bk._id });
check('2 other user cannot cancel (403, still pending)', r.status === 403 && after.status === 'pending', { r, status: after.status });

// 8. owner bookings must not leak password hash
r = await call('GET', '/api/bookings/owner', null, owner);
check('8 owner booking list has no password hash', r.data?.success && !JSON.stringify(r.data).includes('password'), r.data?.bookings?.[0]?.user);

// 5. alice cancels her own booking, then bob books the same dates
r = await call('POST', '/api/bookings/cancel', { bookingId: bk._id.toString() }, alice);
check('owner of booking can cancel', r.data?.success === true, r);
r = await call('POST', '/api/bookings/create', { car: car1, pickupDate: d(10), returnDate: d(15) }, bob);
check('5 cancelled booking no longer blocks dates', r.data?.success === true, r);

// 4. return before pickup / same day / past
r = await call('POST', '/api/bookings/create', { car: car2, pickupDate: d(10), returnDate: d(8) }, alice);
check('4 return before pickup -> 400', r.status === 400 && r.data?.success === false, r);
r = await call('POST', '/api/bookings/create', { car: car2, pickupDate: d(10), returnDate: d(10) }, alice);
check('4 same-day return -> 400', r.status === 400, r);
r = await call('POST', '/api/bookings/create', { car: car2, pickupDate: d(-3), returnDate: d(2) }, alice);
check('4 pickup in the past -> 400', r.status === 400, r);
r = await call('POST', '/api/bookings/create', { car: car2, pickupDate: 'abc', returnDate: d(2) }, alice);
check('4 invalid date -> 400', r.status === 400, r);
const zero = await db.collection('bookings').countDocuments({ car: new mongoose.Types.ObjectId(car2) });
check('4 no bad bookings stored', zero === 0, zero);

// 3. delete car -> disappears from public list
r = await call('POST', '/api/owner/delete-car', { carId: car3 }, owner);
r = await call('GET', '/api/user/cars');
check('3 deleted car not listed publicly', !r.data.cars.some((c) => c._id === car3), r.data.cars.map((c) => c.brand));

// 7. five parallel bookings for the same dates -> at most one succeeds
const users = [alice, bob, alice, bob, alice];
const rs = await Promise.all(users.map((t) => call('POST', '/api/bookings/create', { car: car4, pickupDate: d(20), returnDate: d(22) }, t)));
const active = await db.collection('bookings').countDocuments({ car: new mongoose.Types.ObjectId(car4), status: { $ne: 'cancelled' } });
check('7 concurrent bookings -> at most 1 stored', active <= 1, { active, ok: rs.filter((x) => x.data?.success).length });

// unknown booking id, bad status
r = await call('POST', '/api/bookings/change-status', { bookingId: new mongoose.Types.ObjectId().toString(), status: 'confirmed' }, owner);
check('unknown booking -> 404', r.status === 404, r);

console.table(results);

// clean up only what this run created
const testUsers = (await db.collection('users').find({ email: { $regex: `\\.${RUN}@vroomy-test\\.local$` } }).toArray()).map((u) => u._id);
await db.collection('bookings').deleteMany({ user: { $in: testUsers } });
await db.collection('cars').deleteMany({ location: `test-${RUN}` });
await db.collection('users').deleteMany({ _id: { $in: testUsers } });
await mongoose.disconnect();
process.exit(results.some((x) => x[0] === 'FAIL') ? 1 : 0);

import mongoose from "mongoose";
import Booking from "../models/Booking.model.js"
import Car from "../models/Car.model.js";
import { fail, parseDate, startOfTodayUTC } from "../utils/http.js";

const DAY_MS = 1000 * 60 * 60 * 24
const LOCK_MS = 10 * 1000
const BOOKING_STATUSES = ["pending", "confirmed", "cancelled"]

// Validates a pickup/return pair. Returns { pickup, ret } or { error }.
const validateDates = (pickupDate, returnDate) => {
    const pickup = parseDate(pickupDate)
    const ret = parseDate(returnDate)
    if(!pickup || !ret){
        return { error: "Please provide valid pickup and return dates" }
    }
    if(pickup < startOfTodayUTC()){
        return { error: "Pickup date cannot be in the past" }
    }
    if(ret <= pickup){
        return { error: "Return date must be after the pickup date" }
    }
    return { pickup, ret }
}


//Function to check availability of Car for a given date
// Two date ranges overlap when one starts on or before the other ends, and ends on or after the other starts.
// Cancelled bookings don't block the car.
export const checkAvailability=async(car,pickupDate,returnDate)=>{
    const bookings = await Booking.find(
        {
            car,
            status:{$ne:"cancelled"},
            pickupDate:{$lte:returnDate},
            returnDate:{$gte:pickupDate}
        }
    )

    return bookings.length===0;

}


//API to check AVailability of Cars for the given date and location
export const checkAvailabilityofCar = async (req, res) =>{
    try {
        const {location, pickupDate, returnDate} = req.body

        const dates = validateDates(pickupDate, returnDate)
        if(dates.error){
            return fail(res, 400, dates.error)
        }

        //fetch all available cars for given location
        const cars = await Car.find({location, isAvailable: true})

        //check car availability for the given date range using promise
        const availableCarsPromises =  cars.map(async (car) => {
            const isAvailable = await checkAvailability(car._id, dates.pickup, dates.ret)
                return{...car._doc, isAvailable: isAvailable}
        })

        let availableCars = await Promise.all(availableCarsPromises);
        availableCars = availableCars.filter(car => car.isAvailable === true)

        res.json({success: true,availableCars})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}



//API to create Booking
export const createBooking = async (req, res) =>{
    const {_id} = req.user;
    const{car, pickupDate, returnDate} = req.body;

    if(!mongoose.isValidObjectId(car)){
        return fail(res, 400, "Invalid car")
    }
    const dates = validateDates(pickupDate, returnDate)
    if(dates.error){
        return fail(res, 400, dates.error)
    }

    // Take a short lock on the car so a second request can't slip in between the check and the insert
    const now = new Date()
    let locked = false
    try {
        const carData = await Car.findOneAndUpdate(
            { _id: car, isAvailable: true, owner: { $ne: null },
              $or: [ { bookingLockUntil: { $exists: false } }, { bookingLockUntil: null }, { bookingLockUntil: { $lt: now } } ] },
            { bookingLockUntil: new Date(now.getTime() + LOCK_MS) },
            { new: true }
        )
        if(!carData){
            const exists = await Car.exists({ _id: car, isAvailable: true, owner: { $ne: null } })
            if(!exists){
                return fail(res, 404, "Car not found or not available for booking")
            }
            return fail(res, 409, "Another booking for this car is in progress, please try again")
        }
        locked = true

        const isAvailable = await checkAvailability(car, dates.pickup, dates.ret)
        if(!isAvailable){
            return fail(res, 409, "Car is not available")
        }

        //Calulate price based on pickupdate and returndate
        const noOfDays = Math.ceil((dates.ret - dates.pickup) / DAY_MS)
        const price = carData.pricePerDay * noOfDays

        await Booking.create({car, owner: carData.owner, user: _id, pickupDate: dates.pickup, returnDate: dates.ret, price})

        res.status(201).json({success: true, message: "Booking Created"})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    } finally {
        if(locked){
            await Car.updateOne({ _id: car }, { $unset: { bookingLockUntil: 1 } }).catch(() => {})
        }
    }
}

//API to list User booking
export const getUserBookings =  async (req,res) => {
    try {
        const {_id} = req.user;
        const bookings = await Booking.find({user: _id}).populate("car").sort({createdAt: -1})
        res.json({success: true, bookings})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}

// Api to cancel booking (only the person who made the booking can cancel it)
export const cancelBooking = async (req, res) => {
  try {
    const { bookingId } = req.body;
    if (!mongoose.isValidObjectId(bookingId)) return fail(res, 400, "Invalid booking id");

    const booking = await Booking.findById(bookingId);
    if (!booking) return fail(res, 404, "Booking not found");

    if (booking.user.toString() !== req.user._id.toString()) {
      return fail(res, 403, "You can only cancel your own bookings");
    }
    if (booking.status === "cancelled") {
      return fail(res, 400, "Booking is already cancelled");
    }

    booking.status = "cancelled";
    await booking.save();

    res.json({ success: true, message: "Booking cancelled" });
  } catch (err) {
    console.log(err.message);
    fail(res, 500, err.message);
  }
};


//API to get owner Bookings
export const getOwnerBookings =  async (req,res) => {
    try {
       if(req.user.role !== 'owner'){
        return fail(res, 403, "Unauthorized")
       }
       // populate the renter without their password hash
       const bookings =  await Booking.find({owner: req.user._id})
           .populate('car')
           .populate({ path: 'user', select: '-password' })
           .sort({createdAt: -1})
       res.json({success: true, bookings})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}

//API to change booking status
export const changeBookingStatus =  async (req,res) => {
    try {
        const {_id} = req.user;
        const {bookingId, status} = req.body;

        if(!BOOKING_STATUSES.includes(status)){
            return fail(res, 400, "Invalid status")
        }
        if(!mongoose.isValidObjectId(bookingId)){
            return fail(res, 400, "Invalid booking id")
        }

        const booking = await Booking.findById(bookingId)
        if(!booking){
            return fail(res, 404, "Booking not found")
        }

        if(booking.owner.toString() !== _id.toString()){
            return fail(res, 403, "Unauthorized")
        }

        booking.status = status;
        await booking.save();
        res.json({success: true, message: "Status Updated"})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}

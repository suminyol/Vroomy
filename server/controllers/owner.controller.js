import path from "path";
import imagekit from "../configs/imageKit.config.js";
import Booking from "../models/Booking.model.js";
import Car from "../models/Car.model.js";
import User from "../models/User.model.js";
import fs from "fs"
import mongoose from "mongoose";
import { fail } from "../utils/http.js";

// Role change
export const changeRoleToOwner = async(req,res)=>{
    try {
        const{_id}=req.user;
        await User.findByIdAndUpdate(_id,{role:"owner"})
        res.json({success:true,message:"Now you can list cars"})
    } catch (error) {
        console.log(error.message);
         fail(res, 500, error.message)
    }
}

// list car

export const addCar = async (req,res)=>{
    try {
        const {_id}=req.user;
        if(req.user.role !== 'owner') return fail(res, 403, "Only owners can list cars");
        let car = JSON.parse(req.body.carData)
        //console.log("Received car data:", car);

        const imageFile=req.file;
        if(!imageFile) return fail(res, 400, "No image uploaded");
        const fileBuffer=fs.readFileSync(imageFile.path)
        const response = await imagekit.upload({
            file:fileBuffer,
            fileName:imageFile.originalname,
            folder:'/cars'
        })


               // optimization through imagekit url transformtion
        var optimizedImageUrl = imagekit.url({
        path : response.filePath,
        transformation : [
            {width: '1280'}, //width resize  
            {quality: 'auto'}, //auto compression
            {format: 'webp'} //convert to modern format
        ]
       });
        const image = optimizedImageUrl;
      const cars = await Car.create({...car, owner: _id, image})
       res.json({success: true, cars})

    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }

}



//API to list Owner Car
export const getOwnerCars = async (req,res) =>{
    try {
        const {_id} = req.user;
        const cars = await Car.find({owner: _id})
        res.json({success: true, cars})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message) 
    }
}



//API to toggle Car Availability
export const toggleCarAvailability = async (req,res) => {
    try {
        const {_id} = req.user;
        const {carId} = req.body
        if(!mongoose.isValidObjectId(carId)){
            return fail(res, 400, "Invalid car id")
        }
        const car = await Car.findById(carId )
        if(!car || !car.owner){
            return fail(res, 404, "Car not found")
        }

        //Checking if car belongs to User
        if(car.owner.toString() !== _id.toString()){
            return fail(res, 403, "Unauthorized");
        }

        car.isAvailable = !car.isAvailable;
        await car.save()

        res.json({success: true, message:"Availability Toggled"})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}



//API to delete a car
export const deleteCar = async (req,res) => {
    try {
        const {_id} = req.user;
        const {carId} = req.body
        if(!mongoose.isValidObjectId(carId)){
            return fail(res, 400, "Invalid car id")
        }
        const car = await Car.findById(carId )
        if(!car || !car.owner){
            return fail(res, 404, "Car not found")
        }

        //Checking if car belongs to User
        if(car.owner.toString() !== _id.toString()){
            return fail(res, 403, "Unauthorized");
        }

        car.owner = null;
        car.isAvailable = false;
        await car.save()

        res.json({success: true, message:"Car Removed"})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}


// API to get dashboard data 
export const getDashboardData = async (req,res) => {
    try {
        const{_id,role}=req.user;
        if(role!='owner'){
            return fail(res, 403, "Unauthorized")
        }
        const cars=await Car.find({owner:_id});
        const bookings = await Booking.find({owner:_id}).populate('car').sort({createdAt:-1});

        const pendingBookings=await Booking.find({owner:_id,status:"pending"})
        const completedBookings=await Booking.find({owner:_id,status:"confirmed"})

         //calculate monthly revenue from booking when status is confirmed
         const monthlyRevenue=bookings.slice().filter(booking=>booking.status==='confirmed').reduce((acc,booking)=>acc+booking.price,0);
        const dashboardData = {
        totalCars: cars.length,
        totalBookings: bookings.length,
        pendingBookings: pendingBookings.length,
        completedBookings: completedBookings.length,
        recentBookings: bookings.slice(0,3), 
        monthlyRevenue
       }    

       res.json({success: true, dashboardData});

    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}


//Api to update user image

export const updateUserImage=async(req,res)=>{
    try {
        const {_id} = req.user;
        //let user = JSON.parse(req.body)
        const imageFile = req.file;
        if(!imageFile) return fail(res, 400, "No image uploaded");

        //Upload Image to ImageKit
        const fileBuffer = fs.readFileSync(imageFile.path)
        const response = await imagekit.upload({
         file: fileBuffer,
         fileName: imageFile.originalname,
         folder: '/users'
       })

        // optimization through imagekit URL transformation
        var optimizedImageUrl = imagekit.url({
            path : response.filePath,
           
            
            transformation : [
                {width: '400'}, //width resize  
                {quality: 'auto'}, //auto compression
                {format: 'webp'} //convert to modern format
            ]
           });

           const image = optimizedImageUrl;

           await User.findByIdAndUpdate(_id, {image});
           res.json({success: true, message:"Image Updated"})

    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}
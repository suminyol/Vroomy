import User from "../models/User.model.js"
import bcrypt from "bcrypt"
import jwt from "jsonwebtoken"
import Car from "../models/Car.model.js"
import { fail } from "../utils/http.js"


//Generate jwt token

const generateToken =(userId)=>{
    const payload=userId;
    return jwt.sign(payload,process.env.JWT_SECRET)
}

//Register User
export const registerUser = async (req,res)=>{
    try {
        const{name,email,password}=req.body
        //console.log(req.body);
        
        if(!name||!email||!password) 
        return fail(res, 400, "fill in all fields")

        const userExists = await User.findOne({email}) 
        if(userExists){
            return fail(res, 409, "User already exists")
        }

        const hashedPassword = await bcrypt.hash(password,10)
        const user=await User.create({name,email,password:hashedPassword})

        const token = generateToken(user._id.toString());
        res.status(201).json({success:true,token})
    } 
    catch (error) {
        console.log(error.message);
        return fail(res, 500, error.message)
        
    }
}


//Login User
export const loginUser = async (req,res) =>{
    try {
        const {email, password} = req.body
        const user = await User.findOne({email})
        if (!user){
            return fail(res, 401, "Invalid Credentials")
        }
        const isMatch = await bcrypt.compare(password, user.password)
        if(!isMatch){
            return fail(res, 401, "Invalid Credentials")
        }
        const token = generateToken(user._id.toString())
        res.json({success:true, token})
    } catch (error) {
        console.log(error.message);
        fail(res, 500, error.message)
    }
}


// get Userdata using token (JWT)
export const getUserData = async (req,res)=> {
 try {
    const {user} = req;
    res.json({success: true, user})
 } catch (error) {
    console.log(error.message);
    fail(res, 500, error.message)
 }
}

// get all cars for frontend
export const getCars = async (req,res)=> {
 try {
    const cars=await Car.find({isAvailable:true, owner:{$ne:null}})
    res.json({success:true,cars})
 } catch (error) {
    console.log(error.message);
    fail(res, 500, error.message)
 }
}
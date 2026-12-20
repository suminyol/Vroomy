import jwt from "jsonwebtoken"
import User from "../models/User.model.js";
import { fail } from "../utils/http.js";


export const protect = async (req,res,next)=>{
    const token=req.headers.authorization;
    if(!token){
        return fail(res, 401, "not authorized")
    }

    let userId
    try {
        // verify() checks the signature; decode() only reads the token, so a forged token would pass
        userId = jwt.verify(token, process.env.JWT_SECRET)
    } catch (error) {
        return fail(res, 401, "not authorized")
    }

    try {
        const user = await User.findById(userId).select("-password")
        if(!user){
            return fail(res, 401, "not authorized")
        }
        req.user = user
    } catch (error) {
        return fail(res, 401, "not authorized")
    }
    next()
}

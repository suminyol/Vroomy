import { useContext, useEffect, useState } from "react";
import { createContext } from "react";
import axios from 'axios'
import {toast} from 'react-hot-toast'
import { useNavigate } from "react-router-dom";

axios.defaults.baseURL=import.meta.env.VITE_BASE_URL;

// The API now answers errors with real status codes (400/401/403/404/409).
// Hand those responses back as normal results so pages keep showing data.message
// instead of axios's generic "Request failed with status code ..." text.
axios.interceptors.response.use(
    (response) => response,
    (error) => (error.response && error.response.data && typeof error.response.data === 'object')
        ? Promise.resolve(error.response)
        : Promise.reject(error)
)

export const AppContext=createContext();


export const AppProvider=({children})=>{

    const navigate=useNavigate()
    const currency = import.meta.env.VITE_CURRENCY;
    const [token,setToken]=useState(null)
    const [user,setUser]=useState(null)
    const[isOwner, setIsOwner] = useState(false)
    const[showLogin, setShowLogin] = useState(false)
    const[pickupDate, setPickupDate] = useState('')
    const[returnDate, setReturnDate] = useState('')

    const[cars, setCars] = useState([])

    //Function to check if user is logged in
    const fetchUser = async()=>{
        try {
            const {data}= await axios.get('/api/user/data')
            if(data.success){
                setUser(data.user)
                setIsOwner(data.user.role==='owner')
            }
            else{
                // token is invalid or expired: forget it
                localStorage.removeItem('token')
                setToken(null)
                axios.defaults.headers.common['Authorization']=''
                navigate('/')
            }
        } catch (error) {
            toast.error(error.message)
        }
    }
    // Function to fetch all cars from server
    const fetchCars = async()=>{
        try {
            const {data}= await axios.get('/api/user/cars')
            if(data.success){
                setCars(data.cars)
            }
            else{
                toast.error(data.message)
            }
        } catch (error) {
            toast.error(error.message)
        }
    }

    // Function to logout the user
    const logout = ()=>{
        localStorage.removeItem('token')
        setToken(null)
        setUser(null)
        setIsOwner(false)
        axios.defaults.headers.common['Authorization']=''
        toast.success('You have been logged out')
    }

    // useEffect to retrieve token from localstorage
    useEffect(()=>{
        const token=localStorage.getItem('token')
        setToken(token)
        fetchCars()
    },[])

    //useEffect to fetch user when token is available
      useEffect(()=>{
        if(token){
            axios.defaults.headers.common['Authorization']=`${token}`
            fetchUser()
        }
    },[token])

    
    const value={
        navigate,currency,axios,user,setUser,
        token,setToken,isOwner,setIsOwner,fetchUser,
        showLogin,setShowLogin,logout,fetchCars,cars,setCars,
        pickupDate,setPickupDate,returnDate,setReturnDate

    }
    return (
        <AppContext.Provider value={value}>
            {children}
        </AppContext.Provider>
    )
}

export const useAppContext=()=>{
    return useContext(AppContext);
}
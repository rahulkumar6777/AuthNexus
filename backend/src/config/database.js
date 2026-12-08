import mongoose from "mongoose";
import { env } from "../lib/env.js";

export const connectDatabase = async () => {
    await mongoose.connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
        minPoolSize: 5,
        maxPoolSize: 20,

    });

    console.log("[DATABASE] MongoDB connected");
};

export const disconnectDatabase = async () => {
    await mongoose.disconnect();

    console.log("[DATABASE] MongoDB disconnected");
};
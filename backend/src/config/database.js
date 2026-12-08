import mongoose from "mongoose";
import { env } from "../lib/env.js";
import User from "../modules/users/user.model.js";
import Verification from "../modules/verification/verification.model.js";
import VerificationRateLimit from "../modules/verification/verification-rate-limit.model.js";

export const connectDatabase = async () => {
    await mongoose.connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
        minPoolSize: 5,
        maxPoolSize: 20,

    });

    const topology = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!topology.setName && topology.msg !== "isdbgrid") {
        console.error("[DATABASE] Registration requires a MongoDB replica set or sharded cluster");
        throw new Error("Transactions unavailable");
    }

    await Promise.all([
        User.createIndexes(),
        Verification.createIndexes(),
        VerificationRateLimit.createIndexes()
    ]);

    console.log("[DATABASE] MongoDB connected");
};

export const disconnectDatabase = async () => {
    await mongoose.disconnect();

    console.log("[DATABASE] MongoDB disconnected");
};

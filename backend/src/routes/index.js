import { Router } from "express";
import mongoose from "mongoose";

const router = Router();



router.get("/health", (req, res) => {
    const connected = mongoose.connection.readyState === 1;

    return res.status(connected ? 200 : 503).json({
        success: connected,
        service: "OAuth Platform",
        version: "1.0.0",
        database: connected ? "connected" : "disconnected",
        timestamp: new Date().toISOString()
    });
});

export default router;
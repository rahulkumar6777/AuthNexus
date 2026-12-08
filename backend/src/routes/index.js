import { Router } from "express";
import mongoose from "mongoose";
import authRoutes from "../modules/auth/auth.routes.js";
import accountRoutes from "../modules/account/account.routes.js";
import { developerRoutes, invitationRoutes, organizationRoutes } from "../modules/developer/developer.routes.js";
import { redisReady } from "../config/redis.js";


const router = Router();



router.get("/health", (req, res) => {
    const connected = mongoose.connection.readyState === 1;

    const redisConnected = redisReady();
    const ready = connected && redisConnected;
    return res.set("Cache-Control", "no-store").status(ready ? 200 : 503).json({
        success: ready,
        service: "OAuth Platform",
        version: "1.0.0",
        database: connected ? "connected" : "disconnected",
        redis: redisConnected ? "connected" : "disconnected",
        timestamp: new Date().toISOString()
    });
});

// routes for authentication
router.use("/auth", authRoutes);
router.use("/account", accountRoutes);
router.use("/developer", developerRoutes);
router.use("/organizations", organizationRoutes);
router.use("/invitations", invitationRoutes);

export default router;

import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { enforceIngress, isTrustedProxy, sessionConfig } from "./config/session.js";
import routes from "./routes/index.js";
import { notFound, errorHandler } from "./middleware/error.middleware.js";
import { redisRateLimitStore } from "./utils/request-quota.js";


const app = express();
app.disable("x-powered-by");
app.set("trust proxy", (address, hop) => hop === 0 && isTrustedProxy(address));
app.use(helmet({ strictTransportSecurity: sessionConfig.production ? {
    maxAge: 31536000, includeSubDomains: false
} : false }));


const apiWindow = 10 * 60 * 1000;
const apiLimit = 100;
const apiLimiter = rateLimit({
    windowMs: apiWindow,
    limit: apiLimit,
    store: redisRateLimitStore("api:ip", apiLimit, apiWindow),
    skip: req => /^\/health\/?$/i.test(req.path),
    standardHeaders: true,
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many requests"
    }
});


// Management API middleware
app.use(["/api/v1/auth", "/api/v1/account", "/api/v1/developer", "/api/v1/organizations", "/api/v1/invitations"], (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
app.use(enforceIngress);
app.use("/api/v1", cors({
    origin: sessionConfig.origin,
    credentials: true
}));
app.use("/api/v1", apiLimiter);
app.use("/api/v1", express.json({ limit: "100kb" }));
app.use("/api/v1", cookieParser());
app.use("/api/v1", routes);

app.use(notFound);
app.use(errorHandler);


export default app;

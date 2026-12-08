import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { env } from "./lib/env.js";
import routes from "./routes/index.js";
import { notFound, errorHandler } from "./middleware/error.middleware.js";


const app = express();
app.disable("x-powered-by");
app.use(helmet());


const apiLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,

    message: {
        success: false,
        message: "Too many requests"
    }
});


// Management API middleware
app.use("/api/v1/auth", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
app.use("/api/v1", cors({
    origin: env.FRONTEND_URL,
    credentials: true
}));
app.use("/api/v1", apiLimiter);
app.use("/api/v1", express.json({ limit: "100kb" }));
app.use("/api/v1", cookieParser());
app.use("/api/v1", routes);

app.use(notFound);
app.use(errorHandler);


export default app;

import { AccountError } from "../modules/account/account.error.js";

export const notFound = (req, res) => {
    return res.status(404).json({
        success: false,
        message: "Route not found"
    });
};
export const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    if (err.code === "SESSION_EXPIRED") {
        return res.status(401).json({ success: false, message: "Sign in required" });
    }

    if (err instanceof AccountError) {
        return res.status(err.status).json({ success: false, message: err.message });
    }

    if (["REGISTRATION_BUSY", "REDIS_UNAVAILABLE"].includes(err.code) || [
        "MongoServerSelectionError", "MongooseServerSelectionError", "MongoOperationTimeoutError",
        "MongoNetworkError", "MongoNetworkTimeoutError", "MongoNotConnectedError", "MongoWaitQueueTimeoutError"
    ].includes(err.name)) {
        return res.set("Retry-After", "1")
            .status(503).json({ success: false, message: "Service temporarily unavailable" });
    }

    let status = 500;

    if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
        status = err.status;
    }

    if (err.name === "ValidationError") {
        status = 400;
    }

    console.error("[ERROR]", {
        name: err.name,
        status,
        method: req.method
    });

    return res.status(status).json({
        success: false,
        message: status === 500 ? "Internal server error" : "Invalid request"
    });
};

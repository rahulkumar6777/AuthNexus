export const notFound = (_req, res) => {
    return res.status(404).json({
        success: false,
        message: "Route not found",
    });
};

export const errorHandler = (err, _req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    console.error("[ERROR]", err.message);
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 500 ? err.status : 500;

    return res.status(status).json({
        success: false,
        message: status === 500 ? "Internal server error" : "Invalid request",
    });
};

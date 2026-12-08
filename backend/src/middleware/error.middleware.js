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
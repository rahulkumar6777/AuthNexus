import app from "./app.js";
import { env } from "./lib/env.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";
import { initializeLogin } from "./modules/auth/login.service.js";
import User from "./modules/users/user.model.js";

const startServer = async () => {
    try {

        // here i connect to the database before starting the server
        await connectDatabase();

       // await User.
        await initializeLogin();

        const server = app.listen(env.PORT, env.HOST, () => {
            console.log(
                `[SERVER] Running at http://${env.HOST}:${env.PORT}`
            );
        });


        let shuttingDown = false;
        const shutdown = () => {

            if (shuttingDown) return;
            shuttingDown = true;

            console.log("[SERVER] Shutting down");

            server.close(async () => {
                try {
                    await disconnectDatabase();
                    process.exit(0);
                } catch {
                    process.exit(1);
                }
            });

            setTimeout(() => process.exit(1), 10000).unref();
        };

        server.on("error", (err) => {
            console.error("[SERVER]", err.message);
            process.exit(1);
        });

        process.on("SIGTERM", shutdown);
        process.on("SIGINT", shutdown);

    } catch {
        console.error("[STARTUP ERROR] Could not initialize MongoDB, required indexes, or server");
        process.exit(1);
    }
};

startServer();

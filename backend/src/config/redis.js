import { createClient } from "redis";
import { z } from "zod";
import "../lib/env.js";

const config = z.object({
    REDIS_URL: z.url({ protocol: /^rediss?$/, hostname: /.+/ })
        .default("redis://127.0.0.1:6379"),
    REDIS_KEY_PREFIX: z.string().regex(/^[A-Za-z0-9:_-]{1,64}$/).default("identra")
}).safeParse(process.env);

if (!config.success) throw new Error("Invalid Redis configuration");

export const redisPrefix = config.data.REDIS_KEY_PREFIX;
const client = createClient({
    url: config.data.REDIS_URL,
    disableOfflineQueue: true,
    commandsQueueMaxLength: 1024,
    socket: { connectTimeout: 3000 }
});

let connected = false;
client.on("error", () => {
    if (connected) console.error("[REDIS] Connection error");
    connected = false;
});
client.on("ready", () => {
    connected = true;
    console.log("[REDIS] Connected");
});

export const redisReady = () => client.isReady;
export const disconnectRedis = () => { if (client.isOpen) client.destroy(); };
export async function connectRedis() {
    const timer = setTimeout(disconnectRedis, 5000);
    try {
        await client.connect();
        await redisCommand(["PING"]);
    } finally {
        clearTimeout(timer);
    }
}

export async function redisCommand(args) {
    try {
        if (!client.isReady) throw new Error("Redis is offline");
        return await client.sendCommand(args, { timeout: 800, rejectInFlight: true });
    } catch {
        throw Object.assign(new Error("Request limiting temporarily unavailable"), { code: "REDIS_UNAVAILABLE" });
    }
}

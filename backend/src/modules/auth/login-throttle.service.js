import { createHmac } from "node:crypto";
import { ipKeyGenerator } from "express-rate-limit";
import { sessionConfig } from "../../config/session.js";
import LoginThrottle from "./login-throttle.model.js";

export const authDigest = (purpose, value) => createHmac("sha256", sessionConfig.secret)
    .update(JSON.stringify([purpose, value])).digest("hex");

const claim = async (id, expiresAt, limit, now) => {
    const query = { _id: id, count: { $lt: limit }, $or: [
        { nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }
    ] };
    const update = { $inc: { count: 1 } };
    const options = { returnDocument: "after", lean: true };
    let result = await LoginThrottle.findOneAndUpdate(query, update, options);
    if (result) return result;

    try {
        return (await LoginThrottle.create({ _id: id, count: 1, expiresAt })).toObject();
    } catch (error) {
        if (error.code !== 11000) throw error;
        result = await LoginThrottle.findOneAndUpdate(query, update, options);
        return result;
    }
};

export const admitLogin = async (email, ip) => {
    const now = new Date();
    const client = ipKeyGenerator(ip);
    const limits = [
        ["ip", client, 60000, 30],
        ["pair", [email, client], 300000, 5],
        ["account", email, 900000, 20]
    ];
    let account;
    for (const [scope, identity, window, limit] of limits) {
        const bucket = Math.floor(now.getTime() / window);
        const expiresAt = new Date((bucket + 1) * window);
        const id = authDigest(scope, [identity, bucket]);
        account = await claim(id, expiresAt, limit, now);
        if (!account) {
            const blocked = await LoginThrottle.findById(id).lean();
            const boundary = blocked?.count < limit && blocked.nextAttemptAt > now
                ? Math.min(expiresAt, blocked.nextAttemptAt)
                : expiresAt;
            return { retryAfter: Math.max(1, Math.ceil((boundary - now) / 1000)) };
        }
    }
    return { account };
};

export const recordFailure = (account) => LoginThrottle.findOneAndUpdate(
    { _id: account._id, generation: account.generation },
    [
        { $set: { failures: { $add: ["$failures", 1] } } },
        { $set: { nextAttemptAt: { $cond: [
            { $gte: ["$failures", 5] },
            { $add: ["$$NOW", { $min: [30000, { $multiply: [1000, { $pow: [2, { $subtract: ["$failures", 5] }] }] }] }] },
            "$nextAttemptAt"
        ] } } }
    ],
    { returnDocument: "after", lean: true, updatePipeline: true }
);

export const resetFailures = (account, session) => LoginThrottle.updateOne(
    { _id: account._id, generation: account.generation },
    { $set: { failures: 0 }, $inc: { generation: 1 }, $unset: { nextAttemptAt: "" } },
    { session }
);

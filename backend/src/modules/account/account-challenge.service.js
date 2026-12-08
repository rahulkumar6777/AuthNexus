import { randomUUID } from "node:crypto";
import { accountConfig } from "../../config/account.js";
import { generateOtp, matchesOtp } from "../../utils/otp.js";
import { generateToken, hashToken } from "../../utils/token.js";
import { authDigest } from "../auth/login-throttle.service.js";
import AccountChallenge from "./account-challenge.model.js";
import { AccountError } from "./account.error.js";
import { sendMail } from "../mail/mail.service.js";

const majority = { writeConcern: { w: "majority" } };
const expiry = now => ({ expiresAt: { $gt: now } });
const digest = (record, otp) => authDigest("account_otp", [record._id, record.purpose, record.stage, record.revision, otp]);
export const challengeId = (purpose, identifier) => authDigest("account_challenge", [purpose, identifier]);
export const invalidChallenge = () => new AccountError(400, "Invalid or expired verification. Request a new code and try again.");

let pendingMail = 0;

export function deliverChallenge(email, otp, purpose) {
    if (!email || pendingMail >= 4) return;
    pendingMail += 1;
    const title = { recovery: "Reset your password", email: "Verify an email change", delete: "Confirm account deletion" }[purpose];
    const minutes = Math.ceil(accountConfig.otpMs / 60000);
    void sendMail(email, {
        subject: `Identra — ${title}`,
        text: `${title}\n\nYour code is ${otp}. It expires in ${minutes} minutes. If you didn’t request this, ignore this message.`,
        html: `<div style="font-family:Arial,sans-serif;color:#1c553a"><h1>${title}</h1><p>Your Identra verification code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:4px">${otp}</p><p>It expires in ${minutes} minutes. If you didn’t request this, ignore this message.</p></div>`
    }).finally(() => { pendingMail -= 1; });
}

export async function issueChallenge(key, binding, session) {
    const now = new Date();
    const prior = await AccountChallenge.findOne(key).session(session ?? null).lean();
    if (prior && (now - prior.sentAt < accountConfig.cooldownMs ||
        (binding.purpose === "recovery" && prior.stage === "ready" && prior.expiresAt > now))) return null;

    const revision = randomUUID();
    const otp = generateOtp();
    const record = {
        ...binding, _id: key._id, revision, stage: "current", sentAt: now, attempts: 0,
        expiresAt: new Date(now.getTime() + accountConfig.otpMs), purgeAt: new Date(now.getTime() + 3600000)
    };

    const otpHash = digest(record, otp);
    const options = session ? { session } : majority;
    if (prior) {
        const { _id, ...mutable } = record;
        const result = await AccountChallenge.updateOne({ _id, revision: prior.revision },
            { $set: { ...mutable, otpHash }, $unset: { tokenHash: "" } }, options);
        return result.modifiedCount ? otp : null;
    }

    try {
        await new AccountChallenge({ ...record, otpHash }).save(options);
        return otp;
    } catch (error) {
        if (session || error.code !== 11000) throw error;
        return null;
    }
}

export async function verifyChallenge(key, otp, nextStage = "ready") {
    const record = await AccountChallenge.findOne({ ...key, ...expiry(new Date()) }).select("+otpHash").lean();
    if (!record?.otpHash || record.attempts >= accountConfig.attempts) return null;
    const now = new Date();
    const query = {
        ...key, ...expiry(now), revision: record.revision, attempts: { $lt: accountConfig.attempts }
    };

    if (!matchesOtp(digest(record, otp), record.otpHash)) {
        await AccountChallenge.updateOne(query, { $inc: { attempts: 1 } }, majority);
        return null;
    }

    const revision = randomUUID();
    const nextOtp = nextStage === "new" ? generateOtp() : null;
    const token = nextOtp ? null : generateToken();
    const fields = {
        revision, stage: nextStage, attempts: 0,
        expiresAt: new Date(now.getTime() + (nextOtp ? accountConfig.otpMs : accountConfig.resetMs))
    };
    const update = nextOtp
        ? { $set: { ...fields, sentAt: now, otpHash: digest({ ...record, ...fields }, nextOtp) } }
        : { $set: { ...fields, tokenHash: hashToken(token) }, $unset: { otpHash: "" } };

    const result = await AccountChallenge.findOneAndUpdate(query, update, { ...majority, lean: true });
    return result ? { record: result, nextOtp, token } : null;
}

export const readyChallenge = (key, token, session) => AccountChallenge.findOne({
    ...key, stage: "ready", tokenHash: hashToken(token), ...expiry(new Date())
}).session(session ?? null).lean();

export const consumeChallenge = (record, session) => AccountChallenge.deleteOne(
    { _id: record._id, stage: "ready", revision: record.revision, ...expiry(new Date()) }, { session }
);

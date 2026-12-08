import { randomUUID } from "node:crypto";
import Verification from "./verification.model.js";
import { generateOtp, hashOtp, matchesOtp } from "../../utils/otp.js";
import { generateToken, hashToken } from "../../utils/token.js";
import { sendMail } from "../mail/mail.service.js";
import { verificationTemplate } from "../mail/templates/verification.template.js";

const minute = 60_000;
const hour = 60 * minute;
const maxRequests = 5;
const maxFailures = 5;
const majority = { writeConcern: { w: "majority" } };

const signupRecord = (email) => ({ _id: email, purpose: "signup" });
const recent = (timestamps, now) => timestamps.filter(time => time.getTime() > now - hour);

export const issueSignupOtp = async (email) => {
    const key = signupRecord(email);

    while (true) {
        const record = await Verification.findOne(key).lean();
        const now = Date.now();
        const issuedAt = recent(record?.issuedAt ?? [], now);
        const failedAt = recent(record?.failedAt ?? [], now);

        if (issuedAt.length >= maxRequests || failedAt.length >= maxFailures ||
            issuedAt.at(-1)?.getTime() > now - minute ||
            record?.tokenExpiresAt?.getTime() > now) {
            return;
        }

        let otp;
        let otpHash;
        do {
            otp = generateOtp();
            otpHash = hashOtp(email, otp);
        } while (otpHash === record?.otpHash);

        const update = {
            $set: {
                revision: randomUUID(),
                issuedAt: [...issuedAt, new Date(now)],
                failedAt,
                otpHash,
                otpExpiresAt: new Date(now + 5 * minute),
                purgeAt: new Date(now + hour)
            },
            $unset: { tokenHash: "", tokenExpiresAt: "", verifiedAt: "" }
        };

        if (record) {
            const result = await Verification.updateOne({
                ...key, revision: record.revision
            }, update, majority);

            if (!result.modifiedCount) continue;
        } else {
            try {
                const verification = new Verification({ ...key, ...update.$set });
                await verification.save(majority);
            } catch (error) {
                if (error.code === 11000) continue;
                throw error;
            }
        }

        // SMTP can report an ambiguous failure after accepting a message.
        await sendMail(email, verificationTemplate(otp));
        return;
    }
};

export const verifySignupOtp = async (email, otp) => {
    const key = {
        ...signupRecord(email),
        $expr: { $gt: ["$otpExpiresAt", "$$NOW"] }
    };
    const candidateHash = hashOtp(email, otp);
    let challengeHash;

    while (true) {
        const record = await Verification.findOne(key).lean();
        const now = new Date();

        if (!record?.otpHash || !(record.otpExpiresAt > now)) return null;
        challengeHash ??= record.otpHash;
        if (record.otpHash !== challengeHash) return null;

        const failedAt = recent(record.failedAt, now.getTime());
        if (failedAt.length >= maxFailures) return null;

        const matched = matchesOtp(candidateHash, record.otpHash);
        const signupToken = matched ? generateToken() : null;
        const update = matched ? {
            $set: {
                revision: randomUUID(),
                tokenHash: hashToken(signupToken),
                tokenExpiresAt: new Date(now.getTime() + 15 * minute),
                verifiedAt: now
            },
            $unset: { otpHash: "", otpExpiresAt: "" }
        } : {
            $set: {
                revision: randomUUID(),
                failedAt: [...failedAt, now],
                purgeAt: new Date(now.getTime() + hour)
            }
        };

        const result = await Verification.updateOne({
            ...key,
            revision: record.revision
        }, update, majority);

        if (result.modifiedCount) return signupToken;
    }
};

const validToken = (email, token) => ({
    ...signupRecord(email),
    tokenHash: hashToken(token),
    verifiedAt: { $type: "date" },
    $expr: { $gt: ["$tokenExpiresAt", "$$NOW"] }
});

export const hasSignupToken = (email, token) => Verification.exists(validToken(email, token));

export const consumeSignupToken = (email, token, session) => Verification.findOneAndUpdate(
    validToken(email, token),
    {
        $set: { revision: randomUUID() },
        $unset: { tokenHash: "", tokenExpiresAt: "", verifiedAt: "" }
    },
    { session, returnDocument: "before" }
).lean();

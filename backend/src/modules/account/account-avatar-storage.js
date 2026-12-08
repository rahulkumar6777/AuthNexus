import { cloudinary, cloudinaryEnabled } from "../../config/cloudinary.js";
import AccountAvatarCleanup from "./account-avatar-cleanup.model.js";
import { AccountError } from "./account.error.js";

const deliveryType = { resource_type: "image", type: "authenticated" };
const timeout = 5000;
const maxBytes = 512 * 1024;
const leaseMs = 60000;
const unavailable = () => new AccountError(503, "Picture storage is temporarily unavailable. Try again shortly.");

export async function uploadPictureBytes(publicId, image) {
    if (!cloudinaryEnabled) throw unavailable();
    await AccountAvatarCleanup.create({ _id: publicId, availableAt: new Date(Date.now() + 600000) });
    try {
        await new Promise((resolve, reject) => {
            const stream = cloudinary.uploader.upload_stream({
                ...deliveryType, public_id: publicId, format: "webp", overwrite: false, backup: false, timeout
            }, (error, result) => error || result?.public_id !== publicId ? reject(error ?? unavailable()) : resolve());
            stream.once("error", reject);
            stream.end(image);
        });
    } catch {
        throw unavailable();
    }
}

export async function downloadPictureBytes(publicId) {
    if (!cloudinaryEnabled) throw unavailable();
    try {
        const url = cloudinary.utils.private_download_url(publicId, "webp", {
            ...deliveryType, expires_at: Math.floor(Date.now() / 1000) + 60
        });
        const response = await fetch(url, { signal: AbortSignal.timeout(timeout), redirect: "error" });
        if (!response.ok || !response.body) throw new Error("Picture download failed");
        const chunks = [];
        let size = 0;
        for await (const chunk of response.body) {
            size += chunk.length;
            if (size > maxBytes) throw new Error("Picture exceeds storage limit");
            chunks.push(chunk);
        }
        const image = Buffer.concat(chunks);
        if (image.toString("ascii", 0, 4) !== "RIFF" || image.toString("ascii", 8, 12) !== "WEBP") {
            throw new Error("Unexpected picture response");
        }
        return image;
    } catch {
        throw unavailable();
    }
}

export async function retainPicture(publicId, session) {
    const reserved = await AccountAvatarCleanup.deleteOne({
        _id: publicId, availableAt: { $gt: new Date() }, attempts: 0
    }, { session });
    if (!reserved.deletedCount) throw unavailable();
}

export async function schedulePictureCleanup(publicId, session) {
    if (!publicId) return;
    await AccountAvatarCleanup.updateOne({ _id: publicId },
        { $setOnInsert: { availableAt: new Date(), attempts: 0 } }, { upsert: true, session });
}

let cleaning = false;
export async function cleanAvatars() {
    if (!cloudinaryEnabled || cleaning) return;
    cleaning = true;
    try {
        for (let count = 0; count < 10; count += 1) {
            const leaseUntil = new Date(Date.now() + leaseMs);
            const job = await AccountAvatarCleanup.findOneAndUpdate({ availableAt: { $lte: new Date() } },
                { $set: { availableAt: leaseUntil }, $inc: { attempts: 1 } },
                { sort: { availableAt: 1 }, returnDocument: "after", lean: true });
            if (!job) break;
            const lease = { _id: job._id, attempts: job.attempts };
            try {
                const removed = await cloudinary.uploader.destroy(job._id, { ...deliveryType, invalidate: true, timeout });
                if (removed?.result !== "ok" && removed?.result !== "not found") throw new Error("Picture deletion failed");
                await AccountAvatarCleanup.deleteOne(lease);
            } catch {
                console.error("[CLOUDINARY] Picture cleanup will retry");
                const delay = Math.min(3600000, leaseMs * 2 ** Math.min(job.attempts - 1, 6));
                await AccountAvatarCleanup.updateOne(lease, { $set: { availableAt: new Date(Date.now() + delay) } });
            }
        }
    } catch {
        console.error("[CLOUDINARY] Picture cleanup could not access the queue");
    } finally {
        cleaning = false;
    }
}

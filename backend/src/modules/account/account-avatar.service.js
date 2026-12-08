import { randomUUID } from "node:crypto";
import sharp from "sharp";
import User from "../users/user.model.js";
import { authTransaction, lockSessionAccount } from "../sessions/session.service.js";
import AccountAvatar from "./account-avatar.model.js";
import { AccountError } from "./account.error.js";
import { downloadPictureBytes, retainPicture, schedulePictureCleanup, uploadPictureBytes } from "./account-avatar-storage.js";

let active = 0;
const png = Buffer.from("89504e470d0a1a0a", "hex");

const isRaster = image => image.subarray(0, 8).equals(png) ||
    (image[0] === 255 && image[1] === 216 && image[2] === 255) ||
    (image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP");

const cloudId = () => `identra/avatars/${randomUUID()}`;

export async function saveAvatar(auth, input) {
    if (active >= 2) throw new AccountError(503, "Image processing is busy. Try again shortly.");

    active += 1;
    try {
        const image = await resizePicture(input);
        const revision = randomUUID();
        const avatar = `/api/v1/account/avatar/${revision}`;
        const publicId = cloudId();
        await uploadPictureBytes(publicId, image);
        await authTransaction(async session => {
            const user = await lockSessionAccount(auth, session);
            const previous = await AccountAvatar.findOneAndUpdate({ _id: user.userId },
                { $set: { publicId, revision }, $unset: { image: "" } }, { upsert: true, session, lean: true });
            await retainPicture(publicId, session);
            await schedulePictureCleanup(previous?.publicId, session);
            await User.updateOne({ userId: user.userId }, { $set: { avatar } }, { session });
        });
        return avatar;
    } finally {
        active -= 1;
    }
}

export async function resizePicture(input) {
    if (!Buffer.isBuffer(input) || !isRaster(input)) throw new AccountError(415, "Choose a JPEG, PNG or WebP image.");
    try {
        const raster = sharp(input, { limitInputPixels: 4096 * 4096, failOn: "warning" });
        const details = await raster.metadata();
        if (!["jpeg", "png", "webp"].includes(details.format) || details.width > 4096 || details.height > 4096 ||
            (details.pages ?? 1) !== 1) throw new Error("Unsupported image");
        return await raster.rotate().resize(256, 256, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
    } catch {
        throw new AccountError(415, "Choose a readable, non-animated image up to 4096 pixels per side.");
    }
}

export async function deleteAccountAvatar(userId, session) {
    const picture = await AccountAvatar.findOneAndDelete({ _id: userId }, { session, lean: true });
    await schedulePictureCleanup(picture?.publicId, session);
}

export async function removeAvatar(auth) {
    await authTransaction(async session => {
        const user = await lockSessionAccount(auth, session);
        await deleteAccountAvatar(user.userId, session);
        await User.updateOne({ userId: user.userId }, { $unset: { avatar: "" } }, { session });
    });
}

export async function readAvatar(userId, revision) {
    const picture = await AccountAvatar.findOne({ _id: userId, revision }).select("+image");
    if (!picture) throw new AccountError(404, "Picture not found.");
    if (picture.publicId) return downloadPictureBytes(picture.publicId);
    if (Buffer.isBuffer(picture.image)) return picture.image;
    throw new AccountError(404, "Picture not found.");
}

export async function migrateLegacyAvatar(userId, revision) {
    const match = { _id: userId, revision, publicId: { $exists: false }, image: { $exists: true } };
    const record = await AccountAvatar.findOne(match).select("+image");
    if (!record) return false;
    const publicId = cloudId();
    await uploadPictureBytes(publicId, record.image);
    return authTransaction(async session => {
        const result = await AccountAvatar.updateOne(match,
            { $set: { publicId }, $unset: { image: "" } }, { session });
        if (!result.modifiedCount) return false;
        await retainPicture(publicId, session);
        return true;
    });
}

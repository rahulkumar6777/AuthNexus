import { randomUUID } from "node:crypto";
import sharp from "sharp";
import User from "../users/user.model.js";
import { authTransaction, lockSessionAccount } from "../sessions/session.service.js";
import AccountAvatar from "./account-avatar.model.js";
import { AccountError } from "./account.error.js";

let active = 0;
const png = Buffer.from("89504e470d0a1a0a", "hex");

const isRaster = image => image.subarray(0, 8).equals(png) ||
    (image[0] === 255 && image[1] === 216 && image[2] === 255) ||
    (image.toString("ascii", 0, 4) === "RIFF" && image.toString("ascii", 8, 12) === "WEBP");

export async function saveAvatar(auth, input) {
    if (!Buffer.isBuffer(input) || !isRaster(input)) throw new AccountError(415, "Choose a JPEG, PNG or WebP image.");
    if (active >= 2) throw new AccountError(503, "Image processing is busy. Try again shortly.");

    let image;
    active += 1;
    try {
        const raster = sharp(input, { limitInputPixels: 4096 * 4096, failOn: "warning" });
        const details = await raster.metadata();
        if (!["jpeg", "png", "webp"].includes(details.format) || details.width > 4096 || details.height > 4096 ||
            (details.pages ?? 1) !== 1) throw new Error("Unsupported image");
        image = await raster.rotate().resize(256, 256, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
    } catch {
        throw new AccountError(415, "Choose a readable, non-animated image up to 4096 pixels per side.");
    } finally {
        active -= 1;
    }

    const revision = randomUUID();
    const avatar = `/api/v1/account/avatar/${revision}`;
    await authTransaction(async session => {
        const user = await lockSessionAccount(auth, session);
        await AccountAvatar.updateOne({ _id: user.userId }, { $set: { image, revision } }, { upsert: true, session });
        await User.updateOne({ userId: user.userId }, { $set: { avatar } }, { session });
    });
    return avatar;
}

export async function removeAvatar(auth) {
    await authTransaction(async session => {
        const user = await lockSessionAccount(auth, session);
        await AccountAvatar.deleteOne({ _id: user.userId }, { session });
        await User.updateOne({ userId: user.userId }, { $unset: { avatar: "" } }, { session });
    });
}

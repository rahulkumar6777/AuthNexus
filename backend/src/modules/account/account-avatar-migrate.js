import { connectDatabase, disconnectDatabase } from "../../config/database.js";
import { cloudinaryEnabled } from "../../config/cloudinary.js";
import AccountAvatar from "./account-avatar.model.js";
import { migrateLegacyAvatar } from "./account-avatar.service.js";

async function migrate() {
    if (!cloudinaryEnabled) throw new Error("Cloudinary credentials are required.");
    await connectDatabase();
    let migrated = 0;
    const pictures = AccountAvatar.find({ publicId: { $exists: false }, image: { $exists: true } })
        .select("_id revision").cursor();
    for await (const picture of pictures) {
        if (await migrateLegacyAvatar(picture._id, picture.revision)) migrated += 1;
    }
    console.log(`[AVATARS] Migrated ${migrated} profile pictures.`);
}

try {
    await migrate();
} catch {
    console.error("[AVATARS] Migration stopped. Check Cloudinary and MongoDB, then run it again.");
    process.exitCode = 1;
} finally {
    await disconnectDatabase();
}

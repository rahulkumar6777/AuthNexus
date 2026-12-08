import { randomUUID } from "node:crypto";
import { AccountError } from "../account/account.error.js";
import { resizePicture } from "../account/account-avatar.service.js";
import { downloadPictureBytes, retainPicture, schedulePictureCleanup, uploadPictureBytes } from "../account/account-avatar-storage.js";
import { conflict, unavailable } from "../developer/developer-access.js";
import { noteApplicationChange, readApplication, writeApplication } from "./application.service.js";

const permission = "application.branding.update";
let activeUploads = 0;

export async function uploadLogo(auth, ids, input) {
    const { app, project, organization } = await readApplication(auth.user.userId, ids, permission);
    if (app.status === "archived" || project.status !== "active" || organization.status !== "active") {
        throw conflict("Restore the application and its parent resources before uploading a logo.");
    }
    if (activeUploads >= 2) throw new AccountError(503, "Image processing is busy. Try again shortly.");
    activeUploads += 1;
    try {
        const image = await resizePicture(input);
        const revision = randomUUID();
        const publicId = `identra/applications/${app.applicationId}/${revision}`;
        await uploadPictureBytes(publicId, image);
        await writeApplication(auth, ids, permission, async (current, context) => {
            await schedulePictureCleanup(current.logo, context.session);
            await retainPicture(publicId, context.session);
            current.logo = publicId;
            current.logoRevision = revision;
            await noteApplicationChange(current, context, "application_logo_uploaded");
        });
    } finally {
        activeUploads -= 1;
    }
}

export const removeLogo = (auth, ids) => writeApplication(auth, ids, permission, async (app, context) => {
    if (!app.logo) return;
    await schedulePictureCleanup(app.logo, context.session);
    app.logo = undefined;
    app.logoRevision = undefined;
    await noteApplicationChange(app, context, "application_logo_removed");
});

export async function readLogo(userId, ids, revision) {
    const { app } = await readApplication(userId, ids);
    if (!app.logo || app.logoRevision !== revision) throw unavailable();
    return downloadPictureBytes(app.logo);
}

import express, { Router } from "express";
import { checkCsrf, checkOrigin, requireSession } from "../../middleware/session.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { accountConfig } from "../../config/account.js";
import { connectedApplications } from "../oidc/connected-applications.js";
import { mfaAccount } from "../mfa/mfa.routes.js";
import { accountLimiter } from "./account-limit.js";
import {
    changeEmail, deleteAccount, exportData, getActivity, getPicture, getPreferences, getPrivacy, getProfile,
    patchPreferences, patchProfile, removePicture, requireRecent, startDeletion, startEmail, upload,
    verifyCurrentEmail, verifyDeletion, verifyNewEmail
} from "./account.controller.js";
import { confirmBody, deleteBody, emailBody, otpBody, preferencesBody, profileBody } from "./account.validator.js";

const router = Router();
const mutation = [checkOrigin, checkCsrf];

router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
}, requireSession);

router.use("/connected-applications", connectedApplications);
router.use("/security/mfa", mfaAccount);

router.get("/profile", getProfile);
router.patch("/profile", ...mutation, accountLimiter("profile", 30, 15), validate(profileBody), patchProfile);
router.get("/preferences", getPreferences);
router.patch("/preferences", ...mutation, accountLimiter("preferences", 30, 15), validate(preferencesBody), patchPreferences);
router.get("/avatar/:revision", getPicture);
router.post("/avatar", ...mutation, accountLimiter("avatar", 15, 5),
    express.raw({ type: "application/octet-stream", limit: "2mb", inflate: false }), upload);
router.delete("/avatar", ...mutation, accountLimiter("avatar", 15, 5), removePicture);
router.get("/security/activity", getActivity);
router.get("/privacy", getPrivacy);
router.post("/data-export", ...mutation, requireRecent(), accountLimiter("export", 10, 3), exportData);

router.post("/email/change/request", ...mutation, requireRecent(), accountLimiter("email:send", 15, 3), validate(emailBody), startEmail);
router.post("/email/change/verify-current", ...mutation, requireRecent(),
    accountLimiter("email:current", 20, accountConfig.attempts), validate(otpBody), verifyCurrentEmail);
router.post("/email/change/verify-new", ...mutation, requireRecent(),
    accountLimiter("email:new", 20, accountConfig.attempts), validate(otpBody), verifyNewEmail);
router.post("/email/change/confirm", ...mutation, requireRecent(), accountLimiter("email:confirm", 20, 5), validate(confirmBody), changeEmail);

router.post("/delete/request", ...mutation, requireRecent(), accountLimiter("delete:send", 15, 3), startDeletion);
router.post("/delete/verify", ...mutation, requireRecent(),
    accountLimiter("delete:verify", 20, accountConfig.attempts), validate(otpBody), verifyDeletion);
router.post("/delete/confirm", ...mutation, requireRecent(), accountLimiter("delete:confirm", 15, 3), validate(deleteBody), deleteAccount);

export default router;

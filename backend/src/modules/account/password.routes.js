import { Router } from "express";
import { checkCsrf, checkOrigin, requireDatabase, requireSession } from "../../middleware/session.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { accountLimiter } from "./account-limit.js";
import { forgot, passwordChange, reauthenticate, requireRecent, reset, verifyReset } from "./account.controller.js";
import { emailBody, passwordChangeBody, reauthenticateBody, recoveryResetBody, recoveryVerifyBody } from "./account.validator.js";

const router = Router();
const sendLimit = accountLimiter("recovery:send", 20);

router.post("/password/forgot", checkOrigin, requireDatabase, sendLimit, validate(emailBody), forgot);
router.post("/password/resend-otp", checkOrigin, requireDatabase, sendLimit, validate(emailBody), forgot);
router.post("/password/verify-otp", checkOrigin, requireDatabase, accountLimiter("recovery:verify", 30), validate(recoveryVerifyBody), verifyReset);
router.post("/password/reset", checkOrigin, requireDatabase, accountLimiter("recovery:reset", 15), validate(recoveryResetBody), reset);
router.post("/password/change", checkOrigin, requireSession, checkCsrf, requireRecent({ mfaOnly: true }),
    accountLimiter("password:change", 15, 10), validate(passwordChangeBody), passwordChange);
router.post("/reauthenticate", checkOrigin, requireSession, checkCsrf,
    accountLimiter("reauth", 20), validate(reauthenticateBody), reauthenticate);

export default router;

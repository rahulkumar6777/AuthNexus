import mongoose from "mongoose";
import { env } from "../lib/env.js";
import User from "../modules/users/user.model.js";
import Verification from "../modules/verification/verification.model.js";
import AuthSession from "../modules/sessions/session.model.js";
import LoginThrottle from "../modules/auth/login-throttle.model.js";
import SecurityEvent from "../modules/security/security-event.model.js";
import AccountChallenge from "../modules/account/account-challenge.model.js";
import AccountAvatar from "../modules/account/account-avatar.model.js";
import AccountAvatarCleanup from "../modules/account/account-avatar-cleanup.model.js";
import { developerModels } from "../modules/developer/developer.model.js";
import { Application, ClientId } from "../modules/applications/application.model.js";
import OidcRecord from "../modules/oidc/oidc.model.js";
import { BackupCode, MfaChallenge, MfaFactor } from "../modules/mfa/mfa.model.js";

export const connectDatabase = async () => {
    await mongoose.connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
        waitQueueTimeoutMS: 3000,
        socketTimeoutMS: 8000,
        minPoolSize: 5,
        maxPoolSize: 20,

    });

    const topology = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!topology.setName && topology.msg !== "isdbgrid") {
        console.error("[DATABASE] Registration requires a MongoDB replica set or sharded cluster");
        throw new Error("Transactions unavailable");
    }

    await Promise.all([
        User.createIndexes(),
        Verification.createIndexes(),
        AuthSession.createIndexes(),
        LoginThrottle.createIndexes(),
        SecurityEvent.createIndexes(),
        AccountChallenge.createIndexes(),
        AccountAvatar.createIndexes(),
        AccountAvatarCleanup.createIndexes(),
        Application.createIndexes(),
        ClientId.createIndexes(),
        OidcRecord.createIndexes(),
        BackupCode.createIndexes(),
        MfaChallenge.createIndexes(),
        MfaFactor.createIndexes(),
        ...developerModels.map(model => model.createIndexes())
    ]);

    console.log("[DATABASE] MongoDB connected");
};

export const disconnectDatabase = async () => {
    await mongoose.disconnect();

    console.log("[DATABASE] MongoDB disconnected");
};

import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { isValidCountry, isValidBirthDate, isValidTimezone, isValidLocale } from "../../utils/profile.js";

const userSchema = new mongoose.Schema(
    {
        userId: {
            type: String,
            default: randomUUID,
            required: true,
            unique: true,
            immutable: true
        },

        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 100
        },
        oidcSubject: { type: String, select: false },

        givenName: { type: String, trim: true, maxlength: 50 },
        familyName: { type: String, trim: true, maxlength: 50 },
        username: { type: String, trim: true, lowercase: true, minlength: 3, maxlength: 30, match: /^[a-z0-9_]+$/ },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
            maxlength: 254
        },

        phoneNumber: {
            type: String,
            trim: true,
            match: /^\+[1-9]\d{1,14}$/,
            default: null
        },

        avatar: {
            type: String,
            default: null,
            maxlength: 2048
        },

        country: {
            type: String,
            uppercase: true,
            trim: true,
            default: null,
            validate: {
                validator: value =>
                    value === null || isValidCountry(value),
                message: "Invalid country code"
            }
        },

        birthDate: {
            type: String,
            default: null,
            validate: {
                validator: value =>
                    value === null || isValidBirthDate(value),
                message: "Invalid date of birth"
            }
        },

        passwordHash: {
            type: String,
            required: true,
            select: false
        },

        passwordChangedAt: {
            type: Date,
            default: Date.now
        },

        role: {
            type: String,
            enum: ["user", "admin"],
            default: "user"
        },

        status: {
            type: String,
            enum: ["pending", "active", "suspended", "disabled", "deleted"],
            default: "pending"
        },

        suspendedAt: {
            type: Date,
            default: null
        },

        deletedAt: {
            type: Date,
            default: null
        },

        emailVerified: {
            type: Boolean,
            default: false
        },

        emailVerifiedAt: {
            type: Date,
            default: null
        },

        phoneVerified: {
            type: Boolean,
            default: false
        },

        phoneVerifiedAt: {
            type: Date,
            default: null
        },

        failedLoginAttempts: {
            type: Number,
            default: 0,
            min: 0,
            select: false
        },

        lastFailedLoginAt: {
            type: Date,
            default: null,
            select: false
        },

        lockUntil: {
            type: Date,
            default: null,
            select: false
        },

        lastLoginAt: {
            type: Date,
            default: null
        },

        sessionVersion: {
            type: Number,
            default: 0,
            min: 0,
            select: false
        },

        authRevision: {
            type: Number,
            default: 0,
            select: false
        },

        mfaEnabled: {
            type: Boolean,
            default: false
        },

        preferences: {
            locale: {
                type: String,
                default: "en",
                maxlength: 35,
                validate: isValidLocale
            },

            timezone: {
                type: String,
                default: "UTC",
                maxlength: 100,
                validate: isValidTimezone
            },

            theme: {
                type: String,
                enum: ["light", "dark", "system"],
                default: "system"
            },

            securityNotifications: {
                type: Boolean,
                default: true
            }
        },

        developerTerms: {
            version: String,
            acceptedAt: Date
        },

        legal: {
            termsAcceptedAt: {
                type: Date,
                default: null
            },

            termsVersion: {
                type: String,
                default: null
            },

            privacyNoticeVersion: {
                type: String,
                default: null
            },

            privacyNoticeAcknowledgedAt: {
                type: Date,
                default: null
            }
        }
    },

    {
        timestamps: true,
        versionKey: false,
        strict: "throw",

        toJSON: {
            transform(doc, ret) {
                delete ret.passwordHash;
                delete ret.failedLoginAttempts;
                delete ret.lastFailedLoginAt;
                delete ret.lockUntil;
                delete ret.sessionVersion;
                delete ret.authRevision;

                return ret;
            }
        }
    }
);

userSchema.index({ status: 1, createdAt: -1 });
userSchema.index({ oidcSubject: 1 }, { unique: true, partialFilterExpression: { oidcSubject: { $type: "string" } } });
userSchema.index({ username: 1 }, { unique: true, partialFilterExpression: { username: { $type: "string" } } });

const User = mongoose.model("User", userSchema);

export default User;

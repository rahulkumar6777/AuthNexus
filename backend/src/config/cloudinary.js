import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import "../lib/env.js";

const config = z.object({
    CLOUDINARY_CLOUD_NAME: z.string().trim().regex(/^(?:[a-z0-9_-]{1,128})?$/i).default(""),
    CLOUDINARY_API_KEY: z.string().trim().regex(/^[0-9]*$/).max(64).default(""),
    CLOUDINARY_API_SECRET: z.string().trim().max(256).default("")
}).refine(value => [value.CLOUDINARY_CLOUD_NAME, value.CLOUDINARY_API_KEY, value.CLOUDINARY_API_SECRET]
    .every(Boolean) || Object.values(value).every(field => field === "")).safeParse(process.env);

if (!config.success) throw new Error("Invalid Cloudinary configuration. Configure all three Cloudinary credentials.");

export const cloudinaryEnabled = Boolean(config.data.CLOUDINARY_CLOUD_NAME);
if (cloudinaryEnabled) {
    cloudinary.config({
        cloud_name: config.data.CLOUDINARY_CLOUD_NAME,
        api_key: config.data.CLOUDINARY_API_KEY,
        api_secret: config.data.CLOUDINARY_API_SECRET,
        secure: true
    });
}

export { cloudinary };

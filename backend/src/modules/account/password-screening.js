import { createHash } from "node:crypto";
import { AccountError } from "./account.error.js";

let active = 0;

export async function screenPassword(password) {
    if (active >= 4) throw new AccountError(503, "Password screening is temporarily busy. Please try again.");
    const hash = createHash("sha1").update(password).digest("hex").toUpperCase();
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    let matches;
    active += 1;
    try {
        const response = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, {
            headers: { "Add-Padding": "true", "User-Agent": "Identra Password Screening" },
            redirect: "error", signal: AbortSignal.timeout(4000)
        });
        if (!response.ok) throw new Error("Screening unavailable");

        const chunks = [];
        let bytes = 0;
        for await (const chunk of response.body) {
            bytes += chunk.byteLength;
            if (bytes > 262144) throw new Error("Screening response too large");
            chunks.push(chunk);
        }

        const entries = Buffer.concat(chunks).toString("ascii").trim().split(/\r?\n/);
        if (!entries.length || entries.some(line => !/^[0-9A-F]{35}:\d+$/.test(line))) {
            throw new Error("Invalid screening response");
        }
        matches = entries.some(line => line.startsWith(`${suffix}:`) && Number(line.slice(36)) > 0);
    } catch {
        throw new AccountError(503, "Password screening is temporarily unavailable. Please try again.");
    } finally {
        active -= 1;
    }
    if (matches) throw new AccountError(400, "Choose a different password. This one appears in known data breaches.");
}

import { generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";

const path = process.argv[2] || ".oidc-keys.json";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 3072 });
const kid = randomUUID();
const content = {
    activeKid: kid,
    stateKey: randomBytes(32).toString("hex"),
    cookieKey: randomBytes(32).toString("hex"),
    keys: [{ ...privateKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" }]
};

try {
    writeFileSync(path, JSON.stringify(content, null, 4) + "\n", { mode: 0o600, flag: "wx" });
    console.log("OIDC key file created. Set OIDC_KEYS_FILE to its path.");
} catch (error) {
    console.error(error.code === "EEXIST" ? "The OIDC key file already exists." : "The OIDC key file could not be written.");
    process.exitCode = 1;
}

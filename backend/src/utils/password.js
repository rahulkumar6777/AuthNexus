import argon2 from "argon2";

const options = {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1
};

export const hashPassword = async (password) => {
    return argon2.hash(password, options);
};

export const verifyPassword = async (passwordHash, password) => {
    return argon2.verify(passwordHash, password);
};

export const needsPasswordRehash = (passwordHash) => {
    return argon2.needsRehash(passwordHash, options);
};
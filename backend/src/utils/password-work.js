const slots = 2;
const queueLimit = 4;
const maxWait = 2000;
let active = 0;
const waiting = [];

const busy = () => Object.assign(new Error("Password service unavailable"), { code: "REGISTRATION_BUSY" });

export const runPasswordWork = (work, signal) => new Promise((resolve, reject) => {
    if (signal?.aborted || (active >= slots && waiting.length >= queueLimit)) {
        reject(busy());
        return;
    }

    let timer;
    const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
    };
    const cancel = () => {
        const index = waiting.indexOf(start);
        if (index !== -1) waiting.splice(index, 1);
        cleanup();
        reject(busy());
    };
    const start = () => {
        cleanup();
        active += 1;
        Promise.resolve().then(work).then(resolve, reject).finally(() => {
            active -= 1;
            waiting.shift()?.();
        });
    };

    if (active < slots) {
        start();
    } else {
        waiting.push(start);
        timer = setTimeout(cancel, maxWait);
        signal?.addEventListener("abort", cancel, { once: true });
    }
});

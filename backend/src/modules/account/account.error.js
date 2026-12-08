export class AccountError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

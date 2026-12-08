import mongoose from "mongoose";

const schema = new mongoose.Schema({
    _id: String,
    availableAt: { type: Date, required: true, index: true },
    attempts: { type: Number, default: 0 }
}, { versionKey: false });

export default mongoose.model("AccountAvatarCleanup", schema);

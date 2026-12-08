import mongoose from "mongoose";

const schema = new mongoose.Schema({
    _id: String,
    image: { type: Buffer, required: true },
    revision: { type: String, required: true }
}, { versionKey: false });

export default mongoose.model("AccountAvatar", schema);

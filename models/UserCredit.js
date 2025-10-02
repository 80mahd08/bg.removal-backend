import { Schema, model } from "mongoose";

const userCreditSchema = new Schema(
  {
    userId: {
      type: String,
      required: true,
      unique: true,
    },
    credits: {
      type: Number,
      default: 0,
    },
    lastUpdated: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

export default model("userCredit", userCreditSchema);

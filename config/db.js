import { connect } from "mongoose";
import dotenv from "dotenv";
dotenv.config();
export default async function connectDB() {
  try {
    await connect(process.env.MONGO_URL);
    console.log("MongoDB connected successfully 😍");
  } catch (error) {
    console.error("Error:", error);
  }
}

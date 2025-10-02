import express from "express";
import cors from "cors";
import path from "path";
import { Rembg } from "rembg-node";
import sharp from "sharp";
import dotenv from "dotenv";
dotenv.config();
import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import connectDB from "./config/db.js";
import {
  addUserCredit,
  getUserCredit,
  removeUserCredit,
  updateUserCredit,
  tryDecrementCredit,
  ensureUserCredit,
} from "./controllers/userCreditCont.js";
import axios from "axios";

// Supabase config
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const BUCKET_NAME = "images";

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.raw({ type: "application/octet-stream", limit: "10mb" }));

// Utility function to generate random file name
function generateRandomFileName(originalName) {
  const ext = path.extname(originalName);
  const base = crypto.randomBytes(6).toString("hex");
  return `${base}${ext}`;
}

// Upload route + remove bg
app.post("/api/upload/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || typeof id !== "string" || id.trim().length === 0) {
      return res.status(400).json({ message: "User ID is required" });
    }

    // Check and decrement credit securely
    const hasCredit = await tryDecrementCredit(id);
    if (!hasCredit) {
      return res.status(403).json({ message: "Insufficient credits" });
    }

    const fileBuffer = req.body;
    const originalFileName = req.headers["x-filename"];
    const mimeType = req.headers["x-mimetype"];

    if (!fileBuffer || !originalFileName || !mimeType) {
      return res.status(400).json({ message: "Invalid file upload" });
    }

    const randomOriginalFileName = generateRandomFileName(originalFileName);
    const originalPath = `original/${randomOriginalFileName}`;

    // Upload original file to Supabase Storage
    const { error: uploadError1 } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(originalPath, fileBuffer, {
        contentType: mimeType,
        upsert: true,
      });

    if (uploadError1) throw uploadError1;

    const { data: urlData1 } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(originalPath);

    const originalFileUrl = urlData1.publicUrl;

    // Process image: remove background + convert to webp
    const input = sharp(fileBuffer);
    const rembg = new Rembg({});
    const output = await rembg.remove(input);
    const buffer = await output.webp().toBuffer();

    const processedFileName = `processed/${randomOriginalFileName.replace(
      /\.[^/.]+$/,
      ".webp"
    )}`;

    const { error: uploadError2 } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(processedFileName, buffer, {
        contentType: "image/webp",
        upsert: true,
      });

    if (uploadError2) throw uploadError2;

    const { data: urlData2 } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(processedFileName);

    const processedFileUrl = urlData2.publicUrl;

    res.json({
      message: "Files uploaded and processed successfully!",
      original: originalFileUrl,
      processed: processedFileUrl,
    });
  } catch (err) {
    console.log(err);

    res
      .status(500)
      .json({ message: "Image processing failed", error: err.message });
  }
});

// --------- Payment creation endpoint ---------
app.post("/api/create-payment", async (req, res) => {
  const { amount, order_id } = req.body;
  if (!amount || !order_id) {
    return res.status(400).json({ message: "Missing amount or order_id" });
  }
  try {
    const response = await axios.post(
      "https://api.nowpayments.io/v1/invoice",
      {
        price_amount: amount,
        price_currency: "usd",
        pay_currency: "usdttrc20", // Or any other supported coin
        order_id,
        ipn_callback_url: `${process.env.YOUR_BASE_URL}/api/payment-webhook`,
      },
      {
        headers: { "x-api-key": process.env.NOWPAYMENTS_API_KEY },
      }
    );
    res.json({ invoice_url: response.data.invoice_url });
  } catch (err) {
    console.error("NOWPayments invoice error:", err.message);
    res.status(500).json({ message: "Payment creation failed" });
  }
});

// --------- Payment webhook ---------
app.post("/api/payment-webhook", async (req, res) => {
  const payment = req.body;

  try {
    if (payment.payment_status === "finished") {
      const parts = payment.order_id.split("_");
      const plan = parts[parts.length - 2];
      const userId = parts.slice(0, parts.length - 2).join("_");

      // ✅ Move this up here
      const creditsMap = {
        basic: 100,
        advanced: 500,
        business: 5000,
      };

      const creditsToAdd = creditsMap[plan?.toLowerCase()] || 0;

      if (!userId || creditsToAdd === 0) {
        console.warn("⚠️ Invalid payment webhook data:", payment.order_id);
        return res.status(400).send("Invalid order_id");
      }

      const userCredit = await ensureUserCredit(userId);

      if (!userCredit || typeof userCredit.credits !== "number") {
        console.error("❌ Failed to find or create user credit record");
        return res.status(500).send("User credit record error");
      }

      userCredit.credits += creditsToAdd;
      await userCredit.save();

      console.log(
        `✅ Added ${creditsToAdd} credits to user ${userId} after payment success`
      );
      res.status(200).send("OK");
    } else {
      res.status(200).send("Ignored");
    }
  } catch (error) {
    console.error("❌ Error in payment webhook:", error);
    res.status(500).send("Webhook processing error");
  }
});

// User credit routes
app.get("/api/user/:id/credit", getUserCredit);
app.put("/api/user/:id/credit", updateUserCredit);
app.post("/api/user/:id/credit", addUserCredit);
app.delete("/api/user/:id/credit", removeUserCredit);

const PORT = process.env.PORT || 3000;
connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
});

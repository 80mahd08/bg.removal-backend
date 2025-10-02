import UserCredit from "../models/UserCredit.js";

// Helper: Validate userId (example: must be a non-empty string)
const isValidUserId = (userId) =>
  typeof userId === "string" && userId.trim().length > 0;

// Helper: Ensure user credit exists
export const ensureUserCredit = async (userId) => {
  if (!isValidUserId(userId)) {
    throw new Error("Invalid userId");
  }
  let userCredit = await UserCredit.findOne({ userId });
  if (!userCredit) {
    userCredit = await UserCredit.create({ userId, credits: 5 });
  }
  return userCredit;
};

// Utility: Check and decrement credit by 1, return true if successful, false if not enough credits
export const tryDecrementCredit = async (userId) => {
  let userCredit = await ensureUserCredit(userId);
  if (userCredit.credits < 1) {
    return false;
  }
  userCredit.credits -= 1;
  await userCredit.save();
  return true;
};

// Get user credit (creates if not exists)
export const getUserCredit = async (req, res) => {
  try {
    const userCredit = await ensureUserCredit(req.params.id);
    res.json(userCredit);
  } catch (error) {
    console.error("Error fetching user credit:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// Update user credit (increment/decrement)
export const updateUserCredit = async (req, res) => {
  try {
    const { credits } = req.body;
    if (typeof credits !== "number") {
      return res.status(400).json({ message: "Credits must be a number" });
    }
    let userCredit = await ensureUserCredit(req.params.id);

    // Prevent negative credits
    const newCredits = userCredit.credits + credits;
    if (newCredits < 0) {
      return res.status(400).json({ message: "Insufficient credits" });
    }

    userCredit.credits = newCredits;
    await userCredit.save();
    res.json(userCredit);
  } catch (error) {
    console.error("Error updating user credit:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// Add user credit (increment)
export const addUserCredit = async (req, res) => {
  try {
    const { credits } = req.body;
    if (typeof credits !== "number" || credits < 1) {
      return res
        .status(400)
        .json({ message: "Credits must be a positive number" });
    }
    let userCredit = await ensureUserCredit(req.params.id);
    userCredit.credits += credits;
    await userCredit.save();
    res.json(userCredit);
  } catch (error) {
    console.error("Error adding user credit:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

// Remove one user credit (decrement by 1)
export const removeUserCredit = async (req, res) => {
  try {
    let userCredit = await ensureUserCredit(req.params.id);
    if (userCredit.credits < 1) {
      return res.status(400).json({ message: "Insufficient credits" });
    }
    userCredit.credits -= 1;
    await userCredit.save();
    res.json(userCredit);
  } catch (error) {
    console.error("Error removing user credit:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};

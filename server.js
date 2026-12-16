
const express = require("express");
const crypto = require("crypto");

const app = express();

let intervalHours = 6;

// รับข้อความจาก LINE Bot
app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  (req, res) => {
    const signature = req.headers["x-line-signature"];
    const secret = process.env.LINE_CHANNEL_SECRET;

    if (!secret || !signature) {
      return res.sendStatus(401);
    }

    const hash = crypto
      .createHmac("sha256", secret)
      .update(req.body)
      .digest("base64");

    if (hash !== signature) {
      return res.sendStatus(401);
    }

    const data = JSON.parse(req.body.toString());

    for (const event of data.events || []) {
      if (
        event.type === "message" &&
        event.message.type === "text"
      ) {
        const hours = Number(event.message.text.trim());

        if (
          Number.isInteger(hours) &&
          hours >= 1 &&
          hours <= 24
        ) {
          intervalHours = hours;
        }
      }
    }

    res.sendStatus(200);
  }
);

// ESP32 เรียกดูช่วงเวลา
app.get("/interval", (req, res) => {
  res.json({ hours: intervalHours });
});

// ตรวจสอบว่า Server ทำงาน
app.get("/", (req, res) => {
  res.send("MEDtimer Server is running!");
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

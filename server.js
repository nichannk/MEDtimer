const express = require("express");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

// =================================
// 1. ตั้งค่าเริ่มต้น
// =================================

// ค่าเริ่มต้น 6 นาที
let intervalMinutes = 6;

// เก็บ LINE User ID ล่าสุดที่ส่งข้อความเข้ามา
let lineUserId = null;

// เก็บสถานะล่าสุดจาก ESP32
let deviceStatus = "waiting";

// Environment Variables จาก Render
const LINE_CHANNEL_SECRET = process.env.LINE_CHANNEL_SECRET;
const LINE_CHANNEL_ACCESS_TOKEN =
  process.env.LINE_CHANNEL_ACCESS_TOKEN;

const DEVICE_KEY = process.env.MEDTIMER_DEVICE_KEY;

// =================================
// 2. ตรวจสอบลายเซ็น LINE
// =================================

function verifySignature(body, signature) {
  if (!LINE_CHANNEL_SECRET || !signature) return false;

  const hash = crypto
    .createHmac("sha256", LINE_CHANNEL_SECRET)
    .update(body)
    .digest("base64");

  const a = Buffer.from(hash);
  const b = Buffer.from(signature);

  return a.length === b.length &&
    crypto.timingSafeEqual(a, b);
}

// =================================
// 3. ส่งข้อความตอบกลับ LINE
// =================================

async function replyLine(replyToken, message) {
  if (!LINE_CHANNEL_ACCESS_TOKEN || !replyToken) return;

  try {
    const response = await fetch(
      "https://api.line.me/v2/bot/message/reply",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}`
        },
        body: JSON.stringify({
          replyToken,
          messages: [{ type: "text", text: message }]
        })
      }
    );

    if (!response.ok) {
      console.log("LINE reply error:", response.status);
    }
  } catch (error) {
    console.log("LINE reply error:", error.message);
  }
}

// =================================
// 4. ส่งข้อความแจ้งเตือน LINE
// =================================

async function pushLine(message) {
  if (!LINE_CHANNEL_ACCESS_TOKEN || !lineUserId) {
    console.log("No LINE user available for notification");
    return;
  }

  try {
    const response = await fetch(
      "https://api.line.me/v2/bot/message/push",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LINE_CHANNEL_ACCESS_TOKEN}`
        },
        body: JSON.stringify({
          to: lineUserId,
          messages: [{ type: "text", text: message }]
        })
      }
    );

    if (!response.ok) {
      console.log("LINE push error:", response.status);
    }
  } catch (error) {
    console.log("LINE push error:", error.message);
  }
}

// =================================
// 5. รับข้อความจาก LINE
// =================================

app.post(
  "/webhook",
  express.raw({ type: "application/json" }),
  async (req, res) => {
    const signature = req.get("x-line-signature");

    if (!verifySignature(req.body, signature)) {
      return res.status(401).send("Invalid signature");
    }

    let data;

    try {
      data = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).send("Invalid JSON");
    }

    res.status(200).send("OK");

    for (const event of data.events || []) {
      if (
        event.type !== "message" ||
        event.message?.type !== "text"
      ) continue;

      if (event.source?.type === "user") {
        lineUserId = event.source.userId;
      }

      const message = event.message.text.trim();

      if (!/^\d+$/.test(message)) {
        await replyLine(
          event.replyToken,
          "กรุณาส่งตัวเลข 1–1440 เพื่อกำหนดเวลาเป็นนาที"
        );
        continue;
      }

      const minutes = Number(message);

      if (
        !Number.isSafeInteger(minutes) ||
        minutes < 1 ||
        minutes > 1440
      ) {
        await replyLine(
          event.replyToken,
          "กรุณากำหนดเวลาระหว่าง 1–1440 นาที"
        );
        continue;
      }

      intervalMinutes = minutes;

      console.log("New interval:", minutes, "minutes");

      await replyLine(
        event.replyToken,
        `ตั้งช่วงเวลาทดสอบเป็น ${minutes} นาทีแล้ว`
      );
    }
  }
);

// =================================
// 6. หน้าแรก
// =================================

app.get("/", (req, res) => {
  res.send("MEDtimer Server is running!");
});

// =================================
// 7. ส่งเวลาให้ ESP32
// =================================

app.get("/interval", (req, res) => {
  res.json({
    minutes: intervalMinutes
  });
});

// =================================
// 8. รับสถานะจาก ESP32
// =================================

app.use(express.json());

app.post("/status", async (req, res) => {
  if (
    !DEVICE_KEY ||
    req.get("x-device-key") !== DEVICE_KEY
  ) {
    return res.status(401).json({
      error: "Unauthorized"
    });
  }

  const status = req.body.status;

  const allowed = [
    "waiting",
    "object_detected",
    "object_removed"
  ];

  if (!allowed.includes(status)) {
    return res.status(400).json({
      error: "Invalid status"
    });
  }

  const previousStatus = deviceStatus;
  deviceStatus = status;

  console.log("Device status:", status);

  // แจ้งเตือนเมื่อเปลี่ยนจากพบวัตถุเป็นไม่พบวัตถุ
  if (
    status === "object_removed" &&
    previousStatus !== "object_removed"
  ) {
    await pushLine(
      "แจ้งเตือน MEDtimer: ขณะนี้ IR Sensor ไม่พบวัตถุแล้ว"
    );
  }

  res.json({ success: true });
});

// =================================
// 9. เริ่ม Server
// =================================

app.listen(PORT, () => {
  console.log(`MEDtimer running on port ${PORT}`);
});

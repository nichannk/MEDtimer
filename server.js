ล้วแทนที่โค้ดเดิมทั้งหมดด้วยโค้ดนี้
const express = require("express");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;

// =================================
// 1. ตั้งค่าเริ่มต้น
// =================================

// ค่าเริ่มต้น 6 นาที
let intervalMinutes = 6;

// ตั้งค่าจาก Render Environment
const LINE_CHANNEL_SECRET = process.env.LINE_CHANNEL_SECRET;
const LINE_CHANNEL_ACCESS_TOKEN =
  process.env.LINE_CHANNEL_ACCESS_TOKEN;

// =================================
// 2. ตรวจสอบ LINE Signature
// =================================

function verifySignature(body, signature) {
  if (!LINE_CHANNEL_SECRET || !signature) {
    return false;
  }

  const hash = crypto
    .createHmac("sha256", LINE_CHANNEL_SECRET)
    .update(body)
    .digest("base64");

  const hashBuffer = Buffer.from(hash);
  const signatureBuffer = Buffer.from(signature);

  return (
    hashBuffer.length === signatureBuffer.length &&
    crypto.timingSafeEqual(hashBuffer, signatureBuffer)
  );
}

// =================================
// 3. ตอบกลับข้อความ LINE
// =================================

async function replyLine(replyToken, message) {
  if (!LINE_CHANNEL_ACCESS_TOKEN || !replyToken) {
    console.log("LINE reply is not configured");
    return;
  }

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
          replyToken: replyToken,
          messages: [
            {
              type: "text",
              text: message
            }
          ]
        })
      }
    );

    if (!response.ok) {
      console.log("LINE reply failed:", response.status);
    }
  } catch (error) {
    console.error("LINE reply error:", error.message);
  }
}

// =================================
// 4. รับ Webhook จาก LINE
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
    } catch (error) {
      return res.status(400).send("Invalid JSON");
    }

    // ตอบ LINE ก่อนประมวลผลต่อ
    res.status(200).send("OK");

    for (const event of data.events || []) {
      if (
        event.type !== "message" ||
        !event.message ||
        event.message.type !== "text"
      ) {
        continue;
      }

      const userMessage = event.message.text.trim();
      const minutes = Number(userMessage);

      // รับเฉพาะจำนวนเต็ม 1–1440 นาที
      if (
        /^\d+$/.test(userMessage) &&
        Number.isSafeInteger(minutes) &&
        minutes >= 1 &&
        minutes <= 1440
      ) {
        intervalMinutes = minutes;

        console.log(
          "New interval:",
          intervalMinutes,
          "minutes"
        );

        await replyLine(
          event.replyToken,
          `ตั้งช่วงเวลาทดสอบเป็น ${intervalMinutes} นาทีแล้ว`
        );
      } else {
        await replyLine(
          event.replyToken,
          "กรุณาส่งตัวเลข 1–1440 เพื่อกำหนดเวลาเป็นนาที"
        );
      }
    }
  }
);

// =================================
// 5. หน้าแรกสำหรับตรวจสอบ Server
// =================================

app.get("/", (req, res) => {
  res.send("MEDtimer Server is running!");
});

// =================================
// 6. ส่งค่าเวลาให้ ESP32
// =================================

app.get("/interval", (req, res) => {
  res.json({
    minutes: intervalMinutes
  });
});

// =================================
// 7. เริ่ม Server
// =================================

app.listen(PORT, () => {
  console.log(`MEDtimer Server running on port ${PORT}`);
});

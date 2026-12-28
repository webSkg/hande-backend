import { invalidatePublic } from "@/lib/public-cache";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import Razorpay from "razorpay";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const schema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().regex(/^[a-f\d]{64}$/i),
});

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid verification payload" }, { status: 400 });

  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return NextResponse.json({ error: "Razorpay is not configured" }, { status: 503 });

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${parsed.data.razorpay_order_id}|${parsed.data.razorpay_payment_id}`)
    .digest();
  const received = Buffer.from(parsed.data.razorpay_signature, "hex");
  const valid =
    expected.length === received.length &&
    crypto.timingSafeEqual(expected, received);
  if (!valid) return NextResponse.json({ error: "Payment signature verification failed" }, { status: 400 });

  try {
    const donation = await prisma.donation.findUnique({
      where: { razorpayOrderId: parsed.data.razorpay_order_id },
    });
    if (!donation) return NextResponse.json({ error: "Donation order not found" }, { status: 404 });

    const keyId = process.env.RAZORPAY_KEY_ID;
    if (!keyId) return NextResponse.json({ error: "Razorpay is not configured" }, { status: 503 });
    const razorpay = new Razorpay({ key_id: keyId, key_secret: secret });
    const payment = await razorpay.payments.fetch(parsed.data.razorpay_payment_id);
    if (
      payment.order_id !== donation.razorpayOrderId ||
      Number(payment.amount) !== donation.amountPaise ||
      payment.currency !== donation.currency
    ) {
      return NextResponse.json({ error: "Payment details do not match the donation order" }, { status: 400 });
    }

    const captured = payment.status === "captured" && payment.captured;
    await prisma.$transaction(async (tx) => {
      await tx.payment.upsert({
        where: { provider_providerEventId: { provider: "razorpay", providerEventId: parsed.data.razorpay_payment_id } },
        update: captured ? { status: "PAID", signatureValid: true } : { signatureValid: true },
        create: {
          donationId: donation.id,
          provider: "razorpay",
          providerEventId: parsed.data.razorpay_payment_id,
          status: captured ? "PAID" : "PENDING",
          amountPaise: donation.amountPaise,
          currency: donation.currency,
          signatureValid: true,
          webhookVerified: false,
        },
      });
      if (captured) {
        await tx.donation.update({
          where: { id: donation.id },
          data: {
            status: "PAID",
            razorpayPaymentId: parsed.data.razorpay_payment_id,
            razorpaySignature: parsed.data.razorpay_signature,
          },
        });
      }
    });
    invalidatePublic("causes");

    return NextResponse.json({ verified: true, captured });
  } catch (error) {
    console.error("Donation payment verification failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to verify the donation" }, { status: 500 });
  }
}

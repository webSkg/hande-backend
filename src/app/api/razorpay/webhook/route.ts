import { invalidatePublic } from "@/lib/public-cache";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const eventSchema = z.object({ event: z.string() });
const paymentSchema = z.object({
  payload: z.object({
    payment: z.object({
      entity: z.object({
        id: z.string().min(1),
        order_id: z.string().min(1),
        amount: z.number().int(),
        currency: z.string(),
        status: z.string(),
        captured: z.boolean(),
      }),
    }),
  }),
});

export async function POST(request: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error:"Webhook secret is not configured" }, { status:503 });
  const raw = await request.text();
  const signature = request.headers.get("x-razorpay-signature") || "";
  const expected = crypto.createHmac("sha256", secret).update(raw).digest();
  const received = /^[a-f\d]{64}$/i.test(signature) ? Buffer.from(signature, "hex") : Buffer.alloc(0);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
    return NextResponse.json({ error:"Invalid webhook signature" }, { status:400 });
  }

  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error:"Invalid webhook payload" }, { status:400 });
  }
  const parsedEvent = eventSchema.safeParse(event);
  if (!parsedEvent.success) return NextResponse.json({ error:"Invalid webhook payload" }, { status:400 });
  if (parsedEvent.data.event !== "payment.captured" && parsedEvent.data.event !== "order.paid") {
    return NextResponse.json({ received:true });
  }
  const parsedPayment = paymentSchema.safeParse(event);
  if (!parsedPayment.success) return NextResponse.json({ error:"Invalid captured payment payload" }, { status:400 });
  const payment = parsedPayment.data.payload.payment.entity;
  const rawPayload = { event: parsedEvent.data.event, payload: parsedPayment.data.payload };
  if (payment.status !== "captured" || !payment.captured) {
    return NextResponse.json({ error:"Payment has not been captured" }, { status:400 });
  }

  try {
    await prisma.$transaction(async (tx) => {
      const donation = await tx.donation.findUnique({ where:{razorpayOrderId:payment.order_id} });
      if (!donation) return;
      if (payment.amount !== donation.amountPaise || payment.currency !== donation.currency) {
        throw new Error("Captured payment does not match the donation amount or currency");
      }
      await tx.payment.upsert({
        where:{provider_providerEventId:{provider:"razorpay",providerEventId:payment.id}},
        update:{status:"PAID",signatureValid:true,webhookVerified:true,amountPaise:payment.amount,currency:payment.currency,rawPayload},
        create:{donationId:donation.id,provider:"razorpay",providerEventId:payment.id,status:"PAID",amountPaise:payment.amount,currency:payment.currency,signatureValid:true,webhookVerified:true,rawPayload},
      });
      await tx.donation.update({ where:{id:donation.id}, data:{status:"PAID",razorpayPaymentId:payment.id} });
    });
    invalidatePublic("causes");
  } catch (error) {
    console.error("Razorpay webhook processing failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error:"Webhook processing failed" }, { status:500 });
  }
  return NextResponse.json({ received:true });
}

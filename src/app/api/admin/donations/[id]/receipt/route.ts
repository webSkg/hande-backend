import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/admin-auth";
import { financialYearLabel, formatIndianAmount } from "@/lib/receipt-config";
import { buildReceiptPdf, getReceiptPan, receiptReadiness, type DonationForReceipt } from "@/lib/donation-receipt";
import { sendDonationReceiptEmail } from "@/lib/mail";

export const runtime = "nodejs";

class ReceiptHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const donationInclude = { cause: { select: { title: true } } } as const;

async function findDonation(id: string): Promise<DonationForReceipt> {
  const donation = await prisma.donation.findFirst({
    where: { id, deletedAt: null },
    include: donationInclude,
  });
  if (!donation) throw new ReceiptHttpError(404, "Donation not found.");
  return donation;
}

async function issueReceiptNumber(id: string): Promise<DonationForReceipt> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await prisma.$transaction(async (tx) => {
        const donation = await tx.donation.findFirst({
          where: { id, deletedAt: null },
          include: donationInclude,
        });
        if (!donation) throw new ReceiptHttpError(404, "Donation not found.");
        if (donation.receiptNumber && donation.receiptIssuedAt) return donation;

        const blocker = receiptReadiness(donation);
        if (blocker) throw new ReceiptHttpError(400, blocker);
        if (!getReceiptPan(donation)) {
          throw new ReceiptHttpError(500, "The donor PAN could not be decrypted. Check DONOR_PAN_ENCRYPTION_KEY.");
        }

        const issuedAt = new Date();
        const financialYear = financialYearLabel(issuedAt);
        const prefix = `HEMT/80G/${financialYear}/`;
        const lastReceipt = await tx.donation.findFirst({
          where: { receiptNumber: { startsWith: prefix } },
          orderBy: { receiptNumber: "desc" },
          select: { receiptNumber: true },
        });
        const lastSequence = lastReceipt?.receiptNumber
          ? Number.parseInt(lastReceipt.receiptNumber.slice(prefix.length), 10) || 0
          : 0;
        const receiptNumber = `${prefix}${String(lastSequence + 1).padStart(4, "0")}`;

        return tx.donation.update({
          where: { id },
          data: { receiptNumber, receiptIssuedAt: issuedAt, receiptFinancialYear: financialYear },
          include: donationInclude,
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "P2002" || code === "P2034") continue;
      throw error;
    }
  }
  throw new ReceiptHttpError(409, "Could not allocate a receipt number right now. Please try again.");
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const body = await request.json().catch(() => null);
  const resend = body?.resend === true;

  try {
    let donation = await findDonation(id);
    let issuedNow = false;

    if (!donation.receiptNumber || !donation.receiptIssuedAt) {
      donation = await issueReceiptNumber(id);
      issuedNow = true;
    } else if (!resend && donation.receiptEmailedAt) {
      return NextResponse.json({
        ok: true,
        alreadyIssued: true,
        receiptNumber: donation.receiptNumber,
        issuedAt: donation.receiptIssuedAt,
        emailedAt: donation.receiptEmailedAt,
        emailed: true,
        message: `Receipt ${donation.receiptNumber} was already issued and emailed.`,
      });
    }

    const pdf = await buildReceiptPdf(donation);
    const emailResult = await sendDonationReceiptEmail({
      to: donation.donorEmail || "",
      donorName: donation.donorName,
      receiptNumber: donation.receiptNumber || "",
      amountPaise: donation.amountPaise,
      pdf,
    });
    const emailedAt = emailResult.sent ? new Date() : null;
    if (emailedAt) {
      await prisma.donation.update({ where: { id: donation.id }, data: { receiptEmailedAt: emailedAt } });
    }

    const amount = formatIndianAmount(donation.amountPaise);
    return NextResponse.json({
      ok: true,
      issuedNow,
      receiptNumber: donation.receiptNumber,
      issuedAt: donation.receiptIssuedAt,
      emailed: emailResult.sent,
      emailedAt,
      emailError: emailResult.sent ? null : emailResult.error,
      message: emailResult.sent
        ? `Receipt ${donation.receiptNumber} for ${amount} issued and emailed to ${donation.donorEmail}.`
        : `Receipt ${donation.receiptNumber} for ${amount} issued, but the email could not be sent. Download the PDF or check SMTP settings.`,
    });
  } catch (error) {
    if (error instanceof ReceiptHttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Issuing 80G receipt failed", error);
    return NextResponse.json({ error: "Unable to issue the 80G receipt." }, { status: 500 });
  }
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!await getAdminSession(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  try {
    const donation = await findDonation(id);
    if (!donation.receiptNumber || !donation.receiptIssuedAt) {
      return NextResponse.json({ error: "Issue the 80G receipt before downloading it." }, { status: 400 });
    }
    const pdf = await buildReceiptPdf(donation);
    const filename = `HEMT-80G-Receipt-${donation.receiptNumber.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`;
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof ReceiptHttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Downloading 80G receipt failed", error);
    return NextResponse.json({ error: "Unable to generate the 80G receipt PDF." }, { status: 500 });
  }
}

import type { Prisma } from "@prisma/client";
import { decryptDonorPan } from "./donor-pan";
import { generateReceiptPdf, type ReceiptPdfInput } from "./receipt-pdf";

export type DonationForReceipt = Prisma.DonationGetPayload<{
  include: { cause: { select: { title: true } } };
}>;

/** Returns a human-readable reason when a donation is not ready for an 80G receipt. */
export function receiptReadiness(donation: DonationForReceipt): string | null {
  if (!donation.receiptNumber || !donation.receiptIssuedAt) {
    if (donation.status !== "PAID") return "Only paid donations can receive an 80G receipt.";
    if (donation.anonymous) return "An 80G receipt cannot be issued for an anonymous donation.";
    if (!donation.donorEmail) return "A donor email address is required to issue and send the receipt.";
    if (!donation.donorPanEncrypted || !donation.donorPanIv || !donation.donorPanTag) {
      return "A donor PAN is required for an 80G receipt.";
    }
  }
  if (!donation.donorPanEncrypted || !donation.donorPanIv || !donation.donorPanTag) {
    return "The donor PAN is missing from this donation record.";
  }
  return null;
}

export function getReceiptPan(donation: DonationForReceipt) {
  return decryptDonorPan(donation.donorPanEncrypted, donation.donorPanIv, donation.donorPanTag);
}

export async function buildReceiptPdf(donation: DonationForReceipt) {
  if (!donation.receiptNumber || !donation.receiptIssuedAt) {
    throw new Error("The receipt has not been issued yet.");
  }
  const donorPan = getReceiptPan(donation);
  if (!donorPan) {
    throw new Error("The donor PAN could not be decrypted. Check DONOR_PAN_ENCRYPTION_KEY.");
  }
  const input: ReceiptPdfInput = {
    receiptNumber: donation.receiptNumber,
    issuedAt: donation.receiptIssuedAt,
    donorName: donation.donorName,
    donorEmail: donation.donorEmail || "",
    donorPhone: donation.donorPhone,
    donorPan,
    amountPaise: donation.amountPaise,
    donationDate: donation.createdAt,
    paymentMode: donation.paymentMode,
    paymentReference:
      donation.paymentReference ||
      donation.razorpayPaymentId ||
      `HEMT-${donation.id.slice(-8).toUpperCase()}`,
    purpose: donation.cause?.title ? "Donation towards cause" : "General donation",
    causeTitle: donation.cause?.title || null,
  };
  return generateReceiptPdf(input);
}

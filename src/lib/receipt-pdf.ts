import { existsSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { amountInIndianWords, formatIndianAmount, getReceiptConfig } from "./receipt-config";

export type ReceiptPdfInput = {
  receiptNumber: string;
  issuedAt: Date;
  donorName: string;
  donorEmail: string;
  donorPhone: string | null;
  donorPan: string;
  amountPaise: number;
  donationDate: Date;
  paymentMode: string;
  paymentReference: string | null;
  purpose: string;
  causeTitle?: string | null;
};

const BRAND = "#17362c";
const GOLD = "#ad7938";
const INK = "#172520";
const MUTED = "#5f7068";
const LINE = "#d9e2dc";

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function paymentModeLabel(mode: string) {
  if (mode === "UPI_QR") return "UPI QR";
  if (mode === "BANK_TRANSFER") return "Bank transfer (NEFT / IMPS / RTGS)";
  return "Razorpay (online)";
}

export function generateReceiptPdf(input: ReceiptPdfInput): Promise<Buffer> {
  const config = getReceiptConfig();

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, info: {
      Title: `80G Donation Receipt ${input.receiptNumber}`,
      Author: config.orgName,
      Subject: "80G Donation Receipt",
    }});
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const pageWidth = doc.page.width;
    const left = 48;
    const right = pageWidth - 48;
    const contentWidth = right - left;

    // Header band
    doc.rect(0, 0, pageWidth, 118).fill(BRAND);
    const logoPath = path.join(process.cwd(), "public", "hemt-logo.png");
    if (existsSync(logoPath)) {
      doc.roundedRect(left, 28, 190, 62, 6).fill("#ffffff");
      doc.image(logoPath, left + 8, 34, { fit: [174, 50] });
    }
    doc.fillColor("#ffffff").font("Helvetica-Bold").fontSize(19)
      .text("80G DONATION RECEIPT", left + 210, 34, { width: contentWidth - 210, align: "right" });
    doc.font("Helvetica").fontSize(9.5).fillColor("#d5e1da")
      .text("Issued under Section 80G of the Income Tax Act, 1961", left + 210, 60, {
        width: contentWidth - 210,
        align: "right",
      });

    // Receipt meta strip
    let y = 136;
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(10).text("Receipt No.", left, y);
    doc.fillColor(GOLD).font("Helvetica-Bold").fontSize(11).text(input.receiptNumber, left + 78, y);
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(10)
      .text("Date of issue", right - 190, y, { width: 80, align: "right" });
    doc.fillColor(INK).font("Helvetica").fontSize(10)
      .text(formatDate(input.issuedAt), right - 104, y, { width: 104, align: "right" });
    y += 24;
    doc.moveTo(left, y).lineTo(right, y).strokeColor(LINE).lineWidth(1).stroke();

    // Donor details
    y += 18;
    doc.fillColor(GOLD).font("Helvetica-Bold").fontSize(9).text("DONOR DETAILS", left, y);
    y += 16;
    const labelX = left;
    const valueX = left + 96;
    const valueWidth = contentWidth - 96;
    const rows: Array<[string, string]> = [
      ["Donor name", input.donorName],
      ["Email", input.donorEmail],
      ["Phone", input.donorPhone || "Not provided"],
      ["PAN", input.donorPan],
    ];
    doc.fontSize(10);
    for (const [label, value] of rows) {
      const rowHeight = doc.font("Helvetica").fontSize(10).heightOfString(value, { width: valueWidth }) + 5;
      doc.fillColor(MUTED).font("Helvetica").fontSize(10)
        .text(`${label}:`, labelX, y, { width: 90 })
        .fillColor(INK).font("Helvetica-Bold").fontSize(10)
        .text(value, valueX, y, { width: valueWidth });
      y += Math.max(17, rowHeight);
    }

    // Donation details
    y += 10;
    doc.fillColor(GOLD).font("Helvetica-Bold").fontSize(9).text("DONATION DETAILS", left, y);
    y += 16;
    const purpose = input.causeTitle ? `${input.purpose} — ${input.causeTitle}` : input.purpose;
    const donationRows: Array<[string, string]> = [
      ["Amount received", formatIndianAmount(input.amountPaise)],
      ["Amount in words", amountInIndianWords(input.amountPaise)],
      ["Donation date", formatDate(input.donationDate)],
      ["Payment mode", paymentModeLabel(input.paymentMode)],
      ["Transaction / reference", input.paymentReference || "Not provided"],
      ["Purpose", purpose],
    ];
    const tableTop = y;
    const colLabel = 150;
    let rowY = tableTop;
    for (const [label, value] of donationRows) {
      const h = doc.font("Helvetica").fontSize(10).heightOfString(value, { width: contentWidth - colLabel - 20 }) + 14;
      doc.rect(left, rowY, contentWidth, h).fillAndStroke("#fbfaf6", LINE);
      doc.fillColor(MUTED).font("Helvetica").fontSize(10)
        .text(label, left + 10, rowY + 7, { width: colLabel - 20 });
      doc.fillColor(INK).font("Helvetica-Bold").fontSize(10)
        .text(value, left + colLabel, rowY + 7, { width: contentWidth - colLabel - 20 });
      rowY += h;
    }
    y = rowY + 20;

    // Organisation / approval details
    const orgHeight = 126;
    doc.roundedRect(left, y, contentWidth, orgHeight, 8).fillAndStroke("#f1f6f2", LINE);
    const orgX = left + 14;
    const orgWidth = contentWidth - 28;
    let orgY = y + 13;
    doc.fillColor(GOLD).font("Helvetica-Bold").fontSize(9).text("DONEE / TRUST DETAILS", orgX, orgY);
    orgY += 15;
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(11).text(config.orgName, orgX, orgY, { width: orgWidth });
    orgY += 16;
    doc.fillColor(MUTED).font("Helvetica").fontSize(8.5)
      .text(config.orgAddressLines.join(", "), orgX, orgY, { width: orgWidth });
    orgY += 23;
    const orgLines = [
      `PAN: ${config.orgPan}   |   12A Registration URN: ${config.registration12A}   |   80G Approval URN: ${config.approval80G}`,
      `80G Approval Document ID: ${config.approval80GDin}   |   Date of provisional approval: ${config.approval80GDate}`,
      `Approval validity: ${config.approval80GValidity} (Form 10AC, provisional approval)`,
    ];
    for (const line of orgLines) {
      doc.fillColor(INK).font("Helvetica").fontSize(8.5).text(line, orgX, orgY, { width: orgWidth });
      orgY += 13;
    }
    y += orgHeight + 16;

    // Tax note
    doc.fillColor(MUTED).font("Helvetica").fontSize(8.5).text(
      "This receipt acknowledges the donation detailed above. A deduction under Section 80G of the Income Tax Act, 1961 is available only where HEMT holds a valid approval for the relevant assessment year and the donor satisfies the applicable provisions of the Act. This is a computer-generated receipt.",
      left, y, { width: contentWidth, align: "left", lineGap: 2 },
    );
    y += 54;

    // Signature
    doc.moveTo(right - 190, y + 32).lineTo(right, y + 32).strokeColor(INK).lineWidth(0.8).stroke();
    doc.fillColor(INK).font("Helvetica-Bold").fontSize(9)
      .text("For Health and Educational Management Trust", right - 220, y + 38, { width: 220, align: "right" });
    doc.fillColor(MUTED).font("Helvetica").fontSize(8.5)
      .text("Authorised Signatory", right - 220, y + 52, { width: 220, align: "right" });

    // Footer
    doc.fillColor(MUTED).font("Helvetica").fontSize(8)
      .text(`Receipt ${input.receiptNumber} issued on ${formatDate(input.issuedAt)}`, left, doc.page.height - 46, {
        width: contentWidth,
        align: "center",
        lineBreak: false,
      });

    doc.end();
  });
}

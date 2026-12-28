import nodemailer from "nodemailer";
import { formatIndianAmount, getReceiptConfig } from "./receipt-config";

export function isSmtpConfigured() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_PASSWORD?.trim();
  return Boolean(
    host &&
      user &&
      password &&
      !host.includes("example.org") &&
      !user.includes("replace") &&
      !password.includes("replace"),
  );
}

export function getEmailFrom() {
  const configured = process.env.EMAIL_FROM?.trim();
  if (configured && !configured.includes("example.org") && !configured.includes("replace")) {
    return configured;
  }
  return "HEMT <healthandeducationalioma@gmail.com>";
}

export function createMailTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT || 587) === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
  });
}

type ReceiptEmailInput = {
  to: string;
  donorName: string;
  receiptNumber: string;
  amountPaise: number;
  pdf: Buffer;
};

export async function sendDonationReceiptEmail(input: ReceiptEmailInput) {
  if (!isSmtpConfigured()) {
    return { sent: false, error: "Email delivery is not configured on the server (SMTP settings missing)." };
  }

  try {
    const config = getReceiptConfig();
    const transporter = createMailTransporter();
    const amount = formatIndianAmount(input.amountPaise);
    const safeReceiptNumber = input.receiptNumber.replace(/[^A-Za-z0-9]+/g, "-");
    await transporter.sendMail({
      from: getEmailFrom(),
      to: input.to,
      subject: `80G Donation Receipt ${input.receiptNumber} - ${config.orgName}`,
      text: [
        `Dear ${input.donorName},`,
        "",
        `Thank you for your donation of ${amount} to ${config.orgName}.`,
        `Your 80G donation receipt ${input.receiptNumber} is attached to this email as a PDF.`,
        "",
        `80G Approval URN: ${config.approval80G}`,
        `PAN: ${config.orgPan}`,
        "",
        "Tax deduction under Section 80G is subject to HEMT holding a valid approval for the relevant assessment year and the donor satisfying applicable provisions of the Income Tax Act, 1961.",
        "",
        "Warm regards,",
        config.orgName,
      ].join("\n"),
      html: `
        <div style="font-family:Segoe UI,Arial,sans-serif;color:#172520;line-height:1.6">
          <h2 style="color:#17362c;margin:0 0 12px">Thank you for your donation</h2>
          <p>Dear ${escapeHtml(input.donorName)},</p>
          <p>Thank you for your donation of <strong>${escapeHtml(amount)}</strong> to ${escapeHtml(config.orgName)}.</p>
          <p>Your 80G donation receipt <strong>${escapeHtml(input.receiptNumber)}</strong> is attached to this email as a PDF.</p>
          <p style="color:#5f7068;font-size:13px">80G Approval URN: ${escapeHtml(config.approval80G)} &middot; PAN: ${escapeHtml(config.orgPan)}</p>
          <p style="color:#5f7068;font-size:12px">Tax deduction under Section 80G is subject to HEMT holding a valid approval for the relevant assessment year and the donor satisfying applicable provisions of the Income Tax Act, 1961.</p>
          <p>Warm regards,<br/>${escapeHtml(config.orgName)}</p>
        </div>
      `,
      attachments: [
        {
          filename: `HEMT-80G-Receipt-${safeReceiptNumber}.pdf`,
          content: input.pdf,
          contentType: "application/pdf",
        },
      ],
    });
    return { sent: true };
  } catch (error) {
    console.error("HEMT 80G receipt email delivery failed", error);
    return {
      sent: false,
      error: error instanceof Error ? error.message : "The receipt email could not be sent.",
    };
  }
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
}

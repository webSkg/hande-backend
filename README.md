# HEMT NGO Management Platform

A dynamic Next.js App Router platform for Health and Educational Management Trust, with PostgreSQL CMS, private role-based administration, contact and newsletter forms, and Razorpay payment verification.

## Docker

Start Docker Desktop in Linux container mode. In a terminal at the project root (the folder with `compose.yaml`, `frontend` and `backend`), run the following command.

```powershell
docker compose up -d --build --wait
```

Open [the site](http://localhost:8080) or [admin login](http://localhost:8080/admin/login). Only the frontend is published on the host. It forwards requests to the backend over the private Compose network. Use the root Compose file for the app. The separate `backend/docker-compose.yml` manages a local PostgreSQL instance only.

| Task | Command from the project root |
| --- | --- |
| Start existing images | `docker compose up -d --wait` |
| Rebuild after code changes | `docker compose up -d --build --wait` |
| Apply runtime environment changes | `docker compose up -d --wait` |
| Check health | `docker compose ps` |
| Follow logs | `docker compose logs -f --tail 50` |
| Stop both apps | `docker compose stop` |

Both containers restart with Docker unless you stop them. To change the local port in PowerShell, set `$env:HANDE_PORT = "8088"` before building. The sitemap and robots file use the matching localhost URL by default. To specify a different public origin for those files, set `HANDE_SITE_URL` before building. Rebuild after changing either setting.

### Configuration and data

- On a fresh machine, create `frontend/.env` and `backend/.env` from their examples if missing, then fill in the settings. Keep existing files and encryption keys. Compose supplies the settings at runtime. Images exclude the environment files, local donation records and user uploads.
- The backend uses the PostgreSQL database configured in `backend/.env`. The root stack runs no database, migrations, resets or seeds. For an existing database with the current schema, no initialization is needed. For a new database, follow the setup section below first. Use `host.docker.internal` for a database on the Docker Desktop host.
- Local uploads stay in `backend/public/uploads` across container replacements. Include that folder and the private environment files in a secure backup when moving machines. On Linux the upload directory must be writable by the container user (UID 1000).
- To check that the database is reachable, open [the public homepage API](http://localhost:8080/api/public/home). Container health checks test HTTP availability without querying PostgreSQL.

## Requirements for local development

- Node.js 20+
- PostgreSQL 14+
- Razorpay merchant account for live payments
- Cloudinary account for media uploads
- SMTP provider for donation and contact notifications

## Setup

The two apps run in separate terminals. Run the commands below from the folder containing `frontend` and `backend`.

For a fresh checkout, run `npm ci` in each folder and copy its `.env.example` to `.env` if no local file exists. Configure the database, admin, payment, Cloudinary and SMTP settings in `backend/.env`. Keep all private credentials there. Set the public site URL and Razorpay key ID in `frontend/.env`.

For a new database, run `npm run prisma:migrate` in `backend`. Run `npm run prisma:seed` there to initialize the administrator.

Start the backend in the first terminal.

```powershell
npm --prefix backend run dev
```

Start the frontend in the second terminal.

```powershell
npm --prefix frontend run dev
```

Open [the site](http://localhost:3000). The frontend requests published content from the backend on port 3001 and forwards API, upload and story PDF requests. Set `BACKEND_URL` in the frontend environment before building if the backend is on another host.

## Private Admin

The public navigation does not expose an admin link. Initialize credentials using `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD`, then run `npm run prisma:seed`. Sign in at `/admin/login`.

Every `/admin/*` page and `/api/admin/*` endpoint requires server-side JWT authentication.

## Donation Payments

Donors can pay through Razorpay Checkout, the trust's Razorpay UPI QR, or direct bank transfer. The manual QR and app link use the same payment URI in `frontend/src/lib/upi.ts`. This QR has a fixed merchant reference and no preset amount. Donors enter the displayed amount in their UPI app. The HEMT donation reference is separate. Manual UPI/bank donations are recorded as `PENDING`; finance staff must verify the actual bank credit before changing a record to `PAID` or issuing a receipt. Donors can submit a UTR/reference to help reconcile the payment.

For Razorpay test payments, put the test `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `backend/.env`. These are server-side settings; the order API returns the public key ID to Checkout and never sends the key secret to the browser. Use Razorpay's test checkout details while the key ID starts with `rzp_test_`. Test credentials only simulate payments and do not transfer real funds. Razorpay's test QR may be rejected by real UPI apps; to simulate UPI success, choose UPI ID in Checkout and enter `success@razorpay` (or `failure@razorpay` to simulate failure). See [Razorpay's test UPI instructions](https://razorpay.com/docs/payments/payments/test-upi-details/).

To receive actual donations, switch to Razorpay live API keys and ensure UPI is enabled for the merchant account. A test QR cannot collect real money.

Razorpay orders are stored as pending. The frontend cannot mark gateway donations paid: the server verifies the checkout signature and retrieves the payment from Razorpay, then marks the donation paid only after the payment is captured. Configure automatic payment capture in the Razorpay Dashboard; until capture, the donation remains pending. Configure a Razorpay webhook at `/api/razorpay/webhook` with the `payment.captured` event and set its webhook secret as `RAZORPAY_WEBHOOK_SECRET`. The webhook reconciles captured payments if the donor's browser closes before checkout verification completes.

PAN is optional. If collected, it is encrypted with AES-256-GCM before database storage; the admin API only returns the final four characters. Set a unique `DONOR_PAN_ENCRYPTION_KEY` containing 64 hex characters (32 random bytes) in the server environment, such as Vercel Project Settings → Environment Variables. Keep backups securely; PAN values cannot be decrypted without this key. Do not put this key in a `NEXT_PUBLIC_*` variable or commit it.

Manual donations use the `DonationMode` migration. Apply database migrations before deploying code that uses it (`npm run prisma:migrate`).

## 80G Donation Receipts

After a donation is marked `PAID`, an administrator can click **Issue 80G receipt** in the Donations table. This requires a donor name, email address, and PAN (collected on the donation form and stored encrypted). The action assigns a sequential receipt number such as `HEMT/80G/2026-27/0001`, generates a PDF receipt, and emails it to the donor as an attachment when SMTP is configured. The admin can download the PDF or resend the email at any time.

The receipt uses HEMT's certificate details by default: PAN `AACTH3522Q`, 12A URN `AACTH3522QE20221`, 80G URN `AACTH3522QF20221`, DIN `AACTH3522QF2022101`, and Form 10AC approval validity `From 03-08-2022 to AY 2025-2026`. Override these with the `HEMT_80G_*`, `HEMT_12A_*`, `HEMT_PAN`, `HEMT_LEGAL_NAME`, and `HEMT_ORG_ADDRESS` environment variables when approvals are renewed.

Run `npm run prisma:migrate` to add the receipt timestamp columns before using this feature. Outgoing receipt emails require real `SMTP_*` and `EMAIL_FROM` settings; the placeholder `smtp.example.org` configuration is treated as not configured.

## Media and Documents

Cloudinary credentials enable uploaded images and documents. Configure file size and MIME restrictions before production use.

## Verification

Run the following commands inside each app folder.

```bash
npm run lint
npm run build
```

For production, apply migrations in `backend` and run `npm run start` in both folders.

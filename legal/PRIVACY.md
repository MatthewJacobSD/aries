# Privacy Policy

**Last updated:** 2 December 2026

This Privacy Policy explains what personal data Aries collects, why, the legal basis for using it, who we share it with, how long we keep it, and the rights you have. It is written for the UK General Data Protection Regulation (UK GDPR), the Data Protection Act 2018, and the EU General Data Protection Regulation (EU GDPR).

## 1. Who we are

Aries is operated by **Matthew Jacob Sarkodie Darkwah** (Co-Founder, Developer Admin) and **Thee Nyunt** (Co-Founder, CEO), trading together as **"Aries"**. Aries is not yet registered as a company.

For privacy questions or to exercise your rights, contact **privacy@aries.example**.

### Our role

- **Controller.** We are the controller of the personal data we collect to run your account and the Service: your account details, sign-in and session data, security logs, and support messages.
- **Processor.** Agencies use Aries to keep records about their own creators, clients, and campaigns. For that workspace data, the agency is the controller and we process it on the agency's instructions. If you are a creator or client whose details an agency has entered into Aries, please contact that agency first; we will help them respond to you.

## 2. What we collect

| Category | Examples | Where it comes from |
| --- | --- | --- |
| Account data | Name, email address, hashed password, role, onboarding answers, preferences | You |
| Social sign-in data | Google or Facebook account ID, name, email address | Google or Facebook, if you choose social sign-in |
| Workspace data | Campaigns, briefs, tasks, client and creator records (names, handles, platforms, contact emails, revenue-share percentages), invoices, payouts, orders, uploaded files, activity history | You and other members of your workspace |
| Device data | Names, platforms, serial numbers, status, and last-seen times of devices registered to a workspace | Your workspace |
| Integration credentials | API keys, bot tokens, and usernames for connected services (for example Fanvue or Telegram) | You |
| Session and security data | IP address, browser and operating-system description, sign-in times, active-session list, rate-limit counters | Your browser and our servers |
| Server logs | IP address, request time, requested page or endpoint, response status | Our hosting providers |
| Support messages | Anything you write to us | You |

We do not knowingly collect special-category data (such as health, religion, or sexual orientation). Please do not enter it into Aries.

## 3. Why we use it and our lawful basis

| Purpose | Lawful basis |
| --- | --- |
| Creating and running your account and providing the Service | Performance of a contract (Article 6(1)(b)) |
| Signing you in, keeping sessions, showing and ending active sessions | Performance of a contract |
| Protecting the Service: rate limiting, preventing abuse, investigating security incidents, server logs | Legitimate interests (Article 6(1)(f)): keeping the Service and its users secure |
| Password reset and essential service emails | Performance of a contract |
| Processing workspace data on behalf of an agency | The agency's instructions (we act as processor) |
| Responding to support requests and privacy requests | Legitimate interests; legal obligation (Article 6(1)(c)) for rights requests |
| Complying with the law and defending legal claims | Legal obligation; legitimate interests |
| Any analytics or marketing cookies (none today) | Consent (Article 6(1)(a)), which you can withdraw at any time |

We do **not** sell personal data, use it for advertising, or make decisions about you based solely on automated processing that have legal or similarly significant effects.

## 4. Who we share it with

We use the following service providers ("processors") to run Aries. They may only use the data to provide their service to us.

| Provider | What they do | Data location |
| --- | --- | --- |
| Supabase | Main database | Frankfurt, Germany (EU) |
| Render | Application servers, session store, server logs | Frankfurt, Germany (EU); Render is a US company |
| Vercel | Website hosting and request routing | Global edge network; Vercel is a US company |
| Google Fonts | Delivers the fonts used by the website; receives your IP address and browser details | Global; Google is a US company |
| Email provider (when enabled) | Sends password reset and service emails | Depends on provider |

If you choose to sign in with **Google** or **Facebook**, or connect a third-party platform, that provider processes your data under its own privacy policy as an independent controller.

We may also share data if required by law, to protect the rights, safety, or property of Aries, our users, or others, or with a company that takes over the Service (in which case this policy will continue to apply).

## 5. International transfers

Our database and application servers are in the EU. Some providers above are based in, or may access data from, the United States or other countries outside the UK and EEA. Where that happens, we rely on adequacy decisions (including the EU–US Data Privacy Framework and its UK Extension, where the provider is certified) or on the European Commission's Standard Contractual Clauses with the UK Addendum, together with the provider's security measures.

## 6. How long we keep it

| Data | Retention |
| --- | --- |
| Account data | While your account is active. After you delete it, kept for a 30-day recovery window, then permanently erased, normally within a few hours |
| Session records | Until the sign-in expires (60 minutes), you sign out, or you end the session |
| Sign-in state for Google or Facebook | 10 minutes |
| Rate-limit counters | A few minutes |
| Password reset tokens | Until used or expired |
| Workspace data | While the workspace is in use, or until the agency deletes it |
| Server logs | For the limited period set by our hosting providers |
| Support and privacy correspondence | Up to 2 years after the matter is closed |

When you delete your account, it is deactivated immediately: it can no longer sign in, every session stops working, it no longer appears to workspace administrators, and we remove its password reset tokens, linked Google or Facebook sign-in records, and task assignments. Your account record (email address, name, hashed password, role, preferences, and onboarding answers) is kept for **30 days** so you can restore the account with the recovery link we email you. When the 30 days end, we permanently erase that record and your organisation memberships, normally within a few hours; this cannot be undone. If you owned an organisation, it stays with its remaining members, without an owner. Workspace records, uploaded files, integration records, and the activity log belong to the agency's workspace and are kept; the author and actor IDs in them no longer link to an account. See [Data deletion](https://aries-frontend-eight.vercel.app/data-deletion.html).

## 7. Your rights

Under UK and EU data protection law you have the right to:

- **access** the personal data we hold about you;
- **rectify** inaccurate data;
- **erase** your data;
- **restrict** how we use it;
- **data portability**: receive your data in a structured, machine-readable format;
- **object** to processing based on legitimate interests;
- **withdraw consent** at any time, where we rely on consent.

You can delete your account yourself in **Settings → Account actions**. For any other request, email **privacy@aries.example**. We will respond within **one month**, and may ask you to confirm your identity. There is normally no charge.

### Complaints

If you are unhappy with how we handle your data, please contact us first. You also have the right to complain to a supervisory authority:

- **UK:** the Information Commissioner's Office (ICO), [ico.org.uk](https://ico.org.uk), 0303 123 1113.
- **EU:** the data protection authority in the country where you live or work. A list is at [edpb.europa.eu](https://www.edpb.europa.eu/about-edpb/about-edpb/members_en).

## 8. Security

We use appropriate technical and organisational measures, including:

- passwords hashed with bcrypt;
- sign-in sessions held in HTTP-only, secure cookies that page scripts cannot read;
- encrypted connections (HTTPS) between your browser and our servers;
- role-based access control within each workspace;
- application-level encryption of stored integration credentials;
- rate limiting on sign-in and other sensitive actions.

No system is perfectly secure. If we become aware of a personal data breach that is likely to put you at risk, we will tell the relevant authority within 72 hours and tell you without undue delay where the law requires it. To report a security issue, email **security@aries.example**.

## 9. Children

Aries is a business tool and is **not intended for anyone under 18**. We do not knowingly collect personal data from children. If you believe a child has given us personal data, contact privacy@aries.example and we will delete it.

## 10. Cookies and browser storage

We use only strictly necessary cookies, plus browser storage for your cookie choice, theme, and unsaved onboarding progress. See our [Cookie Policy](COOKIES.md).

## 11. Changes to this policy

We will post any changes here with a new date. If a change is significant, we will tell you in the app or by email before it takes effect.

## 12. Contact

Privacy questions and requests: **privacy@aries.example**
General enquiries: **contact@aries.example**

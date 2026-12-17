// English text for every page and email customers and Runners see. The admin dashboard is not translated.
// Placeholders in braces, like {pct}, are filled in by the page.

import { en as applyPart } from "./parts/apply";
import { en as runnerPart } from "./parts/runner";
import { en as orderPart } from "./parts/order";
import { en as authPart } from "./parts/auth";
import { en as emailPart } from "./parts/email";

const en = {
  apply: applyPart,
  runner: runnerPart,
  order: orderPart,
  auth: authPart,
  email: emailPart,
  meta: {
    name: "English",
    description: "Wash and fold with free pickup and delivery in Las Vegas, Henderson, Summerlin, and North Las Vegas.",
  },
  common: {
    languageLabel: "Language",
    footerPlace: "Porch Pickup Laundry, Las Vegas NV",
    terms: "Terms",
    privacy: "Privacy",
    runnerAgreement: "Runner Agreement",
    liability: "Liability",
    badgeRunner: "RUNNER",
  },
  status: {
    pending: "Pending",
    pending_out_of_area: "Outside service area",
    waiting_for_runners: "Waiting for Runners",
    accepted: "Accepted",
    picked_up: "Picked up",
    washing: "Washing",
    out_for_delivery: "Out for delivery",
    delivered: "Delivered",
    completed: "Completed",
    canceled: "Canceled",
    no_show: "No show",
    needs_info: "Needs info",
    approved: "Approved",
    suspended: "Suspended",
    rejected: "Rejected",
    unpaid: "Unpaid",
    paid: "Paid",
    waived: "Waived",
    transferred: "Transferred",
    processing: "Processing",
    failed: "Failed",
  },
  dates: {
    windowAm: "AM (8am to 12pm)",
    windowPm: "PM (12pm to 8pm)",
  },
  rush: {
    todayBy8: "today by 8 PM",
    by8On: "by 8 PM on {date}",
    runnerLine: "RUSH: return {when}",
    morningOnly: "Rush is available for morning pickups.",
    cutoff: "Rush must be booked by 8 PM the evening before pickup.",
  },
  pitch: {
    label: "BECOME A RUNNER",
    headline: "Get paid to do laundry from home.",
    line: "Pick up laundry from your neighbors, wash and fold it with your own washer and dryer, and bring it back. You keep {pct}% of every order.",
    applyNow: "Apply now",
    smallLine: "Takes about 10 minutes. No cost to join.",
    statPay: "Your pay on a standard {bags}-bag order",
    statPct: "Of every order goes to you",
    statJoin: "To join. No fees and no quotas.",
    benefit1Title: "Work when you want.",
    benefit1Body: "No shifts and no minimum hours. Accept only the orders that fit your day.",
    benefit2Title: "Earn from home.",
    benefit2Body: "The washing and folding happen at your place, around your life.",
    benefit3Title: "Stay close to home.",
    benefit3Body: "You choose the neighborhoods you serve, so the drives are short.",
    benefit4Title: "Know your pay up front.",
    benefit4Body: "You see what an order pays before you accept it.",
    benefit5Title: "Paid straight to your bank.",
    benefit5Body: "Stripe sends your earnings after the order is delivered and paid.",
    benefit6Title: "Earn more on bigger orders.",
    benefit6Body: "Rush orders pay {rushPct}% more. Comforters and blankets pay extra.",
    step1: "Apply in about 10 minutes.",
    step2: "We review your application within 2 business days.",
    step3: "Start accepting orders near you.",
    need1: "A car and car insurance",
    need2: "A driver's license",
    need3: "A washer and dryer at home",
    need4: "A smartphone",
    detergent: "You use your own fragrance-free detergent and supplies.",
    runnerSignIn: "Runner sign in",
  },
  home: {
    alreadyRunner: "Already a Runner?",
    whyTitle: "Why Runners like it",
    howTitle: "How it works",
    howDetail: "Then for each order: accept it, pick up the bags from the customer's porch, wash and fold them at home, bring them back, and get paid.",
    needTitle: "What you need",
    payTitle: "How pay works",
    payKeep: "You keep {pct}% of each order, including rush fees and specialty items like comforters and dog beds.",
    payHow: "You are paid through Stripe. When an order is delivered and the customer has paid, your share is sent to your Stripe account, and Stripe pays it out to your bank.",
    customerLine: "Looking to book a pickup? Go to",
  },
};

export type Messages = typeof en;
export default en;

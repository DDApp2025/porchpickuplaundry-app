import "server-only";
import type { ActionResult } from "@/lib/action-result";
import { approveAction, rejectAction, requestInfoAction } from "@/app/admin/(dashboard)/applications/[id]/actions";
import { markInvoicePaidAction, sendReminderAction, waiveInvoiceAction } from "@/app/admin/(dashboard)/invoices/actions";
import {
  addNoteAction,
  assignRunnerAction,
  cancelOrderAction,
  overrideStatusAction,
  unassignRunnerAction,
} from "@/app/admin/(dashboard)/orders/[id]/actions";
import { generateReportAction, markPayoutPaidAction } from "@/app/admin/(dashboard)/payouts/actions";
import { updateRunnerStatusAction, updateRunnerZipsAction } from "@/app/admin/(dashboard)/runners/actions";
import { saveSettingsAction } from "@/app/admin/(dashboard)/settings/actions";

type AdminAction = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/**
 * Every admin form action, by the name its <ActionForm> posts to /admin/act.
 * Each action checks requireAdmin() itself.
 */
export const ADMIN_ACTIONS = {
  "application-approve": approveAction,
  "application-request-info": requestInfoAction,
  "application-reject": rejectAction,
  "order-status": overrideStatusAction,
  "order-cancel": cancelOrderAction,
  "order-assign": assignRunnerAction,
  "order-unassign": unassignRunnerAction,
  "order-note": addNoteAction,
  "invoice-paid": markInvoicePaidAction,
  "invoice-waive": waiveInvoiceAction,
  "invoice-reminder": sendReminderAction,
  "payout-generate": generateReportAction,
  "payout-paid": markPayoutPaidAction,
  "runner-status": updateRunnerStatusAction,
  "runner-zips": updateRunnerZipsAction,
  "settings-save": saveSettingsAction,
} satisfies Record<string, AdminAction>;

export type AdminActionName = keyof typeof ADMIN_ACTIONS;

export function isAdminActionName(name: string): name is AdminActionName {
  return Object.prototype.hasOwnProperty.call(ADMIN_ACTIONS, name);
}

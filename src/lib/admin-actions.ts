import "server-only";
import type { ActionResult } from "@/lib/action-result";
import { approveAction, rejectAction, reopenAction, requestInfoAction, sendLinkAction } from "@/app/admin/(dashboard)/applications/[id]/actions";
import { markInvoicePaidAction, sendReminderAction, waiveInvoiceAction } from "@/app/admin/(dashboard)/invoices/actions";
import {
  addNoteAction,
  resendDeliveredEmailAction,
  assignRunnerAction,
  cancelOrderAction,
  overrideStatusAction,
  unassignRunnerAction,
} from "@/app/admin/(dashboard)/orders/[id]/actions";
import { retryTipTransferAction, retryTransferAction } from "@/app/admin/(dashboard)/payouts/actions";
import { refreshRunnerStripeAction, updateRunnerStatusAction, updateRunnerTravelAction } from "@/app/admin/(dashboard)/concierges/actions";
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
  "application-send-link": sendLinkAction,
  "application-reopen": reopenAction,
  "order-status": overrideStatusAction,
  "order-cancel": cancelOrderAction,
  "order-assign": assignRunnerAction,
  "order-unassign": unassignRunnerAction,
  "order-note": addNoteAction,
  "order-resend-delivered": resendDeliveredEmailAction,
  "invoice-paid": markInvoicePaidAction,
  "invoice-waive": waiveInvoiceAction,
  "invoice-reminder": sendReminderAction,
  "transfer-retry": retryTransferAction,
  "tip-transfer-retry": retryTipTransferAction,
  "runner-status": updateRunnerStatusAction,
  "runner-travel": updateRunnerTravelAction,
  "runner-stripe-refresh": refreshRunnerStripeAction,
  "settings-save": saveSettingsAction,
} satisfies Record<string, AdminAction>;

export type AdminActionName = keyof typeof ADMIN_ACTIONS;

export function isAdminActionName(name: string): name is AdminActionName {
  return Object.prototype.hasOwnProperty.call(ADMIN_ACTIONS, name);
}

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      customers: {
        Row: {
          addresses: NonNullable<Json>;
          created_at: string;
          email: string | null;
          id: string;
          name: string;
          phone: string | null;
          profile_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          addresses?: NonNullable<Json>;
          created_at?: string;
          email?: string | null;
          id?: string;
          name: string;
          phone?: string | null;
          profile_id?: string | null;
          updated_at?: string;
        };
        Update: {
          addresses?: NonNullable<Json>;
          created_at?: string;
          email?: string | null;
          id?: string;
          name?: string;
          phone?: string | null;
          profile_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      email_log: {
        Row: {
          attempts: number;
          body_text: string | null;
          created_at: string;
          error: string | null;
          id: string;
          provider_id: string | null;
          related_order_id: string | null;
          related_runner_id: string | null;
          status: string;
          subject: string;
          template: string;
          to_email: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          body_text?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          provider_id?: string | null;
          related_order_id?: string | null;
          related_runner_id?: string | null;
          status: string;
          subject: string;
          template: string;
          to_email: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          body_text?: string | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          provider_id?: string | null;
          related_order_id?: string | null;
          related_runner_id?: string | null;
          status?: string;
          subject?: string;
          template?: string;
          to_email?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "email_log_related_order_id_fkey";
            columns: ["related_order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "email_log_related_runner_id_fkey";
            columns: ["related_runner_id"];
            isOneToOne: false;
            referencedRelation: "runners";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          amount_cents: number;
          bank_payment_failed_at: string | null;
          bank_payment_failure: string | null;
          bank_payment_pending_since: string | null;
          created_at: string;
          id: string;
          last_reminder_at: string | null;
          method: Database["public"]["Enums"]["invoice_method"] | null;
          order_id: string;
          paid_at: string | null;
          reference: string | null;
          status: Database["public"]["Enums"]["invoice_status"];
          stripe_charge_id: string | null;
          stripe_checkout_expires_at: string | null;
          stripe_checkout_session_id: string | null;
          stripe_checkout_url: string | null;
          stripe_payment_intent_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          bank_payment_failed_at?: string | null;
          bank_payment_failure?: string | null;
          bank_payment_pending_since?: string | null;
          created_at?: string;
          id?: string;
          last_reminder_at?: string | null;
          method?: Database["public"]["Enums"]["invoice_method"] | null;
          order_id: string;
          paid_at?: string | null;
          reference?: string | null;
          status?: Database["public"]["Enums"]["invoice_status"];
          stripe_charge_id?: string | null;
          stripe_checkout_expires_at?: string | null;
          stripe_checkout_session_id?: string | null;
          stripe_checkout_url?: string | null;
          stripe_payment_intent_id?: string | null;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          bank_payment_failed_at?: string | null;
          bank_payment_failure?: string | null;
          bank_payment_pending_since?: string | null;
          created_at?: string;
          id?: string;
          last_reminder_at?: string | null;
          method?: Database["public"]["Enums"]["invoice_method"] | null;
          order_id?: string;
          paid_at?: string | null;
          reference?: string | null;
          status?: Database["public"]["Enums"]["invoice_status"];
          stripe_charge_id?: string | null;
          stripe_checkout_expires_at?: string | null;
          stripe_checkout_session_id?: string | null;
          stripe_checkout_url?: string | null;
          stripe_payment_intent_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      login_links: {
        Row: {
          created_at: string;
          email: string;
          expires_at: string;
          id: string;
          purpose: string;
          redirect_to: string;
          token_hash: string;
          updated_at: string;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          expires_at: string;
          id?: string;
          purpose: string;
          redirect_to?: string;
          token_hash: string;
          updated_at?: string;
          used_at?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          expires_at?: string;
          id?: string;
          purpose?: string;
          redirect_to?: string;
          token_hash?: string;
          updated_at?: string;
          used_at?: string | null;
        };
        Relationships: [];
      };
      notice_throttle: {
        Row: {
          key: string;
          kind: string;
          sent_at: string;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          kind: string;
          sent_at?: string;
        };
        Update: {
          key?: string;
          kind?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      order_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          event_type: Database["public"]["Enums"]["order_event_type"];
          from_status: Database["public"]["Enums"]["order_status"] | null;
          id: string;
          note: string | null;
          order_id: string;
          to_status: Database["public"]["Enums"]["order_status"] | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          event_type: Database["public"]["Enums"]["order_event_type"];
          from_status?: Database["public"]["Enums"]["order_status"] | null;
          id?: string;
          note?: string | null;
          order_id: string;
          to_status?: Database["public"]["Enums"]["order_status"] | null;
          updated_at?: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          event_type?: Database["public"]["Enums"]["order_event_type"];
          from_status?: Database["public"]["Enums"]["order_status"] | null;
          id?: string;
          note?: string | null;
          order_id?: string;
          to_status?: Database["public"]["Enums"]["order_status"] | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "order_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_events_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      orders: {
        Row: {
          channel: string;
          accepted_at: string | null;
          actual_bags: number | null;
          canceled_at: string | null;
          canceled_reason: string | null;
          city: string;
          completed_at: string | null;
          created_at: string;
          customer_id: string | null;
          delivered_at: string | null;
          delivery_fee_cents: number;
          email: string | null;
          estimated_bags: number;
          extra_charge_last_attempt_at: string | null;
          extra_charge_retries: number;
          id: string;
          language: string;
          late_cancel_fee_cents: number;
          name: string;
          order_details: string | null;
          payment_reminder_sent_at: string | null;
          pending_since: string | null;
          per_bag_cents: number;
          phone: string;
          picked_up_at: string | null;
          pickup_date: string;
          platform_fee_cents: number;
          platform_fee_pct: number | null;
          runner_id: string | null;
          runner_payout_cents: number;
          rush: boolean;
          rush_fee_cents: number;
          rush_late_alert_at: string | null;
          rush_pct: number | null;
          source: string;
          specialty_cents: number;
          specialty_items: NonNullable<Json>;
          state: string;
          status: Database["public"]["Enums"]["order_status"];
          street: string;
          stripe_customer_id: string | null;
          stripe_payment_method_id: string | null;
          total_cents: number;
          transfer_lock_at: string | null;
          unaccepted_alert_at: string | null;
          updated_at: string;
          window: Database["public"]["Enums"]["pickup_window"];
          zip: string;
        };
        ComputedFields: never;
        Insert: {
          channel?: string;
          accepted_at?: string | null;
          actual_bags?: number | null;
          canceled_at?: string | null;
          canceled_reason?: string | null;
          city: string;
          completed_at?: string | null;
          created_at?: string;
          customer_id?: string | null;
          delivered_at?: string | null;
          delivery_fee_cents?: number;
          email?: string | null;
          estimated_bags: number;
          extra_charge_last_attempt_at?: string | null;
          extra_charge_retries?: number;
          id?: string;
          language?: string;
          late_cancel_fee_cents?: number;
          name: string;
          order_details?: string | null;
          payment_reminder_sent_at?: string | null;
          pending_since?: string | null;
          per_bag_cents?: number;
          phone: string;
          picked_up_at?: string | null;
          pickup_date: string;
          platform_fee_cents?: number;
          platform_fee_pct?: number | null;
          runner_id?: string | null;
          runner_payout_cents?: number;
          rush?: boolean;
          rush_fee_cents?: number;
          rush_late_alert_at?: string | null;
          rush_pct?: number | null;
          source?: string;
          specialty_cents?: number;
          specialty_items?: NonNullable<Json>;
          state?: string;
          status?: Database["public"]["Enums"]["order_status"];
          street: string;
          stripe_customer_id?: string | null;
          stripe_payment_method_id?: string | null;
          total_cents?: number;
          transfer_lock_at?: string | null;
          unaccepted_alert_at?: string | null;
          updated_at?: string;
          window: Database["public"]["Enums"]["pickup_window"];
          zip: string;
        };
        Update: {
          channel?: string;
          accepted_at?: string | null;
          actual_bags?: number | null;
          canceled_at?: string | null;
          canceled_reason?: string | null;
          city?: string;
          completed_at?: string | null;
          created_at?: string;
          customer_id?: string | null;
          delivered_at?: string | null;
          delivery_fee_cents?: number;
          email?: string | null;
          estimated_bags?: number;
          extra_charge_last_attempt_at?: string | null;
          extra_charge_retries?: number;
          id?: string;
          language?: string;
          late_cancel_fee_cents?: number;
          name?: string;
          order_details?: string | null;
          payment_reminder_sent_at?: string | null;
          pending_since?: string | null;
          per_bag_cents?: number;
          phone?: string;
          picked_up_at?: string | null;
          pickup_date?: string;
          platform_fee_cents?: number;
          platform_fee_pct?: number | null;
          runner_id?: string | null;
          runner_payout_cents?: number;
          rush?: boolean;
          rush_fee_cents?: number;
          rush_late_alert_at?: string | null;
          rush_pct?: number | null;
          source?: string;
          specialty_cents?: number;
          specialty_items?: NonNullable<Json>;
          state?: string;
          status?: Database["public"]["Enums"]["order_status"];
          street?: string;
          stripe_customer_id?: string | null;
          stripe_payment_method_id?: string | null;
          total_cents?: number;
          transfer_lock_at?: string | null;
          unaccepted_alert_at?: string | null;
          updated_at?: string;
          window?: Database["public"]["Enums"]["pickup_window"];
          zip?: string;
        };
        Relationships: [
          {
            foreignKeyName: "orders_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "orders_runner_id_fkey";
            columns: ["runner_id"];
            isOneToOne: false;
            referencedRelation: "runners";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: {
          amount_cents: number;
          card_brand: string | null;
          card_last4: string | null;
          created_at: string;
          failure_message: string | null;
          id: string;
          kind: string;
          order_id: string;
          paid_at: string | null;
          receipt_emailed_at: string | null;
          receipt_url: string | null;
          refunded_cents: number;
          status: string;
          stripe_charge_id: string | null;
          stripe_checkout_session_id: string | null;
          stripe_payment_intent_id: string | null;
          stripe_refunded_cents: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          card_brand?: string | null;
          card_last4?: string | null;
          created_at?: string;
          failure_message?: string | null;
          id?: string;
          kind: string;
          order_id: string;
          paid_at?: string | null;
          receipt_emailed_at?: string | null;
          receipt_url?: string | null;
          refunded_cents?: number;
          status?: string;
          stripe_charge_id?: string | null;
          stripe_checkout_session_id?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_refunded_cents?: number;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          card_brand?: string | null;
          card_last4?: string | null;
          created_at?: string;
          failure_message?: string | null;
          id?: string;
          kind?: string;
          order_id?: string;
          paid_at?: string | null;
          receipt_emailed_at?: string | null;
          receipt_url?: string | null;
          refunded_cents?: number;
          status?: string;
          stripe_charge_id?: string | null;
          stripe_checkout_session_id?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_refunded_cents?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          role: Database["public"]["Enums"]["user_role"];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          id: string;
          role?: Database["public"]["Enums"]["user_role"];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          role?: Database["public"]["Enums"]["user_role"];
          updated_at?: string;
        };
        Relationships: [];
      };
      runner_documents: {
        Row: {
          created_at: string;
          id: string;
          mime_type: string | null;
          original_filename: string | null;
          runner_id: string;
          storage_path: string;
          type: Database["public"]["Enums"]["runner_document_type"];
          updated_at: string;
          uploaded_at: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          mime_type?: string | null;
          original_filename?: string | null;
          runner_id: string;
          storage_path: string;
          type: Database["public"]["Enums"]["runner_document_type"];
          updated_at?: string;
          uploaded_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          mime_type?: string | null;
          original_filename?: string | null;
          runner_id?: string;
          storage_path?: string;
          type?: Database["public"]["Enums"]["runner_document_type"];
          updated_at?: string;
          uploaded_at?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "runner_documents_runner_id_fkey";
            columns: ["runner_id"];
            isOneToOne: false;
            referencedRelation: "runners";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "runner_documents_verified_by_fkey";
            columns: ["verified_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      runner_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          event_type: string;
          from_status: Database["public"]["Enums"]["runner_status"] | null;
          id: string;
          note: string | null;
          runner_id: string;
          to_status: Database["public"]["Enums"]["runner_status"] | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          event_type: string;
          from_status?: Database["public"]["Enums"]["runner_status"] | null;
          id?: string;
          note?: string | null;
          runner_id: string;
          to_status?: Database["public"]["Enums"]["runner_status"] | null;
          updated_at?: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          event_type?: string;
          from_status?: Database["public"]["Enums"]["runner_status"] | null;
          id?: string;
          note?: string | null;
          runner_id?: string;
          to_status?: Database["public"]["Enums"]["runner_status"] | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "runner_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "runner_events_runner_id_fkey";
            columns: ["runner_id"];
            isOneToOne: false;
            referencedRelation: "runners";
            referencedColumns: ["id"];
          },
        ];
      };
      runners: {
        Row: {
          channel: string;
          agreements: NonNullable<Json>;
          approved_at: string | null;
          approved_by: string | null;
          bank_reminder_at: string | null;
          bank_reminders_sent: number;
          created_at: string;
          drivers_license: NonNullable<Json>;
          dryer: NonNullable<Json>;
          email: string;
          get_ready_seen_at: string | null;
          home_address: NonNullable<Json>;
          id: string;
          insurance: NonNullable<Json>;
          language: string;
          name: string;
          phone: string;
          profile_id: string | null;
          reference: NonNullable<Json>;
          rejected_reason: string | null;
          service_zips: string[];
          status: Database["public"]["Enums"]["runner_status"];
          stripe_account_id: string | null;
          stripe_details_submitted: boolean;
          stripe_payouts_enabled: boolean;
          stripe_ready: boolean | null;
          stripe_requirements: NonNullable<Json>;
          stripe_transfers_active: boolean;
          stripe_updated_at: string | null;
          travel_miles: number;
          updated_at: string;
          vehicle: NonNullable<Json>;
          washer: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          channel?: string;
          agreements?: NonNullable<Json>;
          approved_at?: string | null;
          approved_by?: string | null;
          bank_reminder_at?: string | null;
          bank_reminders_sent?: number;
          created_at?: string;
          drivers_license?: NonNullable<Json>;
          dryer?: NonNullable<Json>;
          email: string;
          get_ready_seen_at?: string | null;
          home_address?: NonNullable<Json>;
          id?: string;
          insurance?: NonNullable<Json>;
          language?: string;
          name: string;
          phone: string;
          profile_id?: string | null;
          reference?: NonNullable<Json>;
          rejected_reason?: string | null;
          service_zips?: string[];
          status?: Database["public"]["Enums"]["runner_status"];
          stripe_account_id?: string | null;
          stripe_details_submitted?: boolean;
          stripe_payouts_enabled?: boolean;
          stripe_ready?: never;
          stripe_requirements?: NonNullable<Json>;
          stripe_transfers_active?: boolean;
          stripe_updated_at?: string | null;
          travel_miles?: number;
          updated_at?: string;
          vehicle?: NonNullable<Json>;
          washer?: NonNullable<Json>;
        };
        Update: {
          channel?: string;
          agreements?: NonNullable<Json>;
          approved_at?: string | null;
          approved_by?: string | null;
          bank_reminder_at?: string | null;
          bank_reminders_sent?: number;
          created_at?: string;
          drivers_license?: NonNullable<Json>;
          dryer?: NonNullable<Json>;
          email?: string;
          get_ready_seen_at?: string | null;
          home_address?: NonNullable<Json>;
          id?: string;
          insurance?: NonNullable<Json>;
          language?: string;
          name?: string;
          phone?: string;
          profile_id?: string | null;
          reference?: NonNullable<Json>;
          rejected_reason?: string | null;
          service_zips?: string[];
          status?: Database["public"]["Enums"]["runner_status"];
          stripe_account_id?: string | null;
          stripe_details_submitted?: boolean;
          stripe_payouts_enabled?: boolean;
          stripe_ready?: never;
          stripe_requirements?: NonNullable<Json>;
          stripe_transfers_active?: boolean;
          stripe_updated_at?: string | null;
          travel_miles?: number;
          updated_at?: string;
          vehicle?: NonNullable<Json>;
          washer?: NonNullable<Json>;
        };
        Relationships: [
          {
            foreignKeyName: "runners_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "runners_profile_id_fkey";
            columns: ["profile_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      settings: {
        Row: {
          created_at: string;
          key: string;
          updated_at: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          key: string;
          updated_at?: string;
          value: NonNullable<Json>;
        };
        Update: {
          created_at?: string;
          key?: string;
          updated_at?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      tips: {
        Row: {
          amount_cents: number;
          attempts: number;
          card_brand: string | null;
          card_last4: string | null;
          created_at: string;
          failure_message: string | null;
          id: string;
          method: string;
          order_id: string;
          paid_at: string | null;
          receipt_email_failures: number;
          receipt_emailed_at: string | null;
          receipt_url: string | null;
          refund_flagged_at: string | null;
          refunded_at: string | null;
          refunded_cents: number;
          reversed_cents: number;
          runner_email_failures: number;
          runner_emailed_at: string | null;
          runner_id: string | null;
          status: string;
          stripe_charge_id: string | null;
          stripe_checkout_session_id: string | null;
          stripe_payment_intent_id: string | null;
          stripe_payment_method_id: string | null;
          stripe_transfer_id: string | null;
          transfer_attempts: number;
          transfer_failure: string | null;
          transfer_status: string;
          transferred_at: string | null;
          transferred_cents: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          attempts?: number;
          card_brand?: string | null;
          card_last4?: string | null;
          created_at?: string;
          failure_message?: string | null;
          id?: string;
          method: string;
          order_id: string;
          paid_at?: string | null;
          receipt_email_failures?: number;
          receipt_emailed_at?: string | null;
          receipt_url?: string | null;
          refund_flagged_at?: string | null;
          refunded_at?: string | null;
          refunded_cents?: number;
          reversed_cents?: number;
          runner_email_failures?: number;
          runner_emailed_at?: string | null;
          runner_id?: string | null;
          status?: string;
          stripe_charge_id?: string | null;
          stripe_checkout_session_id?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_payment_method_id?: string | null;
          stripe_transfer_id?: string | null;
          transfer_attempts?: number;
          transfer_failure?: string | null;
          transfer_status?: string;
          transferred_at?: string | null;
          transferred_cents?: number;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          attempts?: number;
          card_brand?: string | null;
          card_last4?: string | null;
          created_at?: string;
          failure_message?: string | null;
          id?: string;
          method?: string;
          order_id?: string;
          paid_at?: string | null;
          receipt_email_failures?: number;
          receipt_emailed_at?: string | null;
          receipt_url?: string | null;
          refund_flagged_at?: string | null;
          refunded_at?: string | null;
          refunded_cents?: number;
          reversed_cents?: number;
          runner_email_failures?: number;
          runner_emailed_at?: string | null;
          runner_id?: string | null;
          status?: string;
          stripe_charge_id?: string | null;
          stripe_checkout_session_id?: string | null;
          stripe_payment_intent_id?: string | null;
          stripe_payment_method_id?: string | null;
          stripe_transfer_id?: string | null;
          transfer_attempts?: number;
          transfer_failure?: string | null;
          transfer_status?: string;
          transferred_at?: string | null;
          transferred_cents?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tips_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tips_runner_id_fkey";
            columns: ["runner_id"];
            isOneToOne: false;
            referencedRelation: "runners";
            referencedColumns: ["id"];
          },
        ];
      };
      transfers: {
        Row: {
          amount_cents: number;
          attempts: number;
          created_at: string;
          failure_reason: string | null;
          id: string;
          order_id: string;
          part: number;
          reversed_cents: number;
          runner_id: string;
          source_charge_id: string | null;
          status: Database["public"]["Enums"]["transfer_status"];
          stripe_account_id: string | null;
          stripe_transfer_id: string | null;
          transferred_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          amount_cents: number;
          attempts?: number;
          created_at?: string;
          failure_reason?: string | null;
          id?: string;
          order_id: string;
          part?: number;
          reversed_cents?: number;
          runner_id: string;
          source_charge_id?: string | null;
          status?: Database["public"]["Enums"]["transfer_status"];
          stripe_account_id?: string | null;
          stripe_transfer_id?: string | null;
          transferred_at?: string | null;
          updated_at?: string;
        };
        Update: {
          amount_cents?: number;
          attempts?: number;
          created_at?: string;
          failure_reason?: string | null;
          id?: string;
          order_id?: string;
          part?: number;
          reversed_cents?: number;
          runner_id?: string;
          source_charge_id?: string | null;
          status?: Database["public"]["Enums"]["transfer_status"];
          stripe_account_id?: string | null;
          stripe_transfer_id?: string | null;
          transferred_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transfers_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transfers_runner_id_fkey";
            columns: ["runner_id"];
            isOneToOne: false;
            referencedRelation: "runners";
            referencedColumns: ["id"];
          },
        ];
      };
      waitlist: {
        Row: {
          channel: string;
          created_at: string;
          email: string;
          id: string;
          language: string;
          name: string | null;
          notified_at: string | null;
          source: string;
          updated_at: string;
          zip: string;
        };
        ComputedFields: never;
        Insert: {
          channel?: string;
          created_at?: string;
          email: string;
          id?: string;
          language?: string;
          name?: string | null;
          notified_at?: string | null;
          source?: string;
          updated_at?: string;
          zip: string;
        };
        Update: {
          channel?: string;
          created_at?: string;
          email?: string;
          id?: string;
          language?: string;
          name?: string | null;
          notified_at?: string | null;
          source?: string;
          updated_at?: string;
          zip?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      claim_order: {
        Args: { p_order_id: string };
        Returns: {
          channel: string;
          accepted_at: string | null;
          actual_bags: number | null;
          canceled_at: string | null;
          canceled_reason: string | null;
          city: string;
          completed_at: string | null;
          created_at: string;
          customer_id: string | null;
          delivered_at: string | null;
          delivery_fee_cents: number;
          email: string | null;
          estimated_bags: number;
          extra_charge_last_attempt_at: string | null;
          extra_charge_retries: number;
          id: string;
          language: string;
          late_cancel_fee_cents: number;
          name: string;
          order_details: string | null;
          payment_reminder_sent_at: string | null;
          pending_since: string | null;
          per_bag_cents: number;
          phone: string;
          picked_up_at: string | null;
          pickup_date: string;
          platform_fee_cents: number;
          platform_fee_pct: number | null;
          runner_id: string | null;
          runner_payout_cents: number;
          rush: boolean;
          rush_fee_cents: number;
          rush_late_alert_at: string | null;
          rush_pct: number | null;
          source: string;
          specialty_cents: number;
          specialty_items: NonNullable<Json>;
          state: string;
          status: Database["public"]["Enums"]["order_status"];
          street: string;
          stripe_customer_id: string | null;
          stripe_payment_method_id: string | null;
          total_cents: number;
          transfer_lock_at: string | null;
          unaccepted_alert_at: string | null;
          updated_at: string;
          window: Database["public"]["Enums"]["pickup_window"];
          zip: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "orders";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      current_approved_runner_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      current_customer_ids: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      current_runner_id: { Args: Record<PropertyKey, never>; Returns: string };
      current_runner_zips: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
    };
    Enums: {
      invoice_method: "stripe" | "other";
      invoice_status: "unpaid" | "paid" | "waived";
      order_event_type:
        "status_change" | "note" | "issue_reported" | "bag_count_adjusted";
      order_status:
        | "awaiting_payment"
        | "pending"
        | "pending_out_of_area"
        | "waiting_for_runners"
        | "accepted"
        | "picked_up"
        | "washing"
        | "out_for_delivery"
        | "delivered"
        | "completed"
        | "canceled"
        | "no_show";
      pickup_window: "am" | "pm";
      runner_document_type:
        | "drivers_license"
        | "vehicle_reg"
        | "insurance_card"
        | "equipment_photo";
      runner_status:
        "pending" | "needs_info" | "approved" | "suspended" | "rejected";
      transfer_status: "pending" | "processing" | "transferred" | "failed";
      user_role: "customer" | "runner" | "admin";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      invoice_method: ["stripe", "other"],
      invoice_status: ["unpaid", "paid", "waived"],
      order_event_type: [
        "status_change",
        "note",
        "issue_reported",
        "bag_count_adjusted",
      ],
      order_status: [
        "awaiting_payment",
        "pending",
        "pending_out_of_area",
        "waiting_for_runners",
        "accepted",
        "picked_up",
        "washing",
        "out_for_delivery",
        "delivered",
        "completed",
        "canceled",
        "no_show",
      ],
      pickup_window: ["am", "pm"],
      runner_document_type: [
        "drivers_license",
        "vehicle_reg",
        "insurance_card",
        "equipment_photo",
      ],
      runner_status: [
        "pending",
        "needs_info",
        "approved",
        "suspended",
        "rejected",
      ],
      transfer_status: ["pending", "processing", "transferred", "failed"],
      user_role: ["customer", "runner", "admin"],
    },
  },
} as const;

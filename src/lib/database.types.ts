// Types for the database tables in supabase/migrations.
// Keep in sync with the migrations. (You can also generate this file with
// `npx supabase gen types typescript --project-id <id>`.)

export type ClientStatus =
  | "not_emailed"
  | "email_sent"
  | "replied"
  | "in_talks"
  | "won"
  | "lost";

export type InvoiceStatus = "unpaid" | "paid";

export type TeamMember = {
  id: string;
  full_name: string;
  email: string;
  created_at: string;
};

export type Client = {
  id: string;
  name: string;
  contact_person: string | null;
  email: string | null;
  phone: string | null;
  status: ClientStatus;
  owner_id: string | null;
  emailed_on: string | null; // YYYY-MM-DD
  replied_on: string | null;
  follow_up_on: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Activity = {
  id: string;
  client_id: string;
  author_id: string | null;
  occurred_on: string;
  note: string;
  created_at: string;
};

export type Invoice = {
  id: string;
  client_id: string;
  invoice_number: string;
  invoice_date: string;
  amount_inr: number;
  status: InvoiceStatus;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
};

type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

type ClientInsert = Optional<
  Client,
  | "id"
  | "contact_person"
  | "email"
  | "phone"
  | "status"
  | "owner_id"
  | "emailed_on"
  | "replied_on"
  | "follow_up_on"
  | "created_by"
  | "created_at"
  | "updated_at"
>;

type ActivityInsert = Optional<Activity, "id" | "author_id" | "occurred_on" | "created_at">;

type InvoiceInsert = Optional<
  Invoice,
  "id" | "status" | "file_path" | "file_name" | "file_size" | "uploaded_by" | "created_at" | "updated_at"
>;

export type Database = {
  public: {
    Tables: {
      team_members: {
        Row: TeamMember;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      clients: {
        Row: Client;
        Insert: ClientInsert;
        Update: Partial<ClientInsert>;
        Relationships: [];
      };
      activities: {
        Row: Activity;
        Insert: ActivityInsert;
        Update: Partial<ActivityInsert>;
        Relationships: [];
      };
      invoices: {
        Row: Invoice;
        Insert: InvoiceInsert;
        Update: Partial<InvoiceInsert>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      mark_emailed: { Args: { p_client_id: string }; Returns: Client };
      mark_replied: { Args: { p_client_id: string }; Returns: Client };
      is_team_member: { Args: Record<string, never>; Returns: boolean };
      today_ist: { Args: Record<string, never>; Returns: string };
    };
    Enums: {
      client_status: ClientStatus;
      invoice_status: InvoiceStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};

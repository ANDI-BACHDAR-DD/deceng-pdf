/** The shape of the views in supabase/migrations/0003_deceng_data_api.sql. */
type Table<Row, Insert, Update> = { Row: Row; Insert: Insert; Update: Update; Relationships: [] };

export type ToolName =
  | "SCAN_TO_PDF"
  | "IMAGES_TO_PDF"
  | "EXCEL_TO_PDF"
  | "PDF_TO_IMAGES"
  | "COMPRESS_PDF"
  | "ORGANIZE_PDF"
  | "SIGN_WATERMARK_PDF"
  | "CLEAN_METADATA"
  | "PROTECT_PDF";

export type Profile = { id: string; email: string | null; full_name: string | null; created_at: string };
export type Signature = { id: string; user_id: string; label: string; data_url: string; created_at: string };
export type Watermark = { id: string; user_id: string; label: string; watermark_text: string; opacity: number; color_hex: string; created_at: string };
export type ProcessingLog = { id: string; user_id: string; tool_name: ToolName; file_count: number; original_bytes: number; output_bytes: number; created_at: string };
export type Totals = { signatures: number; watermarks: number; files: number; saved_bytes: number };

export type Database = {
  public: {
    Tables: {
      deceng_profiles: Table<Profile, Pick<Profile, "id"> & Partial<Pick<Profile, "email" | "full_name">>, Partial<Pick<Profile, "full_name">>>;
      deceng_signatures: Table<Signature, Pick<Signature, "label" | "data_url">, Partial<Pick<Signature, "label">>>;
      deceng_watermarks: Table<
        Watermark,
        Pick<Watermark, "label" | "watermark_text"> & Partial<Pick<Watermark, "opacity" | "color_hex">>,
        Partial<Pick<Watermark, "label" | "watermark_text" | "opacity" | "color_hex">>
      >;
      deceng_logs: Table<ProcessingLog, Pick<ProcessingLog, "tool_name" | "file_count" | "original_bytes" | "output_bytes">, Record<string, never>>;
    };
    Views: { deceng_totals: { Row: Totals; Relationships: [] } };
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

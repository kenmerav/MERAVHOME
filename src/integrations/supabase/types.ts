export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      studio_sample_requests: {
        Row: {
          id: string
          project_id: string | null
          room_name: string
          source_key: string
          product_name: string
          product_sku: string
          finish: string
          vendor: string
          variant_size: string
          product_url: string
          sample_sku: string | null
          status: string
          order_number: string | null
          tracking_url: string | null
          location: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          project_id: string | null
          room_name: string
          source_key: string
          product_name: string
          product_sku: string
          finish: string
          vendor: string
          variant_size?: string
          product_url: string
          sample_sku?: string | null
          status?: string
          order_number?: string | null
          tracking_url?: string | null
          location?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          project_id?: string | null
          room_name?: string
          source_key?: string
          product_name?: string
          product_sku?: string
          finish?: string
          vendor?: string
          variant_size?: string
          product_url?: string
          sample_sku?: string | null
          status?: string
          order_number?: string | null
          tracking_url?: string | null
          location?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "studio_sample_requests_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_time_entries: {
        Row: {
          created_at: string
          hourly_rate: number
          hours: number
          id: string
          paid: boolean
          paid_on: string | null
          paid_through: string | null
          task_project: string
          updated_at: string
          user_id: string
          work_date: string
        }
        Insert: {
          created_at?: string
          hourly_rate?: number
          hours: number
          id?: string
          paid?: boolean
          paid_on?: string | null
          paid_through?: string | null
          task_project: string
          updated_at?: string
          user_id: string
          work_date: string
        }
        Update: {
          created_at?: string
          hourly_rate?: number
          hours?: number
          id?: string
          paid?: boolean
          paid_on?: string | null
          paid_through?: string | null
          task_project?: string
          updated_at?: string
          user_id?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_time_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_invoice_adjustments: {
        Row: {
          adjustment_type: string
          amount: number
          created_at: string
          created_by: string | null
          id: string
          invoice_id: string
          label: string
          notes: string | null
          project_id: string | null
          settled_at: string | null
          sort_order: number
          status: string
          updated_at: string
        }
        Insert: {
          adjustment_type: string
          amount: number
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id: string
          label: string
          notes?: string | null
          project_id?: string | null
          settled_at?: string | null
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Update: {
          adjustment_type?: string
          amount?: number
          created_at?: string
          created_by?: string | null
          id?: string
          invoice_id?: string
          label?: string
          notes?: string | null
          project_id?: string | null
          settled_at?: string | null
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_invoice_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_invoice_adjustments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "financial_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_invoice_adjustments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_invoice_payments: {
        Row: {
          amount: number
          created_at: string
          due_date: string | null
          id: string
          invoice_id: string
          label: string
          notes: string | null
          paid_at: string | null
          project_id: string
          sort_order: number
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          stripe_payment_link_id: string | null
          updated_at: string
        }
        Insert: {
          amount?: number
          created_at?: string
          due_date?: string | null
          id?: string
          invoice_id: string
          label: string
          notes?: string | null
          paid_at?: string | null
          project_id: string
          sort_order?: number
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_payment_link_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          due_date?: string | null
          id?: string
          invoice_id?: string
          label?: string
          notes?: string | null
          paid_at?: string | null
          project_id?: string
          sort_order?: number
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          stripe_payment_link_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_invoice_payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "financial_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_invoice_payments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_invoices: {
        Row: {
          balance_due: number | null
          client_visible: boolean
          client_name: string | null
          created_at: string
          file_name: string | null
          id: string
          invoice_date: string | null
          paid_amount: number | null
          pdf_data_url: string | null
          project_id: string
          provider_name: string | null
          raw_text: string | null
          total_amount: number | null
          updated_at: string
        }
        Insert: {
          balance_due?: number | null
          client_visible?: boolean
          client_name?: string | null
          created_at?: string
          file_name?: string | null
          id?: string
          invoice_date?: string | null
          paid_amount?: number | null
          pdf_data_url?: string | null
          project_id: string
          provider_name?: string | null
          raw_text?: string | null
          total_amount?: number | null
          updated_at?: string
        }
        Update: {
          balance_due?: number | null
          client_visible?: boolean
          client_name?: string | null
          created_at?: string
          file_name?: string | null
          id?: string
          invoice_date?: string | null
          paid_amount?: number | null
          pdf_data_url?: string | null
          project_id?: string
          provider_name?: string | null
          raw_text?: string | null
          total_amount?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_invoices_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      procurement_item_availability: {
        Row: {
          material_item_id: string
          out_of_stock: boolean
          notes: string | null
          quoted_line_total: number | null
          quoted_line_pricing: Json | null
        }
        Insert: {
          material_item_id: string
          out_of_stock?: boolean
          notes?: string | null
          quoted_line_total?: number | null
          quoted_line_pricing?: Json | null
        }
        Update: {
          material_item_id?: string
          out_of_stock?: boolean
          notes?: string | null
          quoted_line_total?: number | null
          quoted_line_pricing?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "procurement_item_availability_material_item_id_fkey"
            columns: ["material_item_id"]
            isOneToOne: true
            referencedRelation: "material_items"
            referencedColumns: ["id"]
          },
        ]
      }
      project_procurement_estimates: {
        Row: {
          id: string
          project_id: string
          name: string
          snapshot: Json
          revision: number
          updated_at: string
        }
        Insert: {
          project_id: string
          name: string
          snapshot: Json
        }
        Update: {
          name?: string
          snapshot?: Json
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_procurement_estimates_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_invoice_fees: {
        Row: {
          id: string
          project_id: string
          name: string
          our_cost: number
          client_price: number
          taxable: boolean
          active: boolean
          created_at: string
          revision: number
        }
        Insert: {
          id?: string
          project_id: string
          name: string
          our_cost: number
          client_price: number
          taxable?: boolean
          active?: boolean
          created_at?: string
          revision?: number
        }
        Update: {
          name?: string
          our_cost?: number
          client_price?: number
          taxable?: boolean
          active?: boolean
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "project_invoice_fees_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_cost_classifications: {
        Row: { report_year: number; cost_id: string; bucket: string; source: string; details: Json; created_at: string; updated_at: string }
        Insert: { report_year: number; cost_id: string; bucket: string; source: string; details?: Json; created_at?: string; updated_at?: string }
        Update: { bucket?: string; source?: string; details?: Json; updated_at?: string }
        Relationships: []
      }
      financial_reporting_entries: {
        Row: { report_year: number; entry_key: string; entry_type: string; project_id: string | null; report_group: string | null; amount: number | null; source: string; details: Json; created_at: string; updated_at: string }
        Insert: { report_year: number; entry_key: string; entry_type: string; project_id?: string | null; report_group?: string | null; amount?: number | null; source: string; details?: Json; created_at?: string; updated_at?: string }
        Update: { entry_type?: string; project_id?: string | null; report_group?: string | null; amount?: number | null; source?: string; details?: Json; updated_at?: string }
        Relationships: [{ foreignKeyName: "financial_reporting_entries_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "projects"; referencedColumns: ["id"] }]
      }
      project_profitability: {
        Row: { project_id: string; invoice_reviews: Json; direct_costs: Json; costs_reviewed_through: string | null; revision: number; updated_at: string }
        Insert: { project_id: string; invoice_reviews?: Json; direct_costs?: Json; costs_reviewed_through?: string | null; revision?: number; updated_at?: string }
        Update: { invoice_reviews?: Json; direct_costs?: Json; costs_reviewed_through?: string | null; revision?: number; updated_at?: string }
        Relationships: [{ foreignKeyName: "project_profitability_project_id_fkey"; columns: ["project_id"]; isOneToOne: true; referencedRelation: "projects"; referencedColumns: ["id"] }]
      }
      product_invoice_internal_costs: {
        Row: {
          invoice_id: string
          shipping_cost: number | null
          fee_costs: Json
          revision: number
        }
        Insert: {
          invoice_id: string
          shipping_cost?: number | null
          fee_costs?: Json
          revision?: number
        }
        Update: {
          invoice_id?: string
          shipping_cost?: number | null
          fee_costs?: Json
          revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_invoice_internal_costs_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: true
            referencedRelation: "financial_invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      material_items: {
        Row: {
          cad_label: string | null
          category: string | null
          client_product_name: string | null
          color: string | null
          created_at: string
          finish_check_confidence: number | null
          finish_check_image_finish: string | null
          finish_check_image_url: string | null
          finish_check_product_finish: string | null
          finish_check_reason: string | null
          finish_check_status: string
          finish_checked_at: string | null
          id: string
          image_url: string | null
          is_required: boolean
          installed: boolean
          item_label: string
          not_needed: boolean
          notes: string | null
          ordered: boolean
          ordered_by: string | null
          procurement_notes: string | null
          received: boolean
          product_id: string | null
          product_url: string | null
          project_id: string
          quantity: number | null
          quantity_tbd: boolean
          quantity_unit: "count" | "square_feet"
          selection_quantity_unit: string | null
          waste_percent: number
          room_id: string
          scrape_error: string | null
          scrape_status: string
          sort_order: number
          source_board_element_id: string | null
          source_board_id: string | null
          source_board_page_id: string | null
          updated_at: string
        }
        Insert: {
          cad_label?: string | null
          category?: string | null
          client_product_name?: string | null
          color?: string | null
          created_at?: string
          finish_check_confidence?: number | null
          finish_check_image_finish?: string | null
          finish_check_image_url?: string | null
          finish_check_product_finish?: string | null
          finish_check_reason?: string | null
          finish_check_status?: string
          finish_checked_at?: string | null
          id?: string
          image_url?: string | null
          is_required?: boolean
          installed?: boolean
          item_label: string
          not_needed?: boolean
          notes?: string | null
          ordered?: boolean
          ordered_by?: string | null
          procurement_notes?: string | null
          received?: boolean
          product_id?: string | null
          product_url?: string | null
          project_id: string
          quantity?: number | null
          quantity_tbd?: boolean
          quantity_unit?: "count" | "square_feet"
          selection_quantity_unit?: string | null
          waste_percent?: number
          room_id: string
          scrape_error?: string | null
          scrape_status?: string
          sort_order?: number
          source_board_element_id?: string | null
          source_board_id?: string | null
          source_board_page_id?: string | null
          updated_at?: string
        }
        Update: {
          cad_label?: string | null
          category?: string | null
          client_product_name?: string | null
          color?: string | null
          created_at?: string
          finish_check_confidence?: number | null
          finish_check_image_finish?: string | null
          finish_check_image_url?: string | null
          finish_check_product_finish?: string | null
          finish_check_reason?: string | null
          finish_check_status?: string
          finish_checked_at?: string | null
          id?: string
          image_url?: string | null
          is_required?: boolean
          installed?: boolean
          item_label?: string
          not_needed?: boolean
          notes?: string | null
          ordered?: boolean
          ordered_by?: string | null
          procurement_notes?: string | null
          received?: boolean
          product_id?: string | null
          product_url?: string | null
          project_id?: string
          quantity?: number | null
          quantity_tbd?: boolean
          quantity_unit?: "count" | "square_feet"
          selection_quantity_unit?: string | null
          waste_percent?: number
          room_id?: string
          scrape_error?: string | null
          scrape_status?: string
          sort_order?: number
          source_board_element_id?: string | null
          source_board_id?: string | null
          source_board_page_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "material_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "material_items_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          category: Database["public"]["Enums"]["material_category"]
          created_at: string
          id: string
          image_url: string | null
          name: string
          notes: string | null
          product_url: string | null
          room_id: string
          sku: string | null
          sort_order: number
          vendor: string | null
        }
        Insert: {
          category: Database["public"]["Enums"]["material_category"]
          created_at?: string
          id?: string
          image_url?: string | null
          name: string
          notes?: string | null
          product_url?: string | null
          room_id: string
          sku?: string | null
          sort_order?: number
          vendor?: string | null
        }
        Update: {
          category?: Database["public"]["Enums"]["material_category"]
          created_at?: string
          id?: string
          image_url?: string | null
          name?: string
          notes?: string | null
          product_url?: string | null
          room_id?: string
          sku?: string | null
          sort_order?: number
          vendor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materials_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      procurement_items: {
        Row: {
          id: string
          installed: boolean
          notes: string | null
          ordered: boolean
          received: boolean
          room_product_id: string
          updated_at: string
        }
        Insert: {
          id?: string
          installed?: boolean
          notes?: string | null
          ordered?: boolean
          received?: boolean
          room_product_id: string
          updated_at?: string
        }
        Update: {
          id?: string
          installed?: boolean
          notes?: string | null
          ordered?: boolean
          received?: boolean
          room_product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "procurement_items_room_product_id_fkey"
            columns: ["room_product_id"]
            isOneToOne: true
            referencedRelation: "room_products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category: Database["public"]["Enums"]["product_category"]
          created_at: string
          description: string | null
          dimensions: string | null
          size_options: string[] | null
          selected_size: string | null
          finish: string | null
          has_sample: boolean
          id: string
          image_url: string | null
          name: string
          notes: string | null
          markup_basis: string | null
          markup_percent: number | null
          price: string | null
          price_unit: string | null
          product_url: string | null
          retail_price: string | null
          shipping: string | null
          sku: string | null
          subcategory: string | null
          unit_cost: string | null
          updated_at: string
          vendor: string | null
        }
        Insert: {
          category: Database["public"]["Enums"]["product_category"]
          created_at?: string
          description?: string | null
          dimensions?: string | null
          size_options?: string[] | null
          selected_size?: string | null
          finish?: string | null
          has_sample?: boolean
          id?: string
          image_url?: string | null
          name: string
          notes?: string | null
          markup_basis?: string | null
          markup_percent?: number | null
          price?: string | null
          price_unit?: string | null
          product_url?: string | null
          retail_price?: string | null
          shipping?: string | null
          sku?: string | null
          subcategory?: string | null
          unit_cost?: string | null
          updated_at?: string
          vendor?: string | null
        }
        Update: {
          category?: Database["public"]["Enums"]["product_category"]
          created_at?: string
          description?: string | null
          dimensions?: string | null
          size_options?: string[] | null
          selected_size?: string | null
          finish?: string | null
          has_sample?: boolean
          id?: string
          image_url?: string | null
          name?: string
          notes?: string | null
          markup_basis?: string | null
          markup_percent?: number | null
          price?: string | null
          price_unit?: string | null
          product_url?: string | null
          retail_price?: string | null
          shipping?: string | null
          sku?: string | null
          subcategory?: string | null
          unit_cost?: string | null
          updated_at?: string
          vendor?: string | null
        }
        Relationships: []
      }
      project_timelines: {
        Row: {
          client_name: string | null
          client_visible: boolean
          created_at: string
          html_data_url: string | null
          id: string
          project_id: string | null
          project_name: string | null
          raw_text: string | null
          timeline_date: string | null
          title: string | null
          updated_at: string
        }
        Insert: {
          client_name?: string | null
          client_visible?: boolean
          created_at?: string
          html_data_url?: string | null
          id?: string
          project_id?: string | null
          project_name?: string | null
          raw_text?: string | null
          timeline_date?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          client_name?: string | null
          client_visible?: boolean
          created_at?: string
          html_data_url?: string | null
          id?: string
          project_id?: string | null
          project_name?: string | null
          raw_text?: string | null
          timeline_date?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_timelines_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          approval_live: boolean
          approval_show_dimensions: boolean
          approval_show_finish: boolean
          approval_show_pricing: boolean
          approval_show_quantity: boolean
          approval_show_vendor: boolean
          client_name: string
          client_can_download_design_board_pdf: boolean
          client_can_download_construction_docs: boolean
          client_can_view_construction_docs: boolean
          client_can_view_design_boards: boolean
          client_can_view_presentations: boolean
          client_can_view_spec_book: boolean
          client_can_download_spec_book_pdf: boolean
          client_spec_show_links: boolean
          client_spec_show_ordering: boolean
          client_spec_show_pricing: boolean
          contractor_can_view_construction_docs: boolean
          contractor_can_download_design_board_pdf: boolean
          contractor_can_view_design_boards: boolean
          contractor_can_view_presentations: boolean
          contractor_can_view_spec_book: boolean
          contractor_can_download_spec_book_pdf: boolean
          contractor_spec_can_update_ordering: boolean
          contractor_spec_show_links: boolean
          contractor_spec_show_ordering: boolean
          contractor_spec_show_pricing: boolean
          cover_image_url: string | null
          created_at: string
          design_concept: string | null
          design_notes: string | null
          id: string
          is_pinned: boolean
          key_design_elements: string | null
          last_opened_at: string | null
          name: string
          project_label: string | null
          project_summary: string | null
          project_type: Database["public"]["Enums"]["project_type"]
          status: Database["public"]["Enums"]["project_status"]
          updated_at: string
        }
        Insert: {
          approval_live?: boolean
          approval_show_dimensions?: boolean
          approval_show_finish?: boolean
          approval_show_pricing?: boolean
          approval_show_quantity?: boolean
          approval_show_vendor?: boolean
          client_name: string
          client_can_download_design_board_pdf?: boolean
          client_can_download_construction_docs?: boolean
          client_can_view_construction_docs?: boolean
          client_can_view_design_boards?: boolean
          client_can_view_presentations?: boolean
          client_can_view_spec_book?: boolean
          client_can_download_spec_book_pdf?: boolean
          client_spec_show_links?: boolean
          client_spec_show_ordering?: boolean
          client_spec_show_pricing?: boolean
          contractor_can_view_construction_docs?: boolean
          contractor_can_download_design_board_pdf?: boolean
          contractor_can_view_design_boards?: boolean
          contractor_can_view_presentations?: boolean
          contractor_can_view_spec_book?: boolean
          contractor_can_download_spec_book_pdf?: boolean
          contractor_spec_can_update_ordering?: boolean
          contractor_spec_show_links?: boolean
          contractor_spec_show_ordering?: boolean
          contractor_spec_show_pricing?: boolean
          cover_image_url?: string | null
          created_at?: string
          design_concept?: string | null
          design_notes?: string | null
          id?: string
          is_pinned?: boolean
          key_design_elements?: string | null
          last_opened_at?: string | null
          name: string
          project_label?: string | null
          project_summary?: string | null
          project_type: Database["public"]["Enums"]["project_type"]
          status?: Database["public"]["Enums"]["project_status"]
          updated_at?: string
        }
        Update: {
          approval_live?: boolean
          approval_show_dimensions?: boolean
          approval_show_finish?: boolean
          approval_show_pricing?: boolean
          approval_show_quantity?: boolean
          approval_show_vendor?: boolean
          client_name?: string
          client_can_download_design_board_pdf?: boolean
          client_can_download_construction_docs?: boolean
          client_can_view_construction_docs?: boolean
          client_can_view_design_boards?: boolean
          client_can_view_presentations?: boolean
          client_can_view_spec_book?: boolean
          client_can_download_spec_book_pdf?: boolean
          client_spec_show_links?: boolean
          client_spec_show_ordering?: boolean
          client_spec_show_pricing?: boolean
          contractor_can_view_construction_docs?: boolean
          contractor_can_download_design_board_pdf?: boolean
          contractor_can_view_design_boards?: boolean
          contractor_can_view_presentations?: boolean
          contractor_can_view_spec_book?: boolean
          contractor_can_download_spec_book_pdf?: boolean
          contractor_spec_can_update_ordering?: boolean
          contractor_spec_show_links?: boolean
          contractor_spec_show_ordering?: boolean
          contractor_spec_show_pricing?: boolean
          cover_image_url?: string | null
          created_at?: string
          design_concept?: string | null
          design_notes?: string | null
          id?: string
          is_pinned?: boolean
          key_design_elements?: string | null
          last_opened_at?: string | null
          name?: string
          project_label?: string | null
          project_summary?: string | null
          project_type?: Database["public"]["Enums"]["project_type"]
          status?: Database["public"]["Enums"]["project_status"]
          updated_at?: string
        }
        Relationships: []
      }
      room_images: {
        Row: {
          rendering_source: string | null
          caption: string | null
          created_at: string
          error_message: string | null
          id: string
          is_approved: boolean
          is_favorite: boolean
          kind: Database["public"]["Enums"]["image_kind"]
          linked_sketchup_id: string | null
          presentation_visible: boolean
          review_status: string
          revision_notes: string | null
          revision_number: number
          revision_parent_id: string | null
          role: string | null
          room_id: string
          sort_order: number
          status: string
          url: string
        }
        Insert: {
          rendering_source?: string | null
          caption?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          is_approved?: boolean
          is_favorite?: boolean
          kind: Database["public"]["Enums"]["image_kind"]
          linked_sketchup_id?: string | null
          presentation_visible?: boolean
          review_status?: string
          revision_notes?: string | null
          revision_number?: number
          revision_parent_id?: string | null
          role?: string | null
          room_id: string
          sort_order?: number
          status?: string
          url: string
        }
        Update: {
          rendering_source?: string | null
          caption?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          is_approved?: boolean
          is_favorite?: boolean
          kind?: Database["public"]["Enums"]["image_kind"]
          linked_sketchup_id?: string | null
          presentation_visible?: boolean
          review_status?: string
          revision_notes?: string | null
          revision_number?: number
          revision_parent_id?: string | null
          role?: string | null
          room_id?: string
          sort_order?: number
          status?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_images_linked_sketchup_id_fkey"
            columns: ["linked_sketchup_id"]
            isOneToOne: false
            referencedRelation: "room_images"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_images_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      room_products: {
        Row: {
          approved: boolean
          created_at: string
          id: string
          is_key_selection: boolean
          product_id: string
          room_id: string
          room_notes: string | null
          sort_order: number
        }
        Insert: {
          approved?: boolean
          created_at?: string
          id?: string
          is_key_selection?: boolean
          product_id: string
          room_id: string
          room_notes?: string | null
          sort_order?: number
        }
        Update: {
          approved?: boolean
          created_at?: string
          id?: string
          is_key_selection?: boolean
          product_id?: string
          room_id?: string
          room_notes?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "room_products_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_products_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          cover_image_url: string | null
          created_at: string
          design_concept: string | null
          design_notes: string | null
          id: string
          name: string
          presentation_cabinet_label: string | null
          presentation_cabinet_item_id: string | null
          presentation_counter_label: string | null
          presentation_counter_item_id: string | null
          presentation_faucet_label: string | null
          presentation_faucet_item_id: string | null
          presentation_overlay_body: string | null
          presentation_overlay_label: string | null
          presentation_palette_label: string | null
          presentation_palette_item_ids: string[] | null
          project_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          design_concept?: string | null
          design_notes?: string | null
          id?: string
          name: string
          presentation_cabinet_label?: string | null
          presentation_cabinet_item_id?: string | null
          presentation_counter_label?: string | null
          presentation_counter_item_id?: string | null
          presentation_faucet_label?: string | null
          presentation_faucet_item_id?: string | null
          presentation_overlay_body?: string | null
          presentation_overlay_label?: string | null
          presentation_palette_label?: string | null
          presentation_palette_item_ids?: string[] | null
          project_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          design_concept?: string | null
          design_notes?: string | null
          id?: string
          name?: string
          presentation_cabinet_label?: string | null
          presentation_cabinet_item_id?: string | null
          presentation_counter_label?: string | null
          presentation_counter_item_id?: string | null
          presentation_faucet_label?: string | null
          presentation_faucet_item_id?: string | null
          presentation_overlay_body?: string | null
          presentation_overlay_label?: string | null
          presentation_palette_label?: string | null
          presentation_palette_item_ids?: string[] | null
          project_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          can_use_ea_workspace: boolean
          can_view_all_projects: boolean
          created_at: string
          email: string
          full_name: string
          hourly_rate: number
          id: string
          is_active: boolean
          is_owner: boolean
          role: Database["public"]["Enums"]["app_user_role"]
          updated_at: string
        }
        Insert: {
          can_use_ea_workspace?: boolean
          can_view_all_projects?: boolean
          created_at?: string
          email: string
          full_name: string
          hourly_rate?: number
          id: string
          is_active?: boolean
          is_owner?: boolean
          role?: Database["public"]["Enums"]["app_user_role"]
          updated_at?: string
        }
        Update: {
          can_use_ea_workspace?: boolean
          can_view_all_projects?: boolean
          created_at?: string
          email?: string
          full_name?: string
          hourly_rate?: number
          id?: string
          is_active?: boolean
          is_owner?: boolean
          role?: Database["public"]["Enums"]["app_user_role"]
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_project_with_room_pages: {
        Args: {
          project_key: string
          project_name: string
          client: string
          notes: string | null
          workflow: string
          room_specs: Json
          invoice_key?: string | null
          timeline_key?: string | null
        }
        Returns: string
      }
      save_extension_room_and_board: {
        Args: {
          p_project_id: string
          p_room_id: string
          p_board_updated_at: string | null
          p_room_updated_at: string | null
          p_board_state: Json
          p_room_state: Json
          p_event_details: Json
        }
        Returns: undefined
      }
    }
    Enums: {
      app_user_role: "Admin" | "Employee" | "Contractor" | "Client"
      image_kind: "sketchup" | "rendering"
      material_category:
        | "Cabinet Finish"
        | "Countertop"
        | "Flooring"
        | "Tile"
        | "Fabric"
        | "Paint"
      procurement_status: "pending" | "ordered" | "received" | "installed"
      product_category:
        | "Lighting"
        | "Plumbing"
        | "Hardware"
        | "Appliances"
        | "Flooring"
        | "Tile"
        | "Countertops"
        | "Paint"
        | "Furniture"
        | "Decor"
      project_status:
        | "Design"
        | "Presentation"
        | "Approved"
        | "Procurement"
        | "Complete"
      project_type:
        | "Kitchen"
        | "Bathroom"
        | "Whole Home"
        | "New Build"
        | "Furnishings"
        | "Commercial"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_user_role: ["Admin", "Employee", "Contractor", "Client"],
      image_kind: ["sketchup", "rendering"],
      material_category: [
        "Cabinet Finish",
        "Countertop",
        "Flooring",
        "Tile",
        "Fabric",
        "Paint",
      ],
      procurement_status: ["pending", "ordered", "received", "installed"],
      product_category: [
        "Lighting",
        "Plumbing",
        "Hardware",
        "Appliances",
        "Flooring",
        "Tile",
        "Countertops",
        "Paint",
        "Furniture",
        "Decor",
      ],
      project_status: [
        "Design",
        "Presentation",
        "Approved",
        "Procurement",
        "Complete",
      ],
      project_type: [
        "Kitchen",
        "Bathroom",
        "Whole Home",
        "New Build",
        "Furnishings",
        "Commercial",
      ],
    },
  },
} as const

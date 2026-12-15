// DIHASILKAN OTOMATIS dari skema Supabase (proyek muytiirmhnavflhadcpk). Jangan diedit manual.
// Perbarui setelah migration baru: lihat "Tipe database" di web/README.md.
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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          company_id: string
          description: string | null
          id: string
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          company_id: string
          description?: string | null
          id?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          company_id?: string
          description?: string | null
          id?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          changed_fields: string[] | null
          company_id: string | null
          created_at: string
          id: string
          new_data: Json | null
          old_data: Json | null
          reason: string | null
          record_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          changed_fields?: string[] | null
          company_id?: string | null
          created_at?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          reason?: string | null
          record_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          changed_fields?: string[] | null
          company_id?: string | null
          created_at?: string
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          reason?: string | null
          record_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      branches: {
        Row: {
          address: string | null
          code: string
          company_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          company_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          company_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      brands: {
        Row: {
          company_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "brands_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      categories: {
        Row: {
          company_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "categories_company_id_parent_id_fkey"
            columns: ["company_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      companies: {
        Row: {
          address: string | null
          created_at: string
          currency: string
          email: string | null
          id: string
          legal_name: string | null
          name: string
          npwp: string | null
          phone: string | null
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          id?: string
          legal_name?: string | null
          name: string
          npwp?: string | null
          phone?: string | null
          timezone?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          id?: string
          legal_name?: string | null
          name?: string
          npwp?: string | null
          phone?: string | null
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          address: string | null
          code: string
          company_id: string
          created_at: string
          credit_limit: number
          email: string | null
          id: string
          is_active: boolean
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          company_id: string
          created_at?: string
          credit_limit?: number
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          company_id?: string
          created_at?: string
          credit_limit?: number
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      document_sequence_configs: {
        Row: {
          company_id: string
          doc_type: string
          id: string
          padding: number
          prefix: string
          reset_period: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          doc_type: string
          id?: string
          padding?: number
          prefix: string
          reset_period?: string
        }
        Update: {
          company_id?: string
          doc_type?: string
          id?: string
          padding?: number
          prefix?: string
          reset_period?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_sequence_configs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      document_sequences: {
        Row: {
          company_id: string
          doc_type: string
          id: string
          last_number: number
          period_key: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          doc_type: string
          id?: string
          last_number?: number
          period_key: string
        }
        Update: {
          company_id?: string
          doc_type?: string
          id?: string
          last_number?: number
          period_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_sequences_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      idempotency_keys: {
        Row: {
          company_id: string
          completed_at: string | null
          created_at: string
          id: string
          key: string
          request_hash: string
          response: Json | null
          scope: string
          status: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          key: string
          request_hash: string
          response?: Json | null
          scope: string
          status?: string
        }
        Update: {
          company_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          key?: string
          request_hash?: string
          response?: Json | null
          scope?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "idempotency_keys_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          company_id: string
          created_at: string
          id: string
          is_read: boolean
          link: string | null
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          company_id: string
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          read_at?: string | null
          title: string
          type?: string
          user_id: string
        }
        Update: {
          body?: string | null
          company_id?: string
          created_at?: string
          id?: string
          is_read?: boolean
          link?: string | null
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          action: string
          code: string
          description: string
          id: string
          module: string
        }
        ComputedFields: never
        Insert: {
          action: string
          code: string
          description: string
          id?: string
          module: string
        }
        Update: {
          action?: string
          code?: string
          description?: string
          id?: string
          module?: string
        }
        Relationships: []
      }
      product_costs: {
        Row: {
          company_id: string
          cost_price: number
          product_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          cost_price?: number
          product_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          cost_price?: number
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_costs_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      product_images: {
        Row: {
          company_id: string
          created_at: string
          id: string
          is_primary: boolean
          product_id: string
          sort_order: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          is_primary?: boolean
          product_id: string
          sort_order?: number
          storage_path: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          is_primary?: boolean
          product_id?: string
          sort_order?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_images_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      product_price_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          company_id: string
          id: string
          new_price: number
          old_price: number | null
          price_type: string
          product_id: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          company_id: string
          id?: string
          new_price: number
          old_price?: number | null
          price_type: string
          product_id: string
          reason?: string | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          company_id?: string
          id?: string
          new_price?: number
          old_price?: number | null
          price_type?: string
          product_id?: string
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "product_price_history_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      product_prices: {
        Row: {
          channel: string
          company_id: string
          id: string
          price: number
          product_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel: string
          company_id: string
          id?: string
          price: number
          product_id: string
          updated_at?: string
        }
        Update: {
          channel?: string
          company_id?: string
          id?: string
          price?: number
          product_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_prices_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      product_sku_counters: {
        Row: {
          company_id: string
          last_value: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          last_value?: number
        }
        Update: {
          company_id?: string
          last_value?: number
        }
        Relationships: [
          {
            foreignKeyName: "product_sku_counters_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      product_units: {
        Row: {
          barcode: string | null
          company_id: string
          created_at: string
          factor_to_base: number
          id: string
          product_id: string
          unit_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          company_id: string
          created_at?: string
          factor_to_base: number
          id?: string
          product_id: string
          unit_id: string
          updated_at?: string
        }
        Update: {
          barcode?: string | null
          company_id?: string
          created_at?: string
          factor_to_base?: number
          id?: string
          product_id?: string
          unit_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_units_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "product_units_company_id_unit_id_fkey"
            columns: ["company_id", "unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      products: {
        Row: {
          archived_at: string | null
          barcode: string | null
          base_unit_id: string
          brand_id: string | null
          category_id: string | null
          company_id: string
          created_at: string
          default_location_id: string | null
          default_warehouse_id: string | null
          description: string | null
          id: string
          main_supplier_id: string | null
          max_stock: number | null
          min_stock: number
          name: string
          sku: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          barcode?: string | null
          base_unit_id: string
          brand_id?: string | null
          category_id?: string | null
          company_id: string
          created_at?: string
          default_location_id?: string | null
          default_warehouse_id?: string | null
          description?: string | null
          id?: string
          main_supplier_id?: string | null
          max_stock?: number | null
          min_stock?: number
          name: string
          sku: string
          status?: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          barcode?: string | null
          base_unit_id?: string
          brand_id?: string | null
          category_id?: string | null
          company_id?: string
          created_at?: string
          default_location_id?: string | null
          default_warehouse_id?: string | null
          description?: string | null
          id?: string
          main_supplier_id?: string | null
          max_stock?: number | null
          min_stock?: number
          name?: string
          sku?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_company_id_base_unit_id_fkey"
            columns: ["company_id", "base_unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "products_company_id_brand_id_fkey"
            columns: ["company_id", "brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "products_company_id_category_id_fkey"
            columns: ["company_id", "category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "products_company_id_default_location_id_fkey"
            columns: ["company_id", "default_location_id"]
            isOneToOne: false
            referencedRelation: "warehouse_locations"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "products_company_id_default_warehouse_id_fkey"
            columns: ["company_id", "default_warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "products_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_company_id_main_supplier_id_fkey"
            columns: ["company_id", "main_supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          company_id: string | null
          created_at: string
          default_branch_id: string | null
          full_name: string
          id: string
          is_active: boolean
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          company_id?: string | null
          created_at?: string
          default_branch_id?: string | null
          full_name?: string
          id: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          company_id?: string | null
          created_at?: string
          default_branch_id?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_company_id_default_branch_id_fkey"
            columns: ["company_id", "default_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "profiles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_lines: {
        Row: {
          company_id: string
          discount_amount: number
          factor: number
          id: string
          landed_total: number
          line_no: number
          line_total: number
          note: string | null
          product_id: string
          purchase_id: string
          qty_base: number
          quantity: number
          returned_qty_base: number
          returned_value: number
          unit_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          discount_amount?: number
          factor: number
          id?: string
          landed_total: number
          line_no: number
          line_total: number
          note?: string | null
          product_id: string
          purchase_id: string
          qty_base: number
          quantity: number
          returned_qty_base?: number
          returned_value?: number
          unit_id: string
          unit_price: number
        }
        Update: {
          company_id?: string
          discount_amount?: number
          factor?: number
          id?: string
          landed_total?: number
          line_no?: number
          line_total?: number
          note?: string | null
          product_id?: string
          purchase_id?: string
          qty_base?: number
          quantity?: number
          returned_qty_base?: number
          returned_value?: number
          unit_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_lines_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_lines_company_id_purchase_id_fkey"
            columns: ["company_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_lines_company_id_unit_id_fkey"
            columns: ["company_id", "unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      purchase_payments: {
        Row: {
          amount: number
          company_id: string
          created_at: string
          created_by: string | null
          doc_number: string
          id: string
          method: string
          notes: string | null
          paid_date: string
          purchase_id: string
          reference: string | null
          supplier_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          company_id: string
          created_at?: string
          created_by?: string | null
          doc_number: string
          id?: string
          method: string
          notes?: string | null
          paid_date: string
          purchase_id: string
          reference?: string | null
          supplier_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          amount?: number
          company_id?: string
          created_at?: string
          created_by?: string | null
          doc_number?: string
          id?: string
          method?: string
          notes?: string | null
          paid_date?: string
          purchase_id?: string
          reference?: string | null
          supplier_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_payments_company_id_purchase_id_fkey"
            columns: ["company_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_payments_company_id_supplier_id_fkey"
            columns: ["company_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      purchase_return_lines: {
        Row: {
          company_id: string
          id: string
          line_no: number
          line_value: number
          note: string | null
          product_id: string
          purchase_line_id: string
          qty_base: number
          quantity: number
          return_id: string
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          id?: string
          line_no: number
          line_value: number
          note?: string | null
          product_id: string
          purchase_line_id: string
          qty_base: number
          quantity: number
          return_id: string
          unit_id: string
        }
        Update: {
          company_id?: string
          id?: string
          line_no?: number
          line_value?: number
          note?: string | null
          product_id?: string
          purchase_line_id?: string
          qty_base?: number
          quantity?: number
          return_id?: string
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_return_lines_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_return_lines_company_id_purchase_line_id_fkey"
            columns: ["company_id", "purchase_line_id"]
            isOneToOne: false
            referencedRelation: "purchase_lines"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_return_lines_company_id_return_id_fkey"
            columns: ["company_id", "return_id"]
            isOneToOne: false
            referencedRelation: "purchase_returns"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_return_lines_company_id_unit_id_fkey"
            columns: ["company_id", "unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      purchase_returns: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          doc_number: string
          id: string
          notes: string | null
          purchase_id: string
          reason: string
          return_date: string
          stock_document_id: string | null
          supplier_id: string
          total_amount: number
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          doc_number: string
          id?: string
          notes?: string | null
          purchase_id: string
          reason: string
          return_date: string
          stock_document_id?: string | null
          supplier_id: string
          total_amount: number
          warehouse_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          doc_number?: string
          id?: string
          notes?: string | null
          purchase_id?: string
          reason?: string
          return_date?: string
          stock_document_id?: string | null
          supplier_id?: string
          total_amount?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_returns_company_id_purchase_id_fkey"
            columns: ["company_id", "purchase_id"]
            isOneToOne: false
            referencedRelation: "purchases"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_returns_company_id_stock_document_id_fkey"
            columns: ["company_id", "stock_document_id"]
            isOneToOne: false
            referencedRelation: "stock_documents"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_returns_company_id_supplier_id_fkey"
            columns: ["company_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchase_returns_company_id_warehouse_id_fkey"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      purchases: {
        Row: {
          balance_due: number | null
          company_id: string
          created_at: string
          created_by: string | null
          discount_amount: number
          doc_number: string
          due_date: string | null
          id: string
          notes: string | null
          other_cost: number
          paid_amount: number
          payment_type: string
          purchase_date: string
          returned_amount: number
          status: string
          stock_document_id: string | null
          subtotal: number
          supplier_id: string
          supplier_invoice_no: string | null
          total: number
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          balance_due?: never
          company_id: string
          created_at?: string
          created_by?: string | null
          discount_amount?: number
          doc_number: string
          due_date?: string | null
          id?: string
          notes?: string | null
          other_cost?: number
          paid_amount?: number
          payment_type: string
          purchase_date: string
          returned_amount?: number
          status?: string
          stock_document_id?: string | null
          subtotal: number
          supplier_id: string
          supplier_invoice_no?: string | null
          total: number
          warehouse_id: string
        }
        Update: {
          balance_due?: never
          company_id?: string
          created_at?: string
          created_by?: string | null
          discount_amount?: number
          doc_number?: string
          due_date?: string | null
          id?: string
          notes?: string | null
          other_cost?: number
          paid_amount?: number
          payment_type?: string
          purchase_date?: string
          returned_amount?: number
          status?: string
          stock_document_id?: string | null
          subtotal?: number
          supplier_id?: string
          supplier_invoice_no?: string | null
          total?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchases_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchases_company_id_stock_document_id_fkey"
            columns: ["company_id", "stock_document_id"]
            isOneToOne: false
            referencedRelation: "stock_documents"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchases_company_id_supplier_id_fkey"
            columns: ["company_id", "supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "purchases_company_id_warehouse_id_fkey"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      role_permissions: {
        Row: {
          created_at: string
          permission_id: string
          role_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          permission_id: string
          role_id: string
        }
        Update: {
          created_at?: string
          permission_id?: string
          role_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      roles: {
        Row: {
          code: string
          company_id: string
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          company_id: string
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_balance_costs: {
        Row: {
          company_id: string
          product_id: string
          total_value: number
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          product_id: string
          total_value?: number
          warehouse_id: string
        }
        Update: {
          company_id?: string
          product_id?: string
          total_value?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_balance_costs_warehouse_id_product_id_fkey"
            columns: ["warehouse_id", "product_id"]
            isOneToOne: true
            referencedRelation: "stock_balances"
            referencedColumns: ["warehouse_id", "product_id"]
          },
        ]
      }
      stock_balances: {
        Row: {
          company_id: string
          product_id: string
          qty: number
          updated_at: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          product_id: string
          qty?: number
          updated_at?: string
          warehouse_id: string
        }
        Update: {
          company_id?: string
          product_id?: string
          qty?: number
          updated_at?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_balances_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_balances_company_id_warehouse_id_fkey"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      stock_document_lines: {
        Row: {
          company_id: string
          document_id: string
          factor: number
          id: string
          line_no: number
          note: string | null
          product_id: string
          qty_base: number
          quantity: number
          unit_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          document_id: string
          factor: number
          id?: string
          line_no: number
          note?: string | null
          product_id: string
          qty_base: number
          quantity: number
          unit_id: string
        }
        Update: {
          company_id?: string
          document_id?: string
          factor?: number
          id?: string
          line_no?: number
          note?: string | null
          product_id?: string
          qty_base?: number
          quantity?: number
          unit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_document_lines_company_id_document_id_fkey"
            columns: ["company_id", "document_id"]
            isOneToOne: false
            referencedRelation: "stock_documents"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_document_lines_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_document_lines_company_id_unit_id_fkey"
            columns: ["company_id", "unit_id"]
            isOneToOne: false
            referencedRelation: "units"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      stock_documents: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          doc_date: string
          doc_number: string
          doc_type: string
          id: string
          notes: string | null
          reason: string | null
          source_id: string | null
          source_type: string | null
          stocktake_id: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          doc_date: string
          doc_number: string
          doc_type: string
          id?: string
          notes?: string | null
          reason?: string | null
          source_id?: string | null
          source_type?: string | null
          stocktake_id?: string | null
          warehouse_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          doc_date?: string
          doc_number?: string
          doc_type?: string
          id?: string
          notes?: string | null
          reason?: string | null
          source_id?: string | null
          source_type?: string | null
          stocktake_id?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_documents_company_id_warehouse_id_fkey"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_documents_stocktake_fk"
            columns: ["company_id", "stocktake_id"]
            isOneToOne: false
            referencedRelation: "stocktakes"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      stock_ledger: {
        Row: {
          balance_qty: number
          company_id: string
          created_at: string
          created_by: string | null
          document_id: string
          id: number
          line_id: string
          movement_date: string
          movement_type: string
          product_id: string
          qty_change: number
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          balance_qty: number
          company_id: string
          created_at?: string
          created_by?: string | null
          document_id: string
          id?: never
          line_id: string
          movement_date: string
          movement_type: string
          product_id: string
          qty_change: number
          warehouse_id: string
        }
        Update: {
          balance_qty?: number
          company_id?: string
          created_at?: string
          created_by?: string | null
          document_id?: string
          id?: never
          line_id?: string
          movement_date?: string
          movement_type?: string
          product_id?: string
          qty_change?: number
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_ledger_company_id_document_id_fkey"
            columns: ["company_id", "document_id"]
            isOneToOne: false
            referencedRelation: "stock_documents"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_ledger_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stock_ledger_company_id_warehouse_id_fkey"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      stock_ledger_costs: {
        Row: {
          balance_value: number
          company_id: string
          ledger_id: number
          unit_cost: number
          value_change: number
        }
        ComputedFields: never
        Insert: {
          balance_value: number
          company_id: string
          ledger_id: number
          unit_cost: number
          value_change: number
        }
        Update: {
          balance_value?: number
          company_id?: string
          ledger_id?: number
          unit_cost?: number
          value_change?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_ledger_costs_ledger_id_fkey"
            columns: ["ledger_id"]
            isOneToOne: true
            referencedRelation: "stock_ledger"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_line_costs: {
        Row: {
          company_id: string
          line_id: string
          unit_cost: number
        }
        ComputedFields: never
        Insert: {
          company_id: string
          line_id: string
          unit_cost: number
        }
        Update: {
          company_id?: string
          line_id?: string
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_line_costs_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: true
            referencedRelation: "stock_document_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      stocktake_lines: {
        Row: {
          balance_at_post: number | null
          company_id: string
          counted_at: string | null
          counted_by: string | null
          counted_qty: number | null
          diff_qty: number | null
          id: string
          note: string | null
          product_id: string
          stocktake_id: string
          system_qty: number
        }
        ComputedFields: never
        Insert: {
          balance_at_post?: number | null
          company_id: string
          counted_at?: string | null
          counted_by?: string | null
          counted_qty?: number | null
          diff_qty?: number | null
          id?: string
          note?: string | null
          product_id: string
          stocktake_id: string
          system_qty?: number
        }
        Update: {
          balance_at_post?: number | null
          company_id?: string
          counted_at?: string | null
          counted_by?: string | null
          counted_qty?: number | null
          diff_qty?: number | null
          id?: string
          note?: string | null
          product_id?: string
          stocktake_id?: string
          system_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "stocktake_lines_company_id_product_id_fkey"
            columns: ["company_id", "product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stocktake_lines_company_id_stocktake_id_fkey"
            columns: ["company_id", "stocktake_id"]
            isOneToOne: false
            referencedRelation: "stocktakes"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      stocktakes: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          doc_number: string
          document_id: string | null
          id: string
          notes: string | null
          posted_at: string | null
          posted_by: string | null
          status: string
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          doc_number: string
          document_id?: string | null
          id?: string
          notes?: string | null
          posted_at?: string | null
          posted_by?: string | null
          status?: string
          warehouse_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          doc_number?: string
          document_id?: string | null
          id?: string
          notes?: string | null
          posted_at?: string | null
          posted_by?: string | null
          status?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stocktakes_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stocktakes_company_id_warehouse_id_fkey"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "stocktakes_document_fk"
            columns: ["company_id", "document_id"]
            isOneToOne: false
            referencedRelation: "stock_documents"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          code: string
          company_id: string
          contact_person: string | null
          created_at: string
          email: string | null
          id: string
          is_active: boolean
          name: string
          notes: string | null
          payment_term_days: number
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          code: string
          company_id: string
          contact_person?: string | null
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          payment_term_days?: number
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          code?: string
          company_id?: string
          contact_person?: string | null
          created_at?: string
          email?: string | null
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          payment_term_days?: number
          phone?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          code: string
          company_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          company_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      user_permission_overrides: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          granted: boolean
          id: string
          permission_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          granted: boolean
          id?: string
          permission_id: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          granted?: boolean
          id?: string
          permission_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_permission_overrides_company_id_user_id_fkey"
            columns: ["company_id", "user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "user_permission_overrides_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permissions"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          company_id: string
          created_at: string
          created_by: string | null
          id: string
          role_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          role_id: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          role_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_company_id_role_id_fkey"
            columns: ["company_id", "role_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "user_roles_company_id_user_id_fkey"
            columns: ["company_id", "user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      warehouse_locations: {
        Row: {
          code: string
          company_id: string
          created_at: string
          id: string
          is_active: boolean
          name: string | null
          warehouse_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          company_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string | null
          warehouse_id: string
        }
        Update: {
          code?: string
          company_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string | null
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_locations_company_id_warehouse_id_fkey"
            columns: ["company_id", "warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["company_id", "id"]
          },
        ]
      }
      warehouses: {
        Row: {
          address: string | null
          branch_id: string | null
          code: string
          company_id: string
          created_at: string
          id: string
          is_active: boolean
          is_default: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          branch_id?: string | null
          code: string
          company_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          branch_id?: string | null
          code?: string
          company_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "warehouses_company_id_branch_id_fkey"
            columns: ["company_id", "branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["company_id", "id"]
          },
          {
            foreignKeyName: "warehouses_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cancel_stocktake: { Args: { p_stocktake_id: string }; Returns: undefined }
      create_stocktake: {
        Args: {
          p_category_id?: string
          p_notes?: string
          p_warehouse_id: string
        }
        Returns: string
      }
      import_products: {
        Args: { p_dry_run?: boolean; p_rows: Json }
        Returns: Json
      }
      my_access: { Args: Record<PropertyKey, never>; Returns: Json }
      post_purchase: {
        Args: {
          p_discount?: number
          p_due_date?: string
          p_idempotency_key?: string
          p_lines: Json
          p_notes?: string
          p_other_cost?: number
          p_paid_amount?: number
          p_payment_method?: string
          p_payment_type?: string
          p_purchase_date?: string
          p_supplier_id: string
          p_supplier_invoice_no?: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      post_purchase_return: {
        Args: {
          p_idempotency_key?: string
          p_lines: Json
          p_notes?: string
          p_purchase_id: string
          p_reason?: string
          p_return_date?: string
        }
        Returns: Json
      }
      post_stock_document: {
        Args: {
          p_doc_date?: string
          p_idempotency_key?: string
          p_lines: Json
          p_notes?: string
          p_reason?: string
          p_type: string
          p_warehouse_id: string
        }
        Returns: Json
      }
      post_stocktake: {
        Args: { p_notes?: string; p_stocktake_id: string }
        Returns: Json
      }
      record_purchase_payment: {
        Args: {
          p_amount: number
          p_idempotency_key?: string
          p_method: string
          p_notes?: string
          p_paid_date?: string
          p_purchase_id: string
          p_reference?: string
        }
        Returns: Json
      }
      save_stocktake_counts: {
        Args: { p_counts: Json; p_stocktake_id: string }
        Returns: number
      }
      set_product_status: {
        Args: { p_product_id: string; p_reason?: string; p_status: string }
        Returns: undefined
      }
      setup_first_company: {
        Args: { p_company_name: string; p_full_name?: string }
        Returns: string
      }
      stock_overview: {
        Args: {
          p_filter?: string
          p_limit?: number
          p_offset?: number
          p_search?: string
          p_warehouse_id?: string
        }
        Returns: {
          avg_cost: number
          barcode: string
          min_stock: number
          name: string
          product_id: string
          qty: number
          sku: string
          total_count: number
          total_value: number
          unit_code: string
        }[]
      }
      stock_summary: { Args: { p_warehouse_id?: string }; Returns: Json }
      supplier_payables: {
        Args: Record<PropertyKey, never>
        Returns: {
          balance_due: number
          code: string
          name: string
          next_due_date: string
          overdue_amount: number
          purchase_count: number
          supplier_id: string
          total_paid: number
          total_purchases: number
          total_returns: number
        }[]
      }
      update_product_prices: {
        Args: {
          p_cost?: number
          p_prices?: Json
          p_product_id: string
          p_reason?: string
        }
        Returns: undefined
      }
      void_purchase_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
